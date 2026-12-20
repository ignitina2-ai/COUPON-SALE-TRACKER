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
  Banknote,
  Share2,
  Loader2,
  ChevronRight
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { INITIAL_PRIZES_DATA, PrizeItem, PrizeTrackingInfo, PrizeTrackingMap, ReceivedAmountEntry } from '@/data/prizesData';
import { exportPrizeCollectionPDF, sharePrizeSummaryPdf } from '@/lib/prizePdfExport';
import { sharePrizeDetailCard } from '@/utils/shareUtils';
import { cn } from '@/lib/utils';
import AnimatedNumber from './AnimatedNumber';
import { 
  savePrizeStateToFirestore, 
  savePrizeStateFieldsToFirestore,
  saveSinglePrizeTrackingToFirestore,
  subscribeToPrizeState, 
  fetchPrizeStateFromFirestore,
  syncPrizeCollectionToGoogleSheet, 
  syncPrizeCollectionViaWebhook,
  emitPrizeTrackingUpdated,
  getPrizeCashIncomeEntries
} from '@/lib/prizeSync';
import { getCachedAccessToken, setCachedSessionOAuthToken, getCachedContactsToken, auth, db, driveGoogleProvider } from '@/lib/firebase';
import { signInWithPopup, GoogleAuthProvider, onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc, setDoc, onSnapshot } from 'firebase/firestore';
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
const STORAGE_KEY_DIRTY_PRIZES = 'stCasimirLuckyDraw2026_dirtyPrizes';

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

function readDirtyPrizesMap(): PrizeTrackingMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_DIRTY_PRIZES);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeDirtyPrizeBackup(prizeNo: string, entry: PrizeTrackingInfo) {
  try {
    const current = readDirtyPrizesMap();
    current[prizeNo] = entry;
    localStorage.setItem(STORAGE_KEY_DIRTY_PRIZES, JSON.stringify(current));
  } catch (e) {
    console.warn('Failed updating dirty prize backup', e);
  }
}

function clearDirtyPrizeBackup(prizeNo: string) {
  try {
    const current = readDirtyPrizesMap();
    if (prizeNo in current) {
      delete current[prizeNo];
      localStorage.setItem(STORAGE_KEY_DIRTY_PRIZES, JSON.stringify(current));
    }
  } catch (e) {
    console.warn('Failed clearing dirty prize backup', e);
  }
}

interface CategoryCardTheme {
  card: string;
  control: string;
  swatch: string;
}

const CATEGORY_CARD_THEMES: Record<string, CategoryCardTheme> = {
  'SCOOTER (HONDA ACTIVA)': {
    card: 'bg-[#0A3C6E] border-[#38BDF8]/65 hover:border-[#7DD3FC]',
    control: 'bg-[#072B50]',
    swatch: 'bg-[#0A3C6E]',
  },
  '1 TON SPLIT A/C': {
    card: 'bg-[#0E5A8A] border-[#7DD3FC]/65 hover:border-[#BAE6FD]',
    control: 'bg-[#094063]',
    swatch: 'bg-[#0E5A8A]',
  },
  '32" LED SMART TV': {
    card: 'bg-[#5C3422] border-[#FDBA74]/65 hover:border-[#FED7AA]',
    control: 'bg-[#422416]',
    swatch: 'bg-[#5C3422]',
  },
  'WASHING MACHINE': {
    card: 'bg-[#2B327E] border-[#818CF8]/70 hover:border-[#A5B4FC]',
    control: 'bg-[#1E235C]',
    swatch: 'bg-[#2B327E]',
  },
  'CYCLE': {
    card: 'bg-[#15438C] border-[#60A5FA]/70 hover:border-[#93C5FD]',
    control: 'bg-[#0E3066]',
    swatch: 'bg-[#15438C]',
  },
  'MIXER GRINDER': {
    card: 'bg-[#7E1D5B] border-[#F472B6]/65 hover:border-[#F9A8D4]',
    control: 'bg-[#5D1342]',
    swatch: 'bg-[#7E1D5B]',
  },
  '1 BAG RICE (50 KG)': {
    card: 'bg-[#135E3D] border-[#34D399]/70 hover:border-[#6EE7B7]',
    control: 'bg-[#0C432B]',
    swatch: 'bg-[#135E3D]',
  },
  'GIFT BOX': {
    card: 'bg-[#7D4B0E] border-[#FBBF24]/70 hover:border-[#FDE68A]',
    control: 'bg-[#5B3507]',
    swatch: 'bg-[#7D4B0E]',
  },
  'GRINDER': {
    card: 'bg-[#662148] border-[#E879F9]/65 hover:border-[#F0ABFC]',
    control: 'bg-[#4A1634]',
    swatch: 'bg-[#662148]',
  },
  'PEDESTAL FAN': {
    card: 'bg-[#0F5E66] border-[#2DD4BF]/70 hover:border-[#5EEAD4]',
    control: 'bg-[#0A434A]',
    swatch: 'bg-[#0F5E66]',
  },
  'AIR FRYER': {
    card: 'bg-[#1F572B] border-[#4ADE80]/65 hover:border-[#86EFAC]',
    control: 'bg-[#153E1E]',
    swatch: 'bg-[#1F572B]',
  },
  'THERMAL COOKER': {
    card: 'bg-[#701B24] border-[#F87171]/65 hover:border-[#FCA5A5]',
    control: 'bg-[#501118]',
    swatch: 'bg-[#701B24]',
  },
  'CEILING FAN': {
    card: 'bg-[#933E14] border-[#FB923C]/70 hover:border-[#FDBA74]',
    control: 'bg-[#6E2C0C]',
    swatch: 'bg-[#933E14]',
  },
  'GAS STOVE': {
    card: 'bg-[#8E1D35] border-[#FB7185]/70 hover:border-[#FDA4AF]',
    control: 'bg-[#691225]',
    swatch: 'bg-[#8E1D35]',
  },
  'BP APPARATUS & GLUCOMETER': {
    card: 'bg-[#1E4C5E] border-[#67E8F9]/65 hover:border-[#A5F3FC]',
    control: 'bg-[#133644]',
    swatch: 'bg-[#1E4C5E]',
  },
  'TROLLEY BAG': {
    card: 'bg-[#522B83] border-[#A78BFA]/70 hover:border-[#C4B5FD]',
    control: 'bg-[#3B1D61]',
    swatch: 'bg-[#522B83]',
  },
  'MICROWAVE OVEN': {
    card: 'bg-[#3E5918] border-[#A3E635]/65 hover:border-[#BEF264]',
    control: 'bg-[#2B400E]',
    swatch: 'bg-[#3E5918]',
  },
  '5 LTRS PRESSURE COOKER': {
    card: 'bg-[#6B4E12] border-[#FCD34D]/65 hover:border-[#FDE68A]',
    control: 'bg-[#4D370A]',
    swatch: 'bg-[#6B4E12]',
  },
  'ELECTRIC KETTLE': {
    card: 'bg-[#364152] border-[#94A3B8]/70 hover:border-[#CBD5E1]',
    control: 'bg-[#252D3B]',
    swatch: 'bg-[#364152]',
  },
  'INDUCTION STOVE': {
    card: 'bg-[#13557A] border-[#38BDF8]/65 hover:border-[#7DD3FC]',
    control: 'bg-[#0C3D59]',
    swatch: 'bg-[#13557A]',
  },
  '3 BURNER GAS STOVE': {
    card: 'bg-[#802C20] border-[#FCA5A5]/65 hover:border-[#FECACA]',
    control: 'bg-[#5D1E15]',
    swatch: 'bg-[#802C20]',
  },
  'FRIDGE (DOUBLE DOOR)': {
    card: 'bg-[#3E245E] border-[#C4B5FD]/65 hover:border-[#DDD6FE]',
    control: 'bg-[#2B1743]',
    swatch: 'bg-[#3E245E]',
  },
};

const FALLBACK_CATEGORY_THEMES: CategoryCardTheme[] = Object.values(CATEGORY_CARD_THEMES);

function getPrizeCategoryTheme(prizeItem: string): CategoryCardTheme {
  const key = (prizeItem || '').trim().toUpperCase();
  if (CATEGORY_CARD_THEMES[key]) {
    return CATEGORY_CARD_THEMES[key];
  }
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_CATEGORY_THEMES[hash % FALLBACK_CATEGORY_THEMES.length];
}

const PRIZE_STATUS_THEMES: Record<
  'PENDING' | 'SPONSOR' | 'CASH' | 'TRUST',
  {
    headerBg: string;
    controlBg: string;
    badgeBg: string;
    modalCardBorder: string;
    label: string;
  }
> = {
  PENDING: {
    headerBg: 'bg-rose-600 border-b border-rose-300/45',
    controlBg: 'bg-rose-700 hover:bg-rose-800 border-white/40 text-white',
    badgeBg: 'bg-rose-800/80 text-white ring-1 ring-white/30',
    modalCardBorder: 'border-rose-200',
    label: 'Pending',
  },
  SPONSOR: {
    headerBg: 'bg-[#1783C1] border-b border-sky-200/45',
    controlBg: 'bg-[#0e6aa0] hover:bg-[#0b5885] border-white/40 text-white',
    badgeBg: 'bg-[#0A3C6E]/75 text-white ring-1 ring-white/30',
    modalCardBorder: 'border-sky-200',
    label: 'Own / Sponsor Received',
  },
  CASH: {
    headerBg: 'bg-emerald-600 border-b border-emerald-200/45',
    controlBg: 'bg-emerald-700 hover:bg-emerald-800 border-white/40 text-white',
    badgeBg: 'bg-emerald-800/80 text-white ring-1 ring-white/30',
    modalCardBorder: 'border-emerald-200',
    label: 'Cash Collected',
  },
  TRUST: {
    headerBg: 'bg-orange-600 border-b border-orange-200/45',
    controlBg: 'bg-orange-700 hover:bg-orange-800 border-white/40 text-white',
    badgeBg: 'bg-orange-800/80 text-white ring-1 ring-white/30',
    modalCardBorder: 'border-orange-200',
    label: 'Trust Purchase',
  },
};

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
  const [isMobileView, setIsMobileView] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [showCategoryDrawer, setShowCategoryDrawer] = useState(false);
  const [showConfirmReset, setShowConfirmReset] = useState(false);
  const [sharingPrizeNo, setSharingPrizeNo] = useState<string | null>(null);
  const [isSharingDetailModal, setIsSharingDetailModal] = useState(false);

  // Interactive KPI Card Detail Modal state
  type KpiCardKey = 'TOTAL' | 'COLLECTED' | 'PENDING' | 'TRUST' | 'RECEIVED' | 'BALANCE';
  const [activeDetailCard, setActiveDetailCard] = useState<KpiCardKey | null>(null);
  const [detailModalSearch, setDetailModalSearch] = useState('');
  const [detailTotalSubTab, setDetailTotalSubTab] = useState<'LIST' | 'CATEGORIES'>('LIST');
  const [detailCollectedSubTab, setDetailCollectedSubTab] = useState<'ALL' | 'SPONSOR' | 'CASH' | 'TRUST'>('ALL');
  const [detailReceivedSubTab, setDetailReceivedSubTab] = useState<'ALL' | 'CASH' | 'LEDGER'>('ALL');

  const openKpiDetailModal = (card: KpiCardKey) => {
    setDetailModalSearch('');
    setDetailTotalSubTab('LIST');
    setDetailCollectedSubTab('ALL');
    setDetailReceivedSubTab('ALL');
    setActiveDetailCard(card);
  };

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 767px)');
    const update = () => setIsMobileView(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  const effectiveViewMode = isMobileView ? 'grid' : viewMode;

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
  const [amountDrafts, setAmountDrafts] = useState<Record<string, string>>({});
  const amountDraftsRef = useRef<Record<string, string>>({});
  const amountDebounceTimersRef = useRef<Record<string, number>>({});
  const amountDraftModesRef = useRef<Record<string, 'TRUST' | 'CASH'>>({});
  const prizeTrackingRef = useRef<PrizeTrackingMap>({});
  const receivedAmountsRef = useRef<ReceivedAmountEntry[]>([]);
  const contactModalPrizeRef = useRef<PrizeItem | null>(null);
  const pendingContactEditsRef = useRef<Record<string, { value: string; ts: number }>>({});
  const pendingTrackingEditsRef = useRef<Record<string, { entry: PrizeTrackingInfo; ts: number }>>({});
  const pendingReceivedSyncRef = useRef<{ entries: ReceivedAmountEntry[]; ts: number } | null>(null);
  const phoneInputRef = useRef<HTMLInputElement | null>(null);

  // Prize Income & Received Ledger auto-scroll refs & state
  const [isLedgerAutoScrollEnabled] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return false;
    }
    return true;
  });
  const [isLedgerOverflowing, setIsLedgerOverflowing] = useState<boolean>(false);
  const ledgerScrollContainerRef = useRef<HTMLDivElement | null>(null);
  const ledgerPrimaryListRef = useRef<HTMLDivElement | null>(null);
  const ledgerPauseUntilRef = useRef<number>(0);
  const ledgerIsInteractingRef = useRef<boolean>(false);
  const ledgerScrollPosRef = useRef<number>(0);
  const ledgerPrimaryHeightRef = useRef<number>(0);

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
    if (!contactModalPrize && !activeDetailCard) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [contactModalPrize, activeDetailCard]);

  useEffect(() => {
    if (!activeDetailCard) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !contactModalPrize) {
        setActiveDetailCard(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeDetailCard, contactModalPrize]);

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

      // Ensure all prizes have a valid tracking object, merge dirty unsynced edits and local contact backup
      const localContacts = readLocalContactsMap();
      const dirtyPrizes = readDirtyPrizesMap();
      INITIAL_PRIZES_DATA.forEach(p => {
        if (dirtyPrizes[p.prize_no]) {
          parsedTracking[p.prize_no] = {
            status: dirtyPrizes[p.prize_no].status || 'PENDING',
            amount: Number(dirtyPrizes[p.prize_no].amount) || 0,
            ...dirtyPrizes[p.prize_no],
          };
          pendingTrackingEditsRef.current[p.prize_no] = {
            entry: parsedTracking[p.prize_no],
            ts: Date.now(),
          };
        }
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

  // Flush any uncommitted typed amount drafts on unmount so switching pages never drops an input
  useEffect(() => {
    return () => {
      Object.keys(amountDebounceTimersRef.current).forEach((k) => {
        window.clearTimeout(amountDebounceTimersRef.current[k]);
      });
      const drafts = amountDraftsRef.current;
      const keys = Object.keys(drafts);
      if (keys.length === 0) return;

      const latestMap = { ...prizeTrackingRef.current };
      const toSync: { prizeNo: string; entry: PrizeTrackingInfo }[] = [];

      keys.forEach((prizeNo) => {
        const raw = drafts[prizeNo];
        if (raw === undefined) return;
        const parsed = parseFloat(raw);
        const validAmount = isNaN(parsed) || parsed < 0 ? 0 : parsed;
        const mode = amountDraftModesRef.current[prizeNo] || 'CASH';
        const current = latestMap[prizeNo] || { status: mode, amount: 0 };
        if ((Number(current.amount) || 0) !== validAmount) {
          const nextEntry: PrizeTrackingInfo = {
            ...current,
            status: current.status === 'TRUST' || current.status === 'CASH' ? current.status : mode,
            amount: validAmount,
            updatedAt: new Date().toISOString(),
          };
          latestMap[prizeNo] = nextEntry;
          writeDirtyPrizeBackup(prizeNo, nextEntry);
          toSync.push({ prizeNo, entry: nextEntry });
        }
      });

      if (toSync.length > 0) {
        try {
          localStorage.setItem(STORAGE_KEY_TRACKING, JSON.stringify(latestMap));
        } catch {}
        emitPrizeTrackingUpdated(latestMap);
        if (auth.currentUser) {
          toSync.forEach(({ prizeNo, entry }) => {
            void saveSinglePrizeTrackingToFirestore(
              prizeNo,
              entry,
              auth.currentUser?.email || undefined
            ).then((res) => {
              if (res.success && !res.pending) {
                clearDirtyPrizeBackup(prizeNo);
              }
            });
          });
        }
      }
    };
  }, []);

  // 1.5 Load Google Sheet configuration & Realtime Firestore sync
  useEffect(() => {
    const unsubDriveConfig = onSnapshot(doc(db, 'settings', 'driveSyncConfig'), (snap) => {
      if (snap.exists()) {
        const d = snap.data() as DriveSyncConfig;
        if (d.sheetLink) {
          setSheetLink(d.sheetLink);
          try { localStorage.setItem('cached_prize_sheet_link', d.sheetLink); } catch (e) {}
        }
      }
    }, (err) => {
      console.warn('Drive config listener notice:', err);
    });

    const entriesMatch = (a?: PrizeTrackingInfo, b?: PrizeTrackingInfo) => {
      if (!a || !b) return false;
      return (
        a.status === b.status &&
        (Number(a.amount) || 0) === (Number(b.amount) || 0) &&
        (a.contactNumber ?? '') === (b.contactNumber ?? '')
      );
    };

    const unsub = subscribeToPrizeState(
      (cloudData) => {
        setCloudSyncStatus('synced');
        if (cloudData.tracking && Object.keys(cloudData.tracking).length > 0) {
          const localContacts = readLocalContactsMap();
          const dirtyPrizes = readDirtyPrizesMap();
          const now = Date.now();
          const updatedMap: PrizeTrackingMap = {};
          const unsyncedEntriesToPush: PrizeTrackingMap = {};
          INITIAL_PRIZES_DATA.forEach(p => {
            const cloudEntry = cloudData.tracking[p.prize_no];
            const baseEntry: PrizeTrackingInfo = cloudEntry || { status: 'PENDING' as const, amount: 0 };
            const pendingTracking = pendingTrackingEditsRef.current[p.prize_no];
            const dirtyEntry = dirtyPrizes[p.prize_no];
            const pendingContact = pendingContactEditsRef.current[p.prize_no];

            // 1. Protect any in-flight or locally dirty prize edit from being overwritten by stale snapshots
            const activeLocalEdit =
              pendingTracking && now - pendingTracking.ts < 120000
                ? pendingTracking.entry
                : dirtyEntry;

            if (activeLocalEdit) {
              if (cloudEntry && entriesMatch(cloudEntry, activeLocalEdit)) {
                delete pendingTrackingEditsRef.current[p.prize_no];
                clearDirtyPrizeBackup(p.prize_no);
                updatedMap[p.prize_no] = baseEntry;
              } else {
                updatedMap[p.prize_no] = activeLocalEdit;
                if (dirtyEntry && (!pendingTracking || now - pendingTracking.ts > 4500)) {
                  unsyncedEntriesToPush[p.prize_no] = activeLocalEdit;
                }
              }
              return;
            }

            if (pendingContact && now - pendingContact.ts < 60000) {
              if (cloudEntry && cloudEntry.contactNumber === pendingContact.value) {
                delete pendingContactEditsRef.current[p.prize_no];
                updatedMap[p.prize_no] = baseEntry;
              } else {
                updatedMap[p.prize_no] = {
                  ...baseEntry,
                  contactNumber: pendingContact.value,
                };
              }
              return;
            }

            // If cloud has a contactNumber field explicitly (including '' when cleared), keep cloud;
            // otherwise preserve locally saved backup contactNumber and push it to Firestore.
            if (cloudEntry && cloudEntry.contactNumber !== undefined) {
              updatedMap[p.prize_no] = baseEntry;
              if (cloudEntry.contactNumber !== localContacts[p.prize_no]) {
                writeLocalContactBackup(p.prize_no, cloudEntry.contactNumber);
              }
            } else if (typeof localContacts[p.prize_no] === 'string' && localContacts[p.prize_no].trim() !== '') {
              const mergedEntry = {
                ...baseEntry,
                contactNumber: localContacts[p.prize_no],
              };
              updatedMap[p.prize_no] = mergedEntry;
              unsyncedEntriesToPush[p.prize_no] = mergedEntry;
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

          // Push any local-only or unsynced dirty prize entries up to Firebase once signed in
          if (auth.currentUser && Object.keys(unsyncedEntriesToPush).length > 0) {
            Object.entries(unsyncedEntriesToPush).forEach(([prizeNo, entry]) => {
              void saveSinglePrizeTrackingToFirestore(
                prizeNo,
                entry,
                auth.currentUser?.email || undefined
              ).then((res) => {
                if (res.success && !res.pending) {
                  clearDirtyPrizeBackup(prizeNo);
                }
              });
            });
          }
        }
        if (Array.isArray(cloudData.receivedAmounts)) {
          const pendingRec = pendingReceivedSyncRef.current;
          if (pendingRec && Date.now() - pendingRec.ts < 60000) {
            const sameLen = pendingRec.entries.length === cloudData.receivedAmounts.length;
            const sameJson = sameLen && JSON.stringify(pendingRec.entries) === JSON.stringify(cloudData.receivedAmounts);
            if (sameJson) {
              pendingReceivedSyncRef.current = null;
            } else {
              return;
            }
          }
          receivedAmountsRef.current = cloudData.receivedAmounts;
          setReceivedAmounts(cloudData.receivedAmounts);
          try {
            localStorage.setItem(STORAGE_KEY_RECEIVED, JSON.stringify(cloudData.receivedAmounts));
          } catch (e) {}
        }
        if (typeof cloudData.tickerSpeed === 'number' && cloudData.tickerSpeed >= 5 && cloudData.tickerSpeed <= 90) {
          setTickerSpeed(cloudData.tickerSpeed);
          try {
            localStorage.setItem(STORAGE_KEY_SPEED, cloudData.tickerSpeed.toString());
          } catch (e) {}
        }
        if (cloudData.lastSheetSyncTime) {
          setLastSyncedTime(cloudData.lastSheetSyncTime);
          try { localStorage.setItem('prize_last_sheet_sync_time', cloudData.lastSheetSyncTime); } catch (e) {}
        }
        if (cloudData.sheetLink) {
          setSheetLink(cloudData.sheetLink);
          try { localStorage.setItem('cached_prize_sheet_link', cloudData.sheetLink); } catch (e) {}
        }
      },
      // On empty cloud document, seed Firestore ONLY IF local actually has real collections!
      () => {
        setCloudSyncStatus('synced');
        try {
          const localTracking = localStorage.getItem(STORAGE_KEY_TRACKING);
          const localReceived = localStorage.getItem(STORAGE_KEY_RECEIVED);
          const localSpeed = localStorage.getItem(STORAGE_KEY_SPEED);
          const parsedT: PrizeTrackingMap = localTracking ? JSON.parse(localTracking) : {};
          const parsedR: ReceivedAmountEntry[] = localReceived ? JSON.parse(localReceived) : [];
          const parsedSpeed = localSpeed ? Number(localSpeed) : undefined;
          const hasRealCollections = Object.values(parsedT).some(
            t => t.status === 'SPONSOR' || t.status === 'TRUST' || t.status === 'CASH' || Boolean(t.contactNumber && t.contactNumber.trim() !== '')
          );
          if (hasRealCollections || parsedR.length > 0) {
            void savePrizeStateToFirestore(
              parsedT,
              parsedR,
              auth.currentUser?.email || undefined,
              parsedSpeed && !isNaN(parsedSpeed) ? { tickerSpeed: parsedSpeed } : undefined
            );
          }
        } catch (e) {}
      },
      (err) => {
        console.warn('PrizeCollection subscription notice:', err);
        setCloudSyncStatus('error');
      }
    );

    const unsubAuth = onAuthStateChanged(auth, (user) => {
      if (!user) return;
      const dirty = readDirtyPrizesMap();
      const dirtyKeys = Object.keys(dirty);
      if (dirtyKeys.length > 0) {
        dirtyKeys.forEach((prizeNo) => {
          void saveSinglePrizeTrackingToFirestore(
            prizeNo,
            dirty[prizeNo],
            user.email || undefined
          ).then((res) => {
            if (res.success && !res.pending) {
              clearDirtyPrizeBackup(prizeNo);
              setCloudSyncStatus('synced');
            }
          });
        });
      }
    });

    return () => {
      unsubDriveConfig();
      unsub();
      unsubAuth();
    };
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
        const dirtyPrizes = readDirtyPrizesMap();
        const updatedMap: PrizeTrackingMap = {};
        const unsyncedEntriesToPush: PrizeTrackingMap = {};
        INITIAL_PRIZES_DATA.forEach(p => {
          const cloudEntry = cloudState.tracking[p.prize_no];
          const baseEntry = cloudEntry || { status: 'PENDING' as const, amount: 0 };
          const dirtyEntry = dirtyPrizes[p.prize_no];
          if (dirtyEntry) {
            updatedMap[p.prize_no] = dirtyEntry;
            unsyncedEntriesToPush[p.prize_no] = dirtyEntry;
          } else if (cloudEntry && cloudEntry.contactNumber !== undefined) {
            updatedMap[p.prize_no] = baseEntry;
          } else if (typeof localContacts[p.prize_no] === 'string' && localContacts[p.prize_no].trim() !== '') {
            const mergedEntry = {
              ...baseEntry,
              contactNumber: localContacts[p.prize_no],
            };
            updatedMap[p.prize_no] = mergedEntry;
            unsyncedEntriesToPush[p.prize_no] = mergedEntry;
          } else {
            updatedMap[p.prize_no] = baseEntry;
          }
        });
        prizeTrackingRef.current = updatedMap;
        setPrizeTracking(updatedMap);
        emitPrizeTrackingUpdated(updatedMap);
        receivedAmountsRef.current = cloudState.receivedAmounts;
        setReceivedAmounts(cloudState.receivedAmounts);
        if (typeof cloudState.tickerSpeed === 'number' && cloudState.tickerSpeed >= 5 && cloudState.tickerSpeed <= 90) {
          setTickerSpeed(cloudState.tickerSpeed);
          try { localStorage.setItem(STORAGE_KEY_SPEED, cloudState.tickerSpeed.toString()); } catch (e) {}
        }
        if (cloudState.lastSheetSyncTime) {
          setLastSyncedTime(cloudState.lastSheetSyncTime);
          try { localStorage.setItem('prize_last_sheet_sync_time', cloudState.lastSheetSyncTime); } catch (e) {}
        }
        if (cloudState.sheetLink) {
          setSheetLink(cloudState.sheetLink);
          try { localStorage.setItem('cached_prize_sheet_link', cloudState.sheetLink); } catch (e) {}
        }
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
        if (auth.currentUser && Object.keys(unsyncedEntriesToPush).length > 0) {
          Object.entries(unsyncedEntriesToPush).forEach(([prizeNo, entry]) => {
            void saveSinglePrizeTrackingToFirestore(
              prizeNo,
              entry,
              auth.currentUser?.email || undefined
            ).then((res) => {
              if (res.success && !res.pending) {
                clearDirtyPrizeBackup(prizeNo);
              }
            });
          });
        }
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

  // 2. Persistent saving helpers - atomic per-prize saves + full bulk save fallback
  const syncLocalTrackingStorage = (updatedTracking: PrizeTrackingMap) => {
    try {
      localStorage.setItem(STORAGE_KEY_TRACKING, JSON.stringify(updatedTracking));
      const collectedMap: Record<string, boolean> = {};
      Object.keys(updatedTracking).forEach(k => {
        const s = updatedTracking[k]?.status;
        collectedMap[k] = (s === 'SPONSOR' || s === 'TRUST' || s === 'CASH');
      });
      localStorage.setItem(STORAGE_KEY_COLLECTED, JSON.stringify(collectedMap));
    } catch (e) {
      console.error('Failed saving tracking to localStorage', e);
    }
  };

  const saveSinglePrizeEntry = async (prizeNo: string, nextEntry: PrizeTrackingInfo) => {
    const latestMap = prizeTrackingRef.current;
    const updated: PrizeTrackingMap = {
      ...latestMap,
      [prizeNo]: nextEntry,
    };

    pendingTrackingEditsRef.current[prizeNo] = { entry: nextEntry, ts: Date.now() };
    writeDirtyPrizeBackup(prizeNo, nextEntry);
    prizeTrackingRef.current = updated;
    setPrizeTracking(updated);
    emitPrizeTrackingUpdated(updated);
    syncLocalTrackingStorage(updated);

    const res = await saveSinglePrizeTrackingToFirestore(
      prizeNo,
      nextEntry,
      auth.currentUser?.email || undefined
    );
    if (res.success && !res.pending) {
      if (pendingTrackingEditsRef.current[prizeNo]?.entry === nextEntry) {
        clearDirtyPrizeBackup(prizeNo);
      }
      setCloudSyncStatus('synced');
    } else if (res.success && res.pending) {
      setCloudSyncStatus('connecting');
    } else {
      setCloudSyncStatus('error');
    }
    return res;
  };

  const saveTrackingState = async (updatedTracking: PrizeTrackingMap) => {
    prizeTrackingRef.current = updatedTracking;
    setPrizeTracking(updatedTracking);
    emitPrizeTrackingUpdated(updatedTracking);
    syncLocalTrackingStorage(updatedTracking);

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
    pendingReceivedSyncRef.current = { entries: updatedReceived, ts: Date.now() };
    receivedAmountsRef.current = updatedReceived;
    setReceivedAmounts(updatedReceived);
    try {
      localStorage.setItem(STORAGE_KEY_RECEIVED, JSON.stringify(updatedReceived));
    } catch (e) {
      console.error('Failed saving received amounts to localStorage', e);
    }

    // Persist only receivedAmounts field so tracking edits are never clobbered
    const res = await savePrizeStateFieldsToFirestore({ receivedAmounts: updatedReceived }, auth.currentUser?.email || undefined);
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
      // 1. Sync to Cloud Firestore first using latest refs
      await savePrizeStateToFirestore(prizeTrackingRef.current, receivedAmountsRef.current, auth.currentUser?.email || undefined);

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
      let syncedSheetLink: string | undefined;
      if (token) {
        try {
          const directRes = await syncPrizeCollectionToGoogleSheet(token, prizes, prizeTrackingRef.current, receivedAmountsRef.current, preferredSheetId);
          if (directRes.success) {
            success = true;
            message = directRes.message;
            if (directRes.webViewLink) {
              syncedSheetLink = directRes.webViewLink;
              setSheetLink(directRes.webViewLink);
              try { localStorage.setItem('cached_prize_sheet_link', directRes.webViewLink); } catch (e) {}
              setDoc(doc(db, 'settings', 'driveSyncConfig'), {
                sheetId: directRes.sheetId,
                sheetLink: directRes.webViewLink,
              }, { merge: true }).catch(console.warn);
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
        const webhookRes = await syncPrizeCollectionViaWebhook(webhookUrl, prizes, prizeTrackingRef.current, receivedAmountsRef.current);
        if (webhookRes.success && !success) {
          success = true;
          message = webhookRes.message;
        }
      }

      if (success) {
        setLastSyncedTime(nowKolkata);
        try { localStorage.setItem('prize_last_sheet_sync_time', nowKolkata); } catch (e) {}
        void savePrizeStateFieldsToFirestore(
          {
            lastSheetSyncTime: nowKolkata,
            ...(syncedSheetLink ? { sheetLink: syncedSheetLink } : {}),
          },
          auth.currentUser?.email || undefined
        );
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

  // Status Change Handler — preserves entered amount when switching between Trust Purchase and Cash Collected (or other statuses)
  const handleStatusChange = (prizeNo: string, newStatus: 'PENDING' | 'SPONSOR' | 'TRUST' | 'CASH') => {
    const latestMap = prizeTrackingRef.current;
    const current = latestMap[prizeNo] || { status: 'PENDING', amount: 0 };

    // Flush any uncommitted amount draft before switching status so typed numbers are never lost
    if (amountDebounceTimersRef.current[prizeNo]) {
      window.clearTimeout(amountDebounceTimersRef.current[prizeNo]);
      delete amountDebounceTimersRef.current[prizeNo];
    }
    let preservedAmount = Number(current.amount) || 0;
    const draftRaw = amountDraftsRef.current[prizeNo];
    if (draftRaw !== undefined) {
      const parsedDraft = parseFloat(draftRaw);
      preservedAmount = isNaN(parsedDraft) || parsedDraft < 0 ? 0 : parsedDraft;
      delete amountDraftsRef.current[prizeNo];
      delete amountDraftModesRef.current[prizeNo];
      setAmountDrafts((prev) => {
        if (!(prizeNo in prev)) return prev;
        const copy = { ...prev };
        delete copy[prizeNo];
        return copy;
      });
    }

    if (current.status === newStatus && (Number(current.amount) || 0) === preservedAmount) return;

    const nextEntry: PrizeTrackingInfo = {
      ...current,
      status: newStatus,
      amount: preservedAmount,
      updatedAt: new Date().toISOString()
    };
    void saveSinglePrizeEntry(prizeNo, nextEntry);

    const prize = prizes.find(p => p.prize_no === prizeNo);
    const prizeItemName = prize ? `${prize.prize_no}. ${prize.prize_item}` : `Prize #${prizeNo}`;
    let statusDesc = '';
    if (newStatus === 'SPONSOR') {
      const sponsorInfo = prize?.display_sponsor ? ` (Sponsor: ${prize.display_sponsor})` : '';
      statusDesc = `Marked as SPONSOR${sponsorInfo}`;
    } else if (newStatus === 'CASH') {
      statusDesc = preservedAmount > 0
        ? `Marked as CASH COLLECTED (₹${preservedAmount.toLocaleString('en-IN')})`
        : `Marked as CASH COLLECTED`;
    } else if (newStatus === 'TRUST') {
      statusDesc = preservedAmount > 0
        ? `Marked as TRUST (₹${preservedAmount.toLocaleString('en-IN')})`
        : `Marked as TRUST (Purchased)`;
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

  // Trust Cost / Cash Collected Amount Input Handlers (live draft + debounced auto-save + immediate flush on blur/Enter)
  const commitPrizeAmount = (
    prizeNo: string,
    costStr: string,
    mode: 'TRUST' | 'CASH',
    options: { clearDraft?: boolean; notify?: boolean } = {}
  ) => {
    const { clearDraft = true, notify = true } = options;
    if (amountDebounceTimersRef.current[prizeNo]) {
      window.clearTimeout(amountDebounceTimersRef.current[prizeNo]);
      delete amountDebounceTimersRef.current[prizeNo];
    }

    const num = parseFloat(costStr);
    const validAmount = isNaN(num) || num < 0 ? 0 : num;
    const latestMap = prizeTrackingRef.current;
    const current = latestMap[prizeNo] || { status: mode, amount: 0 };
    const effectiveStatus = current.status === 'TRUST' || current.status === 'CASH' ? current.status : mode;

    if (clearDraft) {
      delete amountDraftsRef.current[prizeNo];
      delete amountDraftModesRef.current[prizeNo];
      setAmountDrafts((prev) => {
        if (!(prizeNo in prev)) return prev;
        const copy = { ...prev };
        delete copy[prizeNo];
        return copy;
      });
    }

    if ((Number(current.amount) || 0) === validAmount && current.status === effectiveStatus) {
      return;
    }

    const nextEntry: PrizeTrackingInfo = {
      ...current,
      status: effectiveStatus,
      amount: validAmount,
      updatedAt: new Date().toISOString()
    };
    void saveSinglePrizeEntry(prizeNo, nextEntry);

    if (notify) {
      const prize = prizes.find(p => p.prize_no === prizeNo);
      const prizeItemName = prize ? `${prize.prize_no}. ${prize.prize_item}` : `Prize #${prizeNo}`;
      const label = effectiveStatus === 'CASH' ? 'Cash Collected' : 'Trust Cost';
      sendNotification(effectiveStatus === 'CASH' ? 'Cash Collected Updated' : 'Prize Cost Updated', {
        body: `${prizeItemName} ${label} set to ₹${validAmount.toLocaleString('en-IN')}`,
        tag: `prize-cost-${prizeNo}`,
      });
      void broadcastBackgroundPush({
        title: effectiveStatus === 'CASH' ? 'Cash Collected Updated' : 'Prize Cost Updated',
        body: `${prizeItemName} ${label} set to ₹${validAmount.toLocaleString('en-IN')}`,
        tag: `prize-cost-${prizeNo}`,
        url: '/',
      });
    }
  };

  const handleAmountDraftChange = (prizeNo: string, rawValue: string, mode: 'TRUST' | 'CASH') => {
    amountDraftsRef.current[prizeNo] = rawValue;
    amountDraftModesRef.current[prizeNo] = mode;
    setAmountDrafts((prev) => ({ ...prev, [prizeNo]: rawValue }));

    if (amountDebounceTimersRef.current[prizeNo]) {
      window.clearTimeout(amountDebounceTimersRef.current[prizeNo]);
    }
    amountDebounceTimersRef.current[prizeNo] = window.setTimeout(() => {
      delete amountDebounceTimersRef.current[prizeNo];
      commitPrizeAmount(prizeNo, rawValue, mode, { clearDraft: false, notify: false });
    }, 450);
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

  // Share Individual Prize Details Card
  const handleSharePrizeCard = async (p: PrizeItem) => {
    if (sharingPrizeNo) return;
    setSharingPrizeNo(p.prize_no);
    try {
      const track = prizeTracking[p.prize_no] || { status: 'PENDING' as const, amount: 0 };
      const catTheme = getPrizeCategoryTheme(p.prize_item);
      const hexMatch = catTheme.swatch.match(/#([0-9a-fA-F]{6})/);
      const cardBgHex = hexMatch ? `#${hexMatch[1]}` : '#0A3C6E';
      await sharePrizeDetailCard({
        prizeNo: p.prize_no,
        prizeItem: p.prize_item,
        displaySponsor: p.display_sponsor,
        originSponsor: p.origin_sponsor,
        status: track.status,
        amount: Number(track.amount) || 0,
        contactNumber: track.contactNumber || p.contact_number || '',
        cardBgHex,
      });
    } finally {
      setSharingPrizeNo(null);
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
        ...current,
        status: current.status || 'PENDING',
        amount: Number(current.amount) || 0,
        contactNumber: formattedPhone,
        updatedAt: new Date().toISOString(),
      };

      const updated: PrizeTrackingMap = {
        ...latestMap,
        [prize.prize_no]: nextEntry,
      };

      pendingContactEditsRef.current[prize.prize_no] = { value: formattedPhone, ts: Date.now() };
      pendingTrackingEditsRef.current[prize.prize_no] = { entry: nextEntry, ts: Date.now() };
      writeDirtyPrizeBackup(prize.prize_no, nextEntry);
      writeLocalContactBackup(prize.prize_no, formattedPhone);
      prizeTrackingRef.current = updated;
      setPrizeTracking(updated);
      emitPrizeTrackingUpdated(updated);
      syncLocalTrackingStorage(updated);

      if (closeModal) {
        contactModalPrizeRef.current = null;
        setContactModalPrize(null);
      } else {
        setPickerPhone(formattedPhone);
        setContactSavedInModal(true);
        setPickerMsg(`✓ "${formattedPhone}" Phone Number input-il add cheythu & save cheythu!`);
      }

      const res = await saveSinglePrizeTrackingToFirestore(
        prize.prize_no,
        nextEntry,
        auth.currentUser?.email || undefined
      );
      if (res.success && !res.pending) {
        if (pendingTrackingEditsRef.current[prize.prize_no]?.entry === nextEntry) {
          clearDirtyPrizeBackup(prize.prize_no);
        }
      }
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
      ...current,
      status: current.status || 'PENDING',
      amount: Number(current.amount) || 0,
      contactNumber: '',
      updatedAt: new Date().toISOString(),
    };
    const updated: PrizeTrackingMap = {
      ...latestMap,
      [savedPrizeNo]: nextEntry,
    };

    pendingContactEditsRef.current[savedPrizeNo] = { value: '', ts: Date.now() };
    pendingTrackingEditsRef.current[savedPrizeNo] = { entry: nextEntry, ts: Date.now() };
    writeDirtyPrizeBackup(savedPrizeNo, nextEntry);
    writeLocalContactBackup(savedPrizeNo, '');
    prizeTrackingRef.current = updated;
    setPrizeTracking(updated);
    emitPrizeTrackingUpdated(updated);
    syncLocalTrackingStorage(updated);

    contactModalPrizeRef.current = null;
    setContactModalPrize(null);
    const res = await saveSinglePrizeTrackingToFirestore(
      savedPrizeNo,
      nextEntry,
      auth.currentUser?.email || undefined
    );
    if (res.success && !res.pending) {
      if (pendingTrackingEditsRef.current[savedPrizeNo]?.entry === nextEntry) {
        clearDirtyPrizeBackup(savedPrizeNo);
      }
    }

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
    () => getPrizeCashIncomeEntries(prizeTracking, prizes, undefined, true),
    [prizeTracking, prizes]
  );

  // Measure whether Prize Income & Received Ledger overflows its viewport
  useEffect(() => {
    const container = ledgerScrollContainerRef.current;
    const primary = ledgerPrimaryListRef.current;
    if (!container || !primary) {
      setIsLedgerOverflowing(false);
      ledgerPrimaryHeightRef.current = 0;
      return;
    }

    const measure = () => {
      const containerH = container.clientHeight;
      const listH = primary.offsetHeight;
      ledgerPrimaryHeightRef.current = listH;
      const overflowing = listH > containerH + 4 && containerH > 0;
      setIsLedgerOverflowing(overflowing);
      if (!overflowing) {
        ledgerScrollPosRef.current = 0;
        container.scrollTop = 0;
      }
    };

    const rafId = requestAnimationFrame(measure);
    measure();
    if (typeof ResizeObserver === 'undefined') {
      return () => cancelAnimationFrame(rafId);
    }
    const ro = new ResizeObserver(measure);
    ro.observe(container);
    ro.observe(primary);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [cashCollectedEntries, receivedAmounts]);

  // Smooth, slow automatic upward scroll loop for contributed & cash-collected sponsors
  useEffect(() => {
    if (!isLedgerAutoScrollEnabled || !isLedgerOverflowing) return;
    const container = ledgerScrollContainerRef.current;
    if (!container) return;

    const SCROLL_SPEED_PX_PER_SEC = 20;
    let rafId = 0;
    let lastTime = performance.now();
    ledgerScrollPosRef.current = container.scrollTop;

    const tick = (now: number) => {
      const dt = Math.min(Math.max(now - lastTime, 0), 64);
      lastTime = now;

      const period = ledgerPrimaryHeightRef.current;
      if (!ledgerIsInteractingRef.current && now >= ledgerPauseUntilRef.current && period > 0) {
        ledgerScrollPosRef.current += (dt / 1000) * SCROLL_SPEED_PX_PER_SEC;
        if (ledgerScrollPosRef.current >= period) {
          ledgerScrollPosRef.current -= period;
        }
        container.scrollTop = ledgerScrollPosRef.current;
      } else {
        ledgerScrollPosRef.current = container.scrollTop;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isLedgerAutoScrollEnabled, isLedgerOverflowing]);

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
    const prizeNumMatch = q.match(/^(?:#|prize\s*)?(\d+)(?:st|nd|rd|th)?(?:\s*prize)?$/i);
    const queriedPrizeNo = prizeNumMatch ? parseInt(prizeNumMatch[1], 10) : null;
    const hasExactPrizeMatch =
      queriedPrizeNo !== null &&
      prizes.some((p) => {
        const m = p.prize_no.match(/^(\d+)/);
        return m ? parseInt(m[1], 10) === queriedPrizeNo : false;
      });

    return prizes.filter(p => {
      const track = prizeTracking[p.prize_no] || { status: 'PENDING', amount: 0 };
      const contactNum = (track.contactNumber || p.contact_number || '').toLowerCase();
      const contactName = (track.contactName || p.contact_name || '').toLowerCase();

      let matchSearch = true;
      if (!q) {
        matchSearch = true;
      } else if (hasExactPrizeMatch && queriedPrizeNo !== null) {
        const m = p.prize_no.match(/^(\d+)/);
        matchSearch = m ? parseInt(m[1], 10) === queriedPrizeNo : false;
      } else {
        matchSearch =
          p.prize_no.toLowerCase().includes(q) ||
          p.prize_item.toLowerCase().includes(q) ||
          p.display_sponsor.toLowerCase().includes(q) ||
          p.origin_sponsor.toLowerCase().includes(q) ||
          contactNum.includes(q) ||
          contactName.includes(q);
      }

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
          setSyncToast({
            type: 'error',
            message: 'Invalid backup file: Missing prize tracking structure.',
          });
          setTimeout(() => setSyncToast(null), 3500);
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

          const finalReceived = Array.isArray(parsed.receivedAmounts)
            ? parsed.receivedAmounts
            : receivedAmountsRef.current;
          const importedSpeed = parsed.tickerSpeed ? Number(parsed.tickerSpeed) : undefined;

          prizeTrackingRef.current = newTracking;
          setPrizeTracking(newTracking);
          emitPrizeTrackingUpdated(newTracking);
          receivedAmountsRef.current = finalReceived;
          setReceivedAmounts(finalReceived);
          try {
            localStorage.setItem(STORAGE_KEY_TRACKING, JSON.stringify(newTracking));
            const colMap: Record<string, boolean> = {};
            Object.keys(newTracking).forEach(k => {
              const s = newTracking[k]?.status;
              colMap[k] = (s === 'SPONSOR' || s === 'TRUST' || s === 'CASH');
            });
            localStorage.setItem(STORAGE_KEY_COLLECTED, JSON.stringify(colMap));
            localStorage.setItem(STORAGE_KEY_RECEIVED, JSON.stringify(finalReceived));
          } catch (storageErr) {}

          if (importedSpeed && !isNaN(importedSpeed)) {
            setTickerSpeed(importedSpeed);
            try { localStorage.setItem(STORAGE_KEY_SPEED, importedSpeed.toString()); } catch (storageErr) {}
          }

          void savePrizeStateToFirestore(
            newTracking,
            finalReceived,
            auth.currentUser?.email || undefined,
            importedSpeed && !isNaN(importedSpeed) ? { tickerSpeed: importedSpeed } : undefined
          );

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
    <div className="space-y-4 sm:space-y-5 max-w-7xl mx-auto pb-20 sm:pb-12 font-sans animate-in fade-in-50 duration-300 overflow-x-clip">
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
          <span className="flex-1 min-w-0">{syncToast.message}</span>
          <button 
            onClick={() => setSyncToast(null)}
            className="min-w-[36px] min-h-[36px] flex items-center justify-center hover:bg-slate-200/50 rounded-lg text-slate-500 cursor-pointer shrink-0"
            aria-label="Dismiss notification"
          >
            <X size={15} />
          </button>
        </div>,
        document.body
      )}

      {/* Page Title & Cloud Sync Live Status */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-base sm:text-lg font-black text-slate-900 tracking-tight uppercase truncate">
              Prize Collection
            </h1>
          </div>
          <p className="text-[11px] font-semibold text-slate-500 tabular-nums mt-0.5">
            {stats.total} Prizes &middot; {stats.collectedCount} Collected &middot; {stats.pendingCount} Pending
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {cloudSyncStatus === 'synced' ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:py-1 rounded-xl text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              <span className="sm:hidden">Synced</span>
              <span className="hidden sm:inline">Firebase Live Synced</span>
            </span>
          ) : cloudSyncStatus === 'connecting' ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:py-1 rounded-xl text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-spin" />
              <span>Syncing...</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:py-1 rounded-xl text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
              <span>Offline Cache</span>
            </span>
          )}

          <button
            type="button"
            onClick={handleManualCloudRefresh}
            disabled={isManualRefreshing}
            title="Refresh from Firebase Cloud Database"
            className="min-h-[38px] min-w-[38px] sm:min-h-[30px] sm:min-w-0 flex items-center justify-center gap-1.5 px-2.5 py-1.5 sm:py-1 bg-white hover:bg-slate-50 text-slate-700 rounded-xl text-[11px] font-bold transition-all border-[1.5px] border-slate-200 hover:border-slate-300 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={13} className={isManualRefreshing ? "animate-spin text-blue-600" : "text-slate-600"} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </div>

      {/* Dashboard KPI Stat Cards (Tap any card to open animated details) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-2.5">
        {/* 1. Total */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => openKpiDetailModal('TOTAL')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openKpiDetailModal('TOTAL');
            }
          }}
          title="Tap to view all prizes & category details"
          className={cn(
            "bg-[#0A3C6E] text-white p-3 rounded-2xl border-[1.5px] border-[#0053a9] shadow-sm flex flex-col justify-between min-w-0 tap-card cursor-pointer select-none",
            activeDetailCard === 'TOTAL' && "ring-2 ring-white/75"
          )}
        >
          <div className="flex items-center justify-between gap-1 text-white/90 text-[10px] font-black uppercase tracking-wider">
            <span className="truncate">Total Prizes</span>
            <div className="flex items-center gap-0.5 shrink-0">
              <Gift size={14} className="text-[#6FB6E4]" />
              <ChevronRight size={12} className="text-white/60" />
            </div>
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-1">
            <span className="text-lg sm:text-xl font-black text-white tabular-nums">
              <AnimatedNumber value={stats.total} />
            </span>
            <span className="text-[10px] font-bold text-white/80 shrink-0">100%</span>
          </div>
        </div>

        {/* 2. Collected */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => openKpiDetailModal('COLLECTED')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openKpiDetailModal('COLLECTED');
            }
          }}
          title="Tap to view collected prize details"
          className={cn(
            "bg-[#005813] text-white p-3 rounded-2xl border-[1.5px] border-[#1783C1]/45 shadow-sm flex flex-col justify-between min-w-0 tap-card cursor-pointer select-none",
            activeDetailCard === 'COLLECTED' && "ring-2 ring-white/75"
          )}
        >
          <div className="flex items-center justify-between gap-1 text-white/90 text-[10px] font-black uppercase tracking-wider">
            <span className="truncate">Collected</span>
            <div className="flex items-center gap-0.5 shrink-0">
              <CheckCircle2 size={14} className="text-[#6FB6E4]" />
              <ChevronRight size={12} className="text-white/60" />
            </div>
          </div>
          <div className="mt-1.5">
            <div className="flex items-baseline justify-between gap-1">
              <span className="text-lg sm:text-xl font-black text-white tabular-nums">
                <AnimatedNumber value={stats.collectedCount} />
              </span>
              <span className="text-[10px] font-black text-white bg-[#1783C1]/40 border border-white/25 px-1.5 py-0.5 rounded-md tabular-nums shrink-0">
                <AnimatedNumber value={stats.percentCollected} suffix="%" />
              </span>
            </div>
            <p className="text-[10px] font-bold text-white/85 mt-0.5 truncate tabular-nums">
              {stats.sponsorCount} Sp &middot; {stats.cashCount} Cash &middot; {stats.trustCount} Tr
            </p>
          </div>
        </div>

        {/* 3. Pending */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => openKpiDetailModal('PENDING')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openKpiDetailModal('PENDING');
            }
          }}
          title="Tap to view pending prize details"
          className={cn(
            "bg-[#b50000] text-white p-3 rounded-2xl border-[1.5px] border-[#1783C1]/45 shadow-sm flex flex-col justify-between min-w-0 tap-card cursor-pointer select-none",
            activeDetailCard === 'PENDING' && "ring-2 ring-white/75"
          )}
        >
          <div className="flex items-center justify-between gap-1 text-white/90 text-[10px] font-black uppercase tracking-wider">
            <span className="truncate">Pending</span>
            <div className="flex items-center gap-0.5 shrink-0">
              <Clock size={14} className="text-[#6FB6E4]" />
              <ChevronRight size={12} className="text-white/60" />
            </div>
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-1">
            <span className="text-lg sm:text-xl font-black text-white tabular-nums">
              <AnimatedNumber value={stats.pendingCount} />
            </span>
            <span className="text-[10px] font-black text-white bg-[#1783C1]/40 border border-white/25 px-1.5 py-0.5 rounded-md tabular-nums shrink-0">
              <AnimatedNumber value={100 - stats.percentCollected} suffix="%" />
            </span>
          </div>
        </div>

        {/* 4. Trust Expense */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => openKpiDetailModal('TRUST')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openKpiDetailModal('TRUST');
            }
          }}
          title="Tap to view Trust purchase expense details"
          className={cn(
            "bg-[#0A3C6E] text-white p-3 rounded-2xl border-[1.5px] border-[#1783C1]/45 shadow-sm flex flex-col justify-between min-w-0 tap-card cursor-pointer select-none",
            activeDetailCard === 'TRUST' && "ring-2 ring-white/75"
          )}
        >
          <div className="flex items-center justify-between gap-1 text-white/90 text-[10px] font-black uppercase tracking-wider">
            <span className="truncate">Trust Expense</span>
            <div className="flex items-center gap-0.5 shrink-0">
              <ShoppingCart size={14} className="text-[#6FB6E4]" />
              <ChevronRight size={12} className="text-white/60" />
            </div>
          </div>
          <div className="mt-1.5">
            <div className="flex items-baseline justify-between">
              <span className="text-base sm:text-lg font-black text-white truncate tabular-nums">
                <AnimatedNumber value={stats.trustTotalAmount} prefix="₹" />
              </span>
            </div>
            <p className="text-[10px] font-bold text-white/85 mt-0.5 truncate tabular-nums">
              <AnimatedNumber value={stats.trustCount} suffix=" Items purchased" />
            </p>
          </div>
        </div>

        {/* 5. Received & Cash Collected */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => openKpiDetailModal('RECEIVED')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openKpiDetailModal('RECEIVED');
            }
          }}
          title="Tap to view Received & Cash collected details"
          className={cn(
            "bg-[#440387] text-white p-3 rounded-2xl border-[1.5px] border-[#1783C1]/45 shadow-sm flex flex-col justify-between min-w-0 tap-card cursor-pointer select-none",
            activeDetailCard === 'RECEIVED' && "ring-2 ring-white/75"
          )}
        >
          <div className="flex items-center justify-between gap-1 text-white/90 text-[10px] font-black uppercase tracking-wider">
            <span className="truncate">Received / Cash</span>
            <div className="flex items-center gap-0.5 shrink-0">
              <HandCoins size={14} className="text-[#6FB6E4]" />
              <ChevronRight size={12} className="text-white/60" />
            </div>
          </div>
          <div className="mt-1.5">
            <div className="flex items-baseline justify-between">
              <span className="text-base sm:text-lg font-black text-white truncate tabular-nums">
                <AnimatedNumber value={stats.totalCashIn} prefix="₹" />
              </span>
            </div>
            <p className="text-[10px] font-bold text-white/85 mt-0.5 truncate tabular-nums">
              {stats.cashCount > 0 || stats.cashTotalAmount > 0 ? (
                <>Cash ₹{stats.cashTotalAmount.toLocaleString('en-IN')} ({stats.cashCount}) &middot; Ldg ₹{stats.totalReceivedAmount.toLocaleString('en-IN')}</>
              ) : (
                <AnimatedNumber value={receivedAmounts.length} suffix=" Sponsor Entries" />
              )}
            </p>
          </div>
        </div>

        {/* 6. Balance */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => openKpiDetailModal('BALANCE')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openKpiDetailModal('BALANCE');
            }
          }}
          title="Tap to view Net Balance breakdown"
          className={cn(
            "bg-[#0A3C6E] text-white p-3 rounded-2xl border-[1.5px] border-[#1783C1]/45 shadow-sm flex flex-col justify-between min-w-0 tap-card cursor-pointer select-none",
            activeDetailCard === 'BALANCE' && "ring-2 ring-white/75"
          )}
        >
          <div className="flex items-center justify-between gap-1 text-white/90 text-[10px] font-black uppercase tracking-wider">
            <span className="truncate">Net Balance</span>
            <div className="flex items-center gap-0.5 shrink-0">
              <Scale size={14} className="text-[#6FB6E4]" />
              <ChevronRight size={12} className="text-white/60" />
            </div>
          </div>
          <div className="mt-1.5">
            <div className="flex items-baseline justify-between">
              <span className="text-base sm:text-lg font-black text-white truncate tabular-nums">
                <AnimatedNumber value={stats.balanceAmount} prefix="₹" />
              </span>
            </div>
            <p className="text-[10px] font-bold text-white/85 mt-0.5 truncate">
              (Received + Cash) - Trust
            </p>
          </div>
        </div>
      </div>

      {/* Prize Income & Received Amounts Ledger */}
      <div className="bg-white p-3.5 sm:p-5 rounded-2xl border-[1.5px] border-slate-200/90 shadow-2xs">
        {/* Entries List (slowly auto-scrolls upward when overflowing; pauses on hover/touch) */}
        <div
          ref={ledgerScrollContainerRef}
          onMouseEnter={() => {
            ledgerIsInteractingRef.current = true;
          }}
          onMouseLeave={() => {
            ledgerIsInteractingRef.current = false;
            ledgerPauseUntilRef.current = performance.now() + 600;
          }}
          onTouchStart={() => {
            ledgerIsInteractingRef.current = true;
          }}
          onTouchEnd={() => {
            ledgerIsInteractingRef.current = false;
            ledgerPauseUntilRef.current = performance.now() + 2000;
          }}
          onTouchCancel={() => {
            ledgerIsInteractingRef.current = false;
            ledgerPauseUntilRef.current = performance.now() + 2000;
          }}
          onWheel={() => {
            ledgerPauseUntilRef.current = performance.now() + 2500;
          }}
          onFocusCapture={() => {
            ledgerIsInteractingRef.current = true;
          }}
          onBlurCapture={() => {
            ledgerIsInteractingRef.current = false;
            ledgerPauseUntilRef.current = performance.now() + 800;
          }}
          onScroll={(e) => {
            const top = e.currentTarget.scrollTop;
            if (Math.abs(top - ledgerScrollPosRef.current) > 2) {
              ledgerScrollPosRef.current = top;
            }
          }}
          className="max-h-64 overflow-y-auto rounded-xl border border-slate-200/80 bg-slate-50/35 [scrollbar-width:thin]"
        >
          {cashCollectedEntries.length === 0 && receivedAmounts.length === 0 ? (
            <p className="text-xs text-slate-400 italic py-4 text-center">No prize cash or received amounts added yet.</p>
          ) : (
            <>
              {[false, ...(isLedgerOverflowing && isLedgerAutoScrollEnabled ? [true] : [])].map((isClone) => (
                <div
                  key={isClone ? 'ledger-clone' : 'ledger-primary'}
                  ref={isClone ? undefined : ledgerPrimaryListRef}
                  aria-hidden={isClone || undefined}
                >
                  {cashCollectedEntries.map((entry, idx) => (
                    <div
                      key={`${entry.id}-${isClone ? 'clone' : 'main'}`}
                      className="flex items-center justify-between gap-2.5 bg-emerald-50/45 px-3 py-2.5 border-b border-slate-100"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-6 h-6 bg-emerald-100 text-emerald-800 rounded-lg flex items-center justify-center text-[10px] font-black shrink-0 tabular-nums">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-black text-slate-900 truncate">
                              {entry.prizeNo} &middot; {entry.prizeItem}
                            </span>
                            <span className="text-[9px] font-black uppercase tracking-wider text-emerald-800 bg-emerald-100/90 px-1.5 py-0.5 rounded shrink-0">
                              Cash
                            </span>
                          </div>
                          {(entry.originalSponsorName || entry.sponsorName) && (
                            <div className="mt-0.5 space-y-0.5">
                              {entry.originalSponsorName ? (
                                <p className="font-malayalam text-[11px] font-bold text-slate-800 leading-snug break-words">
                                  <span className="font-sans text-[9.5px] font-extrabold uppercase tracking-wider text-emerald-800/85 mr-1">
                                    Original Sponsor:
                                  </span>
                                  {entry.originalSponsorName}
                                </p>
                              ) : null}
                              {entry.sponsorName && entry.sponsorName !== entry.originalSponsorName && (
                                <p className="font-malayalam text-[10.5px] font-medium text-emerald-900/75 leading-snug break-words">
                                  <span className="font-sans text-[9.5px] font-bold uppercase tracking-wider text-emerald-800/65 mr-1">
                                    Display:
                                  </span>
                                  {entry.sponsorName}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className={cn("text-xs font-black tabular-nums", entry.amount > 0 ? "text-emerald-900" : "text-emerald-600/80")}>
                          {entry.amount > 0 ? `₹${entry.amount.toLocaleString('en-IN')}` : '₹0'}
                        </span>
                        <button
                          type="button"
                          tabIndex={isClone ? -1 : undefined}
                          onClick={() => {
                            setSelectedCategory('ALL');
                            setStatusFilter('CASH');
                            setSearchTerm(entry.prizeNo);
                          }}
                          className="min-h-[34px] sm:min-h-[28px] px-2.5 py-1 text-[10px] font-black text-emerald-800 bg-emerald-100 hover:bg-emerald-200 rounded-lg transition cursor-pointer"
                          title="Locate Prize"
                        >
                          View
                        </button>
                      </div>
                    </div>
                  ))}

                  {receivedAmounts.map((entry, idx) => (
                    <div 
                      key={`${entry.id || idx}-${isClone ? 'clone' : 'main'}`}
                      className="flex items-center justify-between gap-2.5 bg-white px-3 py-2.5 border-b border-slate-100"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-6 h-6 bg-blue-50 text-blue-700 border border-blue-200/70 rounded-lg flex items-center justify-center text-[10px] font-black shrink-0 tabular-nums">
                          {cashCollectedEntries.length + idx + 1}
                        </span>
                        <span className="text-xs font-bold text-slate-800 truncate">
                          {entry.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs font-black text-blue-800 tabular-nums">
                          ₹{(Number(entry.amount) || 0).toLocaleString('en-IN')}
                        </span>
                        <button
                          type="button"
                          tabIndex={isClone ? -1 : undefined}
                          onClick={() => handleDeleteReceivedAmount(idx)}
                          className="min-w-[34px] min-h-[34px] sm:min-w-[28px] sm:min-h-[28px] flex items-center justify-center text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                          title="Delete Entry"
                          aria-label="Delete Entry"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </>
          )}
        </div>
      </div>

      {/* Category Banner if filtered */}
      {selectedCategory !== 'ALL' && (
        <div className="bg-emerald-50/80 border-[1.5px] border-emerald-200 px-3.5 py-2.5 rounded-2xl text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Filter size={15} className="text-emerald-700 shrink-0" />
            <span className="font-bold truncate">
              Category: <span className="text-emerald-900 uppercase">{selectedCategory}</span>
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="font-black bg-white px-2.5 py-1 rounded-lg border border-emerald-200 tabular-nums">
              {categoryStatsMap[selectedCategory]?.collected || 0} / {categoryStatsMap[selectedCategory]?.total || 0} Collected
            </span>
            <button
              type="button"
              onClick={() => setSelectedCategory('ALL')}
              className="min-h-[34px] px-2.5 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 rounded-lg cursor-pointer"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Search, Borders & Filter Toolbar */}
      <div className="bg-white p-3 sm:p-4 rounded-2xl border-[1.5px] border-slate-200/90 shadow-xs space-y-3">
        {/* Search Input with crisp focus border */}
        <div className="group relative flex items-center min-h-[46px] sm:min-h-[42px] bg-slate-50/70 hover:bg-slate-50 border-[1.5px] border-slate-300/90 hover:border-slate-400/80 focus-within:bg-white focus-within:border-[#1783C1] focus-within:ring-4 focus-within:ring-[#1783C1]/15 rounded-xl transition-all">
          <Search
            size={17}
            className="ml-3.5 text-slate-400 group-focus-within:text-[#1783C1] transition-colors shrink-0 pointer-events-none"
          />
          <input 
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search prize name, number, or sponsor..."
            className="w-full min-w-0 bg-transparent px-3 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          {searchTerm && (
            <button 
              type="button"
              onClick={() => setSearchTerm('')}
              aria-label="Clear search"
              className="min-w-[38px] min-h-[38px] mr-1 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition cursor-pointer shrink-0"
            >
              <X size={16} />
            </button>
          )}
        </div>

        {/* Mobile-First Quick Status Filter Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {[
            { id: 'ALL', label: 'All', count: stats.total, activeClass: 'bg-[#0A3C6E] text-white border-[#0A3C6E] shadow-2xs' },
            { id: 'PENDING', label: 'Pending', count: stats.pendingCount, activeClass: 'bg-rose-600 text-white border-rose-600 shadow-2xs' },
            { id: 'COLLECTED', label: 'Collected', count: stats.collectedCount, activeClass: 'bg-[#005813] text-white border-[#005813] shadow-2xs' },
            { id: 'SPONSOR', label: 'Sponsor', count: stats.sponsorCount, activeClass: 'bg-[#1783C1] text-white border-[#1783C1] shadow-2xs' },
            { id: 'CASH', label: 'Cash', count: stats.cashCount, activeClass: 'bg-emerald-600 text-white border-emerald-600 shadow-2xs' },
            { id: 'TRUST', label: 'Trust', count: stats.trustCount, activeClass: 'bg-orange-600 text-white border-orange-600 shadow-2xs' },
          ].map((tab) => {
            const isActive = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id as any)}
                className={cn(
                  "min-h-[38px] sm:min-h-[34px] px-3 py-1.5 rounded-xl border-[1.5px] text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-all cursor-pointer tabular-nums",
                  isActive
                    ? tab.activeClass
                    : "bg-slate-50/80 text-slate-600 border-slate-200/90 hover:border-slate-300 hover:bg-slate-100/80"
                )}
              >
                <span>{tab.label}</span>
                <span className={cn(
                  "text-[10px] font-black px-1.5 py-0.5 rounded-md tabular-nums",
                  isActive ? "bg-white/20 text-white" : "bg-slate-200/80 text-slate-700"
                )}>
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Category Select & View Mode Toggle */}
        <div className="flex items-stretch gap-2">
          <div className="relative flex-1 min-w-0">
            <SlidersHorizontal size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              aria-label="Filter by category"
              className="w-full min-h-[44px] sm:min-h-[38px] appearance-none bg-slate-50/70 hover:bg-slate-50 border-[1.5px] border-slate-200/90 hover:border-slate-300 rounded-xl pl-9 pr-9 py-2 text-xs font-bold text-[#333333] focus:outline-none focus:border-[#1783C1] focus:ring-4 focus:ring-[#1783C1]/15 focus:bg-white cursor-pointer transition-all truncate"
            >
              <option value="ALL">All Categories ({categories.length})</option>
              {categories.map((c, i) => (
                <option key={i} value={c}>{c}</option>
              ))}
            </select>
            <ChevronDown size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          </div>

          {/* View Mode Segmented Control (Desktop only — hidden on mobile) */}
          <div className="hidden md:flex items-center bg-[#EFF3F7] p-1 rounded-xl border-[1.5px] border-[#0A3C6E]/15 shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              className={cn(
                "min-h-[36px] sm:min-h-[30px] flex items-center justify-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer",
                viewMode === 'grid' 
                  ? "bg-[#0A3C6E] text-white shadow-2xs border border-[#0A3C6E]" 
                  : "text-[#333333]/75 hover:text-[#0A3C6E] border border-transparent"
              )}
            >
              <LayoutGrid size={15} />
              <span>Cards</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-label="Table view"
              className={cn(
                "min-h-[36px] sm:min-h-[30px] flex items-center justify-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer",
                viewMode === 'table' 
                  ? "bg-[#0A3C6E] text-white shadow-2xs border border-[#0A3C6E]" 
                  : "text-[#333333]/75 hover:text-[#0A3C6E] border border-transparent"
              )}
            >
              <TableIcon size={15} />
              <span>Table</span>
            </button>
          </div>
        </div>

        {/* Result counts info */}
        <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 pt-2.5 border-t border-slate-100 tabular-nums">
          <span>
            Showing <span className="text-slate-800 font-black">{filteredPrizes.length}</span> of {prizes.length} prizes
          </span>
          {(statusFilter !== 'ALL' || selectedCategory !== 'ALL' || searchTerm) && (
            <button 
              type="button"
              onClick={() => {
                setSearchTerm('');
                setSelectedCategory('ALL');
                setStatusFilter('ALL');
              }}
              className="min-h-[32px] px-2.5 py-1 text-emerald-700 hover:text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg font-bold transition cursor-pointer"
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {/* Prize Displays */}
      {filteredPrizes.length === 0 ? (
        <div className="bg-white rounded-2xl border-[1.5px] border-slate-200/90 p-8 sm:p-12 text-center space-y-3">
          <div className="w-12 h-12 bg-slate-100 text-slate-400 rounded-2xl flex items-center justify-center mx-auto border border-slate-200">
            <Search size={22} />
          </div>
          <h3 className="text-base font-bold text-slate-800">No prizes matched your criteria</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Try adjusting your search terms or changing the category/status filters.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchTerm('');
              setSelectedCategory('ALL');
              setStatusFilter('ALL');
            }}
            className="min-h-[44px] sm:min-h-[38px] px-5 py-2 bg-emerald-700 text-white rounded-xl text-xs font-bold hover:bg-emerald-800 transition cursor-pointer"
          >
            Clear Filters
          </button>
        </div>
      ) : effectiveViewMode === 'grid' ? (
        /* GRID VIEW - Mobile-Friendly Unified Card Layout */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
          {filteredPrizes.map((p) => {
            const track = prizeTracking[p.prize_no] || { status: 'PENDING', amount: 0 };
            const status = track.status;
            const amount = Number(track.amount) || 0;
            const catTheme = getPrizeCategoryTheme(p.prize_item);
            const statusTheme = PRIZE_STATUS_THEMES[status] || PRIZE_STATUS_THEMES.PENDING;

            const cardBorder = `bg-white text-slate-900 ${statusTheme.modalCardBorder}`;
            const headerSurface = `${statusTheme.headerBg} transition-colors duration-200`;
            const badgeBg = statusTheme.badgeBg;
            const selectBorder = statusTheme.controlBg;

            const savedPhone = track.contactNumber || p.contact_number;

            return (
              <div 
                key={p.prize_no}
                className={cn(
                  "rounded-2xl border-[1.5px] overflow-hidden flex flex-col justify-between transition-all duration-200 shadow-sm hover:shadow-md",
                  cardBorder,
                  status === 'CASH' && "opacity-45 saturate-75 has-[input:focus]:opacity-85"
                )}
              >
                {/* Top Strip: Prize Number + Share Icon + Status Selector (Full Status Color) */}
                <div className={cn("px-3 py-2 flex items-center justify-between gap-2", headerSurface)}>
                  <span className={cn("text-[11px] font-black px-2 py-0.5 rounded-lg tracking-tight tabular-nums", badgeBg)}>
                    {p.prize_no}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleSharePrizeCard(p)}
                      disabled={sharingPrizeNo === p.prize_no}
                      aria-label={`Share ${p.prize_no} prize card`}
                      title="Share Prize Card"
                      className={cn(
                        "min-h-[38px] min-w-[38px] sm:min-h-[30px] sm:min-w-[30px] flex items-center justify-center rounded-xl border-[1.5px] active:scale-95 transition cursor-pointer shrink-0 disabled:opacity-60",
                        statusTheme.controlBg
                      )}
                    >
                      {sharingPrizeNo === p.prize_no ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <Share2 size={14} />
                      )}
                    </button>

                    <div className="relative">
                      <select
                        value={status}
                        onChange={(e) => {
                          handleStatusChange(p.prize_no, e.target.value as any);
                          e.currentTarget.blur();
                        }}
                        aria-label={`Status for ${p.prize_no}`}
                        className={cn(
                          "min-h-[38px] sm:min-h-[30px] text-[11px] font-black rounded-xl pl-2.5 pr-7 py-1 border-[1.5px] focus:outline-none focus:ring-2 focus:ring-white/60 cursor-pointer appearance-none transition-colors",
                          selectBorder
                        )}
                      >
                        <option value="PENDING" className="bg-rose-600 text-white font-bold">⏳ Pending</option>
                        <option value="SPONSOR" className="bg-[#1783C1] text-white font-bold">🎁 Own / Sponsor Received</option>
                        <option value="CASH" className="bg-emerald-600 text-white font-bold">💵 Cash Collected</option>
                        <option value="TRUST" className="bg-orange-600 text-white font-bold">🛒 Trust Purchase</option>
                      </select>
                      <ChevronDown size={13} className="absolute right-2 top-1/2 -translate-y-1/2 text-white pointer-events-none" />
                    </div>
                  </div>
                </div>

                {/* Card Body (Clean White Background) */}
                <div className="relative overflow-hidden p-3 sm:p-3.5 bg-white flex-1 flex flex-col justify-between space-y-2.5 text-slate-900">
                  {(status === 'SPONSOR' || status === 'CASH') && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-hidden z-0"
                    >
                      <span
                        className={cn(
                          "font-black uppercase tracking-[0.14em] text-[28px] sm:text-[32px] leading-none -rotate-12 whitespace-nowrap px-3.5 py-1 rounded-xl border-[3px]",
                          status === 'CASH'
                            ? "text-emerald-700/25 border-emerald-700/25"
                            : "text-[#1783C1]/20 border-[#1783C1]/20"
                        )}
                      >
                        COMPLETE
                      </span>
                    </div>
                  )}

                  <div className="relative z-10 space-y-2">
                    {/* Prize Item Name with Category Swatch */}
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={cn("w-2.5 h-5 rounded-full shrink-0", catTheme.swatch)} />
                      <h3 className="font-black text-slate-900 text-sm leading-snug tracking-tight">
                        {p.prize_item}
                      </h3>
                    </div>

                    {/* Sponsor Details */}
                    <div className="pt-2 border-t border-slate-100 space-y-2">
                      <div>
                        <span className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider block">
                          Display Sponsor
                        </span>
                        <p className="font-malayalam text-slate-900 font-bold text-xs leading-snug mt-0.5">
                          {p.display_sponsor}
                        </p>
                      </div>

                      <div className="pt-2 border-t border-slate-100">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider">
                            Original Sponsor Details
                          </span>
                          <button
                            type="button"
                            onClick={() => openContactPickerModal(p)}
                            className="min-h-[32px] sm:min-h-[26px] inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10.5px] font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 transition cursor-pointer shrink-0"
                            title="Add Contact Number"
                          >
                            <Contact size={11} />
                            <span>{savedPhone ? 'Edit' : 'Add Contact'}</span>
                          </button>
                        </div>
                        <p className="font-malayalam text-slate-700 text-[11px] leading-snug mt-0.5">
                          {p.origin_sponsor}
                        </p>

                        {savedPhone && (
                          <div className="mt-2 flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
                            <div className="min-w-0 flex items-center gap-1.5">
                              <Phone size={12} className="text-emerald-700 shrink-0" />
                              <span className="block text-xs font-black text-slate-800 tracking-wide truncate tabular-nums">
                                {savedPhone}
                              </span>
                            </div>
                            <a
                              href={`tel:${formatTelHref(savedPhone)}`}
                              title={`Call ${savedPhone}`}
                              className="min-h-[34px] sm:min-h-[26px] inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-black transition active:scale-95 shrink-0"
                            >
                              <PhoneCall size={12} />
                              <span>Call</span>
                            </a>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Cash Collected Amount Field */}
                  {status === 'CASH' && (
                    <div className="relative z-10 bg-emerald-50/85 border-[1.5px] border-emerald-200 rounded-xl px-2.5 py-2 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-emerald-900 font-black text-[11px] shrink-0">
                        <Banknote size={14} className="text-emerald-700" />
                        <span>Cash Collected:</span>
                      </div>
                      <div className="flex items-center gap-1.5 flex-1 max-w-[140px]">
                        <span className="text-xs font-bold text-emerald-800">₹</span>
                        <input
                          key={`${p.prize_no}-amount`}
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="any"
                          placeholder="Amount"
                          value={amountDrafts[p.prize_no] !== undefined ? amountDrafts[p.prize_no] : (amount > 0 ? String(amount) : '')}
                          onChange={(e) => handleAmountDraftChange(p.prize_no, e.target.value, 'CASH')}
                          onBlur={(e) => commitPrizeAmount(p.prize_no, e.target.value, 'CASH')}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              commitPrizeAmount(p.prize_no, (e.target as HTMLInputElement).value, 'CASH');
                              (e.target as HTMLInputElement).blur();
                            }
                          }}
                          className="w-full min-h-[38px] sm:min-h-[30px] text-xs font-black px-2.5 py-1 border-[1.5px] border-emerald-300 bg-white rounded-lg text-slate-900 placeholder:text-slate-400 tabular-nums focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20"
                        />
                      </div>
                    </div>
                  )}

                  {/* Trust Purchase Cost Field */}
                  {status === 'TRUST' && (
                    <div className="relative z-10 bg-orange-50/80 border-[1.5px] border-orange-200 rounded-xl px-2.5 py-2 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-orange-900 font-black text-[11px] shrink-0">
                        <Receipt size={14} className="text-orange-700" />
                        <span>Trust Cost:</span>
                      </div>
                      <div className="flex items-center gap-1.5 flex-1 max-w-[140px]">
                        <span className="text-xs font-bold text-orange-800">₹</span>
                        <input
                          key={`${p.prize_no}-amount`}
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="any"
                          placeholder="Amount"
                          value={amountDrafts[p.prize_no] !== undefined ? amountDrafts[p.prize_no] : (amount > 0 ? String(amount) : '')}
                          onChange={(e) => handleAmountDraftChange(p.prize_no, e.target.value, 'TRUST')}
                          onBlur={(e) => commitPrizeAmount(p.prize_no, e.target.value, 'TRUST')}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              commitPrizeAmount(p.prize_no, (e.target as HTMLInputElement).value, 'TRUST');
                              (e.target as HTMLInputElement).blur();
                            }
                          }}
                          className="w-full min-h-[38px] sm:min-h-[30px] text-xs font-black px-2.5 py-1 border-[1.5px] border-orange-300 bg-white rounded-lg text-slate-900 placeholder:text-slate-400 tabular-nums focus:outline-none focus:border-orange-600 focus:ring-2 focus:ring-orange-500/20"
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
        <div className="bg-white rounded-2xl border-[1.5px] border-slate-200/90 overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-[#0A3C6E] text-white text-[11px] font-black uppercase tracking-wider border-b border-[#083059]">
                  <th className="py-3 px-3.5 sm:px-4 whitespace-nowrap">Prize #</th>
                  <th className="py-3 px-3.5 sm:px-4 whitespace-nowrap">Prize Item</th>
                  <th className="py-3 px-3.5 sm:px-4">Display Sponsor</th>
                  <th className="py-3 px-3.5 sm:px-4">Original Details</th>
                  <th className="py-3 px-3.5 sm:px-4 text-center whitespace-nowrap">Status / Amount</th>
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
                    rowBg = 'bg-emerald-50/40 hover:bg-emerald-50/70';
                    selectBorder = 'border-emerald-300 text-emerald-900 bg-emerald-50';
                  } else if (status === 'TRUST') {
                    rowBg = 'bg-orange-50/40 hover:bg-orange-50/70';
                    selectBorder = 'border-orange-300 text-orange-800 bg-orange-50';
                  }

                  const savedPhone = track.contactNumber || p.contact_number;

                  return (
                    <tr key={p.prize_no} className={cn("transition-all", rowBg, status === 'CASH' && "opacity-45 saturate-75 has-[input:focus]:opacity-85")}>
                      <td className="py-3 px-3.5 sm:px-4 font-black text-emerald-900 shrink-0 whitespace-nowrap tabular-nums">
                        {p.prize_no}
                      </td>
                      <td className="py-3 px-3.5 sm:px-4 font-black text-slate-900 whitespace-nowrap">
                        {p.prize_item}
                      </td>
                      <td className="py-3 px-3.5 sm:px-4 font-malayalam font-bold text-emerald-800 min-w-[180px]">
                        {p.display_sponsor}
                      </td>
                      <td className="py-3 px-3.5 sm:px-4 font-malayalam text-slate-600 text-xs min-w-[200px] max-w-xs">
                        <div className="truncate" title={p.origin_sponsor}>
                          {p.origin_sponsor}
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 font-sans">
                          {savedPhone ? (
                            <>
                              <span className="inline-flex items-center gap-1 text-[11px] font-black text-slate-800 bg-slate-100 px-2 py-1 rounded-lg border border-slate-200 tabular-nums">
                                <Phone size={10} className="text-emerald-700 shrink-0" />
                                {savedPhone}
                              </span>
                              <a
                                href={`tel:${formatTelHref(savedPhone)}`}
                                title={`Call ${savedPhone}`}
                                className="min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10px] font-black transition active:scale-95"
                              >
                                <PhoneCall size={11} />
                                <span>Call</span>
                              </a>
                              <button
                                type="button"
                                onClick={() => openContactPickerModal(p)}
                                title="Change Contact"
                                className="min-h-[30px] min-w-[30px] inline-flex items-center justify-center px-1.5 py-1 bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 rounded-lg text-[10px] font-bold cursor-pointer"
                              >
                                <Contact size={12} />
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openContactPickerModal(p)}
                              className="min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg text-[10px] font-bold transition cursor-pointer"
                            >
                              <Contact size={11} />
                              <span>Add Contact</span>
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3.5 sm:px-4 text-center whitespace-nowrap">
                        <div className="inline-flex flex-col items-center gap-1.5">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleSharePrizeCard(p)}
                              disabled={sharingPrizeNo === p.prize_no}
                              aria-label={`Share ${p.prize_no} prize card`}
                              title="Share Prize Card"
                              className="min-h-[36px] min-w-[36px] sm:min-h-[30px] sm:min-w-[30px] inline-flex items-center justify-center rounded-xl border-[1.5px] border-slate-200 bg-white hover:bg-slate-100 text-[#0A3C6E] transition cursor-pointer disabled:opacity-60"
                            >
                              {sharingPrizeNo === p.prize_no ? (
                                <Loader2 size={13} className="animate-spin" />
                              ) : (
                                <Share2 size={13} />
                              )}
                            </button>
                            <select
                              value={status}
                              onChange={(e) => {
                                handleStatusChange(p.prize_no, e.target.value as any);
                                e.currentTarget.blur();
                              }}
                              className={cn(
                                "min-h-[36px] sm:min-h-[30px] text-xs font-black rounded-xl px-2.5 py-1 border-[1.5px] focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer",
                                selectBorder
                              )}
                            >
                              <option value="PENDING">⏳ Pending</option>
                              <option value="SPONSOR">🎁 Own / Sponsor Received</option>
                              <option value="CASH">💵 Cash Collected</option>
                              <option value="TRUST">🛒 Trust</option>
                            </select>
                          </div>

                          {(status === 'TRUST' || status === 'CASH') && (
                            <div className="flex items-center gap-1">
                              <span className={cn("text-[10px] font-bold", status === 'CASH' ? "text-emerald-800" : "text-orange-800")}>₹</span>
                              <input
                                key={`${p.prize_no}-amount`}
                                type="number"
                                inputMode="decimal"
                                min="0"
                                step="any"
                                placeholder="Amount"
                                value={amountDrafts[p.prize_no] !== undefined ? amountDrafts[p.prize_no] : (amount > 0 ? String(amount) : '')}
                                onChange={(e) => handleAmountDraftChange(p.prize_no, e.target.value, status)}
                                onBlur={(e) => commitPrizeAmount(p.prize_no, e.target.value, status)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    commitPrizeAmount(p.prize_no, (e.target as HTMLInputElement).value, status);
                                    (e.target as HTMLInputElement).blur();
                                  }
                                }}
                                className={cn(
                                  "w-24 min-h-[34px] sm:min-h-[28px] text-[11px] font-black px-2 py-0.5 border-[1.5px] rounded-lg bg-white tabular-nums focus:outline-none focus:ring-2",
                                  status === 'CASH'
                                    ? "border-emerald-300 text-emerald-950 focus:ring-emerald-500/20"
                                    : "border-orange-300 text-orange-950 focus:ring-orange-500/20"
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
                const catTheme = getPrizeCategoryTheme(cat);
                return (
                  <div 
                    key={idx}
                    onClick={() => {
                      setSelectedCategory(cat);
                      setShowCategoryDrawer(false);
                    }}
                    className="flex items-center justify-between bg-slate-50 hover:bg-emerald-50/60 p-3 rounded-xl border border-slate-200 cursor-pointer transition-all"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 pr-2">
                      <span className={cn("w-4 h-4 rounded-md shrink-0 border border-black/15 shadow-2xs", catTheme.swatch)} />
                      <div className="min-w-0">
                        <p className="font-bold text-slate-800 text-xs truncate uppercase">{cat}</p>
                        <p className="text-[10px] text-slate-400 font-semibold">{pct}% collected</p>
                      </div>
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
                className="px-4 py-2 bg-[#0A3C6E] hover:bg-[#083059] text-white rounded-xl text-xs font-bold cursor-pointer"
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

      {/* Animated KPI Card Details Modal (stays open on screen with spring animation) */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {activeDetailCard && (() => {
            const q = detailModalSearch.toLowerCase().trim();
            const matchesPrizeQuery = (p: PrizeItem) => {
              if (!q) return true;
              const track = prizeTracking[p.prize_no];
              const phone = (track?.contactNumber || p.contact_number || '').toLowerCase();
              return (
                p.prize_no.toLowerCase().includes(q) ||
                p.prize_item.toLowerCase().includes(q) ||
                p.display_sponsor.toLowerCase().includes(q) ||
                p.origin_sponsor.toLowerCase().includes(q) ||
                phone.includes(q)
              );
            };

            const cardMeta: Record<KpiCardKey, {
              title: string;
              subtitle: string;
              headerBg: string;
              icon: React.ReactNode;
            }> = {
              TOTAL: {
                title: 'Total Prizes Details',
                subtitle: `${stats.total} Total Prizes · ${stats.collectedCount} Collected · ${stats.pendingCount} Pending`,
                headerBg: 'bg-[#0A3C6E]',
                icon: <Gift size={18} className="text-[#6FB6E4]" />,
              },
              COLLECTED: {
                title: 'Collected Prizes Details',
                subtitle: `${stats.collectedCount} Collected (${stats.percentCollected}%) · ${stats.sponsorCount} Sp · ${stats.cashCount} Cash · ${stats.trustCount} Trust`,
                headerBg: 'bg-[#005813]',
                icon: <CheckCircle2 size={18} className="text-emerald-300" />,
              },
              PENDING: {
                title: 'Pending Prizes Details',
                subtitle: `${stats.pendingCount} Pending (${100 - stats.percentCollected}% Remaining)`,
                headerBg: 'bg-[#b50000]',
                icon: <Clock size={18} className="text-rose-200" />,
              },
              TRUST: {
                title: 'Trust Expense Details',
                subtitle: `${stats.trustCount} Items Purchased · Total ₹${stats.trustTotalAmount.toLocaleString('en-IN')}`,
                headerBg: 'bg-[#0A3C6E]',
                icon: <ShoppingCart size={18} className="text-[#6FB6E4]" />,
              },
              RECEIVED: {
                title: 'Received & Cash Details',
                subtitle: `Total Cash In ₹${stats.totalCashIn.toLocaleString('en-IN')} · Cash ${stats.cashCount} · Ledger ${receivedAmounts.length}`,
                headerBg: 'bg-[#440387]',
                icon: <HandCoins size={18} className="text-purple-200" />,
              },
              BALANCE: {
                title: 'Net Balance Details',
                subtitle: `Net Balance ₹${stats.balanceAmount.toLocaleString('en-IN')} · (Received + Cash) - Trust`,
                headerBg: 'bg-[#0A3C6E]',
                icon: <Scale size={18} className="text-[#6FB6E4]" />,
              },
            };

            const meta = cardMeta[activeDetailCard];

            const modalPrizesList = prizes.filter((p) => {
              const track = prizeTracking[p.prize_no] || { status: 'PENDING', amount: 0 };
              if (activeDetailCard === 'PENDING') {
                return track.status === 'PENDING' && matchesPrizeQuery(p);
              }
              if (activeDetailCard === 'COLLECTED') {
                const isCollected = track.status === 'SPONSOR' || track.status === 'CASH' || track.status === 'TRUST';
                if (!isCollected) return false;
                if (detailCollectedSubTab !== 'ALL' && track.status !== detailCollectedSubTab) return false;
                return matchesPrizeQuery(p);
              }
              if (activeDetailCard === 'TRUST') {
                return track.status === 'TRUST' && matchesPrizeQuery(p);
              }
              if (activeDetailCard === 'TOTAL') {
                return matchesPrizeQuery(p);
              }
              return false;
            });

            const filteredCashEntries = cashCollectedEntries.filter((entry) => {
              if (!q) return true;
              return (
                entry.prizeNo.toLowerCase().includes(q) ||
                entry.prizeItem.toLowerCase().includes(q) ||
                (entry.originalSponsorName || '').toLowerCase().includes(q) ||
                (entry.sponsorName || '').toLowerCase().includes(q)
              );
            });

            const filteredLedgerEntries = receivedAmounts.filter((entry) => {
              if (!q) return true;
              return (entry.name || '').toLowerCase().includes(q);
            });

            const trustPrizes = prizes.filter((p) => (prizeTracking[p.prize_no]?.status || 'PENDING') === 'TRUST');

            const handleShareActiveSummary = async () => {
              if (isSharingDetailModal) return;
              setIsSharingDetailModal(true);
              try {
                const headerHexMap: Record<KpiCardKey, string> = {
                  TOTAL: '#0A3C6E',
                  COLLECTED: '#005813',
                  PENDING: '#b50000',
                  TRUST: '#0A3C6E',
                  RECEIVED: '#440387',
                  BALANCE: '#0A3C6E',
                };

                let metrics: Array<{ label: string; value: string }> = [];
                let rows: Array<{ badge: string; title: string; detail?: string; rightValue?: string }> = [];

                if (activeDetailCard === 'TOTAL') {
                  metrics = [
                    { label: 'Total Prizes', value: String(stats.total) },
                    { label: 'Collected', value: `${stats.collectedCount} (${stats.percentCollected}%)` },
                    { label: 'Pending', value: String(stats.pendingCount) },
                  ];
                  if (detailTotalSubTab === 'CATEGORIES') {
                    rows = (Object.entries(categoryStatsMap) as [string, { total: number; collected: number }][])
                      .filter(([cat]) => !q || cat.toLowerCase().includes(q))
                      .map(([cat, data], idx) => ({
                        badge: `#${idx + 1}`,
                        title: cat,
                        detail: `${data.total > 0 ? Math.round((data.collected / data.total) * 100) : 0}% collected`,
                        rightValue: `${data.collected} / ${data.total}`,
                      }));
                  } else {
                    rows = modalPrizesList.map((p) => {
                      const tr = prizeTracking[p.prize_no] || { status: 'PENDING', amount: 0 };
                      const amt = (tr.status === 'TRUST' || tr.status === 'CASH') ? (Number(tr.amount) || 0) : 0;
                      return {
                        badge: p.prize_no,
                        title: p.prize_item,
                        detail: `${p.display_sponsor} (${tr.status})`,
                        rightValue: amt > 0 ? `₹${amt.toLocaleString('en-IN')}` : tr.status,
                      };
                    });
                  }
                } else if (activeDetailCard === 'COLLECTED' || activeDetailCard === 'PENDING' || activeDetailCard === 'TRUST') {
                  if (activeDetailCard === 'COLLECTED') {
                    metrics = [
                      { label: 'Own / Sponsor Received', value: String(stats.sponsorCount) },
                      { label: 'Cash Prizes', value: String(stats.cashCount) },
                      { label: 'Trust Purchase', value: String(stats.trustCount) },
                    ];
                  } else if (activeDetailCard === 'PENDING') {
                    metrics = [
                      { label: 'Pending', value: String(stats.pendingCount) },
                      { label: 'Remaining', value: `${100 - stats.percentCollected}%` },
                      { label: 'Collected', value: `${stats.collectedCount} / ${stats.total}` },
                    ];
                  } else {
                    metrics = [
                      { label: 'Trust Items', value: String(stats.trustCount) },
                      { label: 'Trust Spent', value: `₹${stats.trustTotalAmount.toLocaleString('en-IN')}` },
                      { label: 'Net Balance', value: `₹${stats.balanceAmount.toLocaleString('en-IN')}` },
                    ];
                  }
                  rows = modalPrizesList.map((p) => {
                    const tr = prizeTracking[p.prize_no] || { status: 'PENDING', amount: 0 };
                    const amt = (tr.status === 'TRUST' || tr.status === 'CASH') ? (Number(tr.amount) || 0) : 0;
                    const phone = tr.contactNumber || p.contact_number;
                    return {
                      badge: p.prize_no,
                      title: p.prize_item,
                      detail: phone ? `${p.display_sponsor} • ${phone}` : p.display_sponsor,
                      rightValue: amt > 0 ? `₹${amt.toLocaleString('en-IN')}` : tr.status,
                    };
                  });
                } else if (activeDetailCard === 'RECEIVED') {
                  metrics = [
                    { label: 'Cash Prizes', value: `₹${stats.cashTotalAmount.toLocaleString('en-IN')}` },
                    { label: 'Sponsor Ledger', value: `₹${stats.totalReceivedAmount.toLocaleString('en-IN')}` },
                    { label: 'Total Cash In', value: `₹${stats.totalCashIn.toLocaleString('en-IN')}` },
                  ];
                  const cashRows =
                    detailReceivedSubTab === 'ALL' || detailReceivedSubTab === 'CASH'
                      ? filteredCashEntries.map((c) => ({
                          badge: c.prizeNo,
                          title: c.prizeItem,
                          detail: c.sponsorName || c.originalSponsorName || 'Cash Collected',
                          rightValue: `₹${c.amount.toLocaleString('en-IN')}`,
                        }))
                      : [];
                  const ledgerRows =
                    detailReceivedSubTab === 'ALL' || detailReceivedSubTab === 'LEDGER'
                      ? filteredLedgerEntries.map((r, i) => ({
                          badge: `L${i + 1}`,
                          title: r.name,
                          detail: 'Sponsor Received Ledger',
                          rightValue: `₹${(Number(r.amount) || 0).toLocaleString('en-IN')}`,
                        }))
                      : [];
                  rows = [...cashRows, ...ledgerRows];
                } else if (activeDetailCard === 'BALANCE') {
                  metrics = [
                    { label: 'Total Cash In', value: `₹${stats.totalCashIn.toLocaleString('en-IN')}` },
                    { label: 'Trust Expense', value: `₹${stats.trustTotalAmount.toLocaleString('en-IN')}` },
                    { label: 'Net Balance', value: `₹${stats.balanceAmount.toLocaleString('en-IN')}` },
                  ];
                  rows = [
                    {
                      badge: '+ LEDGER',
                      title: `Sponsor Received Ledger (${receivedAmounts.length} entries)`,
                      rightValue: `+ ₹${stats.totalReceivedAmount.toLocaleString('en-IN')}`,
                    },
                    {
                      badge: '+ CASH',
                      title: `Prize Cash Collected (${stats.cashCount} prizes)`,
                      rightValue: `+ ₹${stats.cashTotalAmount.toLocaleString('en-IN')}`,
                    },
                    {
                      badge: '− TRUST',
                      title: `Trust Purchase Expenses (${stats.trustCount} items)`,
                      rightValue: `− ₹${stats.trustTotalAmount.toLocaleString('en-IN')}`,
                    },
                    {
                      badge: 'NET',
                      title: 'Net Prize Fund Balance',
                      detail: '(Received + Cash) − Trust Expense',
                      rightValue: `₹${stats.balanceAmount.toLocaleString('en-IN')}`,
                    },
                  ];
                }

                await sharePrizeSummaryPdf({
                  title: meta.title,
                  subtitle: meta.subtitle,
                  headerBgHex: headerHexMap[activeDetailCard],
                  metrics,
                  rows,
                  fileName: `prize_${activeDetailCard.toLowerCase()}_summary`,
                });
              } finally {
                setIsSharingDetailModal(false);
              }
            };

            const renderPrizeDetailRow = (p: PrizeItem, idx: number, showAmountField = false) => {
              const track = prizeTracking[p.prize_no] || { status: 'PENDING', amount: 0 };
              const status = track.status;
              const amount = Number(track.amount) || 0;
              const savedPhone = track.contactNumber || p.contact_number;
              const statusTheme = PRIZE_STATUS_THEMES[status] || PRIZE_STATUS_THEMES.PENDING;
              const shouldFade = status === 'CASH' && activeDetailCard !== 'RECEIVED';

              return (
                <motion.div
                  key={p.prize_no}
                  initial={idx < 14 ? { opacity: 0, y: 10 } : false}
                  animate={{ opacity: shouldFade ? 0.45 : 1, y: 0 }}
                  transition={{ duration: 0.2, delay: idx < 14 ? idx * 0.02 : 0 }}
                  className={cn(
                    "bg-white rounded-2xl border-[1.5px] overflow-hidden shadow-2xs transition-[filter,opacity]",
                    shouldFade && "saturate-75 has-[input:focus]:!opacity-85",
                    statusTheme.modalCardBorder
                  )}
                >
                  {/* Full Status-Colored Header */}
                  <div className={cn("px-3 sm:px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-white transition-colors duration-200", statusTheme.headerBg)}>
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={cn("text-[11px] font-black px-2 py-0.5 rounded-lg tabular-nums shrink-0", statusTheme.badgeBg)}>
                        {p.prize_no}
                      </span>
                      <span className="font-black text-white text-xs sm:text-sm truncate">
                        {p.prize_item}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleSharePrizeCard(p)}
                        disabled={sharingPrizeNo === p.prize_no}
                        aria-label={`Share ${p.prize_no} prize card`}
                        title="Share Prize Card"
                        className={cn(
                          "min-h-[34px] min-w-[34px] flex items-center justify-center rounded-xl border transition cursor-pointer disabled:opacity-60",
                          statusTheme.controlBg
                        )}
                      >
                        {sharingPrizeNo === p.prize_no ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <Share2 size={14} />
                        )}
                      </button>

                      <div className="relative">
                        <select
                          value={status}
                          onChange={(e) => {
                            handleStatusChange(p.prize_no, e.target.value as any);
                            e.currentTarget.blur();
                          }}
                          aria-label={`Status for ${p.prize_no}`}
                          className={cn(
                            "min-h-[34px] text-[11px] font-black rounded-xl pl-2.5 pr-7 py-1 border focus:outline-none focus:ring-2 focus:ring-white/60 cursor-pointer appearance-none transition-colors",
                            statusTheme.controlBg
                          )}
                        >
                          <option value="PENDING" className="bg-rose-600 text-white font-bold">⏳ Pending</option>
                          <option value="SPONSOR" className="bg-[#1783C1] text-white font-bold">🎁 Own / Sponsor Received</option>
                          <option value="CASH" className="bg-emerald-600 text-white font-bold">💵 Cash Collected</option>
                          <option value="TRUST" className="bg-orange-600 text-white font-bold">🛒 Trust Purchase</option>
                        </select>
                        <ChevronDown size={13} className="absolute right-2 top-1/2 -translate-y-1/2 text-white pointer-events-none" />
                      </div>
                    </div>
                  </div>

                  <div className="relative overflow-hidden p-3 sm:p-3.5 space-y-2.5">
                  {(status === 'SPONSOR' || status === 'CASH') && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-hidden z-0"
                    >
                      <span
                        className={cn(
                          "font-black uppercase tracking-[0.14em] text-[26px] sm:text-[32px] leading-none -rotate-12 whitespace-nowrap px-3.5 py-1 rounded-xl border-[3px]",
                          status === 'CASH'
                            ? "text-emerald-700/25 border-emerald-700/25"
                            : "text-[#1783C1]/20 border-[#1783C1]/20"
                        )}
                      >
                        COMPLETE
                      </span>
                    </div>
                  )}

                  <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider block">
                        Display Sponsor
                      </span>
                      <p className="font-malayalam text-slate-900 font-bold text-xs leading-snug mt-0.5">
                        {p.display_sponsor}
                      </p>
                    </div>
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[9.5px] font-bold text-slate-400 uppercase tracking-wider">
                          Original Sponsor
                        </span>
                        <button
                          type="button"
                          onClick={() => openContactPickerModal(p)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 transition cursor-pointer shrink-0"
                        >
                          <Contact size={11} />
                          <span>{savedPhone ? 'Edit' : 'Add Contact'}</span>
                        </button>
                      </div>
                      <p className="font-malayalam text-slate-700 text-[11px] leading-snug mt-0.5">
                        {p.origin_sponsor}
                      </p>
                    </div>
                  </div>

                  {(savedPhone || (showAmountField && (status === 'TRUST' || status === 'CASH')) || (!showAmountField && amount > 0 && (status === 'TRUST' || status === 'CASH'))) && (
                    <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      {savedPhone ? (
                        <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1">
                          <Phone size={12} className="text-emerald-700 shrink-0" />
                          <span className="text-xs font-black text-slate-800 tabular-nums">{savedPhone}</span>
                          <a
                            href={`tel:${formatTelHref(savedPhone)}`}
                            className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10.5px] font-black transition"
                          >
                            <PhoneCall size={11} />
                            <span>Call</span>
                          </a>
                        </div>
                      ) : <span />}

                      {(status === 'TRUST' || status === 'CASH') && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-black text-slate-600">
                            {status === 'CASH' ? 'Cash:' : 'Trust Cost:'}
                          </span>
                          <span className="text-xs font-bold text-slate-500">₹</span>
                          <input
                            key={`modal-${p.prize_no}-amount`}
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="any"
                            placeholder="Amount"
                            value={amountDrafts[p.prize_no] !== undefined ? amountDrafts[p.prize_no] : (amount > 0 ? String(amount) : '')}
                            onChange={(e) => handleAmountDraftChange(p.prize_no, e.target.value, status)}
                            onBlur={(e) => commitPrizeAmount(p.prize_no, e.target.value, status)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                commitPrizeAmount(p.prize_no, (e.target as HTMLInputElement).value, status);
                                (e.target as HTMLInputElement).blur();
                              }
                            }}
                            className="w-28 min-h-[32px] text-xs font-black px-2.5 py-1 border-[1.5px] border-slate-300 rounded-lg bg-slate-50 focus:bg-white text-slate-900 tabular-nums focus:outline-none focus:border-[#1783C1]"
                          />
                        </div>
                      )}
                    </div>
                  )}
                  </div>
                </motion.div>
              );
            };

            return (
              <motion.div
                key="kpi-detail-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                onClick={(e) => {
                  if (e.target === e.currentTarget) setActiveDetailCard(null);
                }}
                className="fixed inset-0 bg-black/60 backdrop-blur-[2px] z-[105] flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden"
              >
                <motion.div
                  key={activeDetailCard}
                  initial={{ opacity: 0, y: 40, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 28, scale: 0.97 }}
                  transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                  className="bg-[#EFF3F7] rounded-t-3xl sm:rounded-3xl max-w-3xl w-full max-h-[90vh] sm:max-h-[88vh] flex flex-col shadow-2xl overflow-hidden border border-white/20"
                >
                  {/* Colored Header Matching Tapped Card */}
                  <div className={cn("px-4 sm:px-6 py-4 text-white shrink-0 space-y-3", meta.headerBg)}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
                          {meta.icon}
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-black text-base sm:text-lg tracking-tight truncate">
                            {meta.title}
                          </h3>
                          <p className="text-[11px] font-bold text-white/85 truncate tabular-nums">
                            {meta.subtitle}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleShareActiveSummary()}
                          disabled={isSharingDetailModal}
                          aria-label={`Share ${meta.title} as PDF`}
                          title="Share PDF"
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/20 transition cursor-pointer shrink-0 disabled:opacity-60"
                        >
                          {isSharingDetailModal ? (
                            <Loader2 size={17} className="animate-spin" />
                          ) : (
                            <Share2 size={17} />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveDetailCard(null)}
                          aria-label="Close details"
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/20 transition cursor-pointer shrink-0"
                        >
                          <X size={18} />
                        </button>
                      </div>
                    </div>

                    {/* Quick Switch Pills across all 6 KPI Cards */}
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                      {(
                        [
                          { key: 'TOTAL', label: `Total (${stats.total})` },
                          { key: 'COLLECTED', label: `Collected (${stats.collectedCount})` },
                          { key: 'PENDING', label: `Pending (${stats.pendingCount})` },
                          { key: 'TRUST', label: `Trust (₹${stats.trustTotalAmount.toLocaleString('en-IN')})` },
                          { key: 'RECEIVED', label: `Received/Cash (₹${stats.totalCashIn.toLocaleString('en-IN')})` },
                          { key: 'BALANCE', label: `Balance (₹${stats.balanceAmount.toLocaleString('en-IN')})` },
                        ] as { key: KpiCardKey; label: string }[]
                      ).map((pill) => (
                        <button
                          key={pill.key}
                          type="button"
                          onClick={() => openKpiDetailModal(pill.key)}
                          className={cn(
                            "px-2.5 py-1 rounded-lg text-[10.5px] font-black whitespace-nowrap shrink-0 transition cursor-pointer tabular-nums border",
                            activeDetailCard === pill.key
                              ? "bg-white text-[#0A3C6E] border-white shadow-xs"
                              : "bg-white/10 text-white/85 border-white/20 hover:bg-white/20"
                          )}
                        >
                          {pill.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Modal Sub-Controls (Search & Sub-tabs) */}
                  {activeDetailCard !== 'BALANCE' && (
                    <div className="bg-white px-4 sm:px-6 py-3 border-b border-slate-200/80 space-y-2.5 shrink-0">
                      <div className="relative flex items-center bg-slate-50 border border-slate-200 rounded-xl focus-within:bg-white focus-within:border-[#1783C1] focus-within:ring-2 focus-within:ring-[#1783C1]/15 transition-all">
                        <Search size={15} className="ml-3 text-slate-400 shrink-0" />
                        <input
                          type="text"
                          value={detailModalSearch}
                          onChange={(e) => setDetailModalSearch(e.target.value)}
                          placeholder="Search prize #, item, sponsor, or phone..."
                          className="w-full bg-transparent px-2.5 py-2 text-xs font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none"
                        />
                        {detailModalSearch && (
                          <button
                            type="button"
                            onClick={() => setDetailModalSearch('')}
                            className="mr-1.5 p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                            aria-label="Clear modal search"
                          >
                            <X size={14} />
                          </button>
                        )}
                      </div>

                      {activeDetailCard === 'TOTAL' && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailTotalSubTab('LIST')}
                            className={cn(
                              "px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer",
                              detailTotalSubTab === 'LIST'
                                ? "bg-[#0A3C6E] text-white"
                                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                            )}
                          >
                            All Prizes ({modalPrizesList.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => setDetailTotalSubTab('CATEGORIES')}
                            className={cn(
                              "px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer",
                              detailTotalSubTab === 'CATEGORIES'
                                ? "bg-[#0A3C6E] text-white"
                                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                            )}
                          >
                            22 Categories ({categories.length})
                          </button>
                        </div>
                      )}

                      {activeDetailCard === 'COLLECTED' && (
                        <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                          {(
                            [
                              { id: 'ALL', label: `All (${stats.collectedCount})` },
                              { id: 'SPONSOR', label: `Own/Sponsor Received (${stats.sponsorCount})` },
                              { id: 'CASH', label: `Cash (${stats.cashCount})` },
                              { id: 'TRUST', label: `Trust (${stats.trustCount})` },
                            ] as const
                          ).map((tab) => (
                            <button
                              key={tab.id}
                              type="button"
                              onClick={() => setDetailCollectedSubTab(tab.id)}
                              className={cn(
                                "px-3 py-1.5 rounded-xl text-xs font-black whitespace-nowrap shrink-0 transition cursor-pointer tabular-nums",
                                detailCollectedSubTab === tab.id
                                  ? "bg-[#005813] text-white"
                                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                              )}
                            >
                              {tab.label}
                            </button>
                          ))}
                        </div>
                      )}

                      {activeDetailCard === 'RECEIVED' && (
                        <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                          {(
                            [
                              { id: 'ALL', label: `All (${filteredCashEntries.length + filteredLedgerEntries.length})` },
                              { id: 'CASH', label: `Cash Prizes (${filteredCashEntries.length} · ₹${stats.cashTotalAmount.toLocaleString('en-IN')})` },
                              { id: 'LEDGER', label: `Sponsor Ledger (${filteredLedgerEntries.length} · ₹${stats.totalReceivedAmount.toLocaleString('en-IN')})` },
                            ] as const
                          ).map((tab) => (
                            <button
                              key={tab.id}
                              type="button"
                              onClick={() => setDetailReceivedSubTab(tab.id)}
                              className={cn(
                                "px-3 py-1.5 rounded-xl text-xs font-black whitespace-nowrap shrink-0 transition cursor-pointer tabular-nums",
                                detailReceivedSubTab === tab.id
                                  ? "bg-[#440387] text-white"
                                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                              )}
                            >
                              {tab.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Scrollable Body */}
                  <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-2.5">
                    {activeDetailCard === 'TOTAL' && detailTotalSubTab === 'CATEGORIES' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {(Object.entries(categoryStatsMap) as [string, { total: number; collected: number }][])
                          .filter(([cat]) => !q || cat.toLowerCase().includes(q))
                          .map(([cat, data], idx) => {
                            const pct = data.total > 0 ? Math.round((data.collected / data.total) * 100) : 0;
                            const catTheme = getPrizeCategoryTheme(cat);
                            return (
                              <div
                                key={cat}
                                onClick={() => {
                                  setSelectedCategory(cat);
                                  setStatusFilter('ALL');
                                  setActiveDetailCard(null);
                                }}
                                className="flex items-center justify-between bg-white hover:bg-blue-50/60 p-3 rounded-xl border border-slate-200 cursor-pointer transition-all"
                              >
                                <div className="flex items-center gap-2.5 min-w-0 pr-2">
                                  <span className={cn("w-4 h-4 rounded-md shrink-0 border border-black/15", catTheme.swatch)} />
                                  <div className="min-w-0">
                                    <p className="font-black text-slate-800 text-xs truncate uppercase">
                                      {idx + 1}. {cat}
                                    </p>
                                    <p className="text-[10px] text-slate-500 font-semibold">{pct}% collected</p>
                                  </div>
                                </div>
                                <span className="text-xs font-black text-[#0A3C6E] bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-lg tabular-nums shrink-0">
                                  {data.collected} / {data.total}
                                </span>
                              </div>
                            );
                          })}
                      </div>
                    )}

                    {(activeDetailCard === 'PENDING' ||
                      activeDetailCard === 'COLLECTED' ||
                      activeDetailCard === 'TRUST' ||
                      (activeDetailCard === 'TOTAL' && detailTotalSubTab === 'LIST')) && (
                      modalPrizesList.length === 0 ? (
                        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
                          <p className="text-sm font-black text-slate-700">
                            {activeDetailCard === 'PENDING'
                              ? 'No pending prizes found!'
                              : activeDetailCard === 'TRUST'
                                ? 'No Trust Purchase items recorded yet.'
                                : 'No matching prizes found.'}
                          </p>
                          <p className="text-xs text-slate-500">
                            {detailModalSearch ? 'Try clearing your search term.' : 'Entries updated here sync immediately.'}
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {modalPrizesList.map((p, idx) =>
                            renderPrizeDetailRow(
                              p,
                              idx,
                              activeDetailCard === 'TRUST' || activeDetailCard === 'COLLECTED'
                            )
                          )}
                        </div>
                      )
                    )}

                    {activeDetailCard === 'RECEIVED' && (
                      <div className="space-y-3">
                        <div className="grid grid-cols-3 gap-2">
                          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-2.5 text-center">
                            <span className="text-[9.5px] font-black uppercase text-emerald-800 block">Cash Prizes</span>
                            <span className="text-sm font-black text-emerald-950 tabular-nums">
                              ₹{stats.cashTotalAmount.toLocaleString('en-IN')}
                            </span>
                          </div>
                          <div className="bg-blue-50 border border-blue-200 rounded-xl p-2.5 text-center">
                            <span className="text-[9.5px] font-black uppercase text-blue-800 block">Sponsor Ledger</span>
                            <span className="text-sm font-black text-blue-950 tabular-nums">
                              ₹{stats.totalReceivedAmount.toLocaleString('en-IN')}
                            </span>
                          </div>
                          <div className="bg-purple-50 border border-purple-200 rounded-xl p-2.5 text-center">
                            <span className="text-[9.5px] font-black uppercase text-purple-900 block">Total Cash In</span>
                            <span className="text-sm font-black text-purple-950 tabular-nums">
                              ₹{stats.totalCashIn.toLocaleString('en-IN')}
                            </span>
                          </div>
                        </div>

                        {(detailReceivedSubTab === 'ALL' || detailReceivedSubTab === 'CASH') && (
                          <div className="space-y-2">
                            <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-600 px-0.5">
                              Cash Collected Prizes ({filteredCashEntries.length})
                            </h4>
                            {filteredCashEntries.length === 0 ? (
                              <div className="bg-white rounded-xl border border-slate-200 p-4 text-center text-xs text-slate-400 italic">
                                No cash collected prizes matching filter.
                              </div>
                            ) : (
                              filteredCashEntries.map((entry, idx) => {
                                const prizeObj = prizes.find((p) => p.prize_no === entry.prizeNo);
                                if (prizeObj) {
                                  return renderPrizeDetailRow(prizeObj, idx, true);
                                }
                                return null;
                              })
                            )}
                          </div>
                        )}

                        {(detailReceivedSubTab === 'ALL' || detailReceivedSubTab === 'LEDGER') && (
                          <div className="space-y-2">
                            <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-600 px-0.5">
                              Sponsor Received Ledger ({filteredLedgerEntries.length})
                            </h4>
                            {filteredLedgerEntries.length === 0 ? (
                              <div className="bg-white rounded-xl border border-slate-200 p-4 text-center text-xs text-slate-400 italic">
                                No sponsor ledger entries yet.
                              </div>
                            ) : (
                              <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                                {filteredLedgerEntries.map((entry, idx) => (
                                  <div key={entry.id || idx} className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      <span className="w-6 h-6 rounded-lg bg-purple-100 text-purple-800 text-[10px] font-black flex items-center justify-center shrink-0 tabular-nums">
                                        {idx + 1}
                                      </span>
                                      <span className="text-xs font-bold text-slate-800 truncate">
                                        {entry.name}
                                      </span>
                                    </div>
                                    <span className="text-xs font-black text-purple-900 tabular-nums shrink-0">
                                      ₹{(Number(entry.amount) || 0).toLocaleString('en-IN')}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {activeDetailCard === 'BALANCE' && (
                      <div className="space-y-3">
                        <div className="bg-white rounded-2xl border-[1.5px] border-slate-200 p-4 space-y-2.5 shadow-2xs">
                          <h4 className="text-xs font-black uppercase tracking-wider text-[#0A3C6E]">
                            Prize Fund Balance Summary
                          </h4>
                          <div className="space-y-2 text-xs">
                            <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                              <span className="font-semibold text-slate-600">
                                Sponsor Received Ledger ({receivedAmounts.length} entries)
                              </span>
                              <span className="font-black text-emerald-700 tabular-nums">
                                + ₹{stats.totalReceivedAmount.toLocaleString('en-IN')}
                              </span>
                            </div>
                            <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                              <span className="font-semibold text-slate-600">
                                Prize Cash Collected ({stats.cashCount} prizes)
                              </span>
                              <span className="font-black text-emerald-700 tabular-nums">
                                + ₹{stats.cashTotalAmount.toLocaleString('en-IN')}
                              </span>
                            </div>
                            <div className="flex items-center justify-between py-1.5 border-b border-slate-200 bg-blue-50/60 px-2.5 rounded-lg">
                              <span className="font-black text-[#0A3C6E]">
                                Total Cash In (Received + Cash)
                              </span>
                              <span className="font-black text-[#0A3C6E] tabular-nums">
                                ₹{stats.totalCashIn.toLocaleString('en-IN')}
                              </span>
                            </div>
                            <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                              <span className="font-semibold text-slate-600">
                                Trust Purchase Expenses ({stats.trustCount} items)
                              </span>
                              <span className="font-black text-rose-700 tabular-nums">
                                − ₹{stats.trustTotalAmount.toLocaleString('en-IN')}
                              </span>
                            </div>
                            <div className={cn(
                              "flex items-center justify-between py-2.5 px-3 rounded-xl border",
                              stats.balanceAmount >= 0
                                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                                : "bg-rose-50 border-rose-200 text-rose-900"
                            )}>
                              <span className="text-xs sm:text-sm font-black uppercase tracking-tight">
                                Net Balance
                              </span>
                              <span className="text-base sm:text-lg font-black tabular-nums">
                                ₹{stats.balanceAmount.toLocaleString('en-IN')}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-black uppercase text-[#440387]">
                                Cash & Received ({cashCollectedEntries.length + receivedAmounts.length})
                              </span>
                              <button
                                type="button"
                                onClick={() => openKpiDetailModal('RECEIVED')}
                                className="text-[10.5px] font-black text-[#1783C1] hover:underline cursor-pointer"
                              >
                                View All
                              </button>
                            </div>
                            {cashCollectedEntries.length === 0 && receivedAmounts.length === 0 ? (
                              <p className="text-xs text-slate-400 italic py-2">No cash or received entries yet.</p>
                            ) : (
                              <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                                {cashCollectedEntries.map((c) => (
                                  <div key={c.id} className="flex items-center justify-between text-xs bg-emerald-50/70 px-2.5 py-1.5 rounded-lg border border-emerald-100">
                                    <span className="font-bold text-slate-800 truncate pr-2">
                                      {c.prizeNo} · {c.prizeItem}
                                    </span>
                                    <span className="font-black text-emerald-900 tabular-nums shrink-0">
                                      ₹{c.amount.toLocaleString('en-IN')}
                                    </span>
                                  </div>
                                ))}
                                {receivedAmounts.map((r, i) => (
                                  <div key={r.id || i} className="flex items-center justify-between text-xs bg-purple-50/60 px-2.5 py-1.5 rounded-lg border border-purple-100">
                                    <span className="font-bold text-slate-800 truncate pr-2">{r.name}</span>
                                    <span className="font-black text-purple-900 tabular-nums shrink-0">
                                      ₹{(Number(r.amount) || 0).toLocaleString('en-IN')}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-black uppercase text-[#0A3C6E]">
                                Trust Expenses ({trustPrizes.length})
                              </span>
                              <button
                                type="button"
                                onClick={() => openKpiDetailModal('TRUST')}
                                className="text-[10.5px] font-black text-[#1783C1] hover:underline cursor-pointer"
                              >
                                View All
                              </button>
                            </div>
                            {trustPrizes.length === 0 ? (
                              <p className="text-xs text-slate-400 italic py-2">No trust purchases recorded yet.</p>
                            ) : (
                              <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                                {trustPrizes.map((p) => {
                                  const amt = Number(prizeTracking[p.prize_no]?.amount) || 0;
                                  return (
                                    <div key={p.prize_no} className="flex items-center justify-between text-xs bg-orange-50/60 px-2.5 py-1.5 rounded-lg border border-orange-100">
                                      <span className="font-bold text-slate-800 truncate pr-2">
                                        {p.prize_no} · {p.prize_item}
                                      </span>
                                      <span className="font-black text-orange-700 tabular-nums shrink-0">
                                        ₹{amt.toLocaleString('en-IN')}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Sticky Footer */}
                  <div className="bg-white px-4 sm:px-6 py-3 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
                    {activeDetailCard !== 'BALANCE' ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (activeDetailCard === 'TOTAL') setStatusFilter('ALL');
                          else if (activeDetailCard === 'COLLECTED') setStatusFilter('COLLECTED');
                          else if (activeDetailCard === 'PENDING') setStatusFilter('PENDING');
                          else if (activeDetailCard === 'TRUST') setStatusFilter('TRUST');
                          else if (activeDetailCard === 'RECEIVED') setStatusFilter('CASH');
                          setSelectedCategory('ALL');
                          setActiveDetailCard(null);
                        }}
                        className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-[#0A3C6E] rounded-xl text-xs font-black transition cursor-pointer"
                      >
                        Apply Filter to Page
                      </button>
                    ) : (
                      <span className="text-[11px] font-bold text-slate-500">
                        Live synced with Prize Collection
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveDetailCard(null)}
                      className="px-5 py-2 bg-[#0A3C6E] hover:bg-[#083059] text-white rounded-xl text-xs font-black transition cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            );
          })()}
        </AnimatePresence>,
        document.body
      )}

      {/* Contact Picker Form Modal (matching attached Contact Picker HTML + Google Contacts Permission) */}
      {contactModalPrize && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 bg-black/60 z-[120] flex items-center justify-center p-4 overflow-y-auto"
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
                  className="flex-1 bg-[#0A3C6E] hover:bg-[#1783C1] disabled:opacity-60 text-white font-medium py-2.5 px-4 rounded-xl transition cursor-pointer"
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
