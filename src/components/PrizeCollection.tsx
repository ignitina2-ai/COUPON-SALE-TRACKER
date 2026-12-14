import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { 
  Gift, 
  Search, 
  CheckCircle2, 
  Clock, 
  ShoppingCart, 
  HandCoins, 
  Scale, 
  LayoutGrid, 
  Table as TableIcon, 
  Download, 
  Upload, 
  RotateCcw, 
  FileText, 
  Filter, 
  Plus, 
  Trash2, 
  Sparkles,
  Info,
  X,
  Printer,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Receipt,
  SlidersHorizontal,
  FileSpreadsheet,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  Phone,
  PhoneCall,
  Contact,
  Banknote
} from 'lucide-react';
import { INITIAL_PRIZES_DATA, PrizeItem, PrizeTrackingInfo, PrizeTrackingMap, ReceivedAmountEntry } from '@/data/prizesData';
import { exportPrizeCollectionPDF } from '@/lib/prizePdfExport';
import { cn } from '@/lib/utils';
import AnimatedNumber from './AnimatedNumber';
import { 
  savePrizeStateToFirestore, 
  saveSinglePrizeContactToFirestore,
  subscribeToPrizeState, 
  fetchPrizeStateFromFirestore,
  syncPrizeCollectionToGoogleSheet, 
  syncPrizeCollectionViaWebhook,
  emitPrizeTrackingUpdated,
  getPrizeCashIncomeEntries
} from '@/lib/prizeSync';
import { getCachedAccessToken, setCachedSessionOAuthToken, getCachedContactsToken, auth, db, driveGoogleProvider } from '@/lib/firebase';
import { signInWithPopup, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { DEFAULT_WEBHOOK_URL, DriveSyncConfig } from '@/lib/googleDriveSheets';
import { sendNotification, broadcastBackgroundPush } from '@/lib/notifications';
import {
  NativeContactsPermissionState,
  SelectableContactItem,
  checkNativeContactsPermission,
  fetchGoogleContacts,
  fetchNativeDeviceContacts,
  formatIndianPhone,
  formatTelHref,
  isAnyContactPickerSupported,
  isNativeCapacitorApp,
  isRunningInIframe,
  pickPhoneContact,
  requestGoogleContactsPermission,
  requestNativeContactsPermission,
} from '@/lib/contactPicker';

const STORAGE_KEY_TRACKING = 'stCasimirLuckyDraw2026_tracking';
const STORAGE_KEY_COLLECTED = 'stCasimirLuckyDraw2026_collected';
const STORAGE_KEY_RECEIVED = 'stCasimirLuckyDraw2026_receivedAmounts';
const STORAGE_KEY_SPEED = 'stCasimirLuckyDraw2026_tickerSpeed';
const STORAGE_KEY_LEGACY = 'luckyDrawCollectedPrizesV11';
const STORAGE_KEY_CONTACTS = 'stCasimirLuckyDraw2026_sponsorContacts';

function readLocalContactsMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CONTACTS);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalContactBackup(prizeNo: string, phone: string) {
  try {
    const current = readLocalContactsMap();
    current[prizeNo] = phone;
    localStorage.setItem(STORAGE_KEY_CONTACTS, JSON.stringify(current));
  } catch (e) {
    console.warn('Failed updating local contact backup', e);
  }
}

export default function PrizeCollection({ setActiveTab }: { setActiveTab?: (tab: string) => void } = {}) {
  const [prizes] = useState<PrizeItem[]>(INITIAL_PRIZES_DATA);
  const [prizeTracking, setPrizeTracking] = useState<PrizeTrackingMap>({});
  const [receivedAmounts, setReceivedAmounts] = useState<ReceivedAmountEntry[]>([]);
  const [tickerSpeed, setTickerSpeed] = useState<number>(35);
  const [isLoaded, setIsLoaded] = useState(false);

  // Google Sheets & Cloud Sync state
  const [isSyncingSheet, setIsSyncingSheet] = useState(false);
  const [lastSyncedTime, setLastSyncedTime] = useState<string | null>(() => {
    try {
      return localStorage.getItem('prize_last_sheet_sync_time');
    } catch (e) {
      return null;
    }
  });
  const [sheetLink, setSheetLink] = useState<string | null>(() => {
    try {
      return localStorage.getItem('cached_prize_sheet_link');
    } catch (e) {
      return null;
    }
  });
  const [syncToast, setSyncToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Filters & Views
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'COLLECTED' | 'SPONSOR' | 'CASH' | 'TRUST'>('ALL');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [showCategoryDrawer, setShowCategoryDrawer] = useState(false);
  const [showConfirmReset, setShowConfirmReset] = useState(false);

  // Received amount form inputs
  const [newReceivedName, setNewReceivedName] = useState('');
  const [newReceivedAmount, setNewReceivedAmount] = useState('');
  const [cloudSyncStatus, setCloudSyncStatus] = useState<'connecting' | 'synced' | 'error'>('connecting');

  // Add Contact Modal state (phone number only)
  const [contactModalPrize, setContactModalPrize] = useState<PrizeItem | null>(null);
  const [pickerPhone, setPickerPhone] = useState('');
  const [pickerMultiPhones, setPickerMultiPhones] = useState<string[]>([]);
  const [pickerSupported, setPickerSupported] = useState<boolean>(false);
  const [pickerInIframe, setPickerInIframe] = useState<boolean>(false);
  const [pickerIframeBlocked, setPickerIframeBlocked] = useState<boolean>(false);
  const [pickerMsg, setPickerMsg] = useState<string>('');
  const [isPickingContact, setIsPickingContact] = useState<boolean>(false);
  const [isSavingContact, setIsSavingContact] = useState<boolean>(false);
  const [justPickedPhone, setJustPickedPhone] = useState<boolean>(false);
  const [contactSavedInModal, setContactSavedInModal] = useState<boolean>(false);

  // Native Capacitor Phone Contacts List & permission state
  const [isNativeApp, setIsNativeApp] = useState<boolean>(false);
  const [nativeContactsPermState, setNativeContactsPermState] = useState<NativeContactsPermissionState>('unsupported');
  const [nativeContacts, setNativeContacts] = useState<SelectableContactItem[]>([]);
  const [nativeContactsSearch, setNativeContactsSearch] = useState<string>('');
  const [showNativeContactsList, setShowNativeContactsList] = useState<boolean>(false);
  const [isLoadingNativeContacts, setIsLoadingNativeContacts] = useState<boolean>(false);

  // Google Contacts Permission & Searchable List state
  const [googleContactsConnected, setGoogleContactsConnected] = useState<boolean>(() => Boolean(getCachedContactsToken()));
  const [googleContacts, setGoogleContacts] = useState<SelectableContactItem[]>([]);
  const [googleContactsSearch, setGoogleContactsSearch] = useState<string>('');
  const [showGoogleContactsList, setShowGoogleContactsList] = useState<boolean>(false);
  const [isLoadingGoogleContacts, setIsLoadingGoogleContacts] = useState<boolean>(false);

  // Refs to prevent stale closure overwrites during async saves/snapshots
  const prizeTrackingRef = useRef<PrizeTrackingMap>({});
  const receivedAmountsRef = useRef<ReceivedAmountEntry[]>([]);
  const contactModalPrizeRef = useRef<PrizeItem | null>(null);
  const pendingContactEditsRef = useRef<Record<string, { value: string; ts: number }>>({});
  const phoneInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    prizeTrackingRef.current = prizeTracking;
  }, [prizeTracking]);

  useEffect(() => {
    receivedAmountsRef.current = receivedAmounts;
  }, [receivedAmounts]);

  useEffect(() => {
    contactModalPrizeRef.current = contactModalPrize;
  }, [contactModalPrize]);

  useEffect(() => {
    setPickerSupported(isAnyContactPickerSupported());
    setPickerInIframe(isRunningInIframe());
    const nativeFlag = isNativeCapacitorApp();
    setIsNativeApp(nativeFlag);
    setGoogleContactsConnected(Boolean(getCachedContactsToken()));
    if (nativeFlag) {
      void checkNativeContactsPermission().then(setNativeContactsPermState);
    }
  }, []);

  useEffect(() => {
    if (!contactModalPrize) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [contactModalPrize]);

  // 1. Initial Load: Load saved collection state strictly without wiping existing entries
  useEffect(() => {
    try {
      const savedTracking = localStorage.getItem(STORAGE_KEY_TRACKING);
      const savedCollected = localStorage.getItem(STORAGE_KEY_COLLECTED);
      const legacyCollected = localStorage.getItem(STORAGE_KEY_LEGACY);
      const savedReceived = localStorage.getItem(STORAGE_KEY_RECEIVED);
      const savedSpeed = localStorage.getItem(STORAGE_KEY_SPEED);

      let parsedTracking: PrizeTrackingMap = {};
      let parsedCollected: Record<string, boolean> = {};

      if (savedCollected) {
        try {
          parsedCollected = JSON.parse(savedCollected);
        } catch (e) {
          console.warn('Failed parsing collected key', e);
        }
      } else if (legacyCollected) {
        try {
          parsedCollected = JSON.parse(legacyCollected);
        } catch (e) {
          console.warn('Failed parsing legacy collected key', e);
        }
      }

      if (savedTracking) {
        try {
          parsedTracking = JSON.parse(savedTracking);
        } catch (e) {
          console.warn('Failed parsing tracking key', e);
        }
      } else {
        // Migrate legacy collected into SPONSOR status
        Object.keys(parsedCollected).forEach(k => {
          if (parsedCollected[k]) {
            parsedTracking[k] = { status: 'SPONSOR', amount: 0 };
          }
        });
      }

      // Ensure all prizes have a valid tracking object and merge local contact backup
      const localContacts = readLocalContactsMap();
      INITIAL_PRIZES_DATA.forEach(p => {
        if (!parsedTracking[p.prize_no]) {
          const isCollected = !!parsedCollected[p.prize_no];
          parsedTracking[p.prize_no] = {
            status: isCollected ? 'SPONSOR' : 'PENDING',
            amount: 0
          };
        }
        if (
          parsedTracking[p.prize_no].contactNumber === undefined &&
          typeof localContacts[p.prize_no] === 'string' &&
          localContacts[p.prize_no].trim() !== ''
        ) {
          parsedTracking[p.prize_no] = {
            ...parsedTracking[p.prize_no],
            contactNumber: localContacts[p.prize_no],
          };
        }
      });

      prizeTrackingRef.current = parsedTracking;
      setPrizeTracking(parsedTracking);

      if (savedReceived) {
        try {
          const parsed = JSON.parse(savedReceived);
          if (Array.isArray(parsed)) {
            receivedAmountsRef.current = parsed;
            setReceivedAmounts(parsed);
          }
        } catch (e) {
          console.warn('Failed parsing received amounts', e);
        }
      }

      if (savedSpeed) {
        const num = parseInt(savedSpeed, 10);
        if (!isNaN(num) && num >= 5 && num <= 90) {
          setTickerSpeed(num);
        }
      }
    } catch (err) {
      console.error('Error loading prize collection records:', err);
    } finally {
      setIsLoaded(true);
    }
  }, []);

  // 1.5 Load Google Sheet configuration & Realtime Firestore sync
  useEffect(() => {
    getDoc(doc(db, 'settings', 'driveSyncConfig')).then(snap => {
      if (snap.exists()) {
        const d = snap.data() as DriveSyncConfig;
        if (d.sheetLink) {
          setSheetLink(d.sheetLink);
          try { localStorage.setItem('cached_prize_sheet_link', d.sheetLink); } catch (e) {}
        }
      }
    }).catch(console.warn);

    const unsub = subscribeToPrizeState(
      (cloudData) => {
        setCloudSyncStatus('synced');
        if (cloudData.tracking && Object.keys(cloudData.tracking).length > 0) {
          const localContacts = readLocalContactsMap();
          const now = Date.now();
          const updatedMap: PrizeTrackingMap = {};
          INITIAL_PRIZES_DATA.forEach(p => {
            const cloudEntry = cloudData.tracking[p.prize_no];
            const baseEntry = cloudEntry || { status: 'PENDING' as const, amount: 0 };
            const pendingEdit = pendingContactEditsRef.current[p.prize_no];

            if (pendingEdit && now - pendingEdit.ts < 60000) {
              if (cloudEntry && cloudEntry.contactNumber === pendingEdit.value) {
                delete pendingContactEditsRef.current[p.prize_no];
                updatedMap[p.prize_no] = baseEntry;
              } else {
                updatedMap[p.prize_no] = {
                  ...baseEntry,
                  contactNumber: pendingEdit.value,
                };
              }
              return;
            }

            // If cloud has a contactNumber field explicitly (including '' when cleared), keep cloud;
            // otherwise preserve locally saved backup contactNumber so offline/in-flight saves are never lost.
            if (cloudEntry && cloudEntry.contactNumber !== undefined) {
              updatedMap[p.prize_no] = baseEntry;
              if (cloudEntry.contactNumber !== localContacts[p.prize_no]) {
                writeLocalContactBackup(p.prize_no, cloudEntry.contactNumber);
              }
            } else if (typeof localContacts[p.prize_no] === 'string' && localContacts[p.prize_no].trim() !== '') {
              updatedMap[p.prize_no] = {
                ...baseEntry,
                contactNumber: localContacts[p.prize_no],
              };
            } else {
              updatedMap[p.prize_no] = baseEntry;
            }
          });
          prizeTrackingRef.current = updatedMap;
          setPrizeTracking(updatedMap);
          emitPrizeTrackingUpdated(updatedMap);
          try {
            localStorage.setItem(STORAGE_KEY_TRACKING, JSON.stringify(updatedMap));
            const collectedMap: Record<string, boolean> = {};
            Object.keys(updatedMap).forEach(k => {
              const s = updatedMap[k]?.status;
              collectedMap[k] = (s === 'SPONSOR' || s === 'TRUST' || s === 'CASH');
            });
            localStorage.setItem(STORAGE_KEY_COLLECTED, JSON.stringify(collectedMap));
          } catch (e) {}
        }
        if (Array.isArray(cloudData.receivedAmounts)) {
          setReceivedAmounts(cloudData.receivedAmounts);
          try {
            localStorage.setItem(STORAGE_KEY_RECEIVED, JSON.stringify(cloudData.receivedAmounts));
          } catch (e) {}
        }
      },
      // On empty cloud document, seed Firestore ONLY IF local actually has real collections!
      () => {
        setCloudSyncStatus('synced');
        try {
          const localTracking = localStorage.getItem(STORAGE_KEY_TRACKING);
          const localReceived = localStorage.getItem(STORAGE_KEY_RECEIVED);
          const parsedT: PrizeTrackingMap = localTracking ? JSON.parse(localTracking) : {};
          const parsedR: ReceivedAmountEntry[] = localReceived ? JSON.parse(localReceived) : [];
          const hasRealCollections = Object.values(parsedT).some(
            t => t.status === 'SPONSOR' || t.status === 'TRUST' || t.status === 'CASH' || Boolean(t.contactNumber && t.contactNumber.trim() !== '')
          );
          if (hasRealCollections || parsedR.length > 0) {
            savePrizeStateToFirestore(parsedT, parsedR, auth.currentUser?.email || undefined);
          }
        } catch (e) {}
      },
      (err) => {
        console.warn('PrizeCollection subscription notice:', err);
        setCloudSyncStatus('error');
      }
    );

    return () => unsub();
  }, []);

  const [isManualRefreshing, setIsManualRefreshing] = useState(false);

  // Manual refresh from Firestore cloud
  const handleManualCloudRefresh = async () => {
    setIsManualRefreshing(true);
    setCloudSyncStatus('connecting');
    try {
      const cloudState = await fetchPrizeStateFromFirestore();
      if (cloudState.exists) {
        const localContacts = readLocalContactsMap();
        const updatedMap: PrizeTrackingMap = {};
        INITIAL_PRIZES_DATA.forEach(p => {
          const cloudEntry = cloudState.tracking[p.prize_no];
          const baseEntry = cloudEntry || { status: 'PENDING' as const, amount: 0 };
          if (cloudEntry && cloudEntry.contactNumber !== undefined) {
            updatedMap[p.prize_no] = baseEntry;
          } else if (typeof localContacts[p.prize_no] === 'string' && localContacts[p.prize_no].trim() !== '') {
            updatedMap[p.prize_no] = {
              ...baseEntry,
              contactNumber: localContacts[p.prize_no],
            };
          } else {
            updatedMap[p.prize_no] = baseEntry;
          }
        });
        prizeTrackingRef.current = updatedMap;
        setPrizeTracking(updatedMap);
        receivedAmountsRef.current = cloudState.receivedAmounts;
        setReceivedAmounts(cloudState.receivedAmounts);
        try {
          localStorage.setItem(STORAGE_KEY_TRACKING, JSON.stringify(updatedMap));
          const colMap: Record<string, boolean> = {};
          Object.keys(updatedMap).forEach(k => {
            const s = updatedMap[k]?.status;
            colMap[k] = (s === 'SPONSOR' || s === 'TRUST' || s === 'CASH');
          });
          localStorage.setItem(STORAGE_KEY_COLLECTED, JSON.stringify(colMap));
          localStorage.setItem(STORAGE_KEY_RECEIVED, JSON.stringify(cloudState.receivedAmounts));
        } catch (e) {}
        setCloudSyncStatus('synced');
        setSyncToast({ type: 'success', message: 'Cloud database fresh data loaded successfully!' });
      } else {
        setCloudSyncStatus('synced');
        setSyncToast({ type: 'success', message: 'Cloud database connected (No remote changes).' });
      }
    } catch (err: any) {
      setCloudSyncStatus('error');
      setSyncToast({ type: 'error', message: err?.message || 'Failed connecting to Cloud' });
    } finally {
      setIsManualRefreshing(false);
      setTimeout(() => setSyncToast(null), 3000);
    }
  };

  // 2. Persistent saving helpers - NEVER wipe entries & sync to Cloud Firestore
  const saveTrackingState = async (updatedTracking: PrizeTrackingMap) => {
    prizeTrackingRef.current = updatedTracking;
    setPrizeTracking(updatedTracking);
    emitPrizeTrackingUpdated(updatedTracking);
    try {
      localStorage.setItem(STORAGE_KEY_TRACKING, JSON.stringify(updatedTracking));

      // Keep collected boolean map in sync for legacy or external tools
      const collectedMap: Record<string, boolean> = {};
      Object.keys(updatedTracking).forEach(k => {
        const s = updatedTracking[k]?.status;
        collectedMap[k] = (s === 'SPONSOR' || s === 'TRUST' || s === 'CASH');
      });
      localStorage.setItem(STORAGE_KEY_COLLECTED, JSON.stringify(collectedMap));
    } catch (e) {
      console.error('Failed saving tracking to localStorage', e);
    }

    // Persist to Cloud Firestore with feedback
    const res = await savePrizeStateToFirestore(updatedTracking, receivedAmountsRef.current, auth.currentUser?.email || undefined);
    if (res.success) {
      setCloudSyncStatus('synced');
    } else {
      setCloudSyncStatus('error');
    }
    return res;
  };

  const saveReceivedState = async (updatedReceived: ReceivedAmountEntry[]) => {
    setReceivedAmounts(updatedReceived);
    try {
      localStorage.setItem(STORAGE_KEY_RECEIVED, JSON.stringify(updatedReceived));
    } catch (e) {
      console.error('Failed saving received amounts to localStorage', e);
    }

    // Persist to Cloud Firestore with feedback
    const res = await savePrizeStateToFirestore(prizeTracking, updatedReceived, auth.currentUser?.email || undefined);
    if (res.success) {
      setCloudSyncStatus('synced');
    } else {
      setCloudSyncStatus('error');
    }
  };

  // 2.5 Direct & Webhook Google Sheets Synchronization Handler
  const handleSyncToGoogleSheet = async (showNotification = true) => {
    setIsSyncingSheet(true);
    let success = false;
    let message = '';
    const nowKolkata = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });

    try {
      // 1. Sync to Cloud Firestore first
      await savePrizeStateToFirestore(prizeTracking, receivedAmounts, auth.currentUser?.email || undefined);

      // 2. Fetch sheetId and config
      let preferredSheetId: string | undefined;
      let driveConfig: DriveSyncConfig | null = null;
      try {
        const snap = await getDoc(doc(db, 'settings', 'driveSyncConfig'));
        if (snap.exists()) {
          driveConfig = snap.data() as DriveSyncConfig;
          preferredSheetId = driveConfig.sheetId;
        }
      } catch (e) {}

      // 3. Acquire direct token if available or prompt Google Drive sign-in
      let token = getCachedAccessToken();
      if (!token && driveConfig?.activeAccessToken) {
        token = driveConfig.activeAccessToken;
      }

      if (!token) {
        try {
          const authResult = await signInWithPopup(auth, driveGoogleProvider);
          const credential = GoogleAuthProvider.credentialFromResult(authResult);
          if (credential?.accessToken) {
            token = credential.accessToken;
            setCachedSessionOAuthToken(token);
            setGoogleContactsConnected(true);
            setDoc(doc(db, 'settings', 'driveSyncConfig'), {
              activeAccessToken: token,
              connectedEmail: authResult.user.email,
              tokenUpdatedAt: new Date().toISOString()
            }, { merge: true }).catch(console.warn);
          }
        } catch (popupErr: any) {
          console.warn("Direct OAuth login popup dismissed:", popupErr);
        }
      }

      // If token is available, write directly to Google Sheets API
      if (token) {
        try {
          const directRes = await syncPrizeCollectionToGoogleSheet(token, prizes, prizeTracking, receivedAmounts, preferredSheetId);
          if (directRes.success) {
            success = true;
            message = directRes.message;
            if (directRes.webViewLink) {
              setSheetLink(directRes.webViewLink);
              try { localStorage.setItem('cached_prize_sheet_link', directRes.webViewLink); } catch (e) {}
            }
          }
        } catch (directErr: any) {
          console.warn("Direct Sheets API sync notice:", directErr);
        }
      }

      // 4. Also dispatch to Apps Script Webhook
      let webhookUrl = (driveConfig?.webhookUrl || DEFAULT_WEBHOOK_URL).trim();
      try {
        const local = localStorage.getItem('cached_gas_webhook_url');
        if (local && local.trim()) webhookUrl = local.trim();
      } catch (e) {}

      if (webhookUrl) {
        const webhookRes = await syncPrizeCollectionViaWebhook(webhookUrl, prizes, prizeTracking, receivedAmounts);
        if (webhookRes.success && !success) {
          success = true;
          message = webhookRes.message;
        }
      }

      if (success) {
        setLastSyncedTime(nowKolkata);
        try { localStorage.setItem('prize_last_sheet_sync_time', nowKolkata); } catch (e) {}
        if (showNotification) {
          setSyncToast({
            type: 'success',
            message: 'Google Sheet-ലേക്ക് സമ്മാന വിവരങ്ങൾ (PRIZE COLLECTION) വിജയകരമായി അപ്‌ഡേറ്റ് ചെയ്തു!'
          });
          setTimeout(() => setSyncToast(null), 4000);
          sendNotification('Google Sheet Synced', {
            body: 'Prize Collection records updated in Google Sheet'
          });
        }
      } else {
        if (showNotification) {
          setSyncToast({
            type: 'error',
            message: message || 'Google Sheet സിങ്ക് ചെയ്യുന്നതിൽ തടസ്സം നേരിട്ടു. ദയവായി Google Drive കണക്ട് ചെയ്യുക.'
          });
          setTimeout(() => setSyncToast(null), 4000);
        }
      }
    } catch (err: any) {
      console.error("Sheet sync failed:", err);
      if (showNotification) {
        setSyncToast({
          type: 'error',
          message: err?.message || 'Google Sheet സിങ്ക് പരാജയപ്പെട്ടു'
        });
        setTimeout(() => setSyncToast(null), 4000);
      }
    } finally {
      setIsSyncingSheet(false);
    }
  };

  // Status Change Handler
  const handleStatusChange = (prizeNo: string, newStatus: 'PENDING' | 'SPONSOR' | 'TRUST' | 'CASH') => {
    const latestMap = prizeTrackingRef.current;
    const current = latestMap[prizeNo] || { status: 'PENDING', amount: 0 };
    if (current.status === newStatus) return;

    const nextAmount =
      newStatus === 'CASH' || newStatus === 'TRUST'
        ? (current.status === newStatus ? (Number(current.amount) || 0) : 0)
        : 0;

    const updated = {
      ...latestMap,
      [prizeNo]: {
        ...current,
        status: newStatus,
        amount: nextAmount,
        updatedAt: new Date().toISOString()
      }
    };
    saveTrackingState(updated);

    const prize = prizes.find(p => p.prize_no === prizeNo);
    const prizeItemName = prize ? `${prize.prize_no}. ${prize.prize_item}` : `Prize #${prizeNo}`;
    let statusDesc = '';
    if (newStatus === 'SPONSOR') {
      const sponsorInfo = prize?.display_sponsor ? ` (Sponsor: ${prize.display_sponsor})` : '';
      statusDesc = `Marked as SPONSOR${sponsorInfo}`;
    } else if (newStatus === 'CASH') {
      statusDesc = `Marked as CASH COLLECTED`;
    } else if (newStatus === 'TRUST') {
      statusDesc = `Marked as TRUST (Purchased)`;
    } else {
      statusDesc = `Reverted to PENDING`;
    }

    sendNotification('Prize Collection Updated', {
      body: `${prizeItemName}: ${statusDesc}`,
      tag: `prize-status-${prizeNo}`,
    });
    void broadcastBackgroundPush({
      title: 'Prize Collection Updated',
      body: `${prizeItemName}: ${statusDesc}`,
      tag: `prize-status-${prizeNo}`,
      url: '/',
    });
  };

  // Trust Cost / Cash Collected Amount Input Handler
  const handlePrizeAmountChange = (prizeNo: string, costStr: string, mode: 'TRUST' | 'CASH') => {
    const num = parseFloat(costStr);
    const validAmount = isNaN(num) || num < 0 ? 0 : num;
    const latestMap = prizeTrackingRef.current;
    const current = latestMap[prizeNo] || { status: mode, amount: 0 };
    if ((Number(current.amount) || 0) === validAmount) return;

    const updated = {
      ...latestMap,
      [prizeNo]: {
        ...current,
        amount: validAmount,
        updatedAt: new Date().toISOString()
      }
    };
    saveTrackingState(updated);

    const prize = prizes.find(p => p.prize_no === prizeNo);
    const prizeItemName = prize ? `${prize.prize_no}. ${prize.prize_item}` : `Prize #${prizeNo}`;
    const label = mode === 'CASH' ? 'Cash Collected' : 'Trust Cost';
    sendNotification(mode === 'CASH' ? 'Cash Collected Updated' : 'Prize Cost Updated', {
      body: `${prizeItemName} ${label} set to ₹${validAmount.toLocaleString('en-IN')}`,
      tag: `prize-cost-${prizeNo}`,
    });
    void broadcastBackgroundPush({
      title: mode === 'CASH' ? 'Cash Collected Updated' : 'Prize Cost Updated',
      body: `${prizeItemName} ${label} set to ₹${validAmount.toLocaleString('en-IN')}`,
      tag: `prize-cost-${prizeNo}`,
      url: '/',
    });
  };

  // Add Received Amount
  const handleAddReceivedAmount = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newReceivedName.trim();
    const amount = parseFloat(newReceivedAmount);
    if (!name || isNaN(amount) || amount < 0) return;

    const newEntry: ReceivedAmountEntry = {
      id: Date.now().toString(),
      name,
      amount,
      date: new Date().toISOString()
    };

    const updated = [newEntry, ...receivedAmounts];
    saveReceivedState(updated);
    setNewReceivedName('');
    setNewReceivedAmount('');

    sendNotification('Prize Donation Received', {
      body: `₹${amount.toLocaleString('en-IN')} received from ${name}`,
      tag: `prize-donation-${newEntry.id}`,
    });
    void broadcastBackgroundPush({
      title: 'Prize Donation Received',
      body: `₹${amount.toLocaleString('en-IN')} received from ${name}`,
      tag: `prize-donation-${newEntry.id}`,
      url: '/',
    });
  };

  // Delete Received Amount
  const handleDeleteReceivedAmount = (index: number) => {
    const target = receivedAmounts[index];
    const updated = [...receivedAmounts];
    updated.splice(index, 1);
    saveReceivedState(updated);

    if (target) {
      sendNotification('Prize Donation Removed', {
        body: `Removed ₹${(Number(target.amount) || 0).toLocaleString('en-IN')} (${target.name})`
      });
    }
  };

  // Add Contact Modal Handlers
  const openContactPickerModal = (prize: PrizeItem) => {
    const track = prizeTrackingRef.current[prize.prize_no] || prizeTracking[prize.prize_no];
    const nativeFlag = isNativeCapacitorApp();
    const webSupported = isAnyContactPickerSupported();
    const sessionToken = getCachedContactsToken();

    contactModalPrizeRef.current = prize;
    setContactModalPrize(prize);
    setPickerPhone(track?.contactNumber || prize.contact_number || '');
    setPickerMultiPhones([]);
    setPickerMsg('');
    setPickerIframeBlocked(false);
    setJustPickedPhone(false);
    setContactSavedInModal(false);
    setGoogleContactsSearch('');
    setShowGoogleContactsList(false);
    setNativeContactsSearch('');
    setShowNativeContactsList(false);
    setPickerSupported(webSupported);
    setPickerInIframe(isRunningInIframe());
    setIsNativeApp(nativeFlag);
    setGoogleContactsConnected(Boolean(sessionToken));

    if (nativeFlag) {
      void checkNativeContactsPermission().then(setNativeContactsPermState);
    }
    if (sessionToken) {
      const autoExpandGoogleList = !nativeFlag && !webSupported;
      if (googleContacts.length === 0) {
        void loadGoogleContactsWithToken(sessionToken, autoExpandGoogleList);
      } else if (autoExpandGoogleList) {
        setShowGoogleContactsList(true);
      }
    }
  };

  const savePhoneNumberForPrize = async (
    prize: PrizeItem,
    rawPhone: string,
    options: { closeModal?: boolean } = {}
  ) => {
    const closeModal = options.closeModal !== false;
    const trimmed = rawPhone.trim();
    if (!trimmed) {
      setPickerMsg('Phone Number enter cheyyuka allenkil Contacts-il ninnum pick cheyyuka.');
      return;
    }

    setIsSavingContact(true);
    try {
      const formattedPhone = formatIndianPhone(trimmed) || trimmed;
      const latestMap = prizeTrackingRef.current;
      const current = latestMap[prize.prize_no] || { status: 'PENDING' as const, amount: 0 };

      const nextEntry: PrizeTrackingInfo = {
        status: current.status || 'PENDING',
        amount: Number(current.amount) || 0,
        contactNumber: formattedPhone,
      };

      const updated: PrizeTrackingMap = {
        ...latestMap,
        [prize.prize_no]: nextEntry,
      };

      pendingContactEditsRef.current[prize.prize_no] = { value: formattedPhone, ts: Date.now() };
      writeLocalContactBackup(prize.prize_no, formattedPhone);
      prizeTrackingRef.current = updated;
      setPrizeTracking(updated);
      try {
        localStorage.setItem(STORAGE_KEY_TRACKING, JSON.stringify(updated));
      } catch (e) {
        console.error('Failed saving contact tracking to localStorage', e);
      }

      if (closeModal) {
        contactModalPrizeRef.current = null;
        setContactModalPrize(null);
      } else {
        setPickerPhone(formattedPhone);
        setContactSavedInModal(true);
        setPickerMsg(`✓ "${formattedPhone}" Phone Number input-il add cheythu & save cheythu!`);
      }

      const res = await saveSinglePrizeContactToFirestore(
        prize.prize_no,
        nextEntry,
        auth.currentUser?.email || undefined
      );
      if (res.success && !res.pending) {
        setCloudSyncStatus('synced');
        if (!closeModal) {
          setPickerMsg(`✓ "${formattedPhone}" Phone Number input-il add cheythu & Firebase Cloud-ലേക്ക് save ചെയ്തു!`);
        }
        setSyncToast({
          type: 'success',
          message: `${prize.prize_no}: ${formattedPhone} Firebase Cloud-ലേക്ക് sync ചെയ്തു!`,
        });
      } else if (res.success && res.pending) {
        setCloudSyncStatus('connecting');
        if (!closeModal) {
          setPickerMsg(`✓ "${formattedPhone}" input-il add cheythu & saved (Syncing to Firebase Cloud...)`);
        }
        setSyncToast({
          type: 'success',
          message: `${prize.prize_no}: ${formattedPhone} saved (Syncing to Firebase Cloud...)`,
        });
      } else {
        setCloudSyncStatus('error');
        if (!closeModal) {
          setPickerMsg(`✓ "${formattedPhone}" locally saved (Cloud sync pending: ${res.error || 'Offline/Auth'})`);
        }
        setSyncToast({
          type: 'error',
          message: `${prize.prize_no}: ${formattedPhone} saved locally, Cloud sync error: ${res.error || 'Offline/Auth'}`,
        });
      }
      setTimeout(() => setSyncToast(null), 4000);
    } finally {
      setIsSavingContact(false);
    }
  };

  const handleRequestPhoneBookPermission = async () => {
    setPickerMsg('');
    const permRes = await requestNativeContactsPermission();
    setNativeContactsPermState(permRes.state);
    setPickerMsg(permRes.message);
    if (permRes.granted) {
      void handleLoadNativeDeviceContacts();
    }
  };

  const handleLoadNativeDeviceContacts = async () => {
    setPickerMsg('');
    setIsLoadingNativeContacts(true);
    try {
      const res = await fetchNativeDeviceContacts();
      if (isNativeCapacitorApp()) {
        void checkNativeContactsPermission().then(setNativeContactsPermState);
      }
      if (res.error) {
        setPickerMsg(res.error);
        return;
      }
      setNativeContacts(res.contacts);
      setShowNativeContactsList(true);
      if (res.contacts.length === 0) {
        setPickerMsg('Phone-il contacts kandilla.');
      }
    } finally {
      setIsLoadingNativeContacts(false);
    }
  };

  const filteredNativeContacts = useMemo(() => {
    const q = nativeContactsSearch.trim().toLowerCase();
    if (!q) return nativeContacts.slice(0, 60);
    return nativeContacts
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.phones.some((p) => p.toLowerCase().includes(q))
      )
      .slice(0, 60);
  }, [nativeContacts, nativeContactsSearch]);

  const applyPickedPhoneAndSave = async (targetPrize: PrizeItem, rawPhone: string) => {
    const cleaned = String(rawPhone || '').trim();
    const formatted = formatIndianPhone(cleaned) || cleaned;
    if (!formatted) {
      setPickerMsg('Ee contact-il phone number kandilla. Mukalil Phone Number box-il type cheyyuka.');
      phoneInputRef.current?.focus();
      return;
    }

    // Keep modal open and visibly populate the Phone Number input first, then save immediately
    contactModalPrizeRef.current = targetPrize;
    setContactModalPrize(targetPrize);
    setPickerPhone(formatted);
    setJustPickedPhone(true);
    setPickerMultiPhones([]);
    setShowNativeContactsList(false);
    setShowGoogleContactsList(false);
    setPickerMsg(`Number "${formatted}" Phone Number box-il add cheythu. Saving...`);

    setTimeout(() => {
      phoneInputRef.current?.focus();
      phoneInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 40);
    setTimeout(() => setJustPickedPhone(false), 2000);

    await savePhoneNumberForPrize(targetPrize, formatted, { closeModal: false });
  };

  const handlePickFromPhoneContacts = async () => {
    const targetPrize = contactModalPrizeRef.current || contactModalPrize;
    if (!targetPrize) return;
    setPickerMsg('');
    setPickerMultiPhones([]);
    setPickerIframeBlocked(false);
    setIsPickingContact(true);
    try {
      const result = await pickPhoneContact();
      if (isNativeCapacitorApp()) {
        void checkNativeContactsPermission().then(setNativeContactsPermState);
      }
      if (result.status === 'picked') {
        if (result.contact.allPhones.length === 1) {
          await applyPickedPhoneAndSave(targetPrize, result.contact.allPhones[0]);
          return;
        }
        if (result.contact.allPhones.length > 1) {
          contactModalPrizeRef.current = targetPrize;
          setContactModalPrize(targetPrize);
          setPickerPhone(result.contact.allPhones[0]);
          setJustPickedPhone(true);
          setContactSavedInModal(false);
          setPickerMultiPhones(result.contact.allPhones);
          setPickerMsg('Multiple numbers found. First number input-il ittu — Save Number click cheyyuka allenkil mattoru number select cheyyuka:');
          setTimeout(() => {
            phoneInputRef.current?.focus();
            phoneInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }, 40);
          setTimeout(() => setJustPickedPhone(false), 2000);
          return;
        }
        setPickerMsg(result.message);
        setTimeout(() => phoneInputRef.current?.focus(), 40);
      } else {
        if (result.status === 'unsupported' && result.inIframe) {
          setPickerIframeBlocked(true);
        }
        setPickerMsg(result.message);
      }
    } finally {
      setIsPickingContact(false);
    }
  };

  const loadGoogleContactsWithToken = async (token: string, openList = true) => {
    setIsLoadingGoogleContacts(true);
    if (openList) setPickerMsg('');
    try {
      const res = await fetchGoogleContacts(token);
      if (res.tokenExpired) {
        setGoogleContactsConnected(false);
        setShowGoogleContactsList(false);
        if (openList) {
          setPickerMsg(res.error || 'Google Contacts permission refresh cheyyuka.');
        }
        return;
      }
      if (res.error) {
        if (openList) setPickerMsg(res.error);
        return;
      }
      setGoogleContacts(res.contacts);
      if (openList) {
        setShowGoogleContactsList(true);
        if (res.contacts.length === 0) {
          setPickerMsg('Google Contacts-il phone numbers ulla contacts kandilla.');
        }
      }
    } finally {
      setIsLoadingGoogleContacts(false);
    }
  };

  const handleEnableAndLoadGoogleContacts = async (forceRefresh = false) => {
    setPickerMsg('');
    let token = getCachedContactsToken();
    if (!token) {
      setIsLoadingGoogleContacts(true);
      try {
        const authRes = await requestGoogleContactsPermission();
        if (!authRes.token) {
          if (authRes.error) setPickerMsg(authRes.error);
          return;
        }
        token = authRes.token;
        setGoogleContactsConnected(true);
      } finally {
        setIsLoadingGoogleContacts(false);
      }
    }

    if (!forceRefresh && googleContacts.length > 0) {
      setShowGoogleContactsList(true);
      return;
    }

    await loadGoogleContactsWithToken(token, true);
  };

  const filteredGoogleContacts = useMemo(() => {
    const q = googleContactsSearch.trim().toLowerCase();
    if (!q) return googleContacts.slice(0, 60);
    return googleContacts
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.phones.some((p) => p.toLowerCase().includes(q))
      )
      .slice(0, 60);
  }, [googleContacts, googleContactsSearch]);

  const handleSaveSponsorContact = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetPrize = contactModalPrizeRef.current || contactModalPrize;
    if (!targetPrize) return;
    await savePhoneNumberForPrize(targetPrize, pickerPhone);
  };

  const handleClearSponsorContact = async () => {
    const targetPrize = contactModalPrizeRef.current || contactModalPrize;
    if (!targetPrize) return;
    const savedPrizeNo = targetPrize.prize_no;
    const latestMap = prizeTrackingRef.current;
    const current = latestMap[savedPrizeNo] || { status: 'PENDING' as const, amount: 0 };
    const nextEntry: PrizeTrackingInfo = {
      status: current.status || 'PENDING',
      amount: Number(current.amount) || 0,
      contactNumber: '',
    };
    const updated: PrizeTrackingMap = {
      ...latestMap,
      [savedPrizeNo]: nextEntry,
    };

    pendingContactEditsRef.current[savedPrizeNo] = { value: '', ts: Date.now() };
    writeLocalContactBackup(savedPrizeNo, '');
    prizeTrackingRef.current = updated;
    setPrizeTracking(updated);
    try {
      localStorage.setItem(STORAGE_KEY_TRACKING, JSON.stringify(updated));
    } catch (e) {}

    contactModalPrizeRef.current = null;
    setContactModalPrize(null);
    const res = await saveSinglePrizeContactToFirestore(
      savedPrizeNo,
      nextEntry,
      auth.currentUser?.email || undefined
    );

    if (res.success && !res.pending) {
      setCloudSyncStatus('synced');
      setSyncToast({
        type: 'success',
        message: `${savedPrizeNo} contact number Firebase Cloud-ൽ നിന്നും remove ചെയ്തു.`,
      });
    } else if (res.success && res.pending) {
      setCloudSyncStatus('connecting');
      setSyncToast({
        type: 'success',
        message: `${savedPrizeNo} contact number removed (Syncing to Firebase Cloud...)`,
      });
    } else {
      setCloudSyncStatus('error');
      setSyncToast({
        type: 'error',
        message: `${savedPrizeNo} contact number removed locally, Cloud sync error: ${res.error || 'Offline/Auth'}`,
      });
    }
    setTimeout(() => setSyncToast(null), 3500);
  };

  // Categories extraction
  const categories = useMemo(() => {
    const catSet = new Set<string>();
    prizes.forEach(p => {
      catSet.add(p.prize_item.trim().toUpperCase());
    });
    return Array.from(catSet).sort();
  }, [prizes]);

  // Overall Statistics Calculations
  const stats = useMemo(() => {
    const total = prizes.length;
    let collectedCount = 0;
    let sponsorCount = 0;
    let cashCount = 0;
    let trustCount = 0;
    let cashTotalAmount = 0;
    let trustTotalAmount = 0;

    prizes.forEach(p => {
      const track = prizeTracking[p.prize_no];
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
    const percentCollected = total > 0 ? Math.round((collectedCount / total) * 100) : 0;
    const totalReceivedAmount = receivedAmounts.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    const totalCashIn = totalReceivedAmount + cashTotalAmount;
    const balanceAmount = totalCashIn - trustTotalAmount;

    return {
      total,
      collectedCount,
      sponsorCount,
      cashCount,
      trustCount,
      pendingCount,
      percentCollected,
      cashTotalAmount,
      trustTotalAmount,
      totalReceivedAmount,
      totalCashIn,
      balanceAmount
    };
  }, [prizes, prizeTracking, receivedAmounts]);

  const cashCollectedEntries = useMemo(
    () => getPrizeCashIncomeEntries(prizeTracking, prizes),
    [prizeTracking, prizes]
  );

  // Category counts map for ticker and drawer
  const categoryStatsMap = useMemo(() => {
    const map: Record<string, { total: number; collected: number }> = {};
    prizes.forEach(p => {
      const cat = p.prize_item.trim().toUpperCase();
      if (!map[cat]) map[cat] = { total: 0, collected: 0 };
      map[cat].total++;
      const track = prizeTracking[p.prize_no];
      if (track && (track.status === 'SPONSOR' || track.status === 'TRUST' || track.status === 'CASH')) {
        map[cat].collected++;
      }
    });
    return map;
  }, [prizes, prizeTracking]);

  // Filtered prizes list
  const filteredPrizes = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return prizes.filter(p => {
      const track = prizeTracking[p.prize_no] || { status: 'PENDING', amount: 0 };
      const contactNum = (track.contactNumber || p.contact_number || '').toLowerCase();
      const contactName = (track.contactName || p.contact_name || '').toLowerCase();

      const matchSearch = !q || 
        p.prize_no.toLowerCase().includes(q) ||
        p.prize_item.toLowerCase().includes(q) ||
        p.display_sponsor.toLowerCase().includes(q) ||
        p.origin_sponsor.toLowerCase().includes(q) ||
        contactNum.includes(q) ||
        contactName.includes(q);

      const catNormalized = p.prize_item.trim().toUpperCase();
      const matchCategory = selectedCategory === 'ALL' || catNormalized === selectedCategory;

      let matchStatus = true;
      if (statusFilter === 'COLLECTED') {
        matchStatus = (track.status === 'SPONSOR' || track.status === 'TRUST' || track.status === 'CASH');
      } else if (statusFilter === 'PENDING') {
        matchStatus = (track.status === 'PENDING');
      } else if (statusFilter === 'SPONSOR') {
        matchStatus = (track.status === 'SPONSOR');
      } else if (statusFilter === 'CASH') {
        matchStatus = (track.status === 'CASH');
      } else if (statusFilter === 'TRUST') {
        matchStatus = (track.status === 'TRUST');
      }

      return matchSearch && matchCategory && matchStatus;
    });
  }, [prizes, searchTerm, selectedCategory, statusFilter, prizeTracking]);

  // Export JSON Backup
  const handleExportJSON = () => {
    const backupData = {
      appName: "St. Casimir Charitable Trust — Lucky Draw 2026",
      version: "2.7",
      createdDate: new Date().toISOString(),
      prizeTracking,
      collectedPrizes: Object.fromEntries(
        (Object.entries(prizeTracking) as [string, PrizeTrackingInfo][]).map(([k, v]) => [k, v.status === 'SPONSOR' || v.status === 'TRUST' || v.status === 'CASH'])
      ),
      receivedAmounts,
      tickerSpeed,
      prizesData: INITIAL_PRIZES_DATA
    };

    const jsonStr = JSON.stringify(backupData, null, 2);
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(jsonStr);
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `StCasimir_PrizeCollection_Backup_${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  // Import JSON Backup
  const handleImportJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target?.result as string);
        if (!parsed || (!parsed.prizeTracking && !parsed.collectedPrizes)) {
          alert("Invalid backup file: Missing prize tracking structure.");
          return;
        }

        if (window.confirm(`Restore backup created on ${new Date(parsed.createdDate || Date.now()).toLocaleString()}? Existing entries will be updated with the backup file data.`)) {
          let newTracking: PrizeTrackingMap = {};
          if (parsed.prizeTracking) {
            newTracking = parsed.prizeTracking;
          } else if (parsed.collectedPrizes) {
            Object.keys(parsed.collectedPrizes).forEach(k => {
              if (parsed.collectedPrizes[k]) {
                newTracking[k] = { status: 'SPONSOR', amount: 0 };
              }
            });
          }

          saveTrackingState(newTracking);
          if (Array.isArray(parsed.receivedAmounts)) {
            saveReceivedState(parsed.receivedAmounts);
          }
          if (parsed.tickerSpeed) {
            setTickerSpeed(Number(parsed.tickerSpeed));
            localStorage.setItem(STORAGE_KEY_SPEED, parsed.tickerSpeed.toString());
          }
          sendNotification('Prize Collection Restored', {
            body: 'Prize records restored successfully from backup file'
          });
        }
      } catch (err: any) {
        sendNotification('Prize Restore Failed', {
          body: err.message || 'Error importing file'
        });
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  };

  // Reset All Records (marked with careful confirmation to prevent accidental wipe)
  const handleResetRecords = () => {
    const newTracking: PrizeTrackingMap = {};
    INITIAL_PRIZES_DATA.forEach(p => {
      const existing = prizeTracking[p.prize_no];
      newTracking[p.prize_no] = {
        status: 'PENDING',
        amount: 0,
        ...(existing?.contactNumber ? { contactNumber: existing.contactNumber } : {}),
        ...(existing?.contactName ? { contactName: existing.contactName } : {}),
      };
    });
    saveTrackingState(newTracking);
    setShowConfirmReset(false);

    sendNotification('Prize Collection Reset', {
      body: 'All prize collection statuses have been reset to PENDING'
    });
  };

  // Export PDF Report (Malayalam font shaping + Contact Number column)
  const handleExportPDF = async (type: 'all' | 'collected' | 'pending') => {
    try {
      await exportPrizeCollectionPDF({
        type,
        prizes,
        prizeTracking,
        receivedAmounts,
        stats,
      });
    } catch (err: any) {
      console.error('Failed exporting prize PDF:', err);
      setSyncToast({
        type: 'error',
        message: 'PDF export failed: ' + (err?.message || 'Unknown error'),
      });
      setTimeout(() => setSyncToast(null), 3500);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12 font-sans animate-in fade-in-50 duration-300">
      {/* Toast Notification */}
      {syncToast && typeof document !== 'undefined' && createPortal(
        <div className={cn(
          "fixed bottom-5 left-4 right-4 sm:left-auto sm:right-6 sm:max-w-sm z-[110] flex items-center gap-3 px-4 py-3 rounded-2xl shadow-xl border text-xs font-bold animate-in fade-in slide-in-from-bottom-2",
          syncToast.type === 'success' 
            ? "bg-emerald-50 text-emerald-900 border-emerald-300" 
            : "bg-rose-50 text-rose-900 border-rose-300"
        )}>
          {syncToast.type === 'success' ? (
            <ShieldCheck size={18} className="text-emerald-600 shrink-0" />
          ) : (
            <AlertTriangle size={18} className="text-rose-600 shrink-0" />
          )}
          <span>{syncToast.message}</span>
          <button 
            onClick={() => setSyncToast(null)}
            className="p-1 hover:bg-slate-200/50 rounded-lg text-slate-500 cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>,
        document.body
      )}



      {/* Page Title & Cloud Sync Live Status */}
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <h1 className="text-base sm:text-lg font-black text-slate-800 tracking-tight uppercase">Prize Collection</h1>
          <span className="bg-slate-100 text-slate-600 text-[10px] font-black uppercase px-2 py-0.5 rounded-full border border-slate-200">
            {stats.total} Prizes
          </span>
        </div>
        <div className="flex items-center gap-2">
          {cloudSyncStatus === 'synced' ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-2xs">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              Firebase Live Synced
            </span>
          ) : cloudSyncStatus === 'connecting' ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 shadow-2xs">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-spin"></span>
              Connecting Cloud...
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 shadow-2xs">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
              Offline Cache
            </span>
          )}

          <button
            onClick={handleManualCloudRefresh}
            disabled={isManualRefreshing}
            title="Refresh from Firebase Cloud Database"
            className="flex items-center gap-1 px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[10px] font-bold transition-all border border-slate-200 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={11} className={isManualRefreshing ? "animate-spin text-blue-600" : "text-slate-600"} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </div>

      {/* Dashboard KPI Stat Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {/* 1. Total */}
        <div className="bg-white p-2.5 sm:p-3 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-400 text-[10px] font-black uppercase tracking-wider">
            <span>Total Prizes</span>
            <Gift size={15} className="text-slate-600" />
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="text-lg sm:text-xl font-black text-slate-900">
              <AnimatedNumber value={stats.total} />
            </span>
            <span className="text-[10px] font-bold text-slate-400">100% Items</span>
          </div>
        </div>

        {/* 2. Collected */}
        <div className="bg-emerald-50/50 p-2.5 sm:p-3 rounded-2xl border border-emerald-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between text-emerald-800 text-[10px] font-black uppercase tracking-wider">
            <span>Collected</span>
            <CheckCircle2 size={15} className="text-emerald-600" />
          </div>
          <div className="mt-1">
            <div className="flex items-baseline justify-between">
              <span className="text-lg sm:text-xl font-black text-emerald-700">
                <AnimatedNumber value={stats.collectedCount} />
              </span>
              <span className="text-[10px] font-black text-emerald-800 bg-emerald-100 px-1.5 py-0.5 rounded">
                <AnimatedNumber value={stats.percentCollected} suffix="%" />
              </span>
            </div>
            <p className="text-[10px] font-bold text-emerald-600 mt-0.5 truncate">
              <AnimatedNumber value={stats.sponsorCount} suffix=" Sponsor" /> • <AnimatedNumber value={stats.cashCount} suffix=" Cash" /> • <AnimatedNumber value={stats.trustCount} suffix=" Trust" />
            </p>
          </div>
        </div>

        {/* 3. Pending */}
        <div className="bg-rose-50/50 p-2.5 sm:p-3 rounded-2xl border border-rose-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between text-rose-800 text-[10px] font-black uppercase tracking-wider">
            <span>Pending</span>
            <Clock size={15} className="text-rose-600" />
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="text-lg sm:text-xl font-black text-rose-700">
              <AnimatedNumber value={stats.pendingCount} />
            </span>
            <span className="text-[10px] font-black text-rose-800 bg-rose-100 px-1.5 py-0.5 rounded">
              <AnimatedNumber value={100 - stats.percentCollected} suffix="%" />
            </span>
          </div>
        </div>

        {/* 4. Trust Expense */}
        <div className="bg-teal-50/50 p-2.5 sm:p-3 rounded-2xl border border-teal-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between text-teal-800 text-[10px] font-black uppercase tracking-wider">
            <span>Trust Expense</span>
            <ShoppingCart size={15} className="text-teal-600" />
          </div>
          <div className="mt-1">
            <div className="flex items-baseline justify-between">
              <span className="text-base sm:text-lg font-black text-teal-800 truncate">
                <AnimatedNumber value={stats.trustTotalAmount} prefix="₹" />
              </span>
            </div>
            <p className="text-[10px] font-bold text-teal-600 mt-0.5 truncate">
              <AnimatedNumber value={stats.trustCount} suffix=" Items purchased" />
            </p>
          </div>
        </div>

        {/* 5. Received & Cash Collected */}
        <div className="bg-blue-50/50 p-2.5 sm:p-3 rounded-2xl border border-blue-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between text-blue-800 text-[10px] font-black uppercase tracking-wider">
            <span>Received / Cash</span>
            <HandCoins size={15} className="text-blue-600" />
          </div>
          <div className="mt-1">
            <div className="flex items-baseline justify-between">
              <span className="text-base sm:text-lg font-black text-blue-800 truncate">
                <AnimatedNumber value={stats.totalCashIn} prefix="₹" />
              </span>
            </div>
            <p className="text-[10px] font-bold text-blue-600 mt-0.5 truncate">
              {stats.cashCount > 0 || stats.cashTotalAmount > 0 ? (
                <>Cash ₹{stats.cashTotalAmount.toLocaleString('en-IN')} ({stats.cashCount}) • Ledger ₹{stats.totalReceivedAmount.toLocaleString('en-IN')}</>
              ) : (
                <AnimatedNumber value={receivedAmounts.length} suffix=" Sponsor Entries" />
              )}
            </p>
          </div>
        </div>

        {/* 6. Balance */}
        <div className="bg-purple-50/50 p-2.5 sm:p-3 rounded-2xl border border-purple-200 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between text-purple-800 text-[10px] font-black uppercase tracking-wider">
            <span>Net Balance</span>
            <Scale size={15} className="text-purple-600" />
          </div>
          <div className="mt-1">
            <div className="flex items-baseline justify-between">
              <span className={cn(
                "text-base sm:text-lg font-black truncate",
                stats.balanceAmount >= 0 ? "text-purple-800" : "text-rose-700"
              )}>
                <AnimatedNumber value={stats.balanceAmount} prefix="₹" />
              </span>
            </div>
            <p className="text-[10px] font-bold text-purple-600 mt-0.5 truncate">
              (Received + Cash) - Trust
            </p>
          </div>
        </div>
      </div>

      {/* Prize Income & Received Amounts Ledger */}
      <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 border-b border-slate-100 pb-3">
          <div className="flex items-center justify-between lg:justify-start gap-2 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <HandCoins size={19} className="text-blue-600 shrink-0" />
              <h2 className="font-black text-slate-900 text-sm sm:text-base truncate">
                Prize Income &amp; Received Ledger
              </h2>
            </div>
            <span className="bg-blue-100 text-blue-800 text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap shrink-0">
              {cashCollectedEntries.length + receivedAmounts.length} Entries
            </span>
          </div>
          <div className="grid grid-cols-2 lg:flex lg:items-center gap-1.5 sm:gap-2 w-full lg:w-auto shrink-0">
            <div className="flex items-center justify-between gap-1.5 text-[10.5px] sm:text-xs font-black text-amber-800 bg-amber-50 px-2.5 sm:px-3 py-1.5 rounded-xl border border-amber-200 whitespace-nowrap min-w-0">
              <span className="truncate">Cash Collected:</span>
              <span className="tabular-nums shrink-0">₹{stats.cashTotalAmount.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex items-center justify-between gap-1.5 text-[10.5px] sm:text-xs font-black text-emerald-800 bg-emerald-50 px-2.5 sm:px-3 py-1.5 rounded-xl border border-emerald-200 whitespace-nowrap min-w-0">
              <span className="truncate">Total Prize Income:</span>
              <span className="tabular-nums shrink-0">₹{stats.totalCashIn.toLocaleString('en-IN')}</span>
            </div>
          </div>
        </div>

        {/* Add Form */}
        <form onSubmit={handleAddReceivedAmount} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            required
            placeholder="Contributor / Sponsor Name (e.g. Joy Varghese)"
            value={newReceivedName}
            onChange={(e) => setNewReceivedName(e.target.value)}
            className="flex-1 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white"
          />
          <div className="relative sm:w-48">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">₹</span>
            <input
              type="number"
              required
              min="0"
              step="any"
              placeholder="Amount"
              value={newReceivedAmount}
              onChange={(e) => setNewReceivedAmount(e.target.value)}
              className="w-full pl-8 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-black focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white"
            />
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5 shadow-sm transition active:scale-95 cursor-pointer shrink-0"
          >
            <Plus size={15} />
            <span>Add Entry</span>
          </button>
        </form>

        {/* Entries List */}
        <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
          {cashCollectedEntries.length === 0 && receivedAmounts.length === 0 ? (
            <p className="text-xs text-slate-400 italic py-3 text-center">No prize cash or received amounts added yet.</p>
          ) : (
            <>
              {cashCollectedEntries.map((entry, idx) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-3 bg-amber-50/70 border border-amber-200/80 rounded-xl px-3.5 py-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-5 h-5 bg-amber-100 text-amber-800 rounded-full flex items-center justify-center text-[10px] font-black shrink-0">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-black text-slate-900 truncate">
                          {entry.prizeNo} • {entry.prizeItem}
                        </span>
                        <span className="text-[9px] font-black uppercase tracking-wider bg-amber-100 text-amber-800 border border-amber-200 px-1.5 py-0.5 rounded-md shrink-0">
                          Cash Collected
                        </span>
                      </div>
                      {entry.sponsorName && (
                        <p className="font-malayalam text-[11px] font-semibold text-amber-900/80 truncate mt-0.5">
                          {entry.sponsorName}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-black text-amber-900 bg-white px-2.5 py-1 rounded-lg border border-amber-200">
                      ₹{entry.amount.toLocaleString('en-IN')}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCategory('ALL');
                        setStatusFilter('CASH');
                        setSearchTerm(entry.prizeNo);
                      }}
                      className="px-2 py-1 text-[10px] font-black text-amber-800 bg-amber-100 hover:bg-amber-200 rounded-lg transition cursor-pointer"
                      title="Locate Prize"
                    >
                      View
                    </button>
                  </div>
                </div>
              ))}

              {receivedAmounts.map((entry, idx) => (
                <div 
                  key={entry.id || idx}
                  className="flex items-center justify-between gap-3 bg-blue-50/50 border border-blue-100 rounded-xl px-3.5 py-2.5"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-5 h-5 bg-blue-100 text-blue-700 rounded-full flex items-center justify-center text-[10px] font-black shrink-0">
                      {cashCollectedEntries.length + idx + 1}
                    </span>
                    <span className="text-xs font-bold text-slate-800 truncate">
                      {entry.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-xs font-black text-blue-800 bg-white px-2.5 py-1 rounded-lg border border-blue-200">
                      ₹{(Number(entry.amount) || 0).toLocaleString('en-IN')}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteReceivedAmount(idx)}
                      className="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-100 rounded-lg transition"
                      title="Delete Entry"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      </div>

      {/* Category Banner if filtered */}
      {selectedCategory !== 'ALL' && (
        <div className="bg-emerald-50 border border-emerald-200 p-3.5 rounded-2xl text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2 shadow-xs">
          <div className="flex items-center gap-2">
            <Filter size={16} className="text-emerald-700" />
            <span className="font-bold text-sm">Active Category Filter: <span className="text-emerald-800 uppercase">{selectedCategory}</span></span>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-black bg-white px-3 py-1 rounded-xl border border-emerald-200 shadow-2xs">
              Collected: {categoryStatsMap[selectedCategory]?.collected || 0} / Total: {categoryStatsMap[selectedCategory]?.total || 0}
            </span>
            <button
              onClick={() => setSelectedCategory('ALL')}
              className="px-2.5 py-1 text-[11px] font-bold text-emerald-700 hover:text-emerald-900 underline cursor-pointer"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Search, Category, Status & View Toggle Controls */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
        {/* Search Input */}
        <div className="relative">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input 
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by prize name, prize number (e.g. 1st Prize), or sponsor details..."
            className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white transition-all"
          />
          {searchTerm && (
            <button 
              onClick={() => setSearchTerm('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {/* Filters Row */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Category Dropdown */}
          <div className="flex-1 min-w-[150px]">
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-600 cursor-pointer"
            >
              <option value="ALL">All Categories ({categories.length})</option>
              {categories.map((c, i) => (
                <option key={i} value={c}>{c}</option>
              ))}
            </select>
          </div>

          {/* Status Dropdown */}
          <div className="flex-1 min-w-[150px]">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-600 cursor-pointer"
            >
              <option value="ALL">All Statuses</option>
              <option value="PENDING">Pending Only ({stats.pendingCount})</option>
              <option value="COLLECTED">Collected (All) ({stats.collectedCount})</option>
              <option value="SPONSOR">Own / Sponsor ({stats.sponsorCount})</option>
              <option value="CASH">Cash Collected ({stats.cashCount})</option>
              <option value="TRUST">Trust Purchase ({stats.trustCount})</option>
            </select>
          </div>

          {/* View Mode Toggle */}
          <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button
              onClick={() => setViewMode('grid')}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer",
                viewMode === 'grid' 
                  ? "bg-white text-emerald-800 shadow-2xs" 
                  : "text-slate-500 hover:text-slate-800"
              )}
            >
              <LayoutGrid size={14} />
              <span className="hidden sm:inline">Grid</span>
            </button>
            <button
              onClick={() => setViewMode('table')}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer",
                viewMode === 'table' 
                  ? "bg-white text-emerald-800 shadow-2xs" 
                  : "text-slate-500 hover:text-slate-800"
              )}
            >
              <TableIcon size={14} />
              <span className="hidden sm:inline">Table</span>
            </button>
          </div>
        </div>

        {/* Result counts info */}
        <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 px-1 pt-1 border-t border-slate-100">
          <span>Showing {filteredPrizes.length} of {prizes.length} prizes</span>
          <span>
            {statusFilter !== 'ALL' || selectedCategory !== 'ALL' || searchTerm ? (
              <button 
                onClick={() => {
                  setSearchTerm('');
                  setSelectedCategory('ALL');
                  setStatusFilter('ALL');
                }}
                className="text-emerald-700 hover:underline cursor-pointer"
              >
                Reset All Filters
              </button>
            ) : null}
          </span>
        </div>
      </div>

      {/* Prize Displays */}
      {filteredPrizes.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-3">
          <div className="w-12 h-12 bg-slate-100 text-slate-400 rounded-full flex items-center justify-center mx-auto">
            <Search size={22} />
          </div>
          <h3 className="text-base font-bold text-slate-800">No prizes matched your criteria</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Try adjusting your search terms or changing the category/status filters.
          </p>
          <button
            onClick={() => {
              setSearchTerm('');
              setSelectedCategory('ALL');
              setStatusFilter('ALL');
            }}
            className="px-4 py-2 bg-emerald-700 text-white rounded-xl text-xs font-bold hover:bg-emerald-800 transition"
          >
            Clear Filters
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        /* GRID VIEW */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredPrizes.map((p) => {
            const track = prizeTracking[p.prize_no] || { status: 'PENDING', amount: 0 };
            const status = track.status;
            const amount = Number(track.amount) || 0;

            let cardBorder = 'border-rose-200/90 bg-rose-50/30';
            let badgeBg = 'bg-rose-600 text-white';
            let selectBorder = 'border-rose-300 text-rose-800 bg-rose-50';

            if (status === 'SPONSOR') {
              cardBorder = 'border-blue-200/90 bg-blue-50/30';
              badgeBg = 'bg-blue-600 text-white';
              selectBorder = 'border-blue-300 text-blue-800 bg-blue-50';
            } else if (status === 'CASH') {
              cardBorder = 'border-amber-300 bg-amber-50/40 ring-1 ring-amber-200/60';
              badgeBg = 'bg-amber-600 text-white';
              selectBorder = 'border-amber-300 text-amber-900 bg-amber-50';
            } else if (status === 'TRUST') {
              cardBorder = 'border-emerald-300 bg-emerald-50/40 ring-1 ring-emerald-200/60';
              badgeBg = 'bg-emerald-600 text-white';
              selectBorder = 'border-emerald-300 text-emerald-800 bg-emerald-50';
            }

            return (
              <div 
                key={p.prize_no}
                className={cn(
                  "rounded-2xl border p-3 sm:p-3.5 flex flex-col justify-between transition-all duration-200 shadow-2xs hover:shadow-md",
                  cardBorder
                )}
              >
                <div>
                  {/* Card Header: Prize No badge & Status dropdown */}
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className={cn("text-[11px] font-black px-2 py-0.5 rounded-lg shadow-2xs tracking-tight", badgeBg)}>
                      {p.prize_no}
                    </span>

                    <select
                      value={status}
                      onChange={(e) => handleStatusChange(p.prize_no, e.target.value as any)}
                      className={cn(
                        "text-[11px] font-black rounded-lg px-2 py-1 border shadow-2xs focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer",
                        selectBorder
                      )}
                    >
                      <option value="PENDING">⏳ Pending</option>
                      <option value="SPONSOR">🎁 Own / Sponsor</option>
                      <option value="CASH">💵 Cash Collected</option>
                      <option value="TRUST">🛒 Trust Purchase</option>
                    </select>
                  </div>

                  {/* Prize Item Name */}
                  <h3 className="font-black text-slate-900 text-sm mb-2 leading-snug tracking-tight">
                    {p.prize_item}
                  </h3>

                  {/* Malayalam Display Sponsor Box */}
                  <div className="space-y-1.5 bg-white/90 backdrop-blur-xs p-2.5 rounded-xl border border-slate-200/70 shadow-2xs">
                    <div>
                      <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">
                        Display Sponsor
                      </span>
                      <p className="font-malayalam text-emerald-800 font-bold text-[11.5px] sm:text-xs leading-snug">
                        {p.display_sponsor}
                      </p>
                    </div>

                    <div className="pt-1.5 border-t border-slate-100">
                      <div className="flex items-center justify-between gap-2 mb-0.5">
                        <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">
                          Original Sponsor Details
                        </span>
                        <button
                          type="button"
                          onClick={() => openContactPickerModal(p)}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 transition cursor-pointer shrink-0"
                          title="Add Contact Number"
                        >
                          <Contact size={10} />
                          <span>{(track.contactNumber || p.contact_number) ? 'Edit Contact' : 'Add Contact'}</span>
                        </button>
                      </div>
                      <p className="font-malayalam text-slate-600 text-[10.5px] leading-snug">
                        {p.origin_sponsor}
                      </p>

                      {(track.contactNumber || p.contact_number) && (
                        <div className="mt-1.5 flex items-center justify-between gap-2 bg-emerald-50/70 border border-emerald-200/80 rounded-lg px-2 py-1">
                          <div className="min-w-0 flex items-center gap-1.5">
                            <Phone size={11} className="text-emerald-700 shrink-0" />
                            <span className="block text-[11px] font-black text-slate-900 tracking-wide truncate">
                              {track.contactNumber || p.contact_number}
                            </span>
                          </div>
                          <a
                            href={`tel:${formatTelHref(track.contactNumber || p.contact_number || '')}`}
                            title={`Call ${track.contactNumber || p.contact_number}`}
                            className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-[10px] font-black shadow-2xs transition active:scale-95 shrink-0"
                          >
                            <PhoneCall size={11} />
                            <span>Call</span>
                          </a>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Cash Collected Amount Field */}
                  {status === 'CASH' && (
                    <div className="mt-2 bg-amber-50 border border-amber-200 rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 shadow-2xs">
                      <div className="flex items-center gap-1.5 text-amber-900 font-black text-[11px] shrink-0">
                        <Banknote size={13} className="text-amber-700" />
                        <span>Cash Collected:</span>
                      </div>
                      <div className="flex items-center gap-1 flex-1 max-w-[130px]">
                        <span className="text-xs font-bold text-amber-900">₹</span>
                        <input
                          key={`${p.prize_no}-CASH-${amount}`}
                          type="number"
                          min="0"
                          step="any"
                          placeholder="Amount"
                          defaultValue={amount > 0 ? amount : ''}
                          onBlur={(e) => handlePrizeAmountChange(p.prize_no, e.target.value, 'CASH')}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              handlePrizeAmountChange(p.prize_no, (e.target as HTMLInputElement).value, 'CASH');
                            }
                          }}
                          className="w-full text-xs font-black px-2 py-0.5 bg-white border border-amber-300 rounded-lg text-amber-950 focus:outline-none focus:ring-2 focus:ring-amber-500 shadow-inner"
                        />
                      </div>
                    </div>
                  )}

                  {/* Trust Purchase Cost Field */}
                  {status === 'TRUST' && (
                    <div className="mt-2 bg-teal-50 border border-teal-200 rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 shadow-2xs">
                      <div className="flex items-center gap-1.5 text-teal-900 font-black text-[11px] shrink-0">
                        <Receipt size={13} className="text-teal-700" />
                        <span>Trust Cost:</span>
                      </div>
                      <div className="flex items-center gap-1 flex-1 max-w-[130px]">
                        <span className="text-xs font-bold text-teal-900">₹</span>
                        <input
                          key={`${p.prize_no}-TRUST-${amount}`}
                          type="number"
                          min="0"
                          step="any"
                          placeholder="Amount"
                          defaultValue={amount > 0 ? amount : ''}
                          onBlur={(e) => handlePrizeAmountChange(p.prize_no, e.target.value, 'TRUST')}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              handlePrizeAmountChange(p.prize_no, (e.target as HTMLInputElement).value, 'TRUST');
                            }
                          }}
                          className="w-full text-xs font-black px-2 py-0.5 bg-white border border-teal-300 rounded-lg text-teal-950 focus:outline-none focus:ring-2 focus:ring-teal-500 shadow-inner"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* TABLE VIEW */
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-900 text-white text-[11px] font-black uppercase tracking-wider border-b border-slate-800">
                  <th className="py-3 px-4">Prize #</th>
                  <th className="py-3 px-4">Prize Item</th>
                  <th className="py-3 px-4">Display Sponsor</th>
                  <th className="py-3 px-4">Original Details</th>
                  <th className="py-3 px-4 text-center">Status / Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPrizes.map((p) => {
                  const track = prizeTracking[p.prize_no] || { status: 'PENDING', amount: 0 };
                  const status = track.status;
                  const amount = Number(track.amount) || 0;

                  let rowBg = 'hover:bg-slate-50/80';
                  let selectBorder = 'border-rose-300 text-rose-800 bg-rose-50';

                  if (status === 'SPONSOR') {
                    rowBg = 'bg-blue-50/30 hover:bg-blue-50/60';
                    selectBorder = 'border-blue-300 text-blue-800 bg-blue-50';
                  } else if (status === 'CASH') {
                    rowBg = 'bg-amber-50/40 hover:bg-amber-50/70';
                    selectBorder = 'border-amber-300 text-amber-900 bg-amber-50';
                  } else if (status === 'TRUST') {
                    rowBg = 'bg-emerald-50/40 hover:bg-emerald-50/70';
                    selectBorder = 'border-emerald-300 text-emerald-800 bg-emerald-50';
                  }

                  return (
                    <tr key={p.prize_no} className={cn("transition-colors", rowBg)}>
                      <td className="py-3 px-4 font-black text-emerald-900 shrink-0 whitespace-nowrap">
                        {p.prize_no}
                      </td>
                      <td className="py-3 px-4 font-black text-slate-900 whitespace-nowrap">
                        {p.prize_item}
                      </td>
                      <td className="py-3 px-4 font-malayalam font-bold text-emerald-800 min-w-[200px]">
                        {p.display_sponsor}
                      </td>
                      <td className="py-3 px-4 font-malayalam text-slate-600 text-xs min-w-[210px] max-w-xs">
                        <div className="truncate" title={p.origin_sponsor}>
                          {p.origin_sponsor}
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 font-sans">
                          {(track.contactNumber || p.contact_number) ? (
                            <>
                              <span className="inline-flex items-center gap-1 text-[11px] font-black text-slate-800 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                                <Phone size={10} className="text-emerald-700 shrink-0" />
                                {track.contactNumber || p.contact_number}
                              </span>
                              <a
                                href={`tel:${formatTelHref(track.contactNumber || p.contact_number || '')}`}
                                title={`Call ${track.contactNumber || p.contact_number}`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-[10px] font-black transition active:scale-95"
                              >
                                <PhoneCall size={11} />
                                <span>Call</span>
                              </a>
                              <button
                                type="button"
                                onClick={() => openContactPickerModal(p)}
                                title="Change Contact"
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 rounded-md text-[10px] font-bold cursor-pointer"
                              >
                                <Contact size={11} />
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openContactPickerModal(p)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-md text-[10px] font-bold transition cursor-pointer"
                            >
                              <Contact size={11} />
                              <span>Add Contact</span>
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <div className="inline-flex flex-col items-center gap-1.5">
                          <select
                            value={status}
                            onChange={(e) => handleStatusChange(p.prize_no, e.target.value as any)}
                            className={cn(
                              "text-xs font-black rounded-lg px-2 py-1 border shadow-2xs focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer",
                              selectBorder
                            )}
                          >
                            <option value="PENDING">⏳ Pending</option>
                            <option value="SPONSOR">🎁 Sponsor</option>
                            <option value="CASH">💵 Cash Collected</option>
                            <option value="TRUST">🛒 Trust</option>
                          </select>

                          {(status === 'TRUST' || status === 'CASH') && (
                            <div className="flex items-center gap-1">
                              <span className={cn("text-[10px] font-bold", status === 'CASH' ? "text-amber-800" : "text-teal-800")}>₹</span>
                              <input
                                key={`${p.prize_no}-${status}-${amount}`}
                                type="number"
                                min="0"
                                step="any"
                                placeholder="Amount"
                                defaultValue={amount > 0 ? amount : ''}
                                onBlur={(e) => handlePrizeAmountChange(p.prize_no, e.target.value, status)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    handlePrizeAmountChange(p.prize_no, (e.target as HTMLInputElement).value, status);
                                  }
                                }}
                                className={cn(
                                  "w-20 text-[11px] font-black px-1.5 py-0.5 border rounded bg-white focus:outline-none focus:ring-1",
                                  status === 'CASH'
                                    ? "border-amber-300 text-amber-950 focus:ring-amber-500"
                                    : "border-teal-300 text-teal-950 focus:ring-teal-500"
                                )}
                              />
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Category Summary Modal / Drawer */}
      {showCategoryDrawer && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 bg-black/50 z-[100] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl max-h-[85vh] flex flex-col my-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Filter size={18} className="text-emerald-700" />
                <h3 className="font-black text-slate-900 text-base">Category-Wise Collected Summary</h3>
              </div>
              <button
                onClick={() => setShowCategoryDrawer(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {(Object.entries(categoryStatsMap) as [string, { total: number; collected: number }][]).map(([cat, data], idx) => {
                const pct = data.total > 0 ? Math.round((data.collected / data.total) * 100) : 0;
                return (
                  <div 
                    key={idx}
                    onClick={() => {
                      setSelectedCategory(cat);
                      setShowCategoryDrawer(false);
                    }}
                    className="flex items-center justify-between bg-slate-50 hover:bg-emerald-50/60 p-3 rounded-xl border border-slate-200 cursor-pointer transition-all"
                  >
                    <div className="min-w-0 pr-2">
                      <p className="font-bold text-slate-800 text-xs truncate uppercase">{cat}</p>
                      <p className="text-[10px] text-slate-400 font-semibold">{pct}% collected</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-black text-slate-900">
                        {data.collected} / {data.total}
                      </span>
                      <span className={cn(
                        "text-[10px] font-black px-2 py-0.5 rounded-full",
                        pct === 100 ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-700"
                      )}>
                        {pct}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-2 border-t border-slate-100 flex justify-end">
              <button
                onClick={() => setShowCategoryDrawer(false)}
                className="px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold"
              >
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Confirmation Reset Modal */}
      {showConfirmReset && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 bg-black/60 z-[100] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl my-auto">
            <div className="flex items-center gap-3 text-rose-600">
              <div className="w-10 h-10 bg-rose-100 rounded-full flex items-center justify-center shrink-0">
                <AlertTriangle size={20} />
              </div>
              <h3 className="font-black text-slate-900 text-base">Reset Prize Collection?</h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Are you sure you want to reset all 111 prizes to "Pending"? Existing received amount entries will be preserved, but all prize statuses will be reset.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShowConfirmReset(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold"
              >
                Cancel
              </button>
              <button
                onClick={handleResetRecords}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-black"
              >
                Yes, Reset Statuses
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Contact Picker Form Modal (matching attached Contact Picker HTML + Google Contacts Permission) */}
      {contactModalPrize && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 bg-black/60 z-[100] flex items-center justify-center p-4 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setContactModalPrize(null);
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl p-5 sm:p-6 border border-slate-200 w-full max-w-md space-y-3 my-auto max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <span className="inline-block text-[10px] font-black uppercase px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 mb-1">
                  {contactModalPrize.prize_no} • {contactModalPrize.prize_item}
                </span>
                <h2 className="text-xl font-bold text-slate-800">Add Contact Number</h2>
                <p className="text-sm text-slate-500">Phone book-il ninno Google Contacts-il ninno number edukkuka</p>
              </div>
              <button
                type="button"
                onClick={() => setContactModalPrize(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer shrink-0"
                aria-label="Close Add Contact"
              >
                <X size={18} />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Original Sponsor Details
              </span>
              <p className="font-malayalam text-xs text-slate-700 font-semibold mt-0.5 leading-relaxed">
                {contactModalPrize.origin_sponsor}
              </p>
            </div>

            <form onSubmit={handleSaveSponsorContact} noValidate className="space-y-2.5">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-sm font-medium text-slate-700">Phone Number</label>
                  {contactSavedInModal && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                      <CheckCircle2 size={12} /> Saved
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Phone size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      ref={phoneInputRef}
                      type="tel"
                      value={pickerPhone}
                      onChange={(e) => {
                        setPickerPhone(e.target.value);
                        setContactSavedInModal(false);
                      }}
                      placeholder="10-digit Mobile Number"
                      className={cn(
                        "w-full pl-9 pr-3 py-2 rounded-xl border text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-600 transition-colors",
                        justPickedPhone
                          ? "border-emerald-500 ring-2 ring-emerald-500 bg-emerald-50/60 text-emerald-950"
                          : "border-slate-300 bg-white text-slate-900"
                      )}
                    />
                  </div>
                  {pickerPhone.trim() && (
                    <a
                      href={`tel:${formatTelHref(pickerPhone)}`}
                      title={`Call ${pickerPhone}`}
                      className="p-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl transition shrink-0"
                    >
                      <PhoneCall size={16} />
                    </a>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={isSavingContact}
                  className="flex-1 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-medium py-2.5 px-4 rounded-xl transition cursor-pointer"
                >
                  {isSavingContact ? 'Saving...' : 'Save Number'}
                </button>
                {contactSavedInModal && (
                  <button
                    type="button"
                    onClick={() => setContactModalPrize(null)}
                    className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm rounded-xl transition cursor-pointer"
                  >
                    Done
                  </button>
                )}
                {(prizeTracking[contactModalPrize.prize_no]?.contactNumber || contactModalPrize.contact_number) && (
                  <button
                    type="button"
                    onClick={handleClearSponsorContact}
                    disabled={isSavingContact}
                    className="px-3.5 py-2.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs rounded-xl transition cursor-pointer disabled:opacity-60"
                    title="Remove saved contact number"
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            </form>

            {pickerMsg && (
              <div className="text-xs bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg p-2.5 font-medium space-y-2">
                <p>{pickerMsg}</p>
                {pickerIframeBlocked && pickerInIframe && typeof window !== 'undefined' && (
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-[11px] font-bold transition"
                  >
                    <ExternalLink size={12} />
                    <span>Open in Chrome Tab (Phone Book Picker)</span>
                  </a>
                )}
              </div>
            )}

            {pickerMultiPhones.length > 1 && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-2.5 space-y-1.5">
                <p className="text-[11px] font-bold text-emerald-900">Select phone number to add:</p>
                <div className="flex flex-wrap gap-1.5">
                  {pickerMultiPhones.map((num, idx) => (
                    <button
                      key={idx}
                      type="button"
                      disabled={isSavingContact}
                      onClick={() => void applyPickedPhoneAndSave(contactModalPrize, num)}
                      className={cn(
                        "px-3 py-1.5 rounded-lg text-xs font-black border cursor-pointer transition disabled:opacity-50",
                        pickerPhone === num
                          ? "bg-emerald-600 text-white border-emerald-600"
                          : "bg-white text-slate-800 border-emerald-200 hover:bg-emerald-100"
                      )}
                    >
                      {num}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 1. Native / Android Chrome Phone Contacts Picker */}
            <div className="space-y-2 pt-1 border-t border-slate-100">
              {isNativeApp && nativeContactsPermState !== 'granted' && (
                <button
                  type="button"
                  onClick={() => void handleRequestPhoneBookPermission()}
                  className="w-full bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-bold text-xs py-2.5 px-3 rounded-xl flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <Contact size={15} className="text-amber-700" />
                  <span>
                    {nativeContactsPermState === 'denied'
                      ? 'Allow Phone Book Permission (Open Settings if Blocked)'
                      : 'Allow Phone Book Permission (Contacts)'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={handlePickFromPhoneContacts}
                disabled={isPickingContact}
                className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-medium py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 transition active:scale-99 cursor-pointer"
              >
                <Contact size={17} />
                <span>{isPickingContact ? 'Opening Phone Contacts...' : 'Pick from Phone Contacts'}</span>
              </button>

              {isNativeApp && (
                <button
                  type="button"
                  onClick={() => {
                    if (showNativeContactsList) {
                      setShowNativeContactsList(false);
                    } else {
                      void handleLoadNativeDeviceContacts();
                    }
                  }}
                  disabled={isLoadingNativeContacts}
                  className="w-full bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-xs py-2 px-3 rounded-xl flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
                >
                  <Search size={14} />
                  <span>
                    {isLoadingNativeContacts
                      ? 'Loading Device Contacts...'
                      : showNativeContactsList
                        ? 'Hide Device Contacts List'
                        : 'Search Phone Contacts List'}
                  </span>
                </button>
              )}

              {showNativeContactsList && (
                <div className="bg-slate-50 border border-emerald-200 rounded-xl p-2.5 space-y-2">
                  <div className="relative">
                    <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={nativeContactsSearch}
                      onChange={(e) => setNativeContactsSearch(e.target.value)}
                      placeholder="Search phone contacts by name or number..."
                      className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <div className="max-h-44 overflow-y-auto space-y-1.5 pr-0.5">
                    {filteredNativeContacts.length === 0 ? (
                      <p className="text-[11px] text-slate-500 text-center py-3">
                        No matching phone contacts found.
                      </p>
                    ) : (
                      filteredNativeContacts.map((item) => (
                        <div
                          key={item.id}
                          className="bg-white border border-slate-200 rounded-lg p-2 flex flex-col gap-1.5"
                        >
                          <span className="text-[11px] font-bold text-slate-700 truncate">
                            {item.name}
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {item.phones.map((phone, pIdx) => (
                              <button
                                key={pIdx}
                                type="button"
                                disabled={isSavingContact}
                                onClick={() => void applyPickedPhoneAndSave(contactModalPrize, phone)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 hover:bg-emerald-600 text-emerald-800 hover:text-white border border-emerald-200 rounded-md text-xs font-black transition cursor-pointer disabled:opacity-50"
                              >
                                <Phone size={11} />
                                <span>{phone}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* 2. Google Contacts Searchable Picker (uses single-login Google session) */}
            <div className="space-y-2">
              {!googleContactsConnected ? (
                <button
                  type="button"
                  onClick={() => void handleEnableAndLoadGoogleContacts(true)}
                  disabled={isLoadingGoogleContacts}
                  className="w-full bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 shadow-2xs font-medium py-2.5 px-4 rounded-xl flex items-center justify-center gap-2.5 transition cursor-pointer disabled:opacity-60"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                    <path fill="none" d="M0 0h48v48H0z" />
                  </svg>
                  <span className="text-sm font-semibold truncate">
                    {isLoadingGoogleContacts
                      ? 'Loading Google Contacts...'
                      : auth.currentUser?.email
                        ? `Refresh Google Contacts (${auth.currentUser.email})`
                        : 'Load Google Contacts'}
                  </span>
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (showGoogleContactsList) {
                        setShowGoogleContactsList(false);
                      } else {
                        void handleEnableAndLoadGoogleContacts(false);
                      }
                    }}
                    disabled={isLoadingGoogleContacts}
                    className="flex-1 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 font-bold text-xs py-2.5 px-3 rounded-xl flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
                  >
                    <Contact size={15} />
                    <span>
                      {isLoadingGoogleContacts
                        ? 'Loading Google Contacts...'
                        : showGoogleContactsList
                          ? 'Hide Google Contacts'
                          : 'Pick from Google Contacts'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleEnableAndLoadGoogleContacts(true)}
                    disabled={isLoadingGoogleContacts}
                    title="Refresh Google Contacts"
                    className="p-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded-xl cursor-pointer disabled:opacity-60 shrink-0"
                  >
                    <RefreshCw size={15} className={isLoadingGoogleContacts ? 'animate-spin' : ''} />
                  </button>
                </div>
              )}

              {showGoogleContactsList && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-2">
                  <div className="relative">
                    <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={googleContactsSearch}
                      onChange={(e) => setGoogleContactsSearch(e.target.value)}
                      placeholder="Search Google contacts by name or number..."
                      className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div className="max-h-44 overflow-y-auto space-y-1.5 pr-0.5">
                    {filteredGoogleContacts.length === 0 ? (
                      <p className="text-[11px] text-slate-500 text-center py-3">
                        No matching contacts with phone numbers found.
                      </p>
                    ) : (
                      filteredGoogleContacts.map((item) => (
                        <div
                          key={item.id}
                          className="bg-white border border-slate-200 rounded-lg p-2 flex flex-col gap-1.5"
                        >
                          <span className="text-[11px] font-bold text-slate-700 truncate">
                            {item.name}
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {item.phones.map((phone, pIdx) => (
                              <button
                                key={pIdx}
                                type="button"
                                disabled={isSavingContact}
                                onClick={() => void applyPickedPhoneAndSave(contactModalPrize, phone)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 hover:bg-emerald-600 text-emerald-800 hover:text-white border border-emerald-200 rounded-md text-xs font-black transition cursor-pointer disabled:opacity-50"
                              >
                                <Phone size={11} />
                                <span>{phone}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {((!pickerSupported && !showGoogleContactsList && !showNativeContactsList) || pickerIframeBlocked) && pickerInIframe && typeof window !== 'undefined' && (
              <div className="text-xs bg-amber-50 text-amber-900 border border-amber-200 rounded-lg p-2.5 space-y-2 leading-relaxed">
                <p>
                  Embedded preview frame-il direct Phone Book Picker browser security block cheyyum. Google Contacts use cheyyukayo direct Chrome tab-il open cheyyukayo cheyyam:
                </p>
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-[11px] font-bold transition"
                >
                  <ExternalLink size={12} />
                  <span>Open in Chrome Tab (Phone Book Picker)</span>
                </a>
              </div>
            )}

            {!pickerSupported && !pickerInIframe && !showGoogleContactsList && !showNativeContactsList && (
              <div className="text-xs bg-amber-50 text-amber-800 border border-amber-200 rounded-lg p-2.5 leading-relaxed">
                Ee browser-il direct Phone Book Picker support illa. Google Contacts vazhi pick cheyyukayo mukalil number type cheythu Save cheyyukayo cheyyam.
              </div>
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
