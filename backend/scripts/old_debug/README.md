# Old debug / test scripts

One-off scripts the team used while building the backend (checking logins, fixing a patient row,
testing the dashboard, ...). The app does **not** need them, so they were moved here to keep the
`backend/` folder clean.

They expect to be run from the `backend/` folder. To run one anyway:

```bash
cd backend
PYTHONPATH=. python scripts/old_debug/test_models.py
```
