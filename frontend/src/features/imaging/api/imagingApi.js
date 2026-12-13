import { API_BASE_URL } from '../../../utils/constants';

const IMAGING_URL = `${API_BASE_URL}/imaging`;

function authHeaders(extra = {}) {
  const token = localStorage.getItem('token');
  return { ...(token ? { Authorization: `Token ${token}` } : {}), ...extra };
}

async function handle(response) {
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 403 && data.error) throw new Error(data.error);
    if (response.status === 401 || response.status === 403) {
      throw new Error('You are not logged in (or your session expired). Please log in again.');
    }
    throw new Error(data.error || data.detail || `Server error (${response.status})`);
  }
  return data;
}

/** Upload one file, or several files that belong to the same DICOM series. */
export async function uploadStudy(files, patientId = '') {
  const formData = new FormData();
  if (patientId) formData.append('patient', patientId);
  const list = Array.from(files);
  if (list.length === 1) formData.append('file', list[0]);
  else list.forEach((f) => formData.append('files', f));
  const response = await fetch(`${IMAGING_URL}/upload/`, {
    method: 'POST',
    headers: authHeaders(),
    body: formData,
  });
  return handle(response);
}

export async function listStudies() {
  const response = await fetch(`${IMAGING_URL}/studies/`, { headers: authHeaders() });
  return handle(response);
}

/** Staff only: link a study to a clinic patient (pass '' or null to unlink). */
export async function assignStudyToPatient(id, patientId) {
  const response = await fetch(`${IMAGING_URL}/studies/${id}/`, {
    method: 'PATCH',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ patient: patientId || null }),
  });
  return handle(response);
}

/** Staff only: every clinic patient (follows the paginated /staff/patients/ list). */
export async function listPatients() {
  const all = [];
  let url = `${API_BASE_URL}/staff/patients/`;
  while (url) {
    const data = await handle(await fetch(url, { headers: authHeaders() }));
    if (Array.isArray(data)) return data;
    all.push(...(data.results || []));
    url = data.next;
  }
  return all;
}

export async function deleteStudy(id) {
  const response = await fetch(`${IMAGING_URL}/studies/${id}/`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  return handle(response);
}

/**
 * Ask the server to render one slice as a PNG.
 * params: { file_id, plane, slice_index, window_center, window_width, filter_type }
 */
export async function renderSlice(params, signal) {
  const response = await fetch(`${IMAGING_URL}/process/`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
    signal,
  });
  return handle(response);
}
