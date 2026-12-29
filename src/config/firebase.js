import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';

const APP_NAME = 'mokanco-push';

/** @type {{ sendEachForMulticast: (message: object) => Promise<object> } | null} */
let messagingClient = null;

/**
 * Reads the service account from the environment. Two forms are supported:
 *  - FIREBASE_SERVICE_ACCOUNT: the whole service account JSON, raw or base64 encoded
 *  - FIREBASE_PROJECT_ID + FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY
 * @returns {{ projectId: string; clientEmail: string; privateKey: string } | null} null when nothing is set
 */
export function readServiceAccount(env = process.env) {
  const raw = (env.FIREBASE_SERVICE_ACCOUNT || '').trim();
  let projectId;
  let clientEmail;
  let privateKey;

  if (raw) {
    let parsed;
    try {
      parsed = JSON.parse(raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8'));
    } catch {
      // Never include the parser error: it can quote part of the credential.
      throw new Error('FIREBASE_SERVICE_ACCOUNT is not valid JSON or base64 encoded JSON');
    }
    projectId = parsed.project_id;
    clientEmail = parsed.client_email;
    privateKey = parsed.private_key;
  } else {
    projectId = env.FIREBASE_PROJECT_ID;
    clientEmail = env.FIREBASE_CLIENT_EMAIL;
    privateKey = env.FIREBASE_PRIVATE_KEY;
    if (!projectId && !clientEmail && !privateKey) return null;
  }

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error('Firebase credentials are incomplete (project id, client email and private key are required)');
  }
  return { projectId, clientEmail, privateKey: String(privateKey).replace(/\\n/g, '\n') };
}

/** Called once at startup. A missing or broken configuration disables push but never stops the API. */
export function initFirebase() {
  try {
    const serviceAccount = readServiceAccount();
    if (!serviceAccount) {
      // eslint-disable-next-line no-console
      console.warn('[firebase] not configured: push notifications are disabled');
      return false;
    }
    const app =
      getApps().find((a) => a.name === APP_NAME) ??
      initializeApp({ credential: cert(serviceAccount), projectId: serviceAccount.projectId }, APP_NAME);
    messagingClient = getMessaging(app);
    // eslint-disable-next-line no-console
    console.log(`[firebase] push notifications enabled for project ${serviceAccount.projectId}`);
    return true;
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error('[firebase] initialization failed: push notifications are disabled.', e?.message ?? e);
    return false;
  }
}

export function getMessagingClient() {
  return messagingClient;
}

/** Test seam: replaces the FCM client. */
export function setMessagingClient(client) {
  messagingClient = client;
}
