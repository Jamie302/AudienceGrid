import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  AudienceSnapshotRecord,
  DailyPlanRecord,
  FetchedAudienceReport,
  GrowthPreferences,
  OutreachNoteRecord,
  PlatformId,
} from '../types/audience';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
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
  path: string | null,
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

let connectionTested = false;
export async function testFirestoreConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export async function signInWithGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

const VALID_PLATFORMS: PlatformId[] = [
  'instagram',
  'tiktok',
  'pinterest',
  'x',
  'youtube',
  'snapchat',
  'reddit',
  'other',
];
const VALID_TONES: GrowthPreferences['tone'][] = [
  'conversational',
  'analytical',
  'educational',
  'storytelling',
];
const VALID_MINUTES: GrowthPreferences['dailyMinutes'][] = [15, 30, 45, 60];

function sanitizePreferences(prefs: GrowthPreferences): GrowthPreferences {
  const targetDailyFollowers = Math.max(1, Math.min(200, Math.round(prefs.targetDailyFollowers || 20)));
  const niches = prefs.niches
    .map((n) => n.trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 8);
  const tone = VALID_TONES.includes(prefs.tone) ? prefs.tone : 'conversational';
  const dailyMinutes = VALID_MINUTES.includes(prefs.dailyMinutes) ? prefs.dailyMinutes : 30;
  const focusPlatform = VALID_PLATFORMS.includes(prefs.focusPlatform) ? prefs.focusPlatform : 'instagram';
  return { targetDailyFollowers, niches, tone, dailyMinutes, focusPlatform };
}

export async function loadUserPreferences(uid: string): Promise<GrowthPreferences | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    return sanitizePreferences({
      targetDailyFollowers: Number(data.targetDailyFollowers ?? 20),
      niches: Array.isArray(data.niches) ? data.niches.filter((v): v is string => typeof v === 'string') : [],
      tone: data.tone,
      dailyMinutes: Number(data.dailyMinutes ?? 30) as GrowthPreferences['dailyMinutes'],
      focusPlatform: data.focusPlatform,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserPreferences(uid: string, prefs: GrowthPreferences): Promise<void> {
  const clean = sanitizePreferences(prefs);
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        targetDailyFollowers: clean.targetDailyFollowers,
        niches: clean.niches,
        tone: clean.tone,
        dailyMinutes: clean.dailyMinutes,
        focusPlatform: clean.focusPlatform,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        targetDailyFollowers: clean.targetDailyFollowers,
        niches: clean.niches,
        tone: clean.tone,
        dailyMinutes: clean.dailyMinutes,
        focusPlatform: clean.focusPlatform,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveAudienceSnapshot(
  uid: string,
  report: FetchedAudienceReport,
): Promise<AudienceSnapshotRecord> {
  const path = `users/${uid}/snapshots`;
  const payload = {
    ownerId: uid,
    platform: report.platform,
    handle: report.handle.slice(0, 120),
    followers: Math.max(0, Math.round(report.followers)),
    following: Math.max(0, Math.round(report.following)),
    postsCount: Math.max(0, Math.round(report.postsCount)),
    engagementRate: Math.max(0, Math.min(10000, Number(report.engagementRate.toFixed(2)))),
    avgInteractions: Math.max(0, Number(report.avgInteractions.toFixed(1))),
    source: report.source,
    capturedAtIso: report.fetchedAt.slice(0, 40),
    createdAt: serverTimestamp(),
  };
  try {
    const ref = await addDoc(collection(db, 'users', uid, 'snapshots'), payload);
    return {
      id: ref.id,
      platform: payload.platform,
      handle: payload.handle,
      followers: payload.followers,
      following: payload.following,
      postsCount: payload.postsCount,
      engagementRate: payload.engagementRate,
      avgInteractions: payload.avgInteractions,
      source: payload.source,
      capturedAtIso: payload.capturedAtIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function loadAudienceSnapshots(uid: string): Promise<AudienceSnapshotRecord[]> {
  const path = `users/${uid}/snapshots`;
  try {
    const q = query(
      collection(db, 'users', uid, 'snapshots'),
      where('ownerId', '==', uid),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          platform: data.platform,
          handle: data.handle,
          followers: Number(data.followers ?? 0),
          following: Number(data.following ?? 0),
          postsCount: Number(data.postsCount ?? 0),
          engagementRate: Number(data.engagementRate ?? 0),
          avgInteractions: Number(data.avgInteractions ?? 0),
          source: data.source,
          capturedAtIso: String(data.capturedAtIso ?? ''),
        };
      })
      .sort((a, b) => b.capturedAtIso.localeCompare(a.capturedAtIso));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadDailyPlan(uid: string, dateKey: string): Promise<DailyPlanRecord | null> {
  const path = `users/${uid}/dailyPlans/${dateKey}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'dailyPlans', dateKey));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      dateKey: String(data.dateKey ?? dateKey),
      targetFollowers: Number(data.targetFollowers ?? 20),
      actualGain: Number(data.actualGain ?? 0),
      completedItemIds: Array.isArray(data.completedItemIds)
        ? data.completedItemIds.filter((v): v is string => typeof v === 'string').slice(0, 25)
        : [],
      totalCount: Number(data.totalCount ?? 6),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveDailyPlan(uid: string, plan: DailyPlanRecord): Promise<void> {
  const path = `users/${uid}/dailyPlans/${plan.dateKey}`;
  const ref = doc(db, 'users', uid, 'dailyPlans', plan.dateKey);
  const completedItemIds = plan.completedItemIds.map((v) => v.slice(0, 64)).slice(0, 25);
  const totalCount = Math.max(1, Math.min(25, Math.round(plan.totalCount)));
  const targetFollowers = Math.max(1, Math.min(200, Math.round(plan.targetFollowers)));
  const actualGain = Math.max(0, Math.min(100000, Math.round(plan.actualGain)));

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        targetFollowers,
        actualGain,
        completedItemIds,
        totalCount,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        dateKey: plan.dateKey,
        targetFollowers,
        actualGain,
        completedItemIds,
        totalCount,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadOutreachNotes(uid: string): Promise<OutreachNoteRecord[]> {
  const path = `users/${uid}/outreachQueue`;
  try {
    const q = query(
      collection(db, 'users', uid, 'outreachQueue'),
      where('ownerId', '==', uid),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          platform: data.platform,
          handle: data.handle,
          profileUrl: String(data.profileUrl ?? ''),
          reason: String(data.reason ?? ''),
          status: data.status,
          createdAtIso: String(data.createdAtIso ?? ''),
        };
      })
      .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addOutreachNote(
  uid: string,
  note: Omit<OutreachNoteRecord, 'id' | 'createdAtIso'>,
): Promise<OutreachNoteRecord> {
  const path = `users/${uid}/outreachQueue`;
  const safeUrl = /^https?:\/\//i.test(note.profileUrl) ? note.profileUrl.slice(0, 300) : '';
  const createdAtIso = new Date().toISOString();
  const payload = {
    ownerId: uid,
    platform: note.platform,
    handle: note.handle.trim().slice(0, 120),
    profileUrl: safeUrl,
    reason: note.reason.trim().slice(0, 240) || 'Follow up on recent engagement',
    status: note.status,
    createdAtIso,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    const ref = await addDoc(collection(db, 'users', uid, 'outreachQueue'), payload);
    return {
      id: ref.id,
      platform: payload.platform,
      handle: payload.handle,
      profileUrl: payload.profileUrl,
      reason: payload.reason,
      status: payload.status,
      createdAtIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateOutreachStatus(
  uid: string,
  noteId: string,
  status: OutreachNoteRecord['status'],
): Promise<void> {
  const path = `users/${uid}/outreachQueue/${noteId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'outreachQueue', noteId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteOutreachNote(uid: string, noteId: string): Promise<void> {
  const path = `users/${uid}/outreachQueue/${noteId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'outreachQueue', noteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
