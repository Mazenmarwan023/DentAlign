import React, { useCallback, useEffect, useRef, useState } from 'react';
import styles from './DicomViewer.module.css';
import { isDoctor } from '../../../utils/currentUser';
import {
    assignStudyToPatient,
    deleteStudy,
    listPatients,
    listStudies,
    renderSlice,
    uploadStudy,
} from '../api/imagingApi';

/*
 * DICOM viewer
 * ------------
 * Browsers cannot draw .dcm files, so every slice is rendered by the Django
 * backend (SimpleITK) and sent back as a PNG. This page:
 *   1. uploads files to /api/imaging/upload/ (one file, or every file of a series)
 *   2. lists stored studies from /api/imaging/studies/
 *   3. asks /api/imaging/process/ for the slice / plane / window / filter on screen
 * Zoom, pan and rotation happen in the browser (CSS transform), so they are instant.
 */

const PLANES = [
    { id: 'axial', label: 'Axial' },
    { id: 'coronal', label: 'Coronal' },
    { id: 'sagittal', label: 'Sagittal' },
];

const FILTERS = [
    { id: 'original', label: 'Original' },
    { id: 'sharpen', label: 'Sharpen' },
    { id: 'smooth', label: 'Smooth' },
    { id: 'noise_reduction', label: 'Reduce noise' },
];

// Common CT window presets (center / width, in Hounsfield units)
const CT_PRESETS = [
    { label: 'Soft tissue', center: 40, width: 400 },
    { label: 'Bone', center: 400, width: 1800 },
    { label: 'Dental', center: 600, width: 2800 },
];

const emptyView = { zoom: 1, rotation: 0, panX: 0, panY: 0 };

/**
 * readOnly = true is the patient version (/patient/radiology): the patient only sees the
 * studies staff linked to them, and cannot upload, delete or re-assign anything.
 */
export default function DicomViewer({ readOnly = false }) {
    const fileInputRef = useRef(null);
    const viewportRef = useRef(null);
    const cacheRef = useRef(new Map());
    const dragRef = useRef(null);

    const [studies, setStudies] = useState([]);
    const [studiesLoading, setStudiesLoading] = useState(true);
    const [selected, setSelected] = useState(null);
    const [isUploading, setIsUploading] = useState(false);
    const [error, setError] = useState(null);
    const [patients, setPatients] = useState([]);
    const [uploadPatient, setUploadPatient] = useState('');

    const [plane, setPlane] = useState('axial');
    const [sliceIndex, setSliceIndex] = useState(null); // null = let the server pick the middle slice
    const [win, setWin] = useState(null); // { center, width }; null = server default
    const [filterType, setFilterType] = useState('original');
    const [view, setView] = useState(emptyView);

    const [frame, setFrame] = useState(null); // last response from /process/
    const [isRendering, setIsRendering] = useState(false);

    // ---------- Studies ----------
    const refreshStudies = useCallback(async () => {
        setStudiesLoading(true);
        try {
            const data = await listStudies();
            setStudies(data);
            return data;
        } catch (err) {
            setError(err.message);
            return [];
        } finally {
            setStudiesLoading(false);
        }
    }, []);

    useEffect(() => {
        refreshStudies();
    }, [refreshStudies]);

    // Staff pick which patient a study belongs to, so it shows up in that patient's account
    useEffect(() => {
        if (readOnly) return;
        listPatients()
            .then(setPatients)
            .catch(() => setPatients([]));
    }, [readOnly]);

    const handleAssign = async (study, patientId) => {
        try {
            const updated = await assignStudyToPatient(study.id, patientId);
            setStudies((list) => list.map((s) => (s.id === updated.id ? updated : s)));
            if (selected?.id === updated.id) setSelected(updated);
        } catch (err) {
            setError(err.message);
        }
    };

    const openStudy = (study) => {
        setSelected(study);
        setPlane('axial');
        setSliceIndex(null);
        setWin(null);
        setFilterType('original');
        setView(emptyView);
        setFrame(null);
        setError(null);
    };

    const handleFiles = async (event) => {
        const files = event.target.files;
        if (!files || files.length === 0) return;
        setIsUploading(true);
        setError(null);
        try {
            const study = await uploadStudy(files, uploadPatient);
            await refreshStudies();
            openStudy(study);
        } catch (err) {
            setError(`Upload failed: ${err.message}`);
        } finally {
            setIsUploading(false);
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    };

    const handleDelete = async (study, e) => {
        e.stopPropagation();
        if (!window.confirm(`Delete "${study.name}" from the server?`)) return;
        try {
            await deleteStudy(study.id);
            if (selected?.id === study.id) {
                setSelected(null);
                setFrame(null);
            }
            refreshStudies();
        } catch (err) {
            setError(err.message);
        }
    };

    // ---------- Rendering the current slice ----------
    useEffect(() => {
        if (!selected) return undefined;
        const params = {
            file_id: selected.id,
            plane,
            slice_index: sliceIndex,
            window_center: win?.center ?? null,
            window_width: win?.width ?? null,
            filter_type: filterType,
        };
        const key = JSON.stringify(params);
        // Show the answer, and fill in the slice / window the server chose if we had none yet
        const showFrame = (data) => {
            setFrame(data);
            if (sliceIndex === null) setSliceIndex(data.current_slice);
            if (win === null) setWin({ center: data.window_center, width: data.window_width });
        };
        const cached = cacheRef.current.get(key);
        if (cached) {
            showFrame(cached);
            return undefined;
        }

        const controller = new AbortController();
        const timer = setTimeout(async () => {
            setIsRendering(true);
            try {
                const data = await renderSlice(params, controller.signal);
                // Remember the answer under the exact settings it was drawn with too,
                // so filling in the server defaults below does not trigger a second request
                const resolvedKey = JSON.stringify({
                    ...params,
                    slice_index: data.current_slice,
                    window_center: data.window_center,
                    window_width: data.window_width,
                });
                cacheRef.current.set(key, data);
                cacheRef.current.set(resolvedKey, data);
                if (cacheRef.current.size > 300) {
                    cacheRef.current.delete(cacheRef.current.keys().next().value);
                }
                setError(null);
                showFrame(data);
            } catch (err) {
                if (err.name !== 'AbortError') setError(err.message);
            } finally {
                if (!controller.signal.aborted) setIsRendering(false);
            }
        }, 60);

        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [selected, plane, sliceIndex, win, filterType]);

    const totalSlices = frame?.total_slices ?? 1;
    const is3D = (selected?.depth ?? 1) > 1;

    const changePlane = (p) => {
        setPlane(p);
        setSliceIndex(null);
    };

    const stepSlice = useCallback(
        (delta) => {
            setSliceIndex((prev) => {
                const current = prev ?? 0;
                return Math.max(0, Math.min(totalSlices - 1, current + delta));
            });
        },
        [totalSlices]
    );

    // Mouse wheel scrolls through slices (needs a non-passive listener to stop page scrolling)
    useEffect(() => {
        const el = viewportRef.current;
        if (!el) return undefined;
        const onWheel = (e) => {
            if (!frame) return;
            e.preventDefault();
            if (e.ctrlKey || e.metaKey) {
                const factor = e.deltaY < 0 ? 1.1 : 0.9;
                setView((v) => ({ ...v, zoom: Math.min(8, Math.max(0.2, v.zoom * factor)) }));
            } else if (totalSlices > 1) {
                stepSlice(e.deltaY > 0 ? 1 : -1);
            }
        };
        el.addEventListener('wheel', onWheel, { passive: false });
        return () => el.removeEventListener('wheel', onWheel);
    }, [frame, totalSlices, stepSlice]);

    // Drag = pan, Shift + drag = adjust window/level (like most PACS viewers)
    const onMouseDown = (e) => {
        if (!frame) return;
        e.preventDefault();
        dragRef.current = {
            x: e.clientX,
            y: e.clientY,
            panX: view.panX,
            panY: view.panY,
            win: win,
            mode: e.shiftKey ? 'window' : 'pan',
        };
    };

    useEffect(() => {
        const onMove = (e) => {
            const d = dragRef.current;
            if (!d) return;
            const dx = e.clientX - d.x;
            const dy = e.clientY - d.y;
            if (d.mode === 'pan') {
                setView((v) => ({ ...v, panX: d.panX + dx, panY: d.panY + dy }));
            } else if (d.win && frame) {
                const range = Math.max(1, frame.max_value - frame.min_value);
                const k = range / 500;
                setWin({
                    center: Math.round(d.win.center + dy * k),
                    width: Math.max(1, Math.round(d.win.width + dx * k)),
                });
            }
        };
        const onUp = () => {
            dragRef.current = null;
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
        return () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
        };
    }, [frame]);

    const resetView = () => {
        setView(emptyView);
        setFilterType('original');
        if (frame) setWin({ center: frame.default_window_center, width: frame.default_window_width });
    };

    const minVal = frame ? Math.floor(frame.min_value) : 0;
    const maxVal = frame ? Math.ceil(frame.max_value) : 255;
    const widthMax = Math.max(1, (maxVal - minVal) * 2);
    const isCT = selected?.modality === 'CT';

    return (
        <div className={styles.container}>
            <header className={styles.header}>
                <div>
                    <h1 className={styles.title}>
                        {readOnly ? 'My Radiology Images' : 'DICOM / Medical Imaging Viewer'}
                    </h1>
                    <p className={styles.subtitle}>
                        {readOnly
                            ? 'X-rays and scans your clinic has shared with you. '
                            : 'Upload a DICOM file (or every .dcm file of a series) or an X-ray image. '}
                        Scroll to change slice, drag to pan, Ctrl + scroll to zoom, Shift + drag to change
                        brightness/contrast.
                    </p>
                </div>
                {!readOnly && (
                <div className={styles.toolbar}>
                    <label className={styles.patientPicker}>
                        <span>Patient</span>
                        <select
                            value={uploadPatient}
                            onChange={(e) => setUploadPatient(e.target.value)}
                            className={styles.select}
                        >
                            <option value="">— not linked —</option>
                            {patients.map((p) => (
                                <option key={p.patient_id} value={p.patient_id}>
                                    {p.full_name}
                                </option>
                            ))}
                        </select>
                    </label>
                    <input
                        type="file"
                        ref={fileInputRef}
                        accept=".dcm,.dicom,.nii,.nii.gz,.nrrd,.mha,image/*,application/dicom"
                        multiple
                        onChange={handleFiles}
                        className={styles.fileInput}
                    />
                    <button
                        className={styles.uploadBtn}
                        onClick={() => fileInputRef.current && fileInputRef.current.click()}
                        disabled={isUploading}
                    >
                        {isUploading ? 'Uploading…' : '📁 Upload DICOM / Image'}
                    </button>
                </div>
                )}
            </header>

            {error && (
                <div className={styles.errorMessage} role="alert">
                    {error}
                    <button className={styles.dismissBtn} onClick={() => setError(null)} aria-label="Dismiss">
                        ✕
                    </button>
                </div>
            )}

            <div className={styles.layout}>
                <aside className={styles.sidebar}>
                    <h3 className={styles.sidebarTitle}>{readOnly ? 'My images' : 'Studies'}</h3>
                    {studiesLoading && studies.length === 0 && <p className={styles.muted}>Loading…</p>}
                    {!studiesLoading && studies.length === 0 && (
                        <p className={styles.muted}>
                            {readOnly
                                ? 'No images have been shared with you yet. Your dentist adds X-rays here after your visit.'
                                : 'No studies yet. Upload a file to start.'}
                        </p>
                    )}
                    <ul className={styles.studyList}>
                        {studies.map((s) => (
                            <li
                                key={s.id}
                                className={`${styles.studyItem} ${selected?.id === s.id ? styles.activeStudy : ''}`}
                                onClick={() => openStudy(s)}
                            >
                                <div className={styles.studyName} title={s.name}>
                                    {s.name}
                                </div>
                                <div className={styles.studyMeta}>
                                    {s.patient_name ? `${s.patient_name.replace(/\^/g, ' ')} · ` : ''}
                                    {s.modality || 'IMG'} · {s.depth > 1 ? `${s.depth} slices` : '2D'}
                                </div>
                                <div className={styles.studyMeta}>{new Date(s.upload_date).toLocaleString()}</div>
                                {!readOnly && (
                                    <select
                                        className={styles.assignSelect}
                                        value={s.patient || ''}
                                        onClick={(e) => e.stopPropagation()}
                                        onChange={(e) => handleAssign(s, e.target.value)}
                                        title="Which patient can see this study"
                                        aria-label={`Patient for ${s.name}`}
                                    >
                                        <option value="">— not linked to a patient —</option>
                                        {patients.map((p) => (
                                            <option key={p.patient_id} value={p.patient_id}>
                                                {p.full_name}
                                            </option>
                                        ))}
                                    </select>
                                )}
                                {!readOnly && isDoctor() && (
                                <button
                                    className={styles.deleteBtn}
                                    onClick={(e) => handleDelete(s, e)}
                                    title="Delete study"
                                    aria-label={`Delete ${s.name}`}
                                >
                                    🗑
                                </button>
                                )}
                            </li>
                        ))}
                    </ul>
                </aside>

                <section className={styles.main}>
                    {selected && (
                        <div className={styles.controlsBar}>
                            {is3D && (
                                <div className={styles.segmented}>
                                    {PLANES.map((p) => (
                                        <button
                                            key={p.id}
                                            className={`${styles.segBtn} ${plane === p.id ? styles.segActive : ''}`}
                                            onClick={() => changePlane(p.id)}
                                        >
                                            {p.label}
                                        </button>
                                    ))}
                                </div>
                            )}

                            <label className={styles.sliderLabel}>
                                Filter
                                <select value={filterType} onChange={(e) => setFilterType(e.target.value)}>
                                    {FILTERS.map((f) => (
                                        <option key={f.id} value={f.id}>
                                            {f.label}
                                        </option>
                                    ))}
                                </select>
                            </label>

                            <label className={styles.sliderLabel} title="Window center (brightness)">
                                Level {win ? Math.round(win.center) : '–'}
                                <input
                                    type="range"
                                    min={minVal}
                                    max={maxVal}
                                    value={win ? win.center : 0}
                                    disabled={!win}
                                    onChange={(e) => setWin((w) => ({ ...w, center: Number(e.target.value) }))}
                                />
                            </label>

                            <label className={styles.sliderLabel} title="Window width (contrast)">
                                Width {win ? Math.round(win.width) : '–'}
                                <input
                                    type="range"
                                    min={1}
                                    max={widthMax}
                                    value={win ? win.width : 1}
                                    disabled={!win}
                                    onChange={(e) => setWin((w) => ({ ...w, width: Number(e.target.value) }))}
                                />
                            </label>

                            {isCT && (
                                <select
                                    className={styles.presetSelect}
                                    value=""
                                    onChange={(e) => {
                                        const p = CT_PRESETS[Number(e.target.value)];
                                        if (p) setWin({ center: p.center, width: p.width });
                                    }}
                                >
                                    <option value="">Window preset…</option>
                                    {CT_PRESETS.map((p, i) => (
                                        <option key={p.label} value={i}>
                                            {p.label}
                                        </option>
                                    ))}
                                </select>
                            )}

                            <div className={styles.buttonGroup}>
                                <button
                                    className={styles.toolBtn}
                                    onClick={() => setView((v) => ({ ...v, zoom: Math.min(8, v.zoom * 1.25) }))}
                                    title="Zoom in"
                                >
                                    🔍 +
                                </button>
                                <button
                                    className={styles.toolBtn}
                                    onClick={() => setView((v) => ({ ...v, zoom: Math.max(0.2, v.zoom / 1.25) }))}
                                    title="Zoom out"
                                >
                                    🔍 −
                                </button>
                                <button
                                    className={styles.toolBtn}
                                    onClick={() => setView((v) => ({ ...v, rotation: (v.rotation + 90) % 360 }))}
                                    title="Rotate 90°"
                                >
                                    🔄
                                </button>
                                <button className={styles.toolBtn} onClick={resetView} title="Reset view">
                                    ↺ Reset
                                </button>
                            </div>
                        </div>
                    )}

                    <div className={styles.viewportContainer} ref={viewportRef} onMouseDown={onMouseDown}>
                        {!selected ? (
                            <div
                                className={styles.placeholder}
                                onClick={() => !readOnly && fileInputRef.current && fileInputRef.current.click()}
                            >
                                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                                    <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                                    <circle cx="8.5" cy="8.5" r="1.5" />
                                    <polyline points="21 15 16 10 5 21" />
                                </svg>
                                <p>No study selected</p>
                                <span>
                                    {readOnly
                                        ? 'Pick an image on the left to view it'
                                        : 'Pick a study on the left, or click here to upload one'}
                                </span>
                            </div>
                        ) : (
                            <>
                                {frame?.image && (
                                    <img
                                        src={frame.image}
                                        alt={`${selected.name} – ${plane} slice`}
                                        className={styles.dicomImage}
                                        draggable={false}
                                        style={{
                                            transform: `translate(${view.panX}px, ${view.panY}px) scale(${view.zoom}) rotate(${view.rotation}deg)`,
                                        }}
                                    />
                                )}
                                {!frame && <div className={styles.overlayCenter}>Loading image…</div>}
                                {isRendering && <div className={styles.busy}>Rendering…</div>}
                                <div className={styles.overlayTopLeft}>
                                    <div>{selected.patient_name ? selected.patient_name.replace(/\^/g, ' ') : selected.name}</div>
                                    {selected.patient_id && <div>ID: {selected.patient_id}</div>}
                                    <div>{selected.modality || 'IMG'}</div>
                                </div>
                                {frame && (
                                    <div className={styles.overlayBottomLeft}>
                                        {is3D && (
                                            <div>
                                                {plane} · slice {frame.current_slice + 1} / {frame.total_slices}
                                            </div>
                                        )}
                                        <div>
                                            W {Math.round(frame.window_width)} / L {Math.round(frame.window_center)} · zoom{' '}
                                            {Math.round(view.zoom * 100)}%
                                        </div>
                                    </div>
                                )}
                            </>
                        )}
                    </div>

                    {selected && frame && totalSlices > 1 && (
                        <div className={styles.sliceBar}>
                            <button className={styles.toolBtn} onClick={() => stepSlice(-1)} aria-label="Previous slice">
                                ◀
                            </button>
                            <input
                                type="range"
                                className={styles.sliceRange}
                                min={0}
                                max={totalSlices - 1}
                                value={sliceIndex ?? 0}
                                onChange={(e) => setSliceIndex(Number(e.target.value))}
                                aria-label="Slice"
                            />
                            <button className={styles.toolBtn} onClick={() => stepSlice(1)} aria-label="Next slice">
                                ▶
                            </button>
                            <span className={styles.sliceCount}>
                                {(sliceIndex ?? 0) + 1} / {totalSlices}
                            </span>
                        </div>
                    )}
                </section>
            </div>
        </div>
    );
}
