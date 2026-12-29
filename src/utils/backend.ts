import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAnalytics, isSupported as isAnalyticsSupported } from 'firebase/analytics';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  setDoc,
  type Firestore,
} from 'firebase/firestore';
import type {
  AppSettings,
  FsrsCard,
  MistakeRecord,
  QuizAttempt,
  StudyPlan,
  UserProfile,
  VisualVersion,
} from '../types/gat';

/** Firebase Auth (Google Sign-In + Email/Password) + Analytics + Cloud Firestore sync.
 *
 *  Default web config points to the user's QuaVer Firebase project (`quaver-4ff58`).
 *  Environment variables (`VITE_FIREBASE_*`) override these defaults if provided. */

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyDe8jgucIAugcah8AD-mQSRNmYKlhdOCsY',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'quaver-4ff58.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'quaver-4ff58',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'quaver-4ff58.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '864352962354',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:864352962354:web:d9ca6d8825cf8efafc392b',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-YFVV30QTBR',
};

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;
let analyticsInitStarted = false;

export function firebaseConfigured(): boolean {
  return Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);
}

export function backendEnabled(_settings?: AppSettings): boolean {
  return firebaseConfigured();
}

function getFirebase(): { app: FirebaseApp; auth: Auth; db: Firestore } | null {
  if (!firebaseConfigured()) return null;
  if (!appInstance) {
    appInstance = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
    authInstance = getAuth(appInstance);
    dbInstance = getFirestore(appInstance);
  }
  if (!analyticsInitStarted && typeof window !== 'undefined') {
    analyticsInitStarted = true;
    void isAnalyticsSupported()
      .then((ok) => {
        if (ok && appInstance) getAnalytics(appInstance);
      })
      .catch(() => {});
  }
  return { app: appInstance, auth: authInstance!, db: dbInstance! };
}

export interface AuthUserInfo {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

function toUserInfo(u: User | null): AuthUserInfo | null {
  if (!u) return null;
  return {
    uid: u.uid,
    email: u.email,
    displayName: u.displayName,
    photoURL: u.photoURL,
  };
}

export function subscribeAuth(cb: (user: AuthUserInfo | null) => void): () => void {
  const fb = getFirebase();
  if (!fb) {
    cb(null);
    return () => {};
  }
  return onAuthStateChanged(fb.auth, (u) => cb(toUserInfo(u)));
}

export async function signInWithGoogle(): Promise<AuthUserInfo> {
  const fb = getFirebase();
  if (!fb) {
    throw new Error('Firebase is not configured.');
  }
  const provider = new GoogleAuthProvider();
  try {
    const res = await signInWithPopup(fb.auth, provider);
    return toUserInfo(res.user)!;
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code ?? '';
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      await signInWithRedirect(fb.auth, provider);
      throw new Error('Redirecting to Google Sign-In…');
    }
    throw err;
  }
}

export async function signInWithEmail(email: string, password: string): Promise<AuthUserInfo> {
  const fb = getFirebase();
  if (!fb) {
    throw new Error('Firebase is not configured.');
  }
  const res = await signInWithEmailAndPassword(fb.auth, email.trim(), password);
  return toUserInfo(res.user)!;
}

export async function signUpWithEmail(email: string, password: string): Promise<AuthUserInfo> {
  const fb = getFirebase();
  if (!fb) {
    throw new Error('Firebase is not configured.');
  }
  const res = await createUserWithEmailAndPassword(fb.auth, email.trim(), password);
  return toUserInfo(res.user)!;
}

export async function signOutUser(): Promise<void> {
  const fb = getFirebase();
  if (!fb) return;
  await signOut(fb.auth);
}

export function currentUserUid(): string | null {
  const fb = getFirebase();
  return fb?.auth.currentUser?.uid ?? null;
}

/* ---------------- Firestore per-user sync ---------------- */

function userDocRef(uid: string) {
  const fb = getFirebase();
  if (!fb) return null;
  return doc(fb.db, 'quaver_users', uid);
}

export interface RemoteSnapshot {
  attempts: QuizAttempt[];
  mistakes: Record<string, MistakeRecord>;
  plan: StudyPlan | null;
  profile: UserProfile | null;
  fsrsCards?: Record<string, FsrsCard>;
  updatedAt?: string;
}

export async function pushAll(snapshot: RemoteSnapshot): Promise<boolean> {
  const uid = currentUserUid();
  if (!uid) return false;
  const ref = userDocRef(uid);
  if (!ref) return false;
  await setDoc(
    ref,
    {
      ...snapshot,
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );
  return true;
}

export async function pullAll(_settings?: AppSettings): Promise<RemoteSnapshot | null> {
  const uid = currentUserUid();
  if (!uid) return null;
  const ref = userDocRef(uid);
  if (!ref) return null;
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const data = snap.data() as Partial<RemoteSnapshot>;
    return {
      attempts: Array.isArray(data.attempts) ? data.attempts : [],
      mistakes: data.mistakes && typeof data.mistakes === 'object' ? data.mistakes : {},
      plan: data.plan ?? null,
      profile: data.profile ?? null,
      fsrsCards: data.fsrsCards ?? {},
      updatedAt: data.updatedAt,
    };
  } catch {
    return null;
  }
}

export function syncAttempt(_settings: AppSettings, attempt: QuizAttempt): void {
  const uid = currentUserUid();
  if (!uid) return;
  const fb = getFirebase();
  if (!fb) return;
  void setDoc(
    doc(fb.db, 'quaver_users', uid, 'attempts', attempt.id),
    { ...attempt, syncedAt: new Date().toISOString() },
    { merge: true }
  ).catch(() => {});
}

export function syncMistakes(_settings: AppSettings, mistakes: Record<string, MistakeRecord>): void {
  const uid = currentUserUid();
  if (!uid) return;
  const ref = userDocRef(uid);
  if (!ref) return;
  void setDoc(
    ref,
    { mistakes, updatedAt: new Date().toISOString() },
    { merge: true }
  ).catch(() => {});
}

export function syncPlan(_settings: AppSettings, plan: StudyPlan | null): void {
  const uid = currentUserUid();
  if (!uid || !plan) return;
  const ref = userDocRef(uid);
  if (!ref) return;
  void setDoc(
    ref,
    { plan, updatedAt: new Date().toISOString() },
    { merge: true }
  ).catch(() => {});
}

export function syncProfile(_settings: AppSettings, profile: UserProfile | null): void {
  const uid = currentUserUid();
  if (!uid || !profile) return;
  const ref = userDocRef(uid);
  if (!ref) return;
  void setDoc(
    ref,
    { profile, updatedAt: new Date().toISOString() },
    { merge: true }
  ).catch(() => {});
}

/* ---------------- Shared AI animated visuals ---------------- */

/**
 * Shared library of AI-generated animated visuals.
 * Path: quaver_visuals/{questionId}/versions/{versionId}
 * Anyone can read; any signed-in user can publish a new version.
 */
export async function fetchSharedVisuals(questionId: string): Promise<VisualVersion[]> {
  const fb = getFirebase();
  if (!fb) return [];
  try {
    const q = query(
      collection(fb.db, 'quaver_visuals', questionId, 'versions'),
      orderBy('createdAt', 'desc'),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as Partial<VisualVersion>;
        return {
          id: d.id,
          questionId,
          html: typeof data.html === 'string' ? data.html : '',
          title: typeof data.title === 'string' ? data.title : undefined,
          createdAt: typeof data.createdAt === 'string' ? data.createdAt : '',
          authorName: typeof data.authorName === 'string' ? data.authorName : undefined,
          authorUid: typeof data.authorUid === 'string' ? data.authorUid : undefined,
        };
      })
      .filter((v) => v.html.length > 0);
  } catch {
    return [];
  }
}

export function canPublishShared(): boolean {
  return Boolean(currentUserUid() && firebaseConfigured());
}

/** Publishes a visual version so every user can pick it. Returns false if not signed in. */
export async function publishSharedVisual(version: VisualVersion): Promise<boolean> {
  const uid = currentUserUid();
  const fb = getFirebase();
  if (!uid || !fb) return false;
  try {
    await setDoc(doc(fb.db, 'quaver_visuals', version.questionId, 'versions', version.id), {
      id: version.id,
      questionId: version.questionId,
      html: version.html,
      title: version.title ?? '',
      createdAt: version.createdAt,
      authorName: version.authorName ?? '',
      authorUid: uid,
    });
    return true;
  } catch {
    return false;
  }
}

/* ---------------- analytics no-op hook ---------------- */

export type AnalyticsEvent =
  | 'app_open'
  | 'quiz_start'
  | 'quiz_finish'
  | 'question_answered'
  | 'ai_hint'
  | 'ai_plan'
  | 'mistake_review'
  | 'export'
  | 'import';

export function track(
  _settings: AppSettings | undefined,
  _type: AnalyticsEvent,
  _props: Record<string, unknown> = {}
): void {
  // Firebase Analytics initializes automatically on first getFirebase() call.
}
