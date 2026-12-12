// Address of the Django backend. Change it in frontend/.env (VITE_API_URL=...) if the
// backend runs somewhere other than http://127.0.0.1:8000
export const API_ROOT = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
export const API_BASE_URL = `${API_ROOT}/api`;
