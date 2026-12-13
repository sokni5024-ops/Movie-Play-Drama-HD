import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const OWNER_ADMIN_EMAIL = 'sokni5024@gmail.com';

// Google Drive scopes matching configured OAuth integration
export const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
];

// In-memory Drive access token (never persisted to localStorage/sessionStorage)
let cachedDriveAccessToken: string | null = null;
let driveTokenExpiresAtMs = 0;

export function clearCachedDriveToken(): void {
  cachedDriveAccessToken = null;
  driveTokenExpiresAtMs = 0;
}

export function getCachedDriveToken(): string | null {
  if (!cachedDriveAccessToken) return null;
  if (driveTokenExpiresAtMs > 0 && Date.now() > driveTokenExpiresAtMs) {
    cachedDriveAccessToken = null;
    driveTokenExpiresAtMs = 0;
    return null;
  }
  return cachedDriveAccessToken;
}

async function verifyHasDriveScope(accessToken: string): Promise<boolean> {
  try {
    const res = await fetch(
      `https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${encodeURIComponent(accessToken)}`
    );
    if (!res.ok) return true;
    const data = (await res.json()) as { scope?: string };
    if (!data.scope) return true;
    const scopes = data.scope.split(/\s+/);
    return scopes.some(
      (s) =>
        s === 'https://www.googleapis.com/auth/drive' ||
        s === 'https://www.googleapis.com/auth/drive.readonly' ||
        s === 'https://www.googleapis.com/auth/drive.file'
    );
  } catch {
    return true;
  }
}

export async function signInWithGoogle(requestDriveConsent = false): Promise<{
  user: User;
  driveAccessToken: string | null;
}> {
  const provider = new GoogleAuthProvider();
  if (requestDriveConsent) {
    // Request Google Drive scopes when uploading or picking Drive files
    for (const scope of DRIVE_SCOPES) {
      provider.addScope(scope);
    }
    provider.setCustomParameters({
      prompt: 'consent select_account',
      include_granted_scopes: 'true',
    });
  } else {
    // Standard viewers only use basic profile/email sign-in (never cache this as a Drive token)
    provider.setCustomParameters({ prompt: 'select_account' });
  }

  const prevUid = auth.currentUser?.uid || null;
  const result = await signInWithPopup(auth, provider);
  if (prevUid && prevUid !== result.user.uid) {
    clearCachedDriveToken();
  }

  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (requestDriveConsent && credential?.accessToken) {
    const hasDriveScope = await verifyHasDriveScope(credential.accessToken);
    if (!hasDriveScope) {
      clearCachedDriveToken();
      throw new Error(
        'គណនី Google មិនទាន់បានអនុញ្ញាតសិទ្ធិ Google Drive ទេ។ សូមធីក (Tick) ប្រអប់អនុញ្ញាត Google Drive នៅលើផ្ទាំង Google ជាមុនសិន។'
      );
    }
    cachedDriveAccessToken = credential.accessToken;
    driveTokenExpiresAtMs = Date.now() + 50 * 60 * 1000;
  }

  return {
    user: result.user,
    driveAccessToken: requestDriveConsent ? cachedDriveAccessToken : null,
  };
}

export async function signOutGoogle(): Promise<void> {
  clearCachedDriveToken();
  await auth.signOut();
}

export function subscribeAuth(callback: (user: User | null) => void) {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      clearCachedDriveToken();
    }
    callback(user);
  });
}

// Startup Firestore connection validation
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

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
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
