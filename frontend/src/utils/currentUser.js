// The logged-in user is saved in localStorage by the login page (features/auth/api/authApi.js)
export function getCurrentUser() {
  try {
    return JSON.parse(localStorage.getItem('user')) || null;
  } catch {
    return null;
  }
}

/** "Dr. Ahmed Aly" for doctors, the plain full name for everyone else. */
export function getDisplayName(user = getCurrentUser()) {
  if (!user) return 'Guest';
  const name = (user.full_name || user.email || 'User').trim();
  if (user.role === 'Doctor' && !/^dr\.?\s/i.test(name)) return `Dr. ${name}`;
  return name;
}

export function getInitials(user = getCurrentUser()) {
  const name = (user?.full_name || user?.email || '?').replace(/^dr\.?\s+/i, '').trim();
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase() || '')
    .join('');
}
