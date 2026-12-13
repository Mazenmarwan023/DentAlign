# DentAlign: Project Overview

## In one paragraph

**DentAlign** is a Health Information System (HIS) for a dental clinic. Clinic staff (doctors,
nurses and front-desk staff) and patients use the same website, and each person sees a portal
that matches their role. Staff manage patients, appointments and radiology images. Patients book
visits, keep their profile up to date and view their own X-rays. The system also has a
**Clinical Decision Support System (CDSS)**: an AI model trained on panoramic dental X-rays that
marks possible **caries (tooth decay)** on an image. It helps the dentist notice areas worth a
closer look.

---

## The problem it solves

A typical small dental clinic spreads its work across paper files, a separate booking calendar,
a separate X-ray program, and the dentist's eyes alone for spotting decay. DentAlign brings these
into one system:

| Without DentAlign | With DentAlign |
|---|---|
| Patients phone in to book | Patients book online and only see free time slots |
| X-rays sit on one machine, in a format a browser can't open | X-rays and DICOM scans are uploaded once and can be viewed in any browser |
| Patients never see their own images | Staff link a scan to a patient, who can then view it in their portal |
| Caries detection depends only on the dentist's eye | The AI highlights suspicious areas as a second opinion |
| Staff and patient information lives in different places | One database with role-based access |

---

## Who uses it (user roles)

| Role | What they can do |
|---|---|
| **Doctor** | Staff dashboard, appointments, patient list and details, radiology and AI caries detection, DICOM viewer, reports, profile |
| **Nurse** | Dashboard, appointments, patients, radiology filters, DICOM viewer (upload, view, link scans to patients), profile. **No** AI caries detection, deleting studies, or reports |
| **Staff** (front desk) | Same as the nurse |
| **Patient** | Patient dashboard, book appointments, profile, own radiology images, history, prescriptions, bills |

Doctor-only tools: **AI caries detection**, **deleting imaging studies**, and **Reports**.
Nurses and front-desk staff don't see them in the menu, and the server refuses those actions if
anyone tries them anyway.

Each role logs in on the same page. The system then sends each person to their own portal, and
blocks pages that belong to other roles. This is **Role-Based Access Control (RBAC)**.

---

## Features

### 1. Public website
- **Home page** introducing the clinic and its services.
- **Contact page.**
- **Sign up:** patients can register themselves. Doctors and nurses have their own sign-up forms,
  which ask for a professional license number.
- **Login** with email and password. The server returns a secure token that the website uses for
  every later request.

### 2. Staff portal (Doctor / Nurse / Staff)
- **Dashboard:** today's numbers at a glance (appointments, patients and so on) and the next
  appointments.
- **Appointments:** the clinic's list of appointments.
- **Patients:** searchable list of every patient. Opening one shows their details and related
  records.
- **Reports:** charts (bar, pie and line, using Chart.js) for appointments, appointment status and
  growth.
- **Profile:** view and edit the staff member's own details.

### 3. Medical imaging: DICOM viewer
DICOM is the standard file format for medical images (CT, X-ray, MRI). Browsers can't display it,
so DentAlign's server reads the files and sends back normal pictures.

- **Upload** a single DICOM file, a whole DICOM **series** (many files that make up one 3D scan),
  or a normal X-ray picture (PNG/JPG).
- **3D scans in three directions:** axial (top-down), coronal (front) and sagittal (side), with
  correct proportions.
- **Scroll through slices** with the mouse wheel or a slider.
- **Brightness / contrast (Level / Width):** move the sliders, or hold Shift and drag on the
  image. Presets for CT: *Soft tissue*, *Bone*, *Dental*.
- **Image filters**, computed on the server with SimpleITK: *Sharpen*, *Smooth* (Gaussian), and
  *Reduce noise* (median).
- **Zoom, pan, rotate, reset.**
- On-screen information: patient name and ID from the DICOM file, modality, slice number,
  current window.
- **Studies list:** every uploaded study stays on the server, so it is still there after a reload.
  Staff can delete studies.
- **Share with a patient:** staff link each study to a clinic patient. The patient then sees it
  in their own portal.

### 4. AI caries detection (CDSS)
- On the **Radiology** page, staff choose a dental X-ray and click **Run AI Caries Detection**.
- The AI model draws a **red overlay** on the areas it thinks are caries and gives a
  **confidence score**.
- About the model:
  - **Architecture:** a U-Net, a network built for image segmentation (labelling every pixel),
    with an **EfficientNet-B0** encoder (the part that extracts features).
  - **Input:** grayscale X-ray, resized to 384 × 768 pixels.
  - **Output:** a mask with one value per pixel. Pixels above 50% probability count as caries.
    The confidence is the average probability inside the marked area.
  - **Training:** trained on Kaggle on a panoramic dental X-ray dataset, using PyTorch and the
    `segmentation_models_pytorch` library.
- The CDSS **supports** the dentist and does not replace their diagnosis.

### 5. Patient portal
- **Dashboard:** upcoming appointments, recent treatments and quick links.
- **Book an appointment** in steps: choose the service (orthodontics, cleaning, consultation,
  root canal, X-ray), choose a doctor, then pick a day and one of the doctor's **free** time slots.
  Times that are already taken are not offered.
- **Profile:** view and update personal and contact details.
- **Radiology Images:** a view-only version of the DICOM viewer. Patients see **only their own**
  images and can zoom and adjust brightness, but cannot upload or delete.
- **History, Prescriptions, Bills & Payments:** screens for visit history, prescribed
  medication and invoices.

---

## How it is built

```
  Browser ──►  React website (frontend)  ──HTTP/JSON──►  Django REST API (backend)
                                                         │   ├── Database (SQLite / PostgreSQL)
                                                         │   ├── SimpleITK + pydicom (images)
                                                         │   └── PyTorch U-Net (AI caries)
```

| Part | Technology | Job |
|---|---|---|
| Frontend | React 19, Vite, React Router 7, CSS Modules, Chart.js | Pages, forms, viewer, charts |
| Backend | Python 3.12, Django 6, Django REST Framework | API, login tokens, rules about who may see what |
| Database | SQLite (default), PostgreSQL optional | Users, roles, patients, staff, appointments, treatments, invoices, imaging studies |
| Imaging | SimpleITK, pydicom, NumPy, Pillow | Reading DICOM, slicing, filters, turning images into PNGs |
| AI | PyTorch, segmentation_models_pytorch | Caries segmentation |

**Backend modules (Django apps):**
- `accounts`: users, roles, login/sign-up, tokens
- `staff`: patients, staff, appointments, treatments, invoices, payments, staff dashboard
- `patients`: the patient-facing API (dashboard, profile, booking)
- `medical`: medical records, diagnoses, treatments
- `imaging`: DICOM upload, storage and rendering
- `cdss`: the AI model

**Security:**
- Passwords are stored hashed, never in plain text.
- Every API request needs a login token.
- Each endpoint checks the user's role. For example, patients can't upload or delete images, and
  can never open another patient's images.

---

## Current status

**Working end to end, with the real database:** login and sign-up, both dashboards, patient
booking (real doctors and free slots), patient and staff profiles, staff patient list and patient
details, appointments, DICOM viewer, radiology filters, AI caries detection, and patient radiology
images.

**Still showing sample (built-in) data:** patient *History*, *Prescriptions* and *Bills*, and the
charts on the staff *Reports* page. The database tables for this information already exist
(treatments, invoices, payments), so the next step is to connect these screens to the API.

**Ideas for future work:**
- Connect the remaining sample-data pages.
- Admin portal: manage users and roles, services, audit logs (empty page files exist under
  `frontend/src/features/admin/`).
- Save AI results to the patient's record and let the doctor confirm or correct them.
- 3D volume rendering of CBCT scans.
- Notifications and appointment reminders.

---

*How to run it: see [RUNNING_LOCALLY.md](./RUNNING_LOCALLY.md).*
