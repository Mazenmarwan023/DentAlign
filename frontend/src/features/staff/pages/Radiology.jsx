import React, { useState } from 'react';
import styles from './Radiology.module.css';
import { renderSlice, uploadStudy } from '../../imaging/api/imagingApi';
import { API_BASE_URL } from '../../../utils/constants';
import { authHeader, isDoctor } from '../../../utils/currentUser';

export default function Radiology() {
    const [selectedImage, setSelectedImage] = useState(null);
    const [processedImage, setProcessedImage] = useState(null);
    const [cdssResult, setCdssResult] = useState(null);
    const [filterLoading, setFilterLoading] = useState(false);
    const [cdssLoading, setCdssLoading] = useState(false);
    const [activeFilter, setActiveFilter] = useState('none');

    // Dummy past radiology scans
    const pastScans = [
        { id: 1, patient: 'Sarah Jenkins', type: 'Panoramic X-Ray', date: '2026-07-28', status: 'Analyzed' },
        { id: 2, patient: 'Michael Brown', type: 'Periapical X-Ray', date: '2026-07-25', status: 'Pending Review' },
        { id: 3, patient: 'Emma Wilson', type: 'Bitewing X-Ray', date: '2026-07-20', status: 'Analyzed' }
    ];

    const [serverId, setServerId] = useState(null);
    const [uploadNote, setUploadNote] = useState('');

    // Every scan is also uploaded to the backend, because the SimpleITK filters run on the
    // server and need the id of the stored file (the old code always sent file_id: 1).
    const handleFileChange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        setProcessedImage(null);
        setCdssResult(null);
        setActiveFilter('none');
        setServerId(null);
        setSelectedImage(null);

        const isPlainImage = file.type.startsWith('image/');
        if (isPlainImage) {
            const reader = new FileReader();
            reader.onload = (event) => setSelectedImage(event.target.result);
            reader.readAsDataURL(file);
        }

        setUploadNote('Uploading scan to server…');
        try {
            const study = await uploadStudy([file]);
            setServerId(study.id);
            setUploadNote('');
            if (!isPlainImage) {
                // DICOM: the browser cannot show it directly, so ask the server for a PNG preview
                const data = await renderSlice({ file_id: study.id, filter_type: 'original' });
                setSelectedImage(data.image);
            }
        } catch (err) {
            console.error('Upload error:', err);
            setUploadNote(`Server upload failed (${err.message}). Filters are unavailable.`);
        }
    };

    const applyFilter = async (filterType) => {
        if (!selectedImage) return;
        setActiveFilter(filterType);

        if (filterType === 'none') {
            setProcessedImage(null);
            return;
        }
        if (!serverId) {
            setUploadNote('The scan is not on the server yet, so filters cannot run.');
            return;
        }

        setFilterLoading(true);
        try {
            const data = await renderSlice({ file_id: serverId, filter_type: filterType });
            setProcessedImage(data.image);
        } catch (err) {
            console.error('Filter processing error:', err);
            setUploadNote(`Filter failed: ${err.message}`);
            setProcessedImage(null);
            setActiveFilter('none');
        } finally {
            setFilterLoading(false);
        }
    };

    const runCdssAnalysis = async () => {
        if (!selectedImage) return;
        setCdssLoading(true);
        try {
            const formData = new FormData();
            const response = await fetch(processedImage || selectedImage);
            const blob = await response.blob();
            formData.append('image', blob, 'xray.png');

            const apiResponse = await fetch(`${API_BASE_URL}/cdss/predict/`, {
                method: 'POST',
                headers: authHeader(),
                body: formData,
            });

            const data = await apiResponse.json().catch(() => ({}));
            if (data.success && data.image) {
                setCdssResult({
                    overlayImage: data.image,
                    confidence: (data.confidence * 100).toFixed(1),
                    detections: data.confidence > 0 ? 'Caries/Lesion detected in target scan.' : 'No caries detected.'
                });
            } else {
                alert('CDSS Analysis note: ' + (data.error || data.detail || 'Unable to process image.'));
            }
        } catch (err) {
            console.error('CDSS error:', err);
            alert('Could not connect to CDSS backend service.');
        } finally {
            setCdssLoading(false);
        }
    };

    return (
        <div className={styles.container}>
            <header className={styles.header}>
                <div>
                    <h1 className={styles.title}>Radiology & Imaging Suite</h1>
                    <p className={styles.subtitle}>Upload X-rays, apply SimpleITK filters, and trigger AI CDSS diagnostics.</p>
                </div>
            </header>

            <div className={styles.grid}>
                {/* Left Panel: Upload & Controls */}
                <div className={styles.controlPanel}>
                    <div className={styles.card}>
                        <h3 className={styles.cardTitle}>Upload Dental Scan</h3>
                        <label className={styles.uploadBox}>
                            <input type="file" accept="image/*,.dcm,.dicom,application/dicom" onChange={handleFileChange} className={styles.fileInput} />
                            <div className={styles.uploadContent}>
                                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                                    <polyline points="17 8 12 3 7 8" />
                                    <line x1="12" y1="3" x2="12" y2="15" />
                                </svg>
                                <span>{selectedImage ? 'Change Image' : 'Select X-Ray / DICOM Scan'}</span>
                            </div>
                        </label>
                        {uploadNote && <p className={styles.uploadNote}>{uploadNote}</p>}
                    </div>

                    {selectedImage && (
                        <div className={styles.card}>
                            <h3 className={styles.cardTitle}>SimpleITK Image Filters</h3>
                            <div className={styles.filterGroup}>
                                <button 
                                    className={`${styles.filterBtn} ${activeFilter === 'none' ? styles.activeFilter : ''}`}
                                    onClick={() => applyFilter('none')}
                                >
                                    Original
                                </button>
                                <button 
                                    className={`${styles.filterBtn} ${activeFilter === 'sharpen' ? styles.activeFilter : ''}`}
                                    onClick={() => applyFilter('sharpen')}
                                    disabled={filterLoading}
                                >
                                    Sharpen (Laplacian)
                                </button>
                                <button 
                                    className={`${styles.filterBtn} ${activeFilter === 'smooth' ? styles.activeFilter : ''}`}
                                    onClick={() => applyFilter('smooth')}
                                    disabled={filterLoading}
                                >
                                    Smooth (Gaussian)
                                </button>
                                <button 
                                    className={`${styles.filterBtn} ${activeFilter === 'noise_reduction' ? styles.activeFilter : ''}`}
                                    onClick={() => applyFilter('noise_reduction')}
                                    disabled={filterLoading}
                                >
                                    Noise Reduction
                                </button>
                            </div>

                            {isDoctor() ? (
                                <button
                                    className={styles.cdssBtn}
                                    onClick={runCdssAnalysis}
                                    disabled={cdssLoading}
                                >
                                    {cdssLoading ? 'Running AI CDSS...' : '⚡ Run AI Caries Detection'}
                                </button>
                            ) : (
                                <p className={styles.doctorOnlyNote}>
                                    🔒 AI caries detection is available to doctors only.
                                </p>
                            )}
                        </div>
                    )}

                    <div className={styles.card}>
                        <h3 className={styles.cardTitle}>Recent Radiology Logs</h3>
                        <div className={styles.scanList}>
                            {pastScans.map(scan => (
                                <div key={scan.id} className={styles.scanItem}>
                                    <div>
                                        <strong>{scan.patient}</strong>
                                        <div className={styles.scanSub}>{scan.type} - {scan.date}</div>
                                    </div>
                                    <span className={styles.badge}>{scan.status}</span>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                {/* Right Panel: Viewport & CDSS Diagnostic Results */}
                <div className={styles.viewportPanel}>
                    <div className={styles.card} style={{ height: '100%' }}>
                        <h3 className={styles.cardTitle}>Scan Inspector</h3>

                        {!selectedImage ? (
                            <div className={styles.emptyViewport}>
                                <span>No scan loaded. Please upload a dental X-Ray scan to inspect.</span>
                            </div>
                        ) : (
                            <div className={styles.viewersContainer}>
                                <div className={styles.viewerCard}>
                                    <span className={styles.viewerLabel}>Scan View ({activeFilter.toUpperCase()})</span>
                                    <img 
                                        src={processedImage || selectedImage} 
                                        alt="Selected Scan" 
                                        className={`${styles.displayImg} ${activeFilter === 'sharpen' ? styles.filterSharpen : ''} ${activeFilter === 'smooth' ? styles.filterSmooth : ''}`} 
                                    />
                                </div>

                                {cdssResult && (
                                    <div className={styles.viewerCard}>
                                        <div className={styles.resultHeader}>
                                            <span className={styles.viewerLabel}>AI Segmentation Overlay</span>
                                            <span className={styles.confidenceBadge}>{cdssResult.confidence}% Confidence</span>
                                        </div>
                                        <img src={cdssResult.overlayImage} alt="CDSS Mask" className={styles.displayImg} />
                                        <p className={styles.detectionText}>{cdssResult.detections}</p>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
