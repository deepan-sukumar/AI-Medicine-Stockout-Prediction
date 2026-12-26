/**
 * Safe Firebase Admin Initialization for MediForecast AI
 *
 * CRITICAL DATABASE PROTECTION:
 * - Contains ZERO hardcoded credentials or project IDs from the legacy PharmaFlow database.
 * - Explicitly blocks connecting to legacy project ID 'pharm-b519f'.
 * - When no new Firebase credentials are configured, the backend safely runs in
 *   isolated Local Synthetic Demo Store mode (data/mediforecast_store.json).
 */

const admin = require('firebase-admin');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const BLOCKED_LEGACY_PROJECTS = new Set(['pharm-b519f']);

let db = null;
let isConnected = false;
let activeProjectId = null;
let initErrorMessage = null;
let activeCredentialSource = null;

function sanitizePrivateKey(key) {
  if (!key) return '';
  let cleaned = String(key).trim();
  if ((cleaned.startsWith('"') && cleaned.endsWith('"')) || (cleaned.startsWith("'") && cleaned.endsWith("'"))) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');
}

function parseServiceAccountJson(raw) {
  if (!raw) return null;
  const str = String(raw).trim().replace(/^\uFEFF/, '');
  try {
    const parsed = JSON.parse(str);
    if (parsed && parsed.client_email && parsed.private_key && parsed.project_id) {
      return {
        projectId: String(parsed.project_id).trim(),
        clientEmail: String(parsed.client_email).trim(),
        privateKey: sanitizePrivateKey(parsed.private_key),
      };
    }
  } catch {
    try {
      const decoded = Buffer.from(str.replace(/\s+/g, ''), 'base64').toString('utf8');
      const parsed = JSON.parse(decoded);
      if (parsed && parsed.client_email && parsed.private_key && parsed.project_id) {
        return {
          projectId: String(parsed.project_id).trim(),
          clientEmail: String(parsed.client_email).trim(),
          privateKey: sanitizePrivateKey(parsed.private_key),
        };
      }
    } catch {
      return null;
    }
  }
  return null;
}

function initFirebase() {
  if (isConnected && db !== null) return true;

  try {
    if (admin.apps.length > 0) {
      const existingProj = admin.app().options.projectId || '';
      if (BLOCKED_LEGACY_PROJECTS.has(existingProj)) {
        initErrorMessage = `Refused connection to legacy PharmaFlow database (${existingProj}). Configure a new Firebase project.`;
        return false;
      }
      db = admin.firestore();
      isConnected = true;
      activeProjectId = existingProj;
      return true;
    }

    // 1. Optional local service account file (gitignored, only for a NEW project)
    const keyCandidates = [
      path.join(__dirname, 'serviceAccountKey.json'),
      path.join(__dirname, '..', 'serviceAccountKey.json'),
    ];
    if (process.env.GOOGLE_APPLICATION_CREDENTIALS && !process.env.GOOGLE_APPLICATION_CREDENTIALS.startsWith('{')) {
      keyCandidates.unshift(path.resolve(process.cwd(), process.env.GOOGLE_APPLICATION_CREDENTIALS));
    }
    for (const candidate of keyCandidates) {
      if (fs.existsSync(candidate)) {
        const creds = parseServiceAccountJson(fs.readFileSync(candidate, 'utf8'));
        if (creds) {
          if (BLOCKED_LEGACY_PROJECTS.has(creds.projectId)) {
            initErrorMessage = `Safety block: refused to connect to legacy PharmaFlow project (${creds.projectId}).`;
            console.warn(`⚠️ ${initErrorMessage}`);
            return false;
          }
          admin.initializeApp({ credential: admin.credential.cert(creds) });
          db = admin.firestore();
          isConnected = true;
          activeProjectId = creds.projectId;
          activeCredentialSource = `file:${path.basename(candidate)}`;
          initErrorMessage = null;
          console.log(`✅ Firebase Admin SDK initialized for new project: ${creds.projectId}`);
          return true;
        }
      }
    }

    // 2. Environment JSON variable
    const envJson = process.env.FIREBASE_SERVICE_ACCOUNT || process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    if (envJson) {
      const creds = parseServiceAccountJson(envJson);
      if (creds) {
        if (BLOCKED_LEGACY_PROJECTS.has(creds.projectId)) {
          initErrorMessage = `Safety block: refused to connect to legacy PharmaFlow project (${creds.projectId}).`;
          console.warn(`⚠️ ${initErrorMessage}`);
          return false;
        }
        admin.initializeApp({ credential: admin.credential.cert(creds) });
        db = admin.firestore();
        isConnected = true;
        activeProjectId = creds.projectId;
        activeCredentialSource = 'FIREBASE_SERVICE_ACCOUNT';
        initErrorMessage = null;
        return true;
      }
    }

    // 3. Individual env vars
    const projectId = (process.env.FIREBASE_PROJECT_ID || '').trim();
    const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL || '').trim();
    const privateKey = sanitizePrivateKey(process.env.FIREBASE_PRIVATE_KEY || '');
    if (projectId && clientEmail && privateKey) {
      if (BLOCKED_LEGACY_PROJECTS.has(projectId)) {
        initErrorMessage = `Safety block: refused to connect to legacy PharmaFlow project (${projectId}).`;
        console.warn(`⚠️ ${initErrorMessage}`);
        return false;
      }
      admin.initializeApp({
        credential: admin.credential.cert({ projectId, clientEmail, privateKey }),
      });
      db = admin.firestore();
      isConnected = true;
      activeProjectId = projectId;
      activeCredentialSource = 'INDIVIDUAL_VARIABLES';
      initErrorMessage = null;
      return true;
    }

    initErrorMessage = 'No new Firebase project configured. Running in isolated Local Synthetic Demo Store mode.';
    return false;
  } catch (err) {
    initErrorMessage = err.message;
    return false;
  }
}

initFirebase();

function getFirebaseStatus() {
  return {
    connected: isConnected && db !== null,
    mode: isConnected && db !== null ? 'firestore' : 'local-synthetic-store',
    projectId: activeProjectId || null,
    credentialSource: activeCredentialSource,
    note: isConnected ? `Connected to Firestore project ${activeProjectId}` : initErrorMessage,
  };
}

module.exports = {
  admin,
  get db() {
    return db;
  },
  isConnected: () => isConnected && db !== null,
  getFirebaseStatus,
};
