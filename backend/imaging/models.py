from django.db import models


class DicomImage(models.Model):
    """One uploaded imaging study (a DICOM file, or a plain PNG/JPG X-ray)."""

    file = models.FileField(upload_to='dicom_files/')
    upload_date = models.DateTimeField(auto_now_add=True)

    # Filled in automatically from the DICOM header when the file is uploaded
    patient_id = models.CharField(max_length=100, blank=True, null=True)
    patient_name = models.CharField(max_length=255, blank=True, null=True)
    study_id = models.CharField(max_length=100, blank=True, null=True)

    # The clinic patient this study belongs to (chosen by staff). Patients can only see their own.
    clinic_patient = models.ForeignKey('staff.Patient', on_delete=models.SET_NULL, blank=True, null=True,
                                related_name='imaging_studies')
    original_name = models.CharField(max_length=255, blank=True, default='')
    modality = models.CharField(max_length=20, blank=True, default='')
    study_date = models.CharField(max_length=20, blank=True, default='')

    # Image size in pixels (depth = number of slices, 1 for a flat 2D image)
    width = models.PositiveIntegerField(default=0)
    height = models.PositiveIntegerField(default=0)
    depth = models.PositiveIntegerField(default=1)

    class Meta:
        ordering = ['-upload_date']

    def __str__(self):
        return f"DICOM {self.id} - {self.original_name or self.file.name}"
