import React from 'react';
import { Navigate } from 'react-router-dom';

// Get user data from localStorage
const getCurrentUser = () => {
  const user = localStorage.getItem('user');
  const token = localStorage.getItem('token');
  
  if (!user || !token) {
    return null;
  }
  
  try {
    return JSON.parse(user);
  } catch {
    return null;
  }
};

export default function RoleBasedRoute({ children, allowedRoles = [] }) {
  const user = getCurrentUser();
  
  // If no user is logged in, redirect to login
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  
  // Not allowed here (e.g. a nurse opening a doctor-only page): go back to your own dashboard
  if (allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    const home = user.role === 'Patient' ? '/patient/dashboard' : '/staff/dashboard';
    return <Navigate to={home} replace />;
  }
  
  // User is authenticated and has correct role
  return children;
}
