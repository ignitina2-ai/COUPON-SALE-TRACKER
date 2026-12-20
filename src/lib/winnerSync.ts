import { db, auth, OperationType, handleFirestoreError } from './firebase';
import { doc, getDoc, setDoc, onSnapshot, waitForPendingWrites } from 'firebase/firestore';
import { PrizeWinnerEntry, PrizeWinnerMap } from '@/data/prizesData';
import { Transaction } from '@/types';
import { parseNumberSpecs } from './duplicateCheck';
import { calculateCouponRangeFromBookString } from './utils';

export const FIRESTORE_WINNERS_DOC = 'winners';
export const WINNER_LIST_ADMIN_EMAIL = 'ignitina2@gmail.com';
export const LOCAL_STORAGE_WINNERS_KEY = 'stCasimirLuckyDraw2026_winners';
export const LOCAL_STORAGE_DIRTY_WINNERS_KEY = 'stCasimirLuckyDraw2026_dirtyWinners';

export function isWinnerListAdmin(email?: string | null): boolean {
  return (email || '').trim().toLowerCase() === WINNER_LIST_ADMIN_EMAIL;
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        clean[k] = stripUndefined(v);
      }
    }
    return clean as T;
  }
  return value;
}

export function readLocalWinnersMap(): PrizeWinnerMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_WINNERS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function writeLocalWinnersMap(winners: PrizeWinnerMap): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_STORAGE_WINNERS_KEY, JSON.stringify(winners));
  } catch {
    // Ignore storage quota errors
  }
}

export function readDirtyWinnersMap(): PrizeWinnerMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_DIRTY_WINNERS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function setDirtyWinnerEntry(prizeNo: string, entry: PrizeWinnerEntry): void {
  if (typeof window === 'undefined') return;
  try {
    const current = readDirtyWinnersMap();
    current[prizeNo] = entry;
    localStorage.setItem(LOCAL_STORAGE_DIRTY_WINNERS_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage errors
  }
}

export function clearDirtyWinnerEntry(
  prizeNo: string,
  expectedCoupon?: string,
  expectedUpdatedAt?: string
): void {
  if (typeof window === 'undefined') return;
  try {
    const current = readDirtyWinnersMap();
    const existing = current[prizeNo];
    if (!existing) return;
    if (expectedUpdatedAt !== undefined && existing.updatedAt !== expectedUpdatedAt) {
      return;
    }
    if (expectedCoupon !== undefined && existing.couponNumber !== expectedCoupon) {
      return;
    }
    delete current[prizeNo];
    localStorage.setItem(LOCAL_STORAGE_DIRTY_WINNERS_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage errors
  }
}

export async function savePrizeWinnerEntryToFirestore(
  prizeNo: string,
  entry: PrizeWinnerEntry,
  userEmail?: string,
  allowWrite?: boolean
): Promise<{ success: boolean; pending?: boolean; error?: string }> {
  const path = `prizeCollection/${FIRESTORE_WINNERS_DOC}`;
  try {
    if (!auth.currentUser) {
      return { success: false, error: 'Google sign-in required for Firebase Cloud sync.' };
    }
    if (!isWinnerListAdmin(auth.currentUser.email) && allowWrite !== true) {
      return { success: false, error: `Winner List editing requires permission from ${WINNER_LIST_ADMIN_EMAIL} in Settings.` };
    }
    const docRef = doc(db, 'prizeCollection', FIRESTORE_WINNERS_DOC);
    const email = auth.currentUser.email || userEmail || WINNER_LIST_ADMIN_EMAIL;
    let writeError: any = null;
    let acked = false;

    const cleanEntry: PrizeWinnerEntry = stripUndefined({
      couponNumber: (entry.couponNumber || '').trim(),
      updatedAt: entry.updatedAt || new Date().toISOString(),
      updatedBy: email,
      collected: Boolean(entry.collected),
      collectorName: (entry.collectorName || '').trim(),
      collectorPhone: (entry.collectorPhone || '').trim(),
      collectedAt: entry.collected ? (entry.collectedAt || new Date().toISOString()) : '',
    });

    const writePromise = setDoc(
      docRef,
      {
        winners: {
          [prizeNo]: cleanEntry,
        },
        lastUpdated: new Date().toISOString(),
        updatedBy: email,
      },
      { merge: true }
    )
      .then(() => waitForPendingWrites(db))
      .then(() => {
        acked = true;
      })
      .catch((err) => {
        writeError = err;
        try {
          handleFirestoreError(err, OperationType.WRITE, path);
        } catch {
          // Structured error logged to console by handleFirestoreError
        }
      });

    await Promise.race([writePromise, new Promise((resolve) => setTimeout(resolve, 4000))]);

    if (writeError) {
      return { success: false, error: writeError?.message || 'Firestore write failed' };
    }
    return { success: true, pending: !acked };
  } catch (err: any) {
    console.error('Firestore winner sync error:', err);
    return { success: false, error: err?.message || 'Firestore write failed' };
  }
}

export async function saveSinglePrizeWinnerToFirestore(
  prizeNo: string,
  couponNumber: string,
  userEmail?: string
): Promise<{ success: boolean; pending?: boolean; error?: string }> {
  return savePrizeWinnerEntryToFirestore(
    prizeNo,
    {
      couponNumber: couponNumber.trim(),
      updatedAt: new Date().toISOString(),
      updatedBy: userEmail,
    },
    userEmail
  );
}

export async function fetchPrizeWinnersFromFirestore(): Promise<{
  exists: boolean;
  winners: PrizeWinnerMap;
}> {
  const path = `prizeCollection/${FIRESTORE_WINNERS_DOC}`;
  try {
    const docRef = doc(db, 'prizeCollection', FIRESTORE_WINNERS_DOC);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const data = snap.data();
      return {
        exists: true,
        winners: (data?.winners && typeof data.winners === 'object' ? data.winners : {}) as PrizeWinnerMap,
      };
    }
  } catch (err) {
    console.warn(`Error fetching winners from ${path}:`, err);
  }
  return { exists: false, winners: {} };
}

export function subscribeToPrizeWinners(
  onUpdate: (winners: PrizeWinnerMap, meta?: { lastUpdated?: string; updatedBy?: string; hasPendingWrites?: boolean }) => void,
  onError?: (err: any) => void
): () => void {
  const path = `prizeCollection/${FIRESTORE_WINNERS_DOC}`;
  try {
    const docRef = doc(db, 'prizeCollection', FIRESTORE_WINNERS_DOC);
    return onSnapshot(
      docRef,
      (snap) => {
        const cloudWinners: PrizeWinnerMap =
          snap.exists() && snap.data()?.winners && typeof snap.data()?.winners === 'object'
            ? (snap.data()!.winners as PrizeWinnerMap)
            : {};

        const dirty = readDirtyWinnersMap();
        const merged: PrizeWinnerMap = { ...cloudWinners };
        Object.keys(dirty).forEach((prizeNo) => {
          if (dirty[prizeNo]) {
            merged[prizeNo] = dirty[prizeNo];
          }
        });

        writeLocalWinnersMap(merged);
        onUpdate(merged, {
          lastUpdated: snap.data()?.lastUpdated,
          updatedBy: snap.data()?.updatedBy,
          hasPendingWrites: snap.metadata.hasPendingWrites,
        });
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.GET, path);
        } catch {
          // Logged cleanly
        }
        if (onError) onError(err);
      }
    );
  } catch (err) {
    console.error('Failed subscribing to winner list:', err);
    if (onError) onError(err);
    return () => {};
  }
}

/**
 * Looks up whether a winning coupon number matches any sold coupon transaction.
 */
export function findCouponBuyerMatch(
  rawCouponInput: string,
  transactions: Transaction[]
): Transaction | null {
  const trimmed = (rawCouponInput || '').trim();
  if (!trimmed || !Array.isArray(transactions) || transactions.length === 0) return null;

  const inputSpecs = parseNumberSpecs(trimmed);
  const inputNum = inputSpecs.ranges.length === 1 && inputSpecs.ranges[0].start === inputSpecs.ranges[0].end
    ? inputSpecs.ranges[0].start
    : null;
  const inputToken = trimmed.toLowerCase().replace(/\s+/g, '');

  for (const tx of transactions) {
    const rawCouponSpec = (tx.couponNumber || '').trim() || calculateCouponRangeFromBookString(tx.bookNumber || '');
    if (!rawCouponSpec) continue;

    if (inputNum !== null) {
      const txSpecs = parseNumberSpecs(rawCouponSpec);
      if (txSpecs.ranges.some((r) => inputNum >= r.start && inputNum <= r.end)) {
        return tx;
      }
    }

    const txSpecs = parseNumberSpecs(rawCouponSpec);
    if (txSpecs.tokens.some((tok) => tok === inputToken)) {
      return tx;
    }
  }

  return null;
}
