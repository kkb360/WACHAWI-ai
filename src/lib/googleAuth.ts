import { initializeApp } from 'firebase/app';
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  User,
  createUserWithEmailAndPassword,
  getAuth,
  linkWithCredential,
  onAuthStateChanged,
  reauthenticateWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updatePassword,
  updateProfile,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

export const SCOPES = ['https://www.googleapis.com/auth/calendar.events'];
export const BOOTSTRAP_ADMIN_EMAIL = 'thek3rsa@gmail.com';
export const FIREBASE_AUTH_PROVIDERS_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;
export const FIREBASE_STORAGE_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/storage`;

export type AdminRole = 'admin_developer' | 'admin' | 'developer';

export interface StaffAccessProfile {
  isStaff: boolean;
  isAdmin: boolean;
  isDeveloper: boolean;
  role: AdminRole | 'audience';
  roleLabel: string;
  isBootstrapOwner: boolean;
  hasPasswordProvider: boolean;
  hasGoogleProvider: boolean;
  emailVerified: boolean;
}

export const EMPTY_STAFF_PROFILE: StaffAccessProfile = {
  isStaff: false,
  isAdmin: false,
  isDeveloper: false,
  role: 'audience',
  roleLabel: 'Audience',
  isBootstrapOwner: false,
  hasPasswordProvider: false,
  hasGoogleProvider: false,
  emailVerified: false,
};

export function formatStaffRoleLabel(role: AdminRole | 'audience'): string {
  switch (role) {
    case 'admin_developer':
      return 'Admin & Developer';
    case 'admin':
      return 'Admin';
    case 'developer':
      return 'Developer';
    default:
      return 'Audience';
  }
}

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const storage = getStorage(app);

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

// Validate Firestore connectivity once at startup
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

const provider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({
  prompt: 'select_account',
});

// Track active sign-in flow to avoid premature auth-failure reset
let isSigningIn = false;
// Strictly in-memory cache for the OAuth access token (never persisted to storage)
let cachedAccessToken: string | null = null;

export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: (user: User | null) => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.(user);
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.(null);
    }
  });
};

export const googleSignIn = async (): Promise<{
  user: User;
  accessToken: string;
}> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        'Google sign-in completed, but no Google Calendar access token was returned.'
      );
    }

    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

function formatFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in Firebase Console. Enable it under Authentication → Sign-in method → Email/Password, or sign in with Google.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Double-check your credentials or create your password.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Switch to Sign In, use Forgot Password, or sign in with Google to attach a password.';
    case 'auth/provider-already-linked':
      return 'A password is already linked to this account. Use Update Password instead.';
    case 'auth/requires-recent-login':
      return 'For security, please sign in again before updating your password.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 8 characters with letters and numbers.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    default:
      return err instanceof Error
        ? err.message
        : 'Authentication failed. Please try again.';
  }
}

export const emailSignIn = async (
  email: string,
  password: string
): Promise<User> => {
  try {
    isSigningIn = true;
    const result = await signInWithEmailAndPassword(auth, email, password);
    return result.user;
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  } finally {
    isSigningIn = false;
  }
};

export const emailSignUp = async (
  email: string,
  password: string,
  displayName?: string
): Promise<User> => {
  try {
    isSigningIn = true;
    const result = await createUserWithEmailAndPassword(auth, email, password);
    if (displayName && displayName.trim()) {
      await updateProfile(result.user, { displayName: displayName.trim() });
    }
    if (!result.user.emailVerified) {
      try {
        await sendEmailVerification(result.user);
      } catch {
        // Verification email can be resent from the Admin Console if rate-limited
      }
    }
    return result.user;
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  } finally {
    isSigningIn = false;
  }
};

export const resetEmailPassword = async (email: string): Promise<void> => {
  try {
    await sendPasswordResetEmail(auth, email);
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
};

export const resendVerificationEmail = async (): Promise<void> => {
  const current = auth.currentUser;
  if (!current) {
    throw new Error('Sign in first to resend a verification email.');
  }
  try {
    await sendEmailVerification(current);
  } catch (err) {
    throw new Error(formatFirebaseAuthError(err));
  }
};

export const reloadCurrentUser = async (): Promise<User | null> => {
  const current = auth.currentUser;
  if (!current) return null;
  await current.reload();
  await current.getIdToken(true);
  return auth.currentUser;
};

/**
 * Links an Email/Password credential to the signed-in user (e.g., Google-authenticated
 * thek3rsa@gmail.com creating their Admin & Developer password) or updates the existing password.
 */
export const createOrUpdateUserPassword = async (
  newPassword: string
): Promise<'linked' | 'updated'> => {
  const current = auth.currentUser;
  if (!current || !current.email) {
    throw new Error('You must be signed in to create or update a password.');
  }
  if (newPassword.length < 8) {
    throw new Error('Password must be at least 8 characters long.');
  }

  const hasPassword = current.providerData.some(
    (p) => p.providerId === 'password'
  );
  const hasGoogle = current.providerData.some(
    (p) => p.providerId === 'google.com'
  );

  const performOperation = async (): Promise<'linked' | 'updated'> => {
    if (hasPassword) {
      await updatePassword(current, newPassword);
      return 'updated';
    }
    const credential = EmailAuthProvider.credential(current.email!, newPassword);
    await linkWithCredential(current, credential);
    return 'linked';
  };

  try {
    const status = await performOperation();
    await current.reload();
    return status;
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';

    if (code === 'auth/requires-recent-login' && hasGoogle) {
      try {
        await reauthenticateWithPopup(current, provider);
        const status = await performOperation();
        await current.reload();
        return status;
      } catch (reauthErr) {
        throw new Error(formatFirebaseAuthError(reauthErr));
      }
    }

    throw new Error(formatFirebaseAuthError(err));
  }
};

/**
 * Generates a high-entropy password on-demand in the browser using Web Crypto API.
 * Never persisted or logged by the application.
 */
export const generateStrongPassword = (length = 16): string => {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*-_=+';
  const all = upper + lower + digits + symbols;

  const bytes = new Uint32Array(length);
  window.crypto.getRandomValues(bytes);

  const chars: string[] = [
    upper[bytes[0] % upper.length],
    lower[bytes[1] % lower.length],
    digits[bytes[2] % digits.length],
    symbols[bytes[3] % symbols.length],
  ];

  for (let i = 4; i < length; i++) {
    chars.push(all[bytes[i] % all.length]);
  }

  // Fisher-Yates shuffle using crypto randomness
  const shuffleBytes = new Uint32Array(chars.length);
  window.crypto.getRandomValues(shuffleBytes);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = shuffleBytes[i] % (i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
};

export const getStaffAccessProfile = async (
  user: User | null
): Promise<StaffAccessProfile> => {
  if (!user) return EMPTY_STAFF_PROFILE;

  const hasPasswordProvider = user.providerData.some(
    (p) => p.providerId === 'password'
  );
  const hasGoogleProvider = user.providerData.some(
    (p) => p.providerId === 'google.com'
  );
  const isBootstrapOwner =
    user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;

  if (!user.emailVerified) {
    return {
      isStaff: false,
      isAdmin: false,
      isDeveloper: false,
      role: 'audience',
      roleLabel: isBootstrapOwner
        ? 'Admin & Developer (Verification Pending)'
        : 'Audience',
      isBootstrapOwner,
      hasPasswordProvider,
      hasGoogleProvider,
      emailVerified: false,
    };
  }

  if (isBootstrapOwner) {
    return {
      isStaff: true,
      isAdmin: true,
      isDeveloper: true,
      role: 'admin_developer',
      roleLabel: 'Admin & Developer',
      isBootstrapOwner: true,
      hasPasswordProvider,
      hasGoogleProvider,
      emailVerified: true,
    };
  }

  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    if (snap.exists()) {
      const data = snap.data() as Record<string, unknown>;
      const rawRole = String(data.role ?? 'admin');
      const role: AdminRole =
        rawRole === 'admin_developer' ||
        rawRole === 'admin' ||
        rawRole === 'developer'
          ? rawRole
          : 'admin';
      return {
        isStaff: true,
        isAdmin: role === 'admin_developer' || role === 'admin',
        isDeveloper: role === 'admin_developer' || role === 'developer',
        role,
        roleLabel: formatStaffRoleLabel(role),
        isBootstrapOwner: false,
        hasPasswordProvider,
        hasGoogleProvider,
        emailVerified: true,
      };
    }
  } catch {
    // Non-staff user or offline read fallback
  }

  return {
    isStaff: false,
    isAdmin: false,
    isDeveloper: false,
    role: 'audience',
    roleLabel: 'Audience',
    isBootstrapOwner: false,
    hasPasswordProvider,
    hasGoogleProvider,
    emailVerified: true,
  };
};

export const checkIsAdminUser = async (user: User | null): Promise<boolean> => {
  const profile = await getStaffAccessProfile(user);
  return profile.isStaff;
};

export const getAccessToken = (): string | null => {
  return cachedAccessToken;
};

export const clearAccessToken = (): void => {
  cachedAccessToken = null;
};

export const logout = async (): Promise<void> => {
  cachedAccessToken = null;
  await auth.signOut();
};
