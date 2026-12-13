"""
Imaging / DICOM API.

Endpoints (all under /api/imaging/, all need the login token):
  POST   upload/              upload one or more files (field name "file" or "files")
  GET    studies/             list studies (patients only get their own; staff may add ?patient=<id>)
  GET    studies/<id>/        details of one study
  PATCH  studies/<id>/        staff: link the study to a patient {"patient": "<patient_id>"}
  DELETE studies/<id>/        delete a study and its files (doctors only)
  POST   process/             render one 2D slice of a study as a PNG
                              (plane, slice, window/level, optional filter)

The browser cannot draw DICOM files by itself, so the server reads them with
SimpleITK and sends back ordinary PNG pictures that an <img> tag can show.
"""
import base64
import io
import os
import shutil
import uuid
from functools import lru_cache

import numpy as np
import pydicom
import SimpleITK as sitk
from django.conf import settings
from django.core.files.storage import default_storage
from PIL import Image
from rest_framework import status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from staff.models import Patient

from .models import DicomImage
from .serializers import DicomImageSerializer

PLANES = ('axial', 'coronal', 'sagittal')
FILTERS = ('original', 'none', 'sharpen', 'smooth', 'noise_reduction')


# ---------------------------------------------------------------------------
# Reading images
# ---------------------------------------------------------------------------

def _read_sitk_image(file_path):
    """Read a single file, or a whole DICOM series if the study folder holds several slices."""
    folder = os.path.dirname(file_path)
    siblings = [f for f in os.listdir(folder) if not f.startswith('.')]
    if len(siblings) > 1:
        try:
            reader = sitk.ImageSeriesReader()
            series_ids = reader.GetGDCMSeriesIDs(folder)
            if series_ids:
                # Use the series that has the most slices
                best = max(series_ids, key=lambda s: len(reader.GetGDCMSeriesFileNames(folder, s)))
                names = reader.GetGDCMSeriesFileNames(folder, best)
                if len(names) > 1:
                    reader.SetFileNames(names)
                    return reader.Execute()
        except RuntimeError:
            pass  # not a DICOM series; fall back to the single file
    return sitk.ReadImage(file_path)


def _to_grayscale(arr, is_vector):
    """Colour images (RGB/RGBA PNGs, colour DICOM) become one grey channel."""
    if is_vector:
        channels = arr.shape[-1]
        arr = arr[..., :3].mean(axis=-1) if channels >= 3 else arr[..., 0]
    return arr


@lru_cache(maxsize=8)
def _load_volume_cached(file_path, _mtime):
    image = _read_sitk_image(file_path)
    is_vector = image.GetNumberOfComponentsPerPixel() > 1
    arr = sitk.GetArrayFromImage(image)  # numpy order: (z, y, x) or (y, x)
    arr = _to_grayscale(arr, is_vector).astype(np.float32)
    if arr.ndim == 2:
        arr = arr[np.newaxis, :, :]
    spacing = list(image.GetSpacing()) + [1.0] * 3  # (x, y, z)
    spacing = tuple(float(s) if s > 0 else 1.0 for s in spacing[:3])
    return arr, spacing


def load_volume(file_path):
    """Returns (volume as float32 array shaped (z, y, x), spacing (x, y, z))."""
    return _load_volume_cached(file_path, os.path.getmtime(file_path))


def _first_value(value):
    if isinstance(value, (pydicom.multival.MultiValue, list, tuple)):
        return value[0] if len(value) else None
    return value


def read_dicom_header(file_path):
    """Patient / study info from the DICOM header. Empty dict for non-DICOM files."""
    try:
        ds = pydicom.dcmread(file_path, stop_before_pixels=True)
    except Exception:
        return {}
    info = {
        'patient_name': str(ds.get('PatientName', '') or ''),
        'patient_id': str(ds.get('PatientID', '') or ''),
        'study_id': str(ds.get('StudyID', '') or ds.get('StudyInstanceUID', '') or ''),
        'modality': str(ds.get('Modality', '') or ''),
        'study_date': str(ds.get('StudyDate', '') or ''),
    }
    try:
        wc = _first_value(ds.get('WindowCenter'))
        ww = _first_value(ds.get('WindowWidth'))
        if wc is not None and ww is not None and float(ww) > 0:
            info['window_center'] = float(wc)
            info['window_width'] = float(ww)
    except (TypeError, ValueError):
        pass
    return info


def default_window(volume, header):
    """A sensible starting brightness/contrast for this study."""
    if 'window_center' in header:
        return header['window_center'], header['window_width']
    if not header:
        # Plain PNG/JPG: show it exactly as it is (full intensity range)
        lo, hi = float(volume.min()), float(volume.max())
        width = max(hi - lo, 1.0)
        return lo + width / 2.0, width
    lo, hi = np.percentile(volume, [1, 99])
    if hi <= lo:
        lo, hi = float(volume.min()), float(volume.max())
    width = max(float(hi - lo), 1.0)
    return float(lo + width / 2.0), width


# ---------------------------------------------------------------------------
# Rendering one slice
# ---------------------------------------------------------------------------

def extract_slice(volume, spacing, plane, index):
    """Cut a 2D slice out of the (z, y, x) volume and fix its aspect ratio."""
    sx, sy, sz = spacing
    if plane == 'coronal':
        img = np.flipud(volume[:, index, :])
        pixel_w, pixel_h = sx, sz
    elif plane == 'sagittal':
        img = np.flipud(volume[:, :, index])
        pixel_w, pixel_h = sy, sz
    else:
        img = volume[index, :, :]
        pixel_w, pixel_h = sx, sy
    return np.ascontiguousarray(img), pixel_h / pixel_w


def apply_filter(img, filter_type):
    if filter_type in (None, '', 'none', 'original'):
        return img
    sitk_img = sitk.GetImageFromArray(img.astype(np.float32))
    if filter_type == 'sharpen':
        sitk_img = sitk.LaplacianSharpening(sitk_img)
    elif filter_type == 'smooth':
        sitk_img = sitk.DiscreteGaussian(sitk_img, variance=1.0)
    elif filter_type == 'noise_reduction':
        sitk_img = sitk.Median(sitk_img, [1, 1])
    return sitk.GetArrayFromImage(sitk_img)


def window_to_uint8(img, center, width):
    width = max(float(width), 1.0)
    low = float(center) - width / 2.0
    out = (img.astype(np.float32) - low) / width * 255.0
    return np.clip(out, 0, 255).astype(np.uint8)


MAX_DISPLAY_SIZE = 1600  # px; bigger images are shrunk so the viewer stays fast


def png_data_url(img_uint8, aspect=1.0):
    pil = Image.fromarray(img_uint8)
    width, height = pil.width, max(1, int(round(pil.height * aspect)))
    scale = min(1.0, MAX_DISPLAY_SIZE / max(width, height))
    width, height = max(1, int(width * scale)), max(1, int(height * scale))
    if (width, height) != pil.size:
        pil = pil.resize((width, height), Image.BILINEAR)
    buf = io.BytesIO()
    pil.save(buf, format='PNG')
    return 'data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode('ascii')


def plane_sizes(volume):
    z, y, x = volume.shape
    return {'axial': z, 'coronal': y, 'sagittal': x}


# ---------------------------------------------------------------------------
# API views
# ---------------------------------------------------------------------------

def _study_payload(record):
    data = DicomImageSerializer(record).data
    data['name'] = record.original_name or os.path.basename(record.file.name)
    data['patient'] = str(record.clinic_patient_id) if record.clinic_patient_id else None
    data['patient_display'] = record.clinic_patient.full_name if record.clinic_patient else None
    return data


# --- Who may see what -------------------------------------------------------
# Staff (Doctor / Nurse / Staff) see and manage every study.
# Patients only see studies that staff linked to them, and cannot upload or delete.

def _is_patient(user):
    role = getattr(user, 'role', None)
    return bool(role and role.name == 'Patient')


def _visible_studies(user):
    qs = DicomImage.objects.select_related('clinic_patient')
    if _is_patient(user):
        return qs.filter(clinic_patient__user=user)
    return qs


def _get_visible(user, pk):
    try:
        return _visible_studies(user).get(pk=pk)
    except (DicomImage.DoesNotExist, ValueError, TypeError):
        return None


def _patient_from_request(value):
    """Turn a patient_id (UUID) sent by the frontend into a Patient, or None."""
    if not value:
        return None
    try:
        return Patient.objects.get(pk=value)
    except Exception:  # bad UUID or no such patient
        raise ValueError('Unknown patient') from None


def _is_doctor(user):
    role = getattr(user, 'role', None)
    return bool(role and role.name == 'Doctor')


def _patient_forbidden():
    return Response({'error': 'Patients can only view their own images.'}, status=403)


def _delete_study_files(record):
    if record.file and record.file.name:
        folder = os.path.dirname(record.file.path)
        media_root = os.path.abspath(str(settings.MEDIA_ROOT))
        # Only remove per-study folders inside MEDIA_ROOT/dicom_files/
        if os.path.abspath(folder).startswith(os.path.join(media_root, 'dicom_files') + os.sep):
            shutil.rmtree(folder, ignore_errors=True)
        else:
            record.file.delete(save=False)


class UploadDicomView(APIView):
    parser_classes = (MultiPartParser, FormParser)

    def post(self, request, *args, **kwargs):
        if _is_patient(request.user):
            return _patient_forbidden()
        try:
            patient = _patient_from_request(request.data.get('patient'))
        except ValueError:
            return Response({'error': 'The selected patient does not exist.'}, status=400)

        files = request.FILES.getlist('files') or request.FILES.getlist('file')
        if not files:
            return Response({'error': 'No file uploaded. Send it in the "file" field.'},
                            status=status.HTTP_400_BAD_REQUEST)

        # Every study gets its own folder so multi-file DICOM series stay together
        folder = f"dicom_files/{uuid.uuid4().hex}"
        saved = [default_storage.save(f"{folder}/{os.path.basename(f.name)}", f) for f in files]

        record = DicomImage(file=saved[0], original_name=files[0].name, clinic_patient=patient)
        if len(files) > 1:
            record.original_name = f"{files[0].name} (+{len(files) - 1} more)"
        for key in ('patient_id', 'patient_name', 'study_id'):
            if request.data.get(key):
                setattr(record, key, request.data.get(key))

        # Make sure the file can actually be read before we keep it
        try:
            volume, _spacing = load_volume(record.file.path)
        except Exception:  # unreadable / not an image
            shutil.rmtree(os.path.join(str(settings.MEDIA_ROOT), folder), ignore_errors=True)
            return Response(
                {'error': f'Could not read "{files[0].name}" as a DICOM or image file '
                          '(supported: .dcm DICOM, .png, .jpg, .nrrd, .nii).'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        header = read_dicom_header(record.file.path)
        for key in ('patient_name', 'patient_id', 'study_id'):
            if header.get(key) and not getattr(record, key):
                setattr(record, key, header[key])
        record.modality = header.get('modality', '') or ('IMG' if not header else '')
        record.study_date = header.get('study_date', '')
        record.depth, record.height, record.width = (int(n) for n in volume.shape)
        record.save()

        return Response(_study_payload(record), status=status.HTTP_201_CREATED)


class StudyListView(APIView):
    def get(self, request):
        studies = _visible_studies(request.user)
        patient = request.query_params.get('patient')
        if patient and not _is_patient(request.user):
            studies = studies.filter(clinic_patient_id=patient)
        return Response([_study_payload(r) for r in studies])


class StudyDetailView(APIView):
    parser_classes = (JSONParser, FormParser, MultiPartParser)

    def get(self, request, pk):
        record = _get_visible(request.user, pk)
        if record is None:
            return Response({'error': 'Study not found'}, status=404)
        return Response(_study_payload(record))

    def patch(self, request, pk):
        """Staff only: link a study to a patient ({"patient": "<patient_id>"} or null to unlink)."""
        if _is_patient(request.user):
            return _patient_forbidden()
        record = _get_visible(request.user, pk)
        if record is None:
            return Response({'error': 'Study not found'}, status=404)
        if 'patient' in request.data:
            try:
                record.clinic_patient = _patient_from_request(request.data.get('patient'))
            except ValueError:
                return Response({'error': 'The selected patient does not exist.'}, status=400)
            record.save(update_fields=['clinic_patient'])
            record.refresh_from_db()
        return Response(_study_payload(record))

    def delete(self, request, pk):
        if not _is_doctor(request.user):
            return Response({'error': 'Only doctors can delete imaging studies.'}, status=403)
        record = _get_visible(request.user, pk)
        if record is None:
            return Response({'error': 'Study not found'}, status=404)
        _delete_study_files(record)
        record.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ProcessDicomView(APIView):
    parser_classes = (JSONParser, MultiPartParser, FormParser)

    def post(self, request):
        """
        Render one slice of a study as a PNG.
        Body: file_id (required), plane (axial|coronal|sagittal), slice_index,
              window_center, window_width, filter_type (original|sharpen|smooth|noise_reduction)
        """
        file_id = request.data.get('file_id')
        plane = str(request.data.get('plane') or 'axial').lower()
        filter_type = str(request.data.get('filter_type') or 'original').lower()

        if plane not in PLANES:
            return Response({'error': f'plane must be one of {PLANES}'}, status=400)
        if filter_type not in FILTERS:
            return Response({'error': f'filter_type must be one of {FILTERS}'}, status=400)

        record = _get_visible(request.user, file_id)
        if record is None:
            return Response({'error': 'File not found'}, status=404)

        try:
            volume, spacing = load_volume(record.file.path)
        except FileNotFoundError:
            return Response({'error': 'The stored file is missing on the server. Please upload it again.'},
                            status=404)
        except Exception as exc:
            return Response({'error': f'Could not read image: {exc}'}, status=500)

        sizes = plane_sizes(volume)
        total = sizes[plane]
        try:
            index = int(request.data.get('slice_index'))
        except (TypeError, ValueError):
            index = total // 2
        index = max(0, min(index, total - 1))

        header = read_dicom_header(record.file.path)
        def_center, def_width = default_window(volume, header)
        try:
            center = float(request.data.get('window_center'))
            width = float(request.data.get('window_width'))
        except (TypeError, ValueError):
            center, width = def_center, def_width

        try:
            img, aspect = extract_slice(volume, spacing, plane, index)
            img = apply_filter(img, filter_type)
            image_url = png_data_url(window_to_uint8(img, center, width), aspect)
        except Exception as exc:
            return Response({'error': f'Image processing failed: {exc}'}, status=500)

        return Response({
            'success': True,
            'image': image_url,
            'plane': plane,
            'total_slices': total,
            'current_slice': index,
            'slice_counts': sizes,
            'window_center': center,
            'window_width': width,
            'default_window_center': def_center,
            'default_window_width': def_width,
            'min_value': float(volume.min()),
            'max_value': float(volume.max()),
        })
