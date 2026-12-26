# Firestore Setup Guide — MediForecast AI

**Important:** Never connect this application to the legacy PharmaFlow Firebase project.

1. Create a **new** Firebase project in the Firebase Console and enable Cloud Firestore.
2. Deploy the hospital-scoped RBAC rules located at `firestore/firestore.rules`.
3. Download a service account key (keep it out of Git — `.gitignore` blocks it) or set `FIREBASE_PROJECT_ID` and `FIREBASE_SERVICE_ACCOUNT` in your local `.env`.
4. Set `USE_FIRESTORE=true` only after configuring the **new** project credentials.

When no Firebase credentials are configured, the backend safely runs on the isolated local synthetic demo store (`data/mediforecast_store.json`), seeded automatically from `data/mediforecast_seed.json`.
