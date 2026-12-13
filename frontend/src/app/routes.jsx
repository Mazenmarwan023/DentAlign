import React from 'react';
import PublicLayout from '../components/common/PublicLayout';

import Login from '../features/auth/pages/Login';
import Signup from '../features/auth/pages/Signup';
import DoctorSignup from '../features/auth/pages/DoctorSignup';
import NurseSignup from '../features/auth/pages/NurseSignup';
import Home from '../features/home/pages/Home';
import Contact from "../features/contact/pages/Contact";
import StaffLayout from "../components/common/StaffLayout";
import StaffDashboard from "../features/staff/pages/StaffDashboard";
import StaffAppointments from "../features/staff/pages/StaffAppointments";
import StaffPatients from "../features/staff/pages/StaffPatients";
import PatientDetails from "../features/staff/pages/PatientDetails";
import StaffReports from "../features/staff/pages/StaffReports";
import Radiology from "../features/staff/pages/Radiology";
import StaffProfile from "../features/staff/pages/StaffProfile";
import CDSS from "../features/cdss/pages/CDSS";
import DicomViewer from '../features/imaging/pages/DicomViewer';

import PatientLayout from "../features/patient/components/PatientLayout";
import PatientDashboard from "../features/patient/pages/PatientDashboard";
import PatientProfile from '../features/patient/pages/PatientProfile';
import Booking from '../features/patient/pages/Booking';

import PatientPrescriptions from '../features/patient/pages/PatientPrescription';
import PatientHistory from '../features/patient/pages/History';
import Bills from '../features/patient/pages/Bills';
import RoleBasedRoute from '../components/common/RoleBasedRoute';

const routes = [
  {
    path: '/',
    element: <PublicLayout><Home /></PublicLayout>,
  },
  {
    path: '/login',
    element: <PublicLayout><Login /></PublicLayout>,
  },
  {
    path: '/signup',
    element: <PublicLayout><Signup /></PublicLayout>,
  },
  {
    path: '/signup/doctor',
    element: <PublicLayout><DoctorSignup /></PublicLayout>,
  },
  {
    path: '/signup/nurse',
    element: <PublicLayout><NurseSignup /></PublicLayout>,
  },
  {
    path: "/contact",
    element: <PublicLayout><Contact /></PublicLayout>,
  },

  // --- STAFF ROUTES ---
  {
    path: "/staff",
    element: (
      <RoleBasedRoute allowedRoles={['Doctor', 'Nurse', 'Staff']}>
        <StaffLayout><StaffDashboard /></StaffLayout>
      </RoleBasedRoute>
    ),
  },
  {
    path: "/staff/dashboard",
    element: (
      <RoleBasedRoute allowedRoles={['Doctor', 'Nurse', 'Staff']}>
        <StaffLayout><StaffDashboard /></StaffLayout>
      </RoleBasedRoute>
    ),
  },
  {
    path: "/staff/appointments",
    element: (
      <RoleBasedRoute allowedRoles={['Doctor', 'Nurse', 'Staff']}>
        <StaffLayout><StaffAppointments /></StaffLayout>
      </RoleBasedRoute>
    ),
  },
  {
    path: "/staff/patients",
    element: (
      <RoleBasedRoute allowedRoles={['Doctor', 'Nurse', 'Staff']}>
        <StaffLayout><StaffPatients /></StaffLayout>
      </RoleBasedRoute>
    ),
  },
  {
    path: "/staff/radiology",
    element: (
      <RoleBasedRoute allowedRoles={['Doctor', 'Nurse', 'Staff']}>
        <StaffLayout><Radiology /></StaffLayout>
      </RoleBasedRoute>
    ),
  },
  {
    path: "/staff/patient/:id",
    element: (
      <RoleBasedRoute allowedRoles={['Doctor', 'Nurse', 'Staff']}>
        <StaffLayout><PatientDetails /></StaffLayout>
      </RoleBasedRoute>
    ),
  },
  {
    path: "/staff/reports",
    element: (
      <RoleBasedRoute allowedRoles={['Doctor']}>
        <StaffLayout><StaffReports /></StaffLayout>
      </RoleBasedRoute>
    ),
  },
  {
    path: "/staff/profile",
    element: (
      <RoleBasedRoute allowedRoles={['Doctor', 'Nurse', 'Staff']}>
        <StaffLayout><StaffProfile /></StaffLayout>
      </RoleBasedRoute>
    ),
  },
  {
    path: '/dicom',
    element: (
      <RoleBasedRoute allowedRoles={['Doctor', 'Nurse', 'Staff']}>
        <StaffLayout><DicomViewer /></StaffLayout>
      </RoleBasedRoute>
    ),
  },

  // --- PATIENT ROUTES ---
  {
    path: "/patient/dashboard",
    element: (
      <RoleBasedRoute allowedRoles={['Patient']}>
        <PatientLayout><PatientDashboard /></PatientLayout>
      </RoleBasedRoute>
    ),
  },
  {
    path: "/patient/profile",
    element: (
      <RoleBasedRoute allowedRoles={['Patient']}>
        <PatientLayout><PatientProfile /></PatientLayout>
      </RoleBasedRoute>
    ),
  },
  {
    path: "/patient/booking",
    element: (
      <RoleBasedRoute allowedRoles={['Patient']}>
        <PatientLayout><Booking /></PatientLayout>
      </RoleBasedRoute>
    ),
  },
  {
    path: "/patient/prescriptions",
    element: (
      <RoleBasedRoute allowedRoles={['Patient']}>
        <PatientLayout><PatientPrescriptions /></PatientLayout>
      </RoleBasedRoute>
    ),
  },
  {
    path: "/patient/history",
    element: (
      <RoleBasedRoute allowedRoles={['Patient']}>
        <PatientLayout><PatientHistory /></PatientLayout>
      </RoleBasedRoute>
    ),
  },
  {
    path: "/patient/radiology",
    element: (
      <RoleBasedRoute allowedRoles={['Patient']}>
        <PatientLayout><DicomViewer readOnly /></PatientLayout>
      </RoleBasedRoute>
    ),
  },
  {
    path: "/patient/bills",
    element: (
      <RoleBasedRoute allowedRoles={['Patient']}>
        <PatientLayout><Bills /></PatientLayout>
      </RoleBasedRoute>
    ),
  },
  {
    path: "/cdss",
    element: (
      <RoleBasedRoute allowedRoles={['Doctor']}>
        <CDSS />
      </RoleBasedRoute>
    ),
  },
];

export default routes;
