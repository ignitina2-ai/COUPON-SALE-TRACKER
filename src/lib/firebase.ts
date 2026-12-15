import { initializeApp, getApp, getApps } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { 
  initializeFirestore, 
  getFirestore,
  memoryLocalCache,
  waitForPendingWrites,
  doc,
  getDocFromServer
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import { getAnalytics, isSupported } from 'firebase/analytics';
import firebaseConfig from '../../firebase-applet-config.json';

// Initialize Firebase App
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

// Initialize Analytics if supported in the current environment
export let analytics: any = null;
if (typeof window !== 'undefined') {
  isSupported().then((supported) => {
    if (supported) {
      analytics = getAnalytics(app);
    }
  }).catch(() => {});
}

// Initialize Firestore using memoryLocalCache and forced long-polling transport
// (avoids multi-tab IndexedDB lease deadlocks and streaming WebChannel proxy drops on initial connect)
let firestoreDb;
const dbId = (firebaseConfig as any).firestoreDatabaseId || '(default)';

try {
  firestoreDb = initializeFirestore(app, {
    localCache: memoryLocalCache(),
    experimentalForceLongPolling: true,
    experimentalLongPollingOptions: { timeoutSeconds: 25 },
    ignoreUndefinedProperties: true,
  }, dbId);
} catch (error) {
  firestoreDb = getFirestore(app, dbId);
}

export const db = firestoreDb;

if (typeof window !== 'undefined') {
  (async function testConnection() {
    try {
      await getDocFromServer(doc(db, 'test', 'connection'));
    } catch (error) {
      if (error instanceof Error && error.message.includes('the client is offline')) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        try {
          await getDocFromServer(doc(db, 'test', 'connection'));
        } catch (retryError) {
          if (
            retryError instanceof Error &&
            retryError.message.includes('the client is offline') &&
            navigator.onLine !== false
          ) {
            console.error('Please check your Firebase configuration.');
          }
        }
      }
    }
  })();
}

export async function commitFirestoreWrite(write: Promise<unknown>, path: string): Promise<void> {
  try {
    await write;
    // Non-blocking sync wait: wait at most 500ms for server ack, then let background sync proceed
    // This prevents the UI from freezing or requiring an app refresh
    await Promise.race([
      waitForPendingWrites(db),
      new Promise((resolve) => setTimeout(resolve, 500))
    ]);
  } catch (error) {
    console.error(`Firestore write failed for ${path}:`, error);
    throw error;
  }
}

// Initialize Authentication and Storage
export const auth = getAuth(app);
export const storage = getStorage(app);

export const WORKSPACE_OAUTH_SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/contacts.readonly',
];

// 1. Primary unified Google provider: requests Drive, Sheets & Contacts permissions in a single login.
export const driveGoogleProvider = new GoogleAuthProvider();
WORKSPACE_OAUTH_SCOPES.forEach((scope) => driveGoogleProvider.addScope(scope));

export const authGoogleProvider = driveGoogleProvider;
export const googleProvider = driveGoogleProvider; // Backward compatibility alias
export const contactsGoogleProvider = driveGoogleProvider;

// 2. Fallback basic Google provider (no Workspace scopes) for unverified test-user fallback if needed.
export const basicAuthGoogleProvider = new GoogleAuthProvider();

// In-memory access token caching (never stored in localStorage or sessionStorage)
let cachedAccessToken: string | null = null;
let cachedContactsToken: string | null = null;

export const setCachedAccessToken = (token: string | null) => {
  cachedAccessToken = token;
};

export const getCachedAccessToken = (): string | null => {
  return cachedAccessToken;
};

export const setCachedContactsToken = (token: string | null) => {
  cachedContactsToken = token;
};

export const getCachedContactsToken = (): string | null => {
  return cachedContactsToken;
};

/**
 * Stores a freshly obtained personal Google OAuth token (from unified sign-in)
 * for both Drive/Sheets and Google Contacts in memory.
 */
export const setCachedSessionOAuthToken = (token: string | null) => {
  cachedAccessToken = token;
  cachedContactsToken = token;
};

if (typeof window !== 'undefined') {
  auth.onAuthStateChanged((firebaseUser) => {
    if (!firebaseUser) {
      cachedAccessToken = null;
      cachedContactsToken = null;
    }
  });
}


// Standard handleFirestoreError implementation conforming to the security rules checklist
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

