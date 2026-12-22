import { db, auth, OperationType, handleFirestoreError } from './firebase';
import { doc, getDoc, setDoc, onSnapshot, waitForPendingWrites, runTransaction } from 'firebase/firestore';
import { PrizeItem, PrizeTrackingMap, ReceivedAmountEntry, INITIAL_PRIZES_DATA } from '@/data/prizesData';
import { 
  getOrCreateDriveFolder, 
  getOrCreateCouponSheet, 
  DEFAULT_WEBHOOK_URL, 
  DriveSyncConfig,
  SHEET_NAME 
} from './googleDriveSheets';

import { IncomeExpense } from '@/types';

export const PRIZE_SHEET_TAB_NAME = 'PRIZE COLLECTION';
export const FIRESTORE_PRIZE_DOC = 'state';
export const PRIZE_INCOME_CATEGORY = 'Prize Income';
export const PRIZE_TRACKING_UPDATED_EVENT = 'prize-tracking-updated';

export interface PrizeCashIncomeEntry extends IncomeExpense {
  isPrizeCash: true;
  prizeNo: string;
  prizeItem: string;
  sponsorName: string;
  originalSponsorName: string;
}

export function emitPrizeTrackingUpdated(tracking: PrizeTrackingMap): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(PRIZE_TRACKING_UPDATED_EVENT, { detail: { tracking } }));
  } catch (e) {
    console.warn('Failed dispatching prize-tracking-updated event:', e);
  }
}

export function getPrizeCashIncomeEntries(
  tracking: PrizeTrackingMap,
  prizes: PrizeItem[] = INITIAL_PRIZES_DATA,
  fallbackDate?: string,
  includeZeroAmount = false
): PrizeCashIncomeEntry[] {
  if (!tracking || typeof tracking !== 'object') return [];
  const defaultDate = fallbackDate || new Date().toISOString();
  const list: PrizeCashIncomeEntry[] = [];

  prizes.forEach((p) => {
    const track = tracking[p.prize_no];
    if (!track || track.status !== 'CASH') return;
    const amount = Number(track.amount) || 0;
    if (!includeZeroAmount && amount <= 0) return;

    const displaySponsor = (p.display_sponsor || '').trim();
    const originalSponsor = (p.origin_sponsor || '').trim();
    const sponsor = displaySponsor || originalSponsor;
    const sponsorLabel =
      originalSponsor && displaySponsor && originalSponsor !== displaySponsor
        ? `${originalSponsor} (${displaySponsor})`
        : originalSponsor || displaySponsor;
    list.push({
      id: `prize-cash:${p.prize_no}`,
      date: track.updatedAt || defaultDate,
      description: `${p.prize_no} • ${p.prize_item}${sponsorLabel ? ` (${sponsorLabel})` : ''}`,
      amount,
      type: 'INCOME',
      category: PRIZE_INCOME_CATEGORY,
      isPrizeCash: true,
      prizeNo: p.prize_no,
      prizeItem: p.prize_item,
      sponsorName: sponsor,
      originalSponsorName: originalSponsor,
    });
  });

  return list;
}

export interface PrizeSyncStats {
  total: number;
  collectedCount: number;
  sponsorCount: number;
  cashCount: number;
  trustCount: number;
  pendingCount: number;
  cashTotalAmount: number;
  trustTotalAmount: number;
  totalReceivedAmount: number;
  balanceAmount: number;
}

export function calculatePrizeStats(
  prizes: PrizeItem[],
  tracking: PrizeTrackingMap,
  receivedAmounts: ReceivedAmountEntry[]
): PrizeSyncStats {
  const total = prizes.length;
  let collectedCount = 0;
  let sponsorCount = 0;
  let cashCount = 0;
  let trustCount = 0;
  let cashTotalAmount = 0;
  let trustTotalAmount = 0;

  prizes.forEach(p => {
    const track = tracking[p.prize_no];
    if (!track) return;
    if (track.status === 'SPONSOR') {
      collectedCount++;
      sponsorCount++;
    } else if (track.status === 'CASH') {
      collectedCount++;
      cashCount++;
      cashTotalAmount += (Number(track.amount) || 0);
    } else if (track.status === 'TRUST') {
      collectedCount++;
      trustCount++;
      trustTotalAmount += (Number(track.amount) || 0);
    }
  });

  const pendingCount = total - collectedCount;
  const totalReceivedAmount = receivedAmounts.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const balanceAmount = totalReceivedAmount + cashTotalAmount - trustTotalAmount;

  return {
    total,
    collectedCount,
    sponsorCount,
    cashCount,
    trustCount,
    pendingCount,
    cashTotalAmount,
    trustTotalAmount,
    totalReceivedAmount,
    balanceAmount,
  };
}

/**
 * Persist Prize Collection to Firebase Firestore for multi-device realtime team collaboration.
 */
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

export interface PrizeStateCloudExtras {
  tickerSpeed?: number;
  lastSheetSyncTime?: string;
  sheetLink?: string;
  receivedAmounts?: ReceivedAmountEntry[];
}

export async function savePrizeStateToFirestore(
  tracking: PrizeTrackingMap,
  receivedAmounts: ReceivedAmountEntry[],
  userEmail?: string,
  extras?: PrizeStateCloudExtras
): Promise<{ success: boolean; pending?: boolean; error?: string }> {
  const path = `prizeCollection/${FIRESTORE_PRIZE_DOC}`;
  try {
    if (!auth.currentUser) {
      return { success: false, error: 'Google sign-in required for Firebase Cloud sync.' };
    }
    const docRef = doc(db, 'prizeCollection', FIRESTORE_PRIZE_DOC);
    const email = userEmail || auth.currentUser?.email || 'admin@stcasimir.com';
    let writeError: any = null;
    let acked = false;

    const payload = stripUndefined({
      tracking,
      receivedAmounts,
      ...(extras?.tickerSpeed !== undefined ? { tickerSpeed: extras.tickerSpeed } : {}),
      ...(extras?.lastSheetSyncTime !== undefined ? { lastSheetSyncTime: extras.lastSheetSyncTime } : {}),
      ...(extras?.sheetLink !== undefined ? { sheetLink: extras.sheetLink } : {}),
      lastUpdated: new Date().toISOString(),
      updatedBy: email,
    });

    const writePromise = setDoc(docRef, payload, { merge: true })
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

    // Wait up to 4000ms for server ack; if offline, don't hang UI
    await Promise.race([
      writePromise,
      new Promise((resolve) => setTimeout(resolve, 4000))
    ]);

    if (writeError) {
      return { success: false, error: writeError?.message || 'Firestore write failed' };
    }
    return { success: true, pending: !acked };
  } catch (err: any) {
    console.error('Firestore prize state sync error:', err);
    return { success: false, error: err?.message || 'Firestore write failed' };
  }
}

/**
 * Persist partial Prize Collection settings fields (e.g. tickerSpeed, lastSheetSyncTime, sheetLink, receivedAmounts)
 * without touching tracking.
 */
export async function savePrizeStateFieldsToFirestore(
  fields: PrizeStateCloudExtras,
  userEmail?: string
): Promise<{ success: boolean; pending?: boolean; error?: string }> {
  const path = `prizeCollection/${FIRESTORE_PRIZE_DOC}`;
  try {
    if (!auth.currentUser) {
      return { success: false, error: 'Google sign-in required for Firebase Cloud sync.' };
    }
    const docRef = doc(db, 'prizeCollection', FIRESTORE_PRIZE_DOC);
    const email = userEmail || auth.currentUser?.email || 'admin@stcasimir.com';
    let writeError: any = null;
    let acked = false;

    const payload = stripUndefined({
      ...fields,
      lastUpdated: new Date().toISOString(),
      updatedBy: email,
    });

    const writePromise = setDoc(docRef, payload, { merge: true })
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

    await Promise.race([
      writePromise,
      new Promise((resolve) => setTimeout(resolve, 4000))
    ]);

    if (writeError) {
      return { success: false, error: writeError?.message || 'Firestore write failed' };
    }
    return { success: true, pending: !acked };
  } catch (err: any) {
    console.error('Firestore prize fields sync error:', err);
    return { success: false, error: err?.message || 'Firestore write failed' };
  }
}

/**
 * Atomically persist a single prize's complete tracking entry (status, amount, contactNumber, updatedAt)
 * via Firestore merge so concurrent or rapid updates to other prizes never overwrite each other.
 */
export async function saveSinglePrizeTrackingToFirestore(
  prizeNo: string,
  entry: {
    status: 'PENDING' | 'SPONSOR' | 'TRUST' | 'CASH';
    amount?: number;
    contactNumber?: string;
    contactName?: string;
    updatedAt?: string;
  },
  userEmail?: string
): Promise<{ success: boolean; pending?: boolean; error?: string }> {
  const path = `prizeCollection/${FIRESTORE_PRIZE_DOC}`;
  try {
    if (!auth.currentUser) {
      return { success: false, error: 'Google sign-in required for Firebase Cloud sync.' };
    }
    const docRef = doc(db, 'prizeCollection', FIRESTORE_PRIZE_DOC);
    const email = userEmail || auth.currentUser?.email || 'admin@stcasimir.com';
    let writeError: any = null;
    let acked = false;
    const cleanEntry = stripUndefined({
      status: entry.status || 'PENDING',
      amount: Number(entry.amount) || 0,
      ...(entry.contactNumber !== undefined ? { contactNumber: entry.contactNumber } : {}),
      ...(entry.contactName !== undefined ? { contactName: entry.contactName } : {}),
      updatedAt: entry.updatedAt || new Date().toISOString(),
    });

    const writePromise = setDoc(docRef, {
      tracking: {
        [prizeNo]: cleanEntry,
      },
      lastUpdated: new Date().toISOString(),
      updatedBy: email,
    }, { merge: true })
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

    await Promise.race([
      writePromise,
      new Promise((resolve) => setTimeout(resolve, 4000))
    ]);

    if (writeError) {
      return { success: false, error: writeError?.message || 'Firestore write failed' };
    }
    return { success: true, pending: !acked };
  } catch (err: any) {
    console.error('Firestore single prize tracking sync error:', err);
    return { success: false, error: err?.message || 'Firestore write failed' };
  }
}

/**
 * Persist a single prize's tracking entry (such as contactNumber) safely via Firestore merge
 * so concurrent updates to other prizes are never overwritten.
 */
export async function saveSinglePrizeContactToFirestore(
  prizeNo: string,
  entry: { status: 'PENDING' | 'SPONSOR' | 'TRUST' | 'CASH'; amount?: number; contactNumber?: string },
  userEmail?: string
): Promise<{ success: boolean; pending?: boolean; error?: string }> {
  return saveSinglePrizeTrackingToFirestore(prizeNo, {
    status: entry.status || 'PENDING',
    amount: Number(entry.amount) || 0,
    contactNumber: entry.contactNumber ?? '',
  }, userEmail);
}

/**
 * Atomically append a received donation entry inside a Firestore transaction
 * so concurrent additions by multiple users never overwrite each other.
 */
export async function addReceivedAmountToFirestore(
  entry: ReceivedAmountEntry,
  userEmail?: string
): Promise<{ success: boolean; entries?: ReceivedAmountEntry[]; error?: string }> {
  const path = `prizeCollection/${FIRESTORE_PRIZE_DOC}`;
  try {
    if (!auth.currentUser) {
      return { success: false, error: 'Google sign-in required for Firebase Cloud sync.' };
    }
    const docRef = doc(db, 'prizeCollection', FIRESTORE_PRIZE_DOC);
    const email = userEmail || auth.currentUser?.email || 'admin@stcasimir.com';
    const cleanEntry = stripUndefined({
      ...entry,
      id: entry.id || `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      date: entry.date || new Date().toISOString(),
    });

    const updatedList = await runTransaction(db, async (tx) => {
      const snap = await tx.get(docRef);
      const existing: ReceivedAmountEntry[] =
        snap.exists() && Array.isArray(snap.data()?.receivedAmounts)
          ? (snap.data()!.receivedAmounts as ReceivedAmountEntry[])
          : [];

      if (cleanEntry.id && existing.some((item) => item.id && item.id === cleanEntry.id)) {
        return existing;
      }

      const next = [cleanEntry, ...existing];
      tx.set(
        docRef,
        {
          receivedAmounts: next,
          lastUpdated: new Date().toISOString(),
          updatedBy: email,
        },
        { merge: true }
      );
      return next;
    });

    return { success: true, entries: updatedList };
  } catch (err: any) {
    try {
      handleFirestoreError(err, OperationType.WRITE, path);
    } catch {
      // Structured error logged cleanly
    }
    return { success: false, error: err?.message || 'Firestore transaction failed' };
  }
}

/**
 * Atomically remove a single received donation entry inside a Firestore transaction
 * so concurrent edits by multiple users are never lost.
 */
export async function deleteReceivedAmountFromFirestore(
  target: ReceivedAmountEntry,
  userEmail?: string
): Promise<{ success: boolean; entries?: ReceivedAmountEntry[]; error?: string }> {
  const path = `prizeCollection/${FIRESTORE_PRIZE_DOC}`;
  try {
    if (!auth.currentUser) {
      return { success: false, error: 'Google sign-in required for Firebase Cloud sync.' };
    }
    const docRef = doc(db, 'prizeCollection', FIRESTORE_PRIZE_DOC);
    const email = userEmail || auth.currentUser?.email || 'admin@stcasimir.com';

    const updatedList = await runTransaction(db, async (tx) => {
      const snap = await tx.get(docRef);
      const existing: ReceivedAmountEntry[] =
        snap.exists() && Array.isArray(snap.data()?.receivedAmounts)
          ? (snap.data()!.receivedAmounts as ReceivedAmountEntry[])
          : [];

      const matchIndex = existing.findIndex((item) => {
        if (target.id && item.id) return item.id === target.id;
        return (
          item.name === target.name &&
          Number(item.amount) === Number(target.amount) &&
          (item.date || '') === (target.date || '')
        );
      });

      if (matchIndex === -1) return existing;

      const next = [...existing];
      next.splice(matchIndex, 1);
      tx.set(
        docRef,
        {
          receivedAmounts: next,
          lastUpdated: new Date().toISOString(),
          updatedBy: email,
        },
        { merge: true }
      );
      return next;
    });

    return { success: true, entries: updatedList };
  } catch (err: any) {
    try {
      handleFirestoreError(err, OperationType.WRITE, path);
    } catch {
      // Structured error logged cleanly
    }
    return { success: false, error: err?.message || 'Firestore transaction failed' };
  }
}

/**
 * Fetch Prize Collection state once directly from Firestore.
 */
export async function fetchPrizeStateFromFirestore(): Promise<{
  exists: boolean;
  tracking: PrizeTrackingMap;
  receivedAmounts: ReceivedAmountEntry[];
  tickerSpeed?: number;
  lastSheetSyncTime?: string;
  sheetLink?: string;
}> {
  try {
    const docRef = doc(db, 'prizeCollection', FIRESTORE_PRIZE_DOC);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const data = snap.data();
      return {
        exists: true,
        tracking: data?.tracking || {},
        receivedAmounts: Array.isArray(data?.receivedAmounts) ? data.receivedAmounts : [],
        tickerSpeed: typeof data?.tickerSpeed === 'number' ? data.tickerSpeed : undefined,
        lastSheetSyncTime: typeof data?.lastSheetSyncTime === 'string' ? data.lastSheetSyncTime : undefined,
        sheetLink: typeof data?.sheetLink === 'string' ? data.sheetLink : undefined,
      };
    }
  } catch (err) {
    console.warn('Error fetching prize state from Firestore:', err);
  }
  return { exists: false, tracking: {}, receivedAmounts: [] };
}

/**
 * Subscribe to realtime Firestore changes for Prize Collection state.
 */
export function subscribeToPrizeState(
  onUpdate: (data: {
    tracking: PrizeTrackingMap;
    receivedAmounts: ReceivedAmountEntry[];
    tickerSpeed?: number;
    lastSheetSyncTime?: string;
    sheetLink?: string;
  }) => void,
  onEmpty?: () => void,
  onError?: (err: any) => void
): () => void {
  try {
    const docRef = doc(db, 'prizeCollection', FIRESTORE_PRIZE_DOC);
    return onSnapshot(docRef, (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        if (data) {
          onUpdate({
            tracking: data.tracking || {},
            receivedAmounts: Array.isArray(data.receivedAmounts) ? data.receivedAmounts : [],
            tickerSpeed: typeof data.tickerSpeed === 'number' ? data.tickerSpeed : undefined,
            lastSheetSyncTime: typeof data.lastSheetSyncTime === 'string' ? data.lastSheetSyncTime : undefined,
            sheetLink: typeof data.sheetLink === 'string' ? data.sheetLink : undefined,
          });
        }
      } else {
        // Document does not exist yet on cloud
        if (onEmpty) {
          onEmpty();
        }
      }
    }, (err) => {
      console.error('PrizeCollection firestore subscription error:', err);
      if (onError) {
        onError(err);
      }
    });
  } catch (err) {
    console.error('Failed subscribing to prize state:', err);
    if (onError) {
      onError(err);
    }
    return () => {};
  }
}

/**
 * Format all 160 prizes into tabular rows for Google Sheets.
 */
export function formatPrizeCollectionRows(
  prizes: PrizeItem[],
  tracking: PrizeTrackingMap
): (string | number)[][] {
  const rows: (string | number)[][] = [];

  prizes.forEach((p, index) => {
    const track = tracking[p.prize_no] || { status: 'PENDING', amount: 0 };
    const statusLabel = track.status === 'SPONSOR' 
      ? 'SPONSOR (Collected)' 
      : track.status === 'CASH'
        ? 'CASH (Cash Collected)'
        : track.status === 'TRUST' 
          ? 'TRUST (Purchased)' 
          : 'PENDING';

    const prizeAmount = (track.status === 'TRUST' || track.status === 'CASH') ? (Number(track.amount) || 0) : 0;
    const contactNumber = track.contactNumber || p.contact_number || '';
    const nowStr = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

    rows.push([
      index + 1,
      p.prize_no,
      p.prize_item,
      p.display_sponsor || '',
      p.origin_sponsor || '',
      contactNumber,
      statusLabel,
      prizeAmount,
      nowStr
    ]);
  });

  return rows;
}

/**
 * Format received donations entries into rows for Google Sheets.
 */
export function formatReceivedAmountsRows(
  receivedAmounts: ReceivedAmountEntry[]
): (string | number)[][] {
  return receivedAmounts.map((r, idx) => {
    const dateFormatted = r.date 
      ? new Date(r.date).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) 
      : new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

    return [
      idx + 1,
      r.name || 'Anonymous',
      Number(r.amount) || 0,
      dateFormatted
    ];
  });
}

/**
 * Find or create the 'PRIZE COLLECTION' tab inside the Google Spreadsheet.
 */
async function ensurePrizeSheetTab(accessToken: string, spreadsheetId: string): Promise<string> {
  const metaRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=sheets.properties.title`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (metaRes.ok) {
    const data = await metaRes.json();
    const existing = (data.sheets || []).some(
      (s: any) => s.properties?.title?.toLowerCase() === PRIZE_SHEET_TAB_NAME.toLowerCase()
    );
    if (existing) {
      return PRIZE_SHEET_TAB_NAME;
    }
  }

  // Create new tab named 'PRIZE COLLECTION'
  const addSheetRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: [
          {
            addSheet: {
              properties: {
                title: PRIZE_SHEET_TAB_NAME,
                gridProperties: {
                  rowCount: 250,
                  columnCount: 10,
                  frozenRowCount: 4,
                },
              },
            },
          },
        ],
      }),
    }
  );

  if (!addSheetRes.ok) {
    console.warn('Add tab request returned status', addSheetRes.status);
  }

  return PRIZE_SHEET_TAB_NAME;
}

/**
 * Sync Prize Collection data directly to Google Sheets via Google Sheets API v4.
 */
export async function syncPrizeCollectionToGoogleSheet(
  accessToken: string,
  prizes: PrizeItem[] = INITIAL_PRIZES_DATA,
  tracking: PrizeTrackingMap,
  receivedAmounts: ReceivedAmountEntry[],
  preferredSheetId?: string
): Promise<{ success: boolean; sheetId: string; webViewLink?: string; message: string }> {
  let targetSheetId = preferredSheetId;
  let targetWebViewLink: string | undefined = targetSheetId
    ? `https://docs.google.com/spreadsheets/d/${targetSheetId}/edit`
    : undefined;

  if (!targetSheetId) {
    const folder = await getOrCreateDriveFolder(accessToken);
    const mainSheet = await getOrCreateCouponSheet(accessToken, folder.id);
    targetSheetId = mainSheet.id;
    targetWebViewLink = mainSheet.webViewLink;
  }

  const tabTitle = await ensurePrizeSheetTab(accessToken, targetSheetId);
  const stats = calculatePrizeStats(prizes, tracking, receivedAmounts);
  const safeTab = encodeURIComponent(tabTitle);

  // 1. Clear existing content in 'PRIZE COLLECTION' tab
  await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${targetSheetId}/values/'${safeTab}'!A1:Z300:clear`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  ).catch(console.warn);

  // 2. Build rows with Title, KPI Banner, Prize Rows, and Received Donations Rows
  const nowKolkata = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

  const values: (string | number)[][] = [
    // Row 1: Title Banner
    ['ST. CASIMIR CHARITABLE TRUST — LUCKY DRAW 2026 PRIZE COLLECTION', '', '', '', '', '', '', '', ''],
    // Row 2: Sync Timestamp & Stats summary
    [
      `Last Updated: ${nowKolkata}`,
      `Total Prizes: ${stats.total}`,
      `Sponsored: ${stats.sponsorCount}`,
      `Cash Collected: ${stats.cashCount} (₹${stats.cashTotalAmount.toLocaleString('en-IN')})`,
      `Trust: ${stats.trustCount} (₹${stats.trustTotalAmount.toLocaleString('en-IN')})`,
      `Pending: ${stats.pendingCount}`,
      `Donations Received: ₹${stats.totalReceivedAmount.toLocaleString('en-IN')}`,
      `Balance: ₹${stats.balanceAmount.toLocaleString('en-IN')}`,
      ''
    ],
    // Row 3: Blank
    ['', '', '', '', '', '', '', '', ''],
    // Row 4: Prize Table Headers
    [
      'Sl No',
      'Prize No',
      'Prize Item',
      'Display Sponsor / Donor',
      'Origin Sponsor / Remarks',
      'Contact Number',
      'Status',
      'Amount (₹)',
      'Last Updated'
    ],
    // Rows 5+: 160 Prizes
    ...formatPrizeCollectionRows(prizes, tracking),
    // Separator rows
    ['', '', '', '', '', '', '', '', ''],
    ['=== RECEIVED CASH DONATIONS FOR PRIZES ===', '', '', '', '', '', '', '', ''],
    ['Sl No', 'Donor / Contributor Name', 'Donation Amount (₹)', 'Date & Time', '', '', '', '', ''],
    // Received amounts rows
    ...formatReceivedAmountsRows(receivedAmounts).map(r => [r[0], r[1], r[2], r[3], '', '', '', '', ''])
  ];

  // 3. Write data to the tab
  const writeRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${targetSheetId}/values/'${safeTab}'!A1:I${values.length}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ values }),
    }
  );

  if (!writeRes.ok) {
    const errText = await writeRes.text();
    throw new Error(`Google Sheets API write failed: ${writeRes.status} ${errText}`);
  }

  return {
    success: true,
    sheetId: targetSheetId,
    webViewLink: targetWebViewLink,
    message: `Prize collection successfully updated in Google Sheet (${tabTitle})!`,
  };
}

/**
 * Sync Prize Collection via Google Apps Script Webhook.
 * Works seamlessly across all devices without needing separate OAuth tokens.
 */
export async function syncPrizeCollectionViaWebhook(
  webhookUrl: string,
  prizes: PrizeItem[] = INITIAL_PRIZES_DATA,
  tracking: PrizeTrackingMap,
  receivedAmounts: ReceivedAmountEntry[]
): Promise<{ success: boolean; message: string }> {
  const url = (webhookUrl || DEFAULT_WEBHOOK_URL).trim();
  if (!url) {
    return { success: false, message: 'No Google Apps Script webhook URL configured' };
  }

  const payload = {
    action: 'syncPrizes',
    prizesTracking: tracking,
    receivedAmounts: receivedAmounts,
    prizesData: prizes.map(p => ({
      prize_no: p.prize_no,
      prize_item: p.prize_item,
      display_sponsor: p.display_sponsor,
      origin_sponsor: p.origin_sponsor,
      contact_number: tracking[p.prize_no]?.contactNumber || p.contact_number || ''
    })),
    timestamp: new Date().toISOString()
  };

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 7000);

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      redirect: 'follow',
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (res.ok || res.type === 'opaque') {
      return { success: true, message: 'Prize Collection synced successfully to Google Sheet via Webhook!' };
    }
    const errText = await res.text().catch(() => '');
    return { success: true, message: errText || 'Synced to Google Sheet' };
  } catch (err) {
    // If browser CORS policy blocked Google Apps Script 302 redirect, fallback to no-cors mode
    try {
      const fbController = new AbortController();
      const fbTimeout = setTimeout(() => fbController.abort(), 6000);
      await fetch(url, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
        signal: fbController.signal,
      });
      clearTimeout(fbTimeout);
      return { success: true, message: 'Prize Collection sync payload delivered to Google Sheet!' };
    } catch (fbErr: any) {
      return { success: false, message: fbErr?.message || 'Failed connecting to Google Sheets Webhook' };
    }
  }
}
