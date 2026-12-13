# Running DentAlign on your Mac (step by step)

This guide assumes no database or backend experience. You will use **two Terminal windows**:
one for the **backend** (the Python/Django server that stores data and processes images)
and one for the **frontend** (the React website you look at in the browser).

```
Browser (http://localhost:5173)  ──►  Frontend (React + Vite)
                                         │  sends requests to
                                         ▼
                                 Backend (Django, http://127.0.0.1:8000)
                                         │  reads / writes
                                         ▼
                      Database (SQLite file: backend/db.sqlite3)
                      Uploaded images (folder: backend/media/)
```

---

## 1. What you need installed (one time)

| Tool | Check with | You have |
|---|---|---|
| Python 3.12 | `python3 --version` | 3.12.7 ✅ |
| Node.js 20+ | `node -v` | 20.17.0 ✅ |

**You do NOT need to install a database server.** The project uses **SQLite**, which is just a
single file (`backend/db.sqlite3`). Django reads and writes it directly; there is nothing to start
or log in to.

---

## 2. About the database (read once)

- **What is it?** All accounts, patients, appointments and the list of uploaded scans live in
  `backend/db.sqlite3`. The scan files themselves are saved in `backend/media/dicom_files/`.
- **Where are the connection settings?** In `backend/backend/settings.py`, section `DATABASES`.
  By default it uses `backend/db.sqlite3`. If you ever want a different database (for example
  PostgreSQL), you do not edit that file: you create `backend/.env` (copy `backend/.env.example`)
  and put a `DATABASE_URL=...` line in it.
- **"Migrations"** = Django's instructions for creating/updating the tables inside the database.
  `python manage.py migrate` applies any that are missing. It is safe to run any time.
- **"Seeding"** = filling the empty database with demo accounts. `python seed_demo_accounts.py`
  creates the three demo logins listed at the end of this guide (safe to run again; it just resets
  their passwords).
- **Start over with an empty database:** stop the backend, delete (or rename) `backend/db.sqlite3`,
  then run the migrate + seed commands from step 3 again.
- **Look inside the database:** the easiest way is a free app like
  [DB Browser for SQLite](https://sqlitebrowser.org/); open `backend/db.sqlite3` with it.

A copy of the database from before the December 2026 fixes is in `backend/backups/db.sqlite3.backup-before-fixes`.

---

## 3. Start the backend (Terminal window 1)

Copy these lines one at a time. Replace `path/to/DentAlign` with where the project is on your
computer (tip: type `cd ` and drag the DentAlign folder from Finder into Terminal). Keep the quotes:
they are needed if the path contains spaces or an apostrophe.

```bash
cd "path/to/DentAlign"
```

Turn on the project's Python environment (`.venv` = a private folder with all Python packages
already installed). Your prompt will start with `(.venv)`:

```bash
source .venv/bin/activate
```

Only the first time, or after pulling new code — make sure all packages are installed:

```bash
python -m pip install -r backend/requirements.txt
```

Go into the backend folder and create/update the database tables:

```bash
cd backend
```

```bash
python manage.py migrate
```

Only the first time (or after deleting the database) — create the demo accounts:

```bash
python seed_demo_accounts.py
```

Start the server:

```bash
python manage.py runserver
```

You should see `Starting development server at http://127.0.0.1:8000/`.
Leave this window open; the backend runs as long as it is open. **Ctrl + C** stops it.
Quick check: open http://127.0.0.1:8000/api/health/ — it should say `"status": "healthy"`.

---

## 4. Start the frontend (Terminal window 2)

Open a second Terminal window (⌘ + N), then:

```bash
cd "path/to/DentAlign/frontend"
```

Only the first time — download the JavaScript packages (into `frontend/node_modules`):

```bash
npm install
```

Start the website:

```bash
npm run dev
```

Open **http://localhost:5173** in your browser and log in.
(If the backend runs on another address, create `frontend/.env` with
`VITE_API_URL=http://that-address:8000` and restart `npm run dev`.)

---

## 5. Using the DICOM viewer

1. Log in as the doctor (or nurse).
2. Open the menu (☰, top left) → **DICOM Viewer** (or go to http://localhost:5173/dicom).
3. Click **Upload DICOM / Image** and choose:
   - one `.dcm` file (single image or multi-frame), **or**
   - all the `.dcm` files of one series at once (select them all with ⌘ + A in the file picker) —
     they are combined into one 3D study, **or**
   - a normal X-ray picture (`.png` / `.jpg`).
4. The study appears on the left and opens automatically. Uploaded studies are kept on the server,
   so they are still there after a page reload.
5. Controls:
   - **Mouse wheel** or the slider under the image: move through slices
   - **Axial / Coronal / Sagittal**: change viewing direction (only for 3D studies)
   - **Level / Width** sliders, or **Shift + drag** on the image: brightness / contrast
   - **Window preset** (CT only): Soft tissue / Bone / Dental
   - **Filter**: Sharpen, Smooth, Reduce noise (done on the server with SimpleITK)
   - **Drag**: move the image · **Ctrl + wheel** or 🔍 buttons: zoom · 🔄: rotate · **Reset**
   - 🗑 next to a study deletes it from the server

**Sharing images with a patient:** each study has a patient dropdown under its name. You can also
choose the **Patient** next to the upload button *before* uploading. Once a study is linked,
that patient sees it under **Radiology Images** in their own account
(http://localhost:5173/patient/radiology). Patients can only view their own images; they cannot
upload, delete or see anyone else's.

The **Radiology** page (menu → Radiology) also works with these uploads: choose an X-ray or `.dcm`,
then use the filter buttons and **Run AI Caries Detection**.

---

## 6. The AI caries model (CDSS)

The trained model is included in the project at:

```
DentAlign/backend/cdss/models/UNetEfficientnetB0-best.pth
```

so AI detection works as soon as the backend runs; there's nothing extra to download.
It was trained on Kaggle (U-Net with an EfficientNet-B0 encoder, grayscale input, 384 × 768).
To try a newly trained version, replace that file (keep the same name), or put the new file's
full path into `backend/.env`:

```
CDSS_MODEL_PATH=/full/path/to/UNetEfficientnetB0-best.pth
```

and restart the backend. Without the file, everything else works; only “Run AI Caries Detection”
shows an error saying where it looked for the model.

---

## 7. Demo logins

| Role | Email | Password |
|---|---|---|
| Doctor | `doctor@dentalign.com` | `password123` |
| Nurse | `nurse@dentalign.com` | `password123` |
| Patient | `patient@dentalign.com` | `password123` |

---

## 8. Common problems

| Symptom | Cause / fix |
|---|---|
| `zsh: command not found: python` | You forgot `source .venv/bin/activate` (step 3). |
| `ModuleNotFoundError: No module named 'SimpleITK'` (or another name) | Run `python -m pip install -r backend/requirements.txt` with the venv active. |
| `no such column` / `no such table` errors | Run `python manage.py migrate` in the `backend` folder. |
| Website says “You are not logged in (or your session expired)” | Log out and log in again (happens after the database was reset). |
| Login fails / “Network error” | The backend is not running: start it (step 3) and check http://127.0.0.1:8000/api/health/. |
| `Error: That port is already in use` | A backend is already running in another window. Close it, or run `python manage.py runserver 8001` and set `VITE_API_URL=http://127.0.0.1:8001` in `frontend/.env`. |
| Upload says “Could not read … as a DICOM or image file” | The file is not a DICOM/PNG/JPG (for example a DICOMDIR index or a zip). Unzip and select the `.dcm` files themselves. |
