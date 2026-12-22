/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import { Menu, X, Cloud, CloudOff, AlertCircle, CheckCircle, Bell, BellRing, Loader2, LogOut, Share2 } from 'lucide-react';
import Sidebar from './components/Sidebar';
import Dashboard from './components/Dashboard';
import TransactionForm from './components/TransactionForm';
import TransactionList from './components/TransactionList';
import BookWiseReport from './components/BookWiseReport';
import CreditManagement from './components/CreditManagement';
import SponsorsList from './components/SponsorsList';
import PrizeCollection from './components/PrizeCollection';
import PrizeCollectionSettings from './components/PrizeCollectionSettings';
import WinnerList from './components/WinnerList';
import IncomeExpenseManagement from './components/IncomeExpenseManagement';
import TreasuryHandoverManagement from './components/TreasuryHandoverManagement';
import ChecklistManagement from './components/ChecklistManagement';
import AnimatedNumber from './components/AnimatedNumber';
import Settings from './components/Settings';
import LoginPage from './components/LoginPage';
import { SplashComponent } from './components/SplashComponent';
import { useActiveResponsiveLogo } from './lib/logo-resolver';
import { 
  AppData, 
  Transaction, 
  Sponsor, 
  IncomeExpense, 
  CreditSettings, 
  SecretaryHandover, 
  ChecklistItem,
  PaymentMethod, 
  DEFAULT_PAYMENT_LABELS, 
  CustomPaymentMethod, 
  getDefaultPaymentMethodsList,
  APP_HIDEABLE_PAGES,
  COUPON_PRICE,
  COUPONS_PER_BOOK
} from './types';
import { cn } from './lib/utils';
import { checkTransactionDuplicate } from './lib/duplicateCheck';
import { sendNotification, requestNotificationPermission, syncPushSubscription } from './lib/notifications';
import { publicAsset } from './lib/publicAsset';
import { INITIAL_PRIZES_DATA, PrizeTrackingMap } from './data/prizesData';
import { getPrizeCashIncomeEntries, PRIZE_TRACKING_UPDATED_EVENT } from './lib/prizeSync';
import { shareActivePageCapture } from './utils/shareUtils';

// Firebase core modules and standard handlers
import { 
  auth, 
  db, 
  authGoogleProvider,
  driveGoogleProvider,
  googleProvider, 
  OperationType, 
  handleFirestoreError,
  commitFirestoreWrite,
  setCachedAccessToken,
  getCachedAccessToken,
  setCachedSessionOAuthToken
} from './lib/firebase';
import { requestNativeContactsPermissionIfNeeded } from './lib/contactPicker';
import { 
  collection, 
  doc, 
  setDoc, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  onSnapshot, 
  getDoc,
  getDocs,
  writeBatch,
  runTransaction
} from 'firebase/firestore';
import { signOut, signInWithPopup, GoogleAuthProvider } from 'firebase/auth';
import { AllowedUser } from './components/settings/AdminSettings';
import { 
  recordTransactionAndBackupToDrive, 
  recordOrUpdateTransactionInSheet,
  saveBackupJsonToDrive, 
  syncAllTransactionsToSheet, 
  getOrCreateDriveFolder, 
  getOrCreateCouponSheet,
  syncViaWebhook,
  DriveSyncConfig,
  DEFAULT_WEBHOOK_URL,
  TARGET_DRIVE_EMAIL,
  FOLDER_NAME,
  SHEET_NAME,
  WORKSPACE_SCOPES
} from './lib/googleDriveSheets';

const STORAGE_KEY = 'coupon_sale_app_data_2026';
const ALLOWED_USERS_KEY = 'coupon_sale_allowed_users_2026';

const DEFAULT_CREDIT_SETTINGS: CreditSettings = {
  reminderEmailTemplate: "Hi {name},\n\nThis is a friendly reminder regarding your outstanding balance of ₹{amount} for the coupons purchased on {date}.\n\nPlease clear the balance at your earliest convenience.\n\nThank you!",
  reminderSMSTemplate: "Hi {name}, reminder for outstanding balance of ₹{amount} for coupons purchased on {date}. Please clear it soon. Thank you!",
  overdueThresholds: [7, 15, 30]
};

export default function App() {
  const [activeTab, setActiveTab ] = useState('dashboard');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [showNotificationPrompt, setShowNotificationPrompt] = useState(false);
  const [dashboardResetKey, setDashboardResetKey] = useState(0);
  const [showExitHint, setShowExitHint] = useState(false);

  const handleGoHomeOverview = () => {
    setActiveTab(homePageId);
    setEditingTransaction(null);
    setDashboardResetKey(prev => prev + 1);
    if (typeof window !== 'undefined') {
      if (window.innerWidth < 768) {
        setIsSidebarOpen(false);
      }
      requestAnimationFrame(() => {
        setTimeout(() => {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }, 40);
      });
    }
  };

  // Auth and sync statuses
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [allowedUsers, setAllowedUsers] = useState<AllowedUser[]>(() => {
    try {
      const saved = localStorage.getItem(ALLOWED_USERS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {}
    return [];
  });
  const [activeSessions, setActiveSessions] = useState<any[]>([]);
  const [firestoreError, setFirestoreError] = useState<string | null>(null);
  const [driveAccessToken, setDriveAccessToken] = useState<string | null>(() => getCachedAccessToken());
  const [isDriveAutoSyncEnabled, setIsDriveAutoSyncEnabled] = useState(true);
  const [driveSyncConfig, setDriveSyncConfig] = useState<DriveSyncConfig>(() => {
    let cachedUrl = DEFAULT_WEBHOOK_URL;
    try {
      const local = localStorage.getItem('cached_gas_webhook_url');
      if (local && local.trim()) {
        cachedUrl = local.trim();
      }
    } catch (e) {}
    return {
      autoSyncEnabled: true,
      webhookUrl: cachedUrl,
    };
  });

  const [userPermissions, setUserPermissions] = useState({
    canAdd: true,
    canEdit: true,
    canDelete: true,
    canShareReport: true,
    canManageWinners: true,
    hideIncomeExpense: false,
    hideSecretaryHandover: false,
    hiddenPages: [] as string[],
  });
  const [isSharingCurrentPage, setIsSharingCurrentPage] = useState(false);

  const isPrimaryAdminEmail = (email?: string | null) => {
    const e = email?.toLowerCase().trim();
    return e === 'ignitina2@gmail.com';
  };

  const isPrimaryAdmin = isPrimaryAdminEmail(user?.email);

  // Expose setActiveTab on window for sub-components to trigger tab switches easily
  useEffect(() => {
    (window as any).setActiveTab = (tab: string) => {
      setActiveTab(tab);
    };
    return () => {
      delete (window as any).setActiveTab;
    };
  }, []);

  // State model
  const [appData, setAppData] = useState<AppData>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
          sponsors: Array.isArray(parsed.sponsors) ? parsed.sponsors : [],
          incomeExpenses: Array.isArray(parsed.incomeExpenses) ? parsed.incomeExpenses : [],
          secretaryHandovers: Array.isArray(parsed.secretaryHandovers) ? parsed.secretaryHandovers : [],
          checklistItems: Array.isArray(parsed.checklistItems) ? parsed.checklistItems : [],
          logo: parsed.logo || '',
          logoMobile: parsed.logoMobile || '',
          logoDesktop: parsed.logoDesktop || '',
          notificationsEnabled: !!parsed.notificationsEnabled,
          creditSettings: parsed.creditSettings || DEFAULT_CREDIT_SETTINGS,
          customPaymentLabels: parsed.customPaymentLabels || DEFAULT_PAYMENT_LABELS,
          paymentMethodsList: parsed.paymentMethodsList || (getDefaultPaymentMethodsList ? getDefaultPaymentMethodsList() : []),
          hiddenPagesForOthers: Array.isArray(parsed.hiddenPagesForOthers) ? parsed.hiddenPagesForOthers : []
        };
      }
    } catch (e) {
      console.warn("Could not load appData from localStorage cache:", e);
    }
    return {
      transactions: [],
      sponsors: [],
      incomeExpenses: [],
      secretaryHandovers: [],
      checklistItems: [],
      logo: '',
      logoMobile: '',
      logoDesktop: '',
      notificationsEnabled: false,
      creditSettings: DEFAULT_CREDIT_SETTINGS,
      customPaymentLabels: DEFAULT_PAYMENT_LABELS,
      paymentMethodsList: getDefaultPaymentMethodsList ? getDefaultPaymentMethodsList() : [],
      hiddenPagesForOthers: []
    };
  });

  const effectiveHiddenPages = useMemo(() => {
    if (isPrimaryAdmin) return [] as string[];
    const combined = new Set<string>([
      ...(Array.isArray(appData.hiddenPagesForOthers) ? appData.hiddenPagesForOthers : []),
      ...(Array.isArray(userPermissions.hiddenPages) ? userPermissions.hiddenPages : []),
    ]);
    if (userPermissions.hideIncomeExpense) combined.add('income-expense');
    if (userPermissions.hideSecretaryHandover) combined.add('secretary-handover');
    return Array.from(combined);
  }, [isPrimaryAdmin, appData.hiddenPagesForOthers, userPermissions]);

  const effectivePermissions = useMemo(
    () => ({
      ...userPermissions,
      hiddenPages: effectiveHiddenPages,
    }),
    [userPermissions, effectiveHiddenPages]
  );

  const homePageId = useMemo(() => {
    if (isPrimaryAdmin) return 'dashboard';
    return APP_HIDEABLE_PAGES.find((p) => p.id !== 'add-sale' && !effectiveHiddenPages.includes(p.id))?.id || 'dashboard';
  }, [isPrimaryAdmin, effectiveHiddenPages]);

  useEffect(() => {
    if (isPrimaryAdmin || activeTab === 'settings') return;
    if (effectiveHiddenPages.includes(activeTab)) {
      const firstVisible = APP_HIDEABLE_PAGES.find((p) => p.id !== 'add-sale' && !effectiveHiddenPages.includes(p.id));
      if (firstVisible && firstVisible.id !== activeTab) {
        replaceNextHistoryRef.current = true;
        setActiveTab(firstVisible.id);
      }
    }
  }, [isPrimaryAdmin, activeTab, effectiveHiddenPages]);

  const handleShareCurrentPage = async () => {
    if (isSharingCurrentPage) return;
    const captureEl = document.getElementById('active-page-capture');
    if (!captureEl) return;
    setIsSharingCurrentPage(true);
    try {
      const pageMeta = APP_HIDEABLE_PAGES.find((p) => p.id === activeTab);
      const pageTitle =
        activeTab === 'settings'
          ? 'Settings & Backup'
          : activeTab === 'sponsors'
            ? 'Sponsors List'
            : pageMeta?.label || 'Page Overview';
      await shareActivePageCapture({
        element: captureEl,
        pageTitle,
        fileName: `scc_trust_${activeTab}_${new Date().toISOString().split('T')[0]}`,
      });
    } finally {
      setIsSharingCurrentPage(false);
    }
  };

  const appDataRef = React.useRef<AppData>(appData);
  useEffect(() => {
    appDataRef.current = appData;
  }, [appData]);

  // Automatically persist appData changes to localStorage so existing data is NEVER lost during updates or reloads
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(appData));
    } catch (e) {
      console.warn("Could not persist appData to localStorage cache:", e);
    }
  }, [appData]);

  // Persist allowedUsers changes to localStorage
  useEffect(() => {
    try {
      if (allowedUsers.length > 0) {
        localStorage.setItem(ALLOWED_USERS_KEY, JSON.stringify(allowedUsers));
      }
    } catch (e) {
      console.warn("Could not persist allowedUsers to localStorage:", e);
    }
  }, [allowedUsers]);

  const [showSplash, setShowSplash] = useState(true);
  const { resolvedLogo } = useActiveResponsiveLogo(appData);

  // Mobile / WebView / Browser Back Button history management
  const isAppReady = Boolean(user && !loading && !showSplash);
  const isAppReadyRef = React.useRef(isAppReady);
  const activeTabRef = React.useRef(activeTab);
  const isSidebarOpenRef = React.useRef(isSidebarOpen);
  const editingTransactionRef = React.useRef(editingTransaction);
  const homePageIdRef = React.useRef(homePageId);
  const isPrimaryAdminRef = React.useRef(isPrimaryAdmin);
  const effectiveHiddenPagesRef = React.useRef(effectiveHiddenPages);

  const historyInitializedRef = React.useRef(false);
  const lastHistoryTabRef = React.useRef('');
  const prevSidebarOpenRef = React.useRef(false);
  const sidebarHistoryPushedRef = React.useRef(false);
  const ignoreNextPopStateRef = React.useRef(false);
  const replaceNextHistoryRef = React.useRef(false);
  const allowExitRef = React.useRef(false);
  const lastBackPressRef = React.useRef(0);
  const exitHintTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => { isAppReadyRef.current = isAppReady; }, [isAppReady]);
  useEffect(() => { activeTabRef.current = activeTab; }, [activeTab]);
  useEffect(() => { isSidebarOpenRef.current = isSidebarOpen; }, [isSidebarOpen]);
  useEffect(() => { editingTransactionRef.current = editingTransaction; }, [editingTransaction]);
  useEffect(() => { homePageIdRef.current = homePageId; }, [homePageId]);
  useEffect(() => { isPrimaryAdminRef.current = isPrimaryAdmin; }, [isPrimaryAdmin]);
  useEffect(() => { effectiveHiddenPagesRef.current = effectiveHiddenPages; }, [effectiveHiddenPages]);

  const triggerExitHint = () => {
    lastBackPressRef.current = Date.now();
    setShowExitHint(true);
    if (exitHintTimerRef.current) {
      clearTimeout(exitHintTimerRef.current);
    }
    exitHintTimerRef.current = setTimeout(() => {
      setShowExitHint(false);
      lastBackPressRef.current = 0;
    }, 2200);
  };

  const clearExitHint = () => {
    lastBackPressRef.current = 0;
    setShowExitHint(false);
    if (exitHintTimerRef.current) {
      clearTimeout(exitHintTimerRef.current);
      exitHintTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (exitHintTimerRef.current) {
        clearTimeout(exitHintTimerRef.current);
      }
    };
  }, []);

  const safeReplaceState = (state: Record<string, unknown>) => {
    try {
      window.history.replaceState(state, '');
    } catch {
      // Ignore SecurityError in restricted WebViews / iframes
    }
  };

  const safePushState = (state: Record<string, unknown>) => {
    try {
      window.history.pushState(state, '');
    } catch {
      // Ignore SecurityError in restricted WebViews / iframes
    }
  };

  const safeHistoryBack = () => {
    try {
      window.history.back();
    } catch {
      // Ignore SecurityError in restricted WebViews / iframes
    }
  };

  // Initialize base exit guard + root history entry once app is ready; sync tab & mobile sidebar changes
  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (!isAppReady) {
      historyInitializedRef.current = false;
      sidebarHistoryPushedRef.current = false;
      prevSidebarOpenRef.current = false;
      lastHistoryTabRef.current = '';
      clearExitHint();
      return;
    }

    if (!historyInitializedRef.current) {
      historyInitializedRef.current = true;
      lastHistoryTabRef.current = activeTab;
      prevSidebarOpenRef.current = isSidebarOpen;
      allowExitRef.current = false;
      safeReplaceState({ appNav: true, guard: 'exit', tab: activeTab });
      safePushState({ appNav: true, root: true, tab: activeTab });
      return;
    }

    const tabChanged = activeTab !== lastHistoryTabRef.current;
    const sidebarOpened = isSidebarOpen && !prevSidebarOpenRef.current;
    const sidebarClosed = !isSidebarOpen && prevSidebarOpenRef.current;
    const isMobile = window.innerWidth < 768;

    prevSidebarOpenRef.current = isSidebarOpen;

    if (tabChanged) {
      clearExitHint();
      if (replaceNextHistoryRef.current) {
        replaceNextHistoryRef.current = false;
        sidebarHistoryPushedRef.current = false;
        safeReplaceState({ appNav: true, tab: activeTab });
      } else if (sidebarHistoryPushedRef.current) {
        // Replace the mobile sidebar history entry cleanly with the chosen page
        sidebarHistoryPushedRef.current = false;
        safeReplaceState({ appNav: true, tab: activeTab });
      } else {
        safePushState({ appNav: true, tab: activeTab });
      }
      lastHistoryTabRef.current = activeTab;
      return;
    }

    if (sidebarOpened && isMobile && !sidebarHistoryPushedRef.current) {
      sidebarHistoryPushedRef.current = true;
      safePushState({ appNav: true, sidebar: true, tab: activeTab });
    } else if (sidebarClosed && sidebarHistoryPushedRef.current) {
      sidebarHistoryPushedRef.current = false;
      ignoreNextPopStateRef.current = true;
      safeHistoryBack();
    }
  }, [isAppReady, activeTab, isSidebarOpen]);

  // Intercept mobile hardware / gesture back button (popstate)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handlePopState = (event: PopStateEvent) => {
      if (ignoreNextPopStateRef.current) {
        ignoreNextPopStateRef.current = false;
        return;
      }
      if (allowExitRef.current || !isAppReadyRef.current) {
        return;
      }

      const state = event.state as { appNav?: boolean; guard?: string; root?: boolean; sidebar?: boolean; tab?: string } | null;
      const currentTab = activeTabRef.current;
      const homeTab = homePageIdRef.current;

      // 1. Close mobile sidebar drawer first without closing app or leaving the current page
      if (sidebarHistoryPushedRef.current || isSidebarOpenRef.current) {
        sidebarHistoryPushedRef.current = false;
        prevSidebarOpenRef.current = false;
        setIsSidebarOpen(false);
        if (state?.guard === 'exit') {
          safePushState({ appNav: true, root: true, tab: currentTab });
        }
        return;
      }

      // 2. If user reached the exit guard boundary (root of app)
      if (!state?.appNav || state.guard === 'exit') {
        if (editingTransactionRef.current) {
          setEditingTransaction(null);
          safePushState({ appNav: true, root: true, tab: currentTab });
          return;
        }

        if (currentTab !== homeTab) {
          clearExitHint();
          lastHistoryTabRef.current = homeTab;
          safePushState({ appNav: true, root: true, tab: homeTab });
          setActiveTab(homeTab);
          window.scrollTo({ top: 0, behavior: 'auto' });
          return;
        }

        // Double back press within 2.2s exits cleanly; single press stays open with a hint
        if (Date.now() - lastBackPressRef.current < 2200) {
          allowExitRef.current = true;
          clearExitHint();
          safeHistoryBack();
        } else {
          safePushState({ appNav: true, root: true, tab: homeTab });
          triggerExitHint();
        }
        return;
      }

      // 3. Normal in-app back navigation between visited tabs
      clearExitHint();
      if (editingTransactionRef.current) {
        setEditingTransaction(null);
      }

      if (typeof state.tab === 'string') {
        let targetTab = state.tab;
        if (
          !isPrimaryAdminRef.current &&
          (targetTab === 'settings' || effectiveHiddenPagesRef.current.includes(targetTab))
        ) {
          targetTab = homeTab;
        }
        if (targetTab !== currentTab) {
          lastHistoryTabRef.current = targetTab;
          setActiveTab(targetTab);
          window.scrollTo({ top: 0, behavior: 'auto' });
        }
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  const notificationsEnabledRef = React.useRef(appData.notificationsEnabled);
  useEffect(() => {
    notificationsEnabledRef.current = appData.notificationsEnabled;
  }, [appData.notificationsEnabled]);

  const [prizeTrackingState, setPrizeTrackingState] = useState<PrizeTrackingMap>(() => {
    try {
      const saved = localStorage.getItem('stCasimirLuckyDraw2026_tracking');
      if (saved) {
        const parsed = JSON.parse(saved);
        return parsed && typeof parsed === 'object' ? parsed : {};
      }
    } catch (e) {}
    return {};
  });
  const [prizeStateLastUpdated, setPrizeStateLastUpdated] = useState<string | undefined>(undefined);

  useEffect(() => {
    const handlePrizeTrackingEvent = (e: any) => {
      const nextTracking = e?.detail?.tracking;
      if (nextTracking && typeof nextTracking === 'object') {
        setPrizeTrackingState(nextTracking);
        setPrizeStateLastUpdated(new Date().toISOString());
      }
    };
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'stCasimirLuckyDraw2026_tracking' && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (parsed && typeof parsed === 'object') {
            setPrizeTrackingState(parsed);
          }
        } catch {}
      }
    };
    window.addEventListener(PRIZE_TRACKING_UPDATED_EVENT, handlePrizeTrackingEvent);
    window.addEventListener('storage', handleStorageChange);
    return () => {
      window.removeEventListener(PRIZE_TRACKING_UPDATED_EVENT, handlePrizeTrackingEvent);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []);

  const prizeIncomeEntries = useMemo(
    () => getPrizeCashIncomeEntries(prizeTrackingState, INITIAL_PRIZES_DATA, prizeStateLastUpdated),
    [prizeTrackingState, prizeStateLastUpdated]
  );

  // Real-time Toast Notifications
  const [activeToast, setActiveToast] = useState<{ id: number; title: string; body: string; icon?: string } | null>(null);

  useEffect(() => {
    const handleNotificationEvent = (e: any) => {
      const { title, body, icon } = e.detail || {};
      if (title) {
        setActiveToast({
          id: Date.now(),
          title,
          body: body || '',
          icon: icon || publicAsset('splash/mobile.jpg'),
        });
      }
    };
    window.addEventListener('app-notification', handleNotificationEvent);
    return () => window.removeEventListener('app-notification', handleNotificationEvent);
  }, []);

  useEffect(() => {
    if (activeToast) {
      const timer = setTimeout(() => {
        setActiveToast(null);
      }, 5000);
      return () => clearTimeout(timer);
    }
  }, [activeToast]);

  // Synchronize browser favicon and PWA touch icons to the active resolved logo
  useEffect(() => {
    if (resolvedLogo) {
      const iconLink = document.querySelector('link[rel="icon"]') as HTMLLinkElement;
      if (iconLink) {
        iconLink.href = resolvedLogo;
      }
      const appleTouchLink = document.querySelector('link[rel="apple-touch-icon"]') as HTMLLinkElement;
      if (appleTouchLink) {
        appleTouchLink.href = resolvedLogo;
      }
    }
  }, [resolvedLogo]);

  // Helper to register active session in firestore
  const registerActiveSession = async (firebaseUser: any, userEmail: string, userName: string) => {
    try {
      let tabSessionId = sessionStorage.getItem('app_session_id');
      if (!tabSessionId) {
        tabSessionId = `session_${firebaseUser.uid}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        sessionStorage.setItem('app_session_id', tabSessionId);
      }
      await setDoc(doc(db, 'activeSessions', tabSessionId), {
        id: tabSessionId,
        uid: firebaseUser.uid,
        email: userEmail,
        displayName: userName,
        photoURL: firebaseUser.photoURL || '',
        lastActive: new Date().toISOString(),
        userAgent: navigator.userAgent,
        device: /Mobi|Android/i.test(navigator.userAgent) ? 'Mobile' : 'Desktop'
      }, { merge: true });
    } catch (err) {
      console.warn("Could not register active session:", err);
    }
  };

  // Quota-friendly presence heartbeat (every 3 minutes only while tab is visible)
  useEffect(() => {
    if (!user?.uid || !user?.email) return;
    let lastBeatAt = Date.now();
    const HEARTBEAT_MS = 3 * 60 * 1000;

    const sendHeartbeat = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const tabSessionId = sessionStorage.getItem('app_session_id');
      if (!tabSessionId || !auth.currentUser) return;
      lastBeatAt = Date.now();
      setDoc(
        doc(db, 'activeSessions', tabSessionId),
        {
          id: tabSessionId,
          uid: auth.currentUser.uid,
          email: (user.email || '').toLowerCase().trim(),
          displayName: user.displayName || 'Authorized User',
          photoURL: user.photoURL || '',
          lastActive: new Date().toISOString(),
          userAgent: navigator.userAgent,
          device: /Mobi|Android/i.test(navigator.userAgent) ? 'Mobile' : 'Desktop',
        },
        { merge: true }
      ).catch(() => {});
    };

    const intervalId = window.setInterval(sendHeartbeat, HEARTBEAT_MS);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastBeatAt > 2 * 60 * 1000) {
        sendHeartbeat();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [user?.uid, user?.email, user?.displayName, user?.photoURL]);

  // Authenticated state listener
  useEffect(() => {
    let activeSubscriptions: (() => void)[] = [];

    const unsubscribeAuth = auth.onAuthStateChanged(async (firebaseUser) => {
      // Clean up previous snapshots
      activeSubscriptions.forEach((unsub) => unsub());
      activeSubscriptions = [];

      if (!firebaseUser) {
        setUser(null);
        setLoading(false);
        return;
      }

      const email = firebaseUser.email?.toLowerCase().trim() || '';

      // Direct access for primary trust administrator
      if (email === 'ignitina2@gmail.com') {
        const dName = firebaseUser.displayName || 'Primary Administrator';
        setUser({
          uid: firebaseUser.uid,
          email: firebaseUser.email,
          displayName: dName,
          photoURL: firebaseUser.photoURL || '',
          isLocal: false,
        });
        setUserPermissions({
          canAdd: true,
          canEdit: true,
          canDelete: true,
          canShareReport: true,
          canManageWinners: true,
          hideIncomeExpense: false,
          hideSecretaryHandover: false,
          hiddenPages: [],
        });
        setActiveTab('dashboard');
        setLoading(false);
        setupDbSyncs(true);
        registerActiveSession(firebaseUser, email, dName);
        if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
          void syncPushSubscription(email);
        }
        return;
      }

      // Check allowedUsers whitelist registry for helper sub-users
      try {
        const emailLower = email.toLowerCase().trim();
        let snapshot = await getDoc(doc(db, 'allowedUsers', emailLower));
        if (!snapshot.exists() && email !== emailLower) {
          snapshot = await getDoc(doc(db, 'allowedUsers', email));
        }

        // Collection query fallback in case doc ID differs from normalized email
        if (!snapshot.exists()) {
          try {
            const allUsersSnap = await getDocs(collection(db, 'allowedUsers'));
            const matchingDoc = allUsersSnap.docs.find(d => {
              const dEmail = (d.data().email || d.id || '').toLowerCase().trim();
              return dEmail === emailLower;
            });
            if (matchingDoc) {
              snapshot = matchingDoc as any;
            }
          } catch (e) {
            console.warn("Could not query all allowedUsers:", e);
          }
        }

        let schema: AllowedUser | null = null;
        if (snapshot.exists()) {
          schema = snapshot.data() as AllowedUser;
        } else {
          // Check local cached allowedUsers as an offline/lag fallback
          const localUser = allowedUsers.find(u => u.email.toLowerCase().trim() === emailLower);
          if (localUser) {
            schema = localUser;
            // Also write to cloud Firestore so it is stored remotely
            setDoc(doc(db, 'allowedUsers', emailLower), cleanUndefined(localUser), { merge: true }).catch(console.warn);
          }
        }

        const isUserActive = schema && (schema.status || 'ACTIVE').toUpperCase() === 'ACTIVE';

        if (schema && isUserActive) {
          let globalHiddenPages: string[] = Array.isArray(appDataRef.current.hiddenPagesForOthers)
            ? appDataRef.current.hiddenPagesForOthers
            : [];
          try {
            const globalSnap = await getDoc(doc(db, 'settings', 'global'));
            if (globalSnap.exists()) {
              const gd = globalSnap.data();
              globalHiddenPages = Array.isArray(gd?.hiddenPagesForOthers) ? gd.hiddenPagesForOthers : [];
              setAppData(prev => ({
                ...prev,
                hiddenPagesForOthers: globalHiddenPages,
              }));
            }
          } catch (e) {
            console.warn("Could not pre-fetch global page visibility settings:", e);
          }

          const schemaHiddenPages = Array.isArray(schema.hiddenPages) ? schema.hiddenPages : [];
          const combinedHidden = new Set<string>([...globalHiddenPages, ...schemaHiddenPages]);
          if (schema.hideIncomeExpense) combinedHidden.add('income-expense');
          if (schema.hideSecretaryHandover) combinedHidden.add('secretary-handover');
          const accessibleHomePage = APP_HIDEABLE_PAGES.find((p) => p.id !== 'add-sale' && !combinedHidden.has(p.id))?.id;

          const dName = firebaseUser.displayName || schema.role || 'Authorized Helper';
          setUser({
            uid: firebaseUser.uid,
            email: firebaseUser.email,
            displayName: dName,
            photoURL: firebaseUser.photoURL || '',
            isLocal: false,
            role: schema.role,
          });
          setUserPermissions({
            canAdd: schema.canAdd !== false,
            canEdit: schema.canEdit !== false,
            canDelete: schema.canDelete === true,
            canShareReport: schema.canShareReport !== false,
            canManageWinners: schema.canManageWinners === true,
            hideIncomeExpense: !!schema.hideIncomeExpense,
            hideSecretaryHandover: !!schema.hideSecretaryHandover,
            hiddenPages: schemaHiddenPages,
          });
          if (accessibleHomePage) {
            setActiveTab(accessibleHomePage);
          } else {
            setActiveTab('dashboard');
          }
          setLoading(false);
          setupDbSyncs(false);
          registerActiveSession(firebaseUser, email, dName);
          if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
            void syncPushSubscription(email);
          }
        } else {
          setLoginError(`Google account ${email} is not listed in the authorized registry helpers list. Please contact ignitina2@gmail.com to request access.`);
          await signOut(auth);
          setUser(null);
          setLoading(false);
        }
      } catch (err) {
        console.error("Helper whitelist check failed:", err);
        setLoginError("Could not connect to verify system permissions. Please check your internet connection.");
        await signOut(auth);
        setUser(null);
        setLoading(false);
      }
    });

    // Setup real-time listeners across multi-tabs
    function setupDbSyncs(isAdmin: boolean) {
      // Helper to clear error when sync is success
      const clearErrorOnSuccess = () => {
        setFirestoreError(null);
      };

      const handleSyncError = (category: string, err: any) => {
        console.warn(`${category} sync notice:`, err);
        const msg = err?.message || String(err);
        if (err?.code === 'permission-denied') {
          setFirestoreError(`${category}: Permission denied. Please verify your account access.`);
        } else if (!err?.code || (err.code !== 'unavailable' && !msg.includes('offline') && !msg.includes('Backend didn\'t respond'))) {
          setFirestoreError(`${category}: ${msg}`);
        }
      };


      // Flags to avoid showing notifications for existing cache/server items on initial loading
      let isInitialTransactions = true;
      let isInitialSponsors = true;
      let isInitialIncomeExpenses = true;
      let isInitialHandovers = true;

      // 1. Transactions Listener (Real-time sync across all devices)
      const unsubTransactions = onSnapshot(collection(db, 'transactions'), (snap) => {
        const list: Transaction[] = [];
        snap.forEach(doc => {
          list.push({ ...doc.data(), id: doc.id } as any);
        });

        // Trigger remote-addition alerts for real-time multi-device notifications
        if (!isInitialTransactions && notificationsEnabledRef.current) {
          snap.docChanges().forEach(change => {
            if (change.type === 'added') {
              const docData = change.doc.data() as Transaction;
              const hasPendingWrites = change.doc.metadata.hasPendingWrites;
              if (!hasPendingWrites) {
                sendNotification('New Transaction Added', {
                  body: `${docData.name} - ₹${docData.totalAmount.toLocaleString('en-IN')}`,
                });
              }
            }
          });
        }

        // Only auto-seed if this is the very first connection and Firestore is completely empty
        if (isInitialTransactions) {
          isInitialTransactions = false;
          setAppData(prev => {
            if (list.length === 0 && prev.transactions.length > 0 && isAdmin) {
              prev.transactions.forEach(t => {
                setDoc(doc(db, 'transactions', t.id), cleanUndefined(t), { merge: true }).catch(console.warn);
              });
              return prev;
            }
            return { ...prev, transactions: list };
          });
        } else {
          // On all subsequent updates (including deletes), Firestore server is the authoritative state
          setAppData(prev => ({ ...prev, transactions: list }));
        }

        clearErrorOnSuccess();
      }, (err) => {
        handleSyncError("Transactions", err);
      });
      activeSubscriptions.push(unsubTransactions);

      // 2. Sponsors Listener
      const unsubSponsors = onSnapshot(collection(db, 'sponsors'), (snap) => {
        const list: Sponsor[] = [];
        snap.forEach(doc => {
          list.push({ ...doc.data(), id: doc.id } as any);
        });

        if (!isInitialSponsors && notificationsEnabledRef.current) {
          snap.docChanges().forEach(change => {
            if (change.type === 'added') {
              const docData = change.doc.data() as Sponsor;
              const hasPendingWrites = change.doc.metadata.hasPendingWrites;
              if (!hasPendingWrites) {
                sendNotification('New Sponsor Added', {
                  body: `${docData.name} - ₹${docData.amount.toLocaleString('en-IN')}`,
                });
              }
            }
          });
        }

        if (isInitialSponsors) {
          isInitialSponsors = false;
          setAppData(prev => {
            if (list.length === 0 && prev.sponsors.length > 0 && isAdmin) {
              prev.sponsors.forEach(s => {
                setDoc(doc(db, 'sponsors', s.id), cleanUndefined(s), { merge: true }).catch(console.warn);
              });
              return prev;
            }
            return { ...prev, sponsors: list };
          });
        } else {
          setAppData(prev => ({ ...prev, sponsors: list }));
        }

        clearErrorOnSuccess();
      }, (err) => {
        handleSyncError("Sponsors", err);
      });
      activeSubscriptions.push(unsubSponsors);

      // 3. Income & Expenses Listener
      const unsubIncomeExpenses = onSnapshot(collection(db, 'incomeExpenses'), (snap) => {
        const list: IncomeExpense[] = [];
        snap.forEach(doc => {
          list.push({ ...doc.data(), id: doc.id } as any);
        });

        if (!isInitialIncomeExpenses && notificationsEnabledRef.current) {
          snap.docChanges().forEach(change => {
            if (change.type === 'added') {
              const docData = change.doc.data() as IncomeExpense;
              const hasPendingWrites = change.doc.metadata.hasPendingWrites;
              if (!hasPendingWrites) {
                const typeStr = (docData.type || 'income').toLowerCase();
                const typeProper = typeStr.charAt(0).toUpperCase() + typeStr.slice(1);
                sendNotification(`New ${typeProper} Added`, {
                  body: `${docData.description} - ₹${docData.amount.toLocaleString('en-IN')}`,
                });
              }
            }
          });
        }

        if (isInitialIncomeExpenses) {
          isInitialIncomeExpenses = false;
          setAppData(prev => {
            if (list.length === 0 && prev.incomeExpenses.length > 0 && isAdmin) {
              prev.incomeExpenses.forEach(ie => {
                setDoc(doc(db, 'incomeExpenses', ie.id), cleanUndefined(ie), { merge: true }).catch(console.warn);
              });
              return prev;
            }
            return { ...prev, incomeExpenses: list };
          });
        } else {
          setAppData(prev => ({ ...prev, incomeExpenses: list }));
        }

        clearErrorOnSuccess();
      }, (err) => {
        handleSyncError("Income/Expenses", err);
      });
      activeSubscriptions.push(unsubIncomeExpenses);

      // 4. Secretary Handovers Listener
      const unsubHandovers = onSnapshot(collection(db, 'secretaryHandovers'), (snap) => {
        const list: SecretaryHandover[] = [];
        snap.forEach(doc => {
          list.push({ ...doc.data(), id: doc.id } as any);
        });

        if (!isInitialHandovers && notificationsEnabledRef.current) {
          snap.docChanges().forEach(change => {
            if (change.type === 'added') {
              const docData = change.doc.data() as SecretaryHandover;
              const hasPendingWrites = change.doc.metadata.hasPendingWrites;
              if (!hasPendingWrites) {
                sendNotification('Cash Handed Over', {
                  body: `${docData.name} - ₹${docData.amount.toLocaleString('en-IN')}`,
                });
              }
            }
          });
        }

        if (isInitialHandovers) {
          isInitialHandovers = false;
          setAppData(prev => {
            if (list.length === 0 && prev.secretaryHandovers.length > 0 && isAdmin) {
              prev.secretaryHandovers.forEach(sh => {
                setDoc(doc(db, 'secretaryHandovers', sh.id), cleanUndefined(sh), { merge: true }).catch(console.warn);
              });
              return prev;
            }
            return { ...prev, secretaryHandovers: list };
          });
        } else {
          setAppData(prev => ({ ...prev, secretaryHandovers: list }));
        }

        clearErrorOnSuccess();
      }, (err) => {
        handleSyncError("Handovers", err);
      });
      activeSubscriptions.push(unsubHandovers);

      // 5. Whitelisted Users Listener
      const currentUserEmail = auth.currentUser?.email?.toLowerCase().trim() || '';
      if (isAdmin) {
        let isInitialAllowedUsers = true;
        const unsubAllowedUsers = onSnapshot(collection(db, 'allowedUsers'), (snap) => {
          const list = snap.docs.map(userDoc => ({
            email: userDoc.id,
            ...userDoc.data()
          } as AllowedUser));

          if (isInitialAllowedUsers) {
            isInitialAllowedUsers = false;
            if (list.length === 0) {
              setAllowedUsers(prev => {
                if (prev.length > 0) {
                  prev.forEach(u => {
                    const uid = u.email.toLowerCase().trim();
                    setDoc(doc(db, 'allowedUsers', uid), cleanUndefined(u), { merge: true }).catch(console.warn);
                  });
                }
                return prev;
              });
              clearErrorOnSuccess();
              return;
            }
          }

          setAllowedUsers(list);
          try {
            localStorage.setItem(ALLOWED_USERS_KEY, JSON.stringify(list));
          } catch (e) {}
          clearErrorOnSuccess();
        }, (err) => {
          handleSyncError("Allowed Users", err);
        });
        activeSubscriptions.push(unsubAllowedUsers);
      } else if (currentUserEmail) {
        const unsubCurrentAllowedUser = onSnapshot(doc(db, 'allowedUsers', currentUserEmail), (snap) => {
          const schema = snap.exists() ? (snap.data() as AllowedUser) : null;
          const isUserActive = schema && (schema.status || 'ACTIVE').toUpperCase() === 'ACTIVE';
          if (!schema || !isUserActive) {
            setLoginError(`Your account is not active in the authorized registry. Please contact ignitina2@gmail.com.`);
            signOut(auth);
            setUser(null);
            return;
          }

          const currentUserDoc = schema;
          setUserPermissions({
            canAdd: currentUserDoc.canAdd !== false,
            canEdit: currentUserDoc.canEdit !== false,
            canDelete: currentUserDoc.canDelete === true,
            canShareReport: currentUserDoc.canShareReport !== false,
            canManageWinners: currentUserDoc.canManageWinners === true,
            hideIncomeExpense: !!currentUserDoc.hideIncomeExpense,
            hideSecretaryHandover: !!currentUserDoc.hideSecretaryHandover,
            hiddenPages: Array.isArray(currentUserDoc.hiddenPages) ? currentUserDoc.hiddenPages : [],
          });
          clearErrorOnSuccess();
        }, (err) => {
          handleSyncError("User permissions sync", err);
        });
        activeSubscriptions.push(unsubCurrentAllowedUser);
      }

      // 5.5 Active Sessions Listener
      const unsubActiveSessions = onSnapshot(collection(db, 'activeSessions'), (snap) => {
        const list: any[] = [];
        snap.forEach(doc => {
          list.push({ ...doc.data(), id: doc.id });
        });
        // Sort sessions by latest active first
        list.sort((a, b) => new Date(b.lastActive || 0).getTime() - new Date(a.lastActive || 0).getTime());
        setActiveSessions(list);
        clearErrorOnSuccess();
      }, (err) => {
        handleSyncError("Active Sessions", err);
      });
      activeSubscriptions.push(unsubActiveSessions);

      // 6. Global Branding Settings Listener
      const unsubSettings = onSnapshot(doc(db, 'settings', 'global'), (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setAppData(prev => ({
            ...prev,
            logo: d.logo || '',
            logoMobile: d.logoMobile || '',
            logoDesktop: d.logoDesktop || '',
            notificationsEnabled: !!d.notificationsEnabled,
            creditSettings: d.creditSettings || DEFAULT_CREDIT_SETTINGS,
            customPaymentLabels: d.customPaymentLabels || DEFAULT_PAYMENT_LABELS,
            paymentMethodsList: d.paymentMethodsList || prev.paymentMethodsList,
            hiddenPagesForOthers: Array.isArray(d.hiddenPagesForOthers) ? d.hiddenPagesForOthers : []
          }));
        }
        clearErrorOnSuccess();
      }, (err) => {
        handleSyncError("Global Settings", err);
      });
      activeSubscriptions.push(unsubSettings);

      // 7. Shared Google Drive & Sheets Sync Config Listener
      const unsubDriveConfig = onSnapshot(doc(db, 'settings', 'driveSyncConfig'), (snap) => {
        if (snap.exists()) {
          const d = snap.data() as DriveSyncConfig;
          const isOldWebhook = !d.webhookUrl || 
            d.webhookUrl.includes('AKfycbyH12BF9zsSX5guESELutMdbmEUPKXvjQL3sZDq01ayQ1nFukzua3bfaGns1Jdo-J_X') ||
            d.webhookUrl.includes('AKfycbwo4Eu7L0TU85LkEsyLfoql81bY_amPwtfn0djqgttXt7PXu0fbdd76Kutr8dHtB0A7jw') ||
            d.webhookUrl.includes('AKfycbxpjHYoRfno3ank4ChMO0f4lDm_muJMU3ESw8q3ugJZdqt4tBrN7D3CH1AmfxcGYqwZ');
          const activeWebhook = isOldWebhook ? DEFAULT_WEBHOOK_URL : d.webhookUrl;
          const merged: DriveSyncConfig = {
            ...d,
            webhookUrl: activeWebhook,
          };
          setDriveSyncConfig(merged);
          if (d.webhookUrl !== activeWebhook) {
            setDoc(doc(db, 'settings', 'driveSyncConfig'), {
              webhookUrl: DEFAULT_WEBHOOK_URL,
              autoSyncEnabled: true,
            }, { merge: true }).catch(console.warn);
          }
          if (d.activeAccessToken && !getCachedAccessToken()) {
            setDriveAccessToken(d.activeAccessToken);
            setCachedAccessToken(d.activeAccessToken);
          }
          if (d.autoSyncEnabled !== undefined) {
            setIsDriveAutoSyncEnabled(d.autoSyncEnabled);
          }
        } else {
          // Initialize in Firestore with the default webhook URL so all team devices sync automatically
          setDoc(doc(db, 'settings', 'driveSyncConfig'), {
            webhookUrl: DEFAULT_WEBHOOK_URL,
            autoSyncEnabled: true,
            lastSyncedAt: new Date().toISOString(),
            lastSyncStatus: 'success',
            lastSyncMessage: 'Initialized with official Trust webhook'
          }, { merge: true }).catch(console.warn);
        }
      }, (err) => {
        console.warn("Drive config sync notice:", err);
      });
      activeSubscriptions.push(unsubDriveConfig);

      // 8. Prize Collection Realtime Cloud Listener & Multi-Device Notification
      let isInitialPrizeState = true;
      let lastRemotePrizeUpdate: string | null = null;
      const unsubPrizeCollectionState = onSnapshot(doc(db, 'prizeCollection', 'state'), (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          const hasPendingWrites = snap.metadata.hasPendingWrites;
          const currentTimestamp = data?.lastUpdated;
          const updatedBy = data?.updatedBy || '';
          const currentEmail = auth.currentUser?.email || '';

          if (data?.tracking && typeof data.tracking === 'object') {
            let mergedTracking = { ...(data.tracking as PrizeTrackingMap) };
            try {
              const rawDirty = localStorage.getItem('stCasimirLuckyDraw2026_dirtyPrizes');
              const dirtyMap: PrizeTrackingMap = rawDirty ? JSON.parse(rawDirty) : {};
              Object.keys(dirtyMap).forEach((prizeNo) => {
                if (dirtyMap[prizeNo]) {
                  mergedTracking[prizeNo] = dirtyMap[prizeNo];
                }
              });
            } catch (e) {}
            try {
              const rawContacts = localStorage.getItem('stCasimirLuckyDraw2026_sponsorContacts');
              const localContacts: Record<string, string> = rawContacts ? JSON.parse(rawContacts) : {};
              Object.keys(localContacts).forEach((prizeNo) => {
                const cloudEntry = mergedTracking[prizeNo];
                const localPhone = localContacts[prizeNo];
                if (typeof localPhone === 'string' && localPhone.trim() !== '' && (!cloudEntry || cloudEntry.contactNumber === undefined)) {
                  mergedTracking[prizeNo] = {
                    status: cloudEntry?.status || 'PENDING',
                    amount: Number(cloudEntry?.amount) || 0,
                    ...cloudEntry,
                    contactNumber: localPhone,
                  };
                }
              });
            } catch (e) {}

            setPrizeTrackingState(mergedTracking);
            if (currentTimestamp) {
              setPrizeStateLastUpdated(currentTimestamp);
            }
            try {
              localStorage.setItem('stCasimirLuckyDraw2026_tracking', JSON.stringify(mergedTracking));
              const colMap: Record<string, boolean> = {};
              Object.keys(mergedTracking).forEach(k => {
                const s = mergedTracking[k]?.status;
                colMap[k] = (s === 'SPONSOR' || s === 'TRUST' || s === 'CASH');
              });
              localStorage.setItem('stCasimirLuckyDraw2026_collected', JSON.stringify(colMap));
              localStorage.setItem('luckyDrawCollectedPrizesV11', JSON.stringify(colMap));
            } catch (e) {}
          }

          if (Array.isArray(data?.receivedAmounts)) {
            try {
              localStorage.setItem('stCasimirLuckyDraw2026_receivedAmounts', JSON.stringify(data.receivedAmounts));
            } catch (e) {}
          }
          if (typeof data?.tickerSpeed === 'number' && data.tickerSpeed >= 5 && data.tickerSpeed <= 90) {
            try {
              localStorage.setItem('stCasimirLuckyDraw2026_tickerSpeed', data.tickerSpeed.toString());
            } catch (e) {}
          }
          if (typeof data?.lastSheetSyncTime === 'string') {
            try { localStorage.setItem('prize_last_sheet_sync_time', data.lastSheetSyncTime); } catch (e) {}
          }
          if (typeof data?.sheetLink === 'string') {
            try { localStorage.setItem('cached_prize_sheet_link', data.sheetLink); } catch (e) {}
          }

          // Only trigger notification for remote updates (not our own local pending writes)
          if (!isInitialPrizeState && !hasPendingWrites && currentTimestamp && currentTimestamp !== lastRemotePrizeUpdate) {
            lastRemotePrizeUpdate = currentTimestamp;
            if (!currentEmail || updatedBy.toLowerCase() !== currentEmail.toLowerCase()) {
              const authorLabel = updatedBy ? ` by ${updatedBy}` : '';
              sendNotification('Prize Collection Updated', {
                body: `Prize records updated in real-time${authorLabel}`,
              });
            }
          }
          if (currentTimestamp) {
            lastRemotePrizeUpdate = currentTimestamp;
          }
        }
        if (isInitialPrizeState) {
          isInitialPrizeState = false;
        }
      }, (err) => {
        console.warn("Prize Collection state sync notice:", err);
      });
      activeSubscriptions.push(unsubPrizeCollectionState);

      // 9. Checklist Items Listener
      let isInitialChecklist = true;
      const unsubChecklistItems = onSnapshot(collection(db, 'checklistItems'), (snap) => {
        const list: ChecklistItem[] = [];
        snap.forEach((docSnap) => {
          list.push({ ...docSnap.data(), id: docSnap.id } as ChecklistItem);
        });

        if (!isInitialChecklist && notificationsEnabledRef.current) {
          snap.docChanges().forEach((change) => {
            if (change.type === 'added' && !change.doc.metadata.hasPendingWrites) {
              const docData = change.doc.data() as ChecklistItem;
              sendNotification('New Checklist Task', {
                body: docData.title,
              });
            }
          });
        }

        if (isInitialChecklist) {
          isInitialChecklist = false;
          setAppData((prev) => {
            if (list.length === 0 && (prev.checklistItems || []).length > 0 && isAdmin) {
              (prev.checklistItems || []).forEach((ci) => {
                setDoc(doc(db, 'checklistItems', ci.id), cleanUndefined(ci), { merge: true }).catch(console.warn);
              });
              return prev;
            }
            return { ...prev, checklistItems: list };
          });
        } else {
          setAppData((prev) => ({ ...prev, checklistItems: list }));
        }
        clearErrorOnSuccess();
      }, (err) => {
        handleSyncError("Checklist", err);
      });
      activeSubscriptions.push(unsubChecklistItems);
    }

    return () => {
      unsubscribeAuth();
      activeSubscriptions.forEach((unsub) => unsub());
    };
  }, []);

  const handleGoogleLogin = async () => {
    setIsLoggingIn(true);
    setLoginError(null);
    try {
      const result = await signInWithPopup(auth, authGoogleProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        setCachedSessionOAuthToken(credential.accessToken);
        setDriveAccessToken(credential.accessToken);
      }
      void requestNativeContactsPermissionIfNeeded();
    } catch (err: any) {
      console.error('Google sign-in failed:', err);
      if (err.code === 'auth/popup-closed-by-user') {
        // quiet
      } else if (err.code === 'auth/popup-blocked') {
        setLoginError('Google sign-in popup was blocked. Allow popups for this site and try again.');
      } else if (err.code === 'auth/unauthorized-domain' || (err.message && err.message.includes('unauthorized-domain'))) {
        setLoginError(`Firebase: Error (auth/unauthorized-domain). Add "${window.location.hostname}" under Firebase Console > Authentication > Settings > Authorized domains.`);
      } else if (err.code === 'auth/operation-not-allowed') {
        setLoginError('Google sign-in is disabled. Enable the Google provider under Firebase Console > Authentication > Sign-in method.');
      } else if (err.code === 'auth/account-exists-with-different-credential') {
        setLoginError('This email is already linked to another sign-in method in Firebase.');
      } else if (err.code === 'auth/network-request-failed') {
        setLoginError('Network request failed while contacting Firebase. Check your connection and try again.');
      } else {
        setLoginError(`Google sign-in failed${err.code ? ` (${err.code})` : ''}: ${err.message || 'Unknown Firebase error.'}`);
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleConnectDrive = async () => {
    try {
      setLoginError(null);
      const result = await signInWithPopup(auth, driveGoogleProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        const token = credential.accessToken;
        setCachedSessionOAuthToken(token);
        setDriveAccessToken(token);

        // Pre-create/verify target Google Drive folder and spreadsheet
        const folder = await getOrCreateDriveFolder(token);
        const sheet = await getOrCreateCouponSheet(token, folder.id);

        const newConfig: Partial<DriveSyncConfig> = {
          activeAccessToken: token,
          tokenUpdatedAt: new Date().toISOString(),
          connectedEmail: result.user.email,
          folderId: folder.id,
          folderLink: folder.webViewLink,
          sheetId: sheet.id,
          sheetLink: sheet.webViewLink,
          autoSyncEnabled: true,
          lastSyncedAt: new Date().toISOString(),
          lastSyncedBy: result.user.email || 'Admin',
          lastSyncStatus: 'success',
          lastSyncMessage: 'Drive & Sheets initialized successfully',
        };

        // Save to shared Firestore settings so ALL permitted team members can sync!
        await setDoc(doc(db, 'settings', 'driveSyncConfig'), cleanUndefined(newConfig), { merge: true });
        setDriveSyncConfig(prev => ({ ...prev, ...newConfig }));
      }
    } catch (err: any) {
      console.error("Drive connection error:", err);
      if (
        err.code === 'auth/access_denied' ||
        (err.message && (
          err.message.includes('access_denied') ||
          err.message.includes('verification process') ||
          err.message.includes('developer-approved testers')
        ))
      ) {
        setLoginError("Google Error 403 (access_denied): The app is in Testing mode. In Google Cloud Console (Project coupon-sale-tracker), go to OAuth consent screen > Test users > add ignitina2@gmail.com and save.");
      } else if (err.code !== 'auth/popup-closed-by-user') {
        setLoginError(err.message || 'Failed to connect Google Drive.');
      }
    }
  };

  const handleUpdateDriveSyncConfig = async (partialConfig: Partial<DriveSyncConfig>) => {
    // 1. Immediately update local React state (0ms latency)
    setDriveSyncConfig(prev => ({ ...prev, ...partialConfig }));
    if (partialConfig.webhookUrl) {
      try {
        localStorage.setItem('cached_gas_webhook_url', partialConfig.webhookUrl);
      } catch (e) {}
    }

    // 2. Persist to Firestore with a fast timeout race so UI never gets stuck on Saving
    try {
      const savePromise = setDoc(doc(db, 'settings', 'driveSyncConfig'), cleanUndefined(partialConfig), { merge: true });
      await Promise.race([
        savePromise,
        new Promise(resolve => setTimeout(resolve, 800))
      ]);
    } catch (err) {
      console.warn("Background update driveSyncConfig warning:", err);
    }
  };

  const handleGoogleLogout = async () => {
    try {
      // 1. Immediately reset React state so UI displays LoginPage instantly
      setUser(null);
      setUserPermissions({
        canAdd: true,
        canEdit: true,
        canDelete: true,
        canShareReport: true,
        canManageWinners: true,
        hideIncomeExpense: false,
        hideSecretaryHandover: false,
        hiddenPages: [],
      });
      setActiveTab('dashboard');
      setCachedAccessToken(null);
      setDriveAccessToken(null);
      setIsSidebarOpen(false);
      setLoginError(null);

      // 2. Remove session ID and remove activeSessions in Firestore without blocking UI
      const tabSessionId = sessionStorage.getItem('app_session_id');
      sessionStorage.removeItem('app_session_id');
      if (tabSessionId) {
        deleteDoc(doc(db, 'activeSessions', tabSessionId)).catch(err => {
          console.warn("Could not delete active session on logout:", err);
        });
      }

      // 3. Complete Firebase Auth sign out
      await signOut(auth);
    } catch (err) {
      console.error("Logout error:", err);
    } finally {
      setUser(null);
      setLoading(false);
    }
  };

  // Administration whitelisting controllers
  const handleAddAllowedUser = async (email: string, role: AllowedUser['role'], perms: { canAdd: boolean; canEdit: boolean; canDelete: boolean; canManageWinners?: boolean }) => {
    const emailId = email.toLowerCase().trim();
    try {
      const newAllowedUser: AllowedUser = {
        email: emailId,
        role,
        status: 'ACTIVE',
        canAdd: perms.canAdd,
        canEdit: perms.canEdit,
        canDelete: perms.canDelete,
        canManageWinners: perms.canManageWinners === true,
        addedAt: new Date().toISOString(),
        addedBy: user?.email || 'ignitina2@gmail.com'
      };

      // Optimistically update React state immediately so adding subsequent users requires NO app refresh!
      setAllowedUsers(prev => {
        const filtered = prev.filter(u => u.email.toLowerCase() !== emailId);
        return [newAllowedUser, ...filtered];
      });

      await commitFirestoreWrite(
        setDoc(doc(db, 'allowedUsers', emailId), newAllowedUser, { merge: true }),
        `allowedUsers/${emailId}`
      );
    } catch (err) {
      console.error("Add user error:", err);
      throw err;
    }
  };

  const handleDeleteAllowedUser = async (email: string) => {
    const emailId = email.toLowerCase().trim();
    try {
      setAllowedUsers(prev => prev.filter(u => u.email.toLowerCase() !== emailId));
      await commitFirestoreWrite(
        deleteDoc(doc(db, 'allowedUsers', emailId)),
        `allowedUsers/${emailId}`
      );
    } catch (err) {
      console.error(err);
      throw err;
    }
  };

  const handleToggleAllowedUserDisabled = async (email: string, currentStatus: AllowedUser['status']) => {
    const emailId = email.toLowerCase().trim();
    const nextStatus = currentStatus === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
    try {
      setAllowedUsers(prev => prev.map(u => u.email.toLowerCase() === emailId ? { ...u, status: nextStatus } : u));
      await commitFirestoreWrite(
        updateDoc(doc(db, 'allowedUsers', emailId), {
          status: nextStatus
        }),
        `allowedUsers/${emailId}`
      );
    } catch (err) {
      console.error(err);
      throw err;
    }
  };

  const handleUpdateAllowedUserPermission = async (email: string, field: 'canAdd' | 'canEdit' | 'canDelete' | 'canShareReport' | 'canManageWinners' | 'hideIncomeExpense' | 'hideSecretaryHandover', value: boolean) => {
    const emailId = email.toLowerCase().trim();
    try {
      setAllowedUsers(prev => prev.map(u => u.email.toLowerCase() === emailId ? { ...u, [field]: value } : u));
      await commitFirestoreWrite(
        updateDoc(doc(db, 'allowedUsers', emailId), {
          [field]: value
        }),
        `allowedUsers/${emailId}`
      );
    } catch (err) {
      console.error(err);
      throw err;
    }
  };

  const handleUpdateAllowedUserHiddenPages = async (email: string, hiddenPages: string[]) => {
    const emailId = email.toLowerCase().trim();
    const hideIncomeExpense = hiddenPages.includes('income-expense');
    const hideSecretaryHandover = hiddenPages.includes('secretary-handover');
    try {
      setAllowedUsers(prev =>
        prev.map(u =>
          u.email.toLowerCase() === emailId
            ? { ...u, hiddenPages, hideIncomeExpense, hideSecretaryHandover }
            : u
        )
      );
      await commitFirestoreWrite(
        updateDoc(doc(db, 'allowedUsers', emailId), {
          hiddenPages,
          hideIncomeExpense,
          hideSecretaryHandover,
        }),
        `allowedUsers/${emailId}`
      );
    } catch (err) {
      console.error(err);
      throw err;
    }
  };

  const commitBatchOps = async (ops: Array<(batch: ReturnType<typeof writeBatch>) => void>) => {
    const CHUNK_SIZE = 450;
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      const chunk = ops.slice(i, i + CHUNK_SIZE);
      chunk.forEach(applyOp => applyOp(batch));
      await batch.commit();
    }
  };

  const handleForceSyncLocalToCloud = async (): Promise<boolean> => {
    // Full multi-collection bidirectional cloud synchronization with timeout guard
    try {
      const timeoutPromise = new Promise<void>(resolve => setTimeout(resolve, 7500));
      const latestAppData = appDataRef.current;

      // 1. Push settings/global, settings/driveSyncConfig, and all local collection docs in chunked batches
      const pushOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

      pushOps.push((batch) =>
        batch.set(doc(db, 'settings', 'global'), cleanUndefined({
          logo: latestAppData.logo || '',
          logoMobile: latestAppData.logoMobile || '',
          logoDesktop: latestAppData.logoDesktop || '',
          notificationsEnabled: latestAppData.notificationsEnabled,
          creditSettings: latestAppData.creditSettings || DEFAULT_CREDIT_SETTINGS,
          customPaymentLabels: latestAppData.customPaymentLabels || DEFAULT_PAYMENT_LABELS,
          paymentMethodsList: latestAppData.paymentMethodsList || [],
          hiddenPagesForOthers: latestAppData.hiddenPagesForOthers || []
        }), { merge: true })
      );

      pushOps.push((batch) =>
        batch.set(doc(db, 'settings', 'driveSyncConfig'), cleanUndefined({
          webhookUrl: (driveSyncConfig.webhookUrl || DEFAULT_WEBHOOK_URL).trim(),
          autoSyncEnabled: isDriveAutoSyncEnabled,
          ...(driveSyncConfig.sheetId ? { sheetId: driveSyncConfig.sheetId } : {}),
          ...(driveSyncConfig.sheetLink ? { sheetLink: driveSyncConfig.sheetLink } : {}),
        }), { merge: true })
      );

      (latestAppData.transactions || []).forEach(tx => {
        pushOps.push((batch) => batch.set(doc(db, 'transactions', tx.id), cleanUndefined(tx), { merge: true }));
      });
      (latestAppData.sponsors || []).forEach(sp => {
        pushOps.push((batch) => batch.set(doc(db, 'sponsors', sp.id), cleanUndefined(sp), { merge: true }));
      });
      (latestAppData.incomeExpenses || []).forEach(ie => {
        pushOps.push((batch) => batch.set(doc(db, 'incomeExpenses', ie.id), cleanUndefined(ie), { merge: true }));
      });
      (latestAppData.secretaryHandovers || []).forEach(sh => {
        pushOps.push((batch) => batch.set(doc(db, 'secretaryHandovers', sh.id), cleanUndefined(sh), { merge: true }));
      });
      (latestAppData.checklistItems || []).forEach(ci => {
        pushOps.push((batch) => batch.set(doc(db, 'checklistItems', ci.id), cleanUndefined(ci), { merge: true }));
      });
      if (isPrimaryAdmin) {
        allowedUsers.forEach(u => {
          const emailId = u.email.toLowerCase().trim();
          if (emailId) {
            pushOps.push((batch) => batch.set(doc(db, 'allowedUsers', emailId), cleanUndefined({ ...u, email: emailId }), { merge: true }));
          }
        });
      }

      const pushBatchPromise = commitBatchOps(pushOps).catch(console.warn);

      // Push unsynced local prize contacts / ticker speed if present locally
      const pushPrizeContacts = (async () => {
        try {
          const rawContacts = localStorage.getItem('stCasimirLuckyDraw2026_sponsorContacts');
          const rawSpeed = localStorage.getItem('stCasimirLuckyDraw2026_tickerSpeed');
          const localContacts: Record<string, string> = rawContacts ? JSON.parse(rawContacts) : {};
          const contactTracking: Record<string, { contactNumber: string }> = {};
          Object.entries(localContacts).forEach(([k, v]) => {
            if (typeof v === 'string' && v.trim() !== '') {
              contactTracking[k] = { contactNumber: v };
            }
          });
          const speedNum = rawSpeed ? Number(rawSpeed) : undefined;
          const payload: Record<string, any> = {};
          if (Object.keys(contactTracking).length > 0) {
            payload.tracking = contactTracking;
          }
          if (speedNum && !isNaN(speedNum) && speedNum >= 5 && speedNum <= 90) {
            payload.tickerSpeed = speedNum;
          }
          if (Object.keys(payload).length > 0) {
            payload.lastUpdated = new Date().toISOString();
            payload.updatedBy = auth.currentUser?.email || 'admin@stcasimir.com';
            await setDoc(doc(db, 'prizeCollection', 'state'), payload, { merge: true });
          }
        } catch (e) {
          console.warn('Prize local push notice:', e);
        }
      })();

      // 2. Trigger Google Sheet full sync via Webhook
      const webhookUrl = (driveSyncConfig.webhookUrl || DEFAULT_WEBHOOK_URL).trim();
      const pushSheet = (async () => {
        if (webhookUrl && latestAppData.transactions && latestAppData.transactions.length > 0) {
          await syncViaWebhook(webhookUrl, {
            action: 'syncAll',
            transactions: latestAppData.transactions,
            fullBackup: latestAppData,
            syncBackup: true,
          }).catch(console.warn);
        }
      })();

      await Promise.race([
        Promise.all([pushBatchPromise, pushPrizeContacts, pushSheet]),
        timeoutPromise
      ]);

      // 3. Refresh latest snapshots across ALL Firestore collections & config docs
      const fetchPromise = Promise.all([
        getDocs(collection(db, 'transactions')).catch(() => null),
        getDocs(collection(db, 'sponsors')).catch(() => null),
        getDocs(collection(db, 'incomeExpenses')).catch(() => null),
        getDocs(collection(db, 'secretaryHandovers')).catch(() => null),
        getDocs(collection(db, 'checklistItems')).catch(() => null),
        getDoc(doc(db, 'settings', 'global')).catch(() => null),
        getDoc(doc(db, 'settings', 'driveSyncConfig')).catch(() => null),
        getDoc(doc(db, 'prizeCollection', 'state')).catch(() => null),
        isPrimaryAdmin ? getDocs(collection(db, 'allowedUsers')).catch(() => null) : Promise.resolve(null),
      ]);

      const [
        txSnap,
        spSnap,
        ieSnap,
        shSnap,
        ciSnap,
        globalSnap,
        driveSnap,
        prizeSnap,
        allowedSnap
      ] = await Promise.race([
        fetchPromise,
        timeoutPromise.then(() => [null, null, null, null, null, null, null, null, null])
      ]);

      // 4. Update appData with fresh server records if retrieved
      setAppData(prev => {
        let transactions = prev.transactions;
        let sponsors = prev.sponsors;
        let incomeExpenses = prev.incomeExpenses;
        let secretaryHandovers = prev.secretaryHandovers;
        let checklistItems = prev.checklistItems || [];

        if (txSnap) {
          transactions = txSnap.docs.map(d => ({ ...d.data(), id: d.id } as any));
        }
        if (spSnap) {
          sponsors = spSnap.docs.map(d => ({ ...d.data(), id: d.id } as any));
        }
        if (ieSnap) {
          incomeExpenses = ieSnap.docs.map(d => ({ ...d.data(), id: d.id } as any));
        }
        if (shSnap) {
          secretaryHandovers = shSnap.docs.map(d => ({ ...d.data(), id: d.id } as any));
        }
        if (ciSnap) {
          checklistItems = ciSnap.docs.map(d => ({ ...d.data(), id: d.id } as any));
        }

        const gd = globalSnap && globalSnap.exists() ? globalSnap.data() : null;
        const nextData: AppData = {
          ...prev,
          transactions,
          sponsors,
          incomeExpenses,
          secretaryHandovers,
          checklistItems,
          ...(gd ? {
            logo: gd.logo || '',
            logoMobile: gd.logoMobile || '',
            logoDesktop: gd.logoDesktop || '',
            notificationsEnabled: !!gd.notificationsEnabled,
            creditSettings: gd.creditSettings || DEFAULT_CREDIT_SETTINGS,
            customPaymentLabels: gd.customPaymentLabels || DEFAULT_PAYMENT_LABELS,
            paymentMethodsList: gd.paymentMethodsList || prev.paymentMethodsList,
            hiddenPagesForOthers: Array.isArray(gd.hiddenPagesForOthers) ? gd.hiddenPagesForOthers : [],
          } : {}),
        };
        appDataRef.current = nextData;
        return nextData;
      });

      if (driveSnap && driveSnap.exists()) {
        const d = driveSnap.data() as DriveSyncConfig;
        setDriveSyncConfig(prev => ({ ...prev, ...d }));
        if (d.autoSyncEnabled !== undefined) {
          setIsDriveAutoSyncEnabled(d.autoSyncEnabled);
        }
      }

      if (allowedSnap && isPrimaryAdmin) {
        const list = allowedSnap.docs.map(d => ({ email: d.id, ...d.data() } as AllowedUser));
        setAllowedUsers(list);
        try {
          localStorage.setItem(ALLOWED_USERS_KEY, JSON.stringify(list));
        } catch (e) {}
      }

      // 5. Update prize collection in localStorage if cloud has data (preserving any dirty local edits)
      if (prizeSnap && prizeSnap.exists()) {
        const pData = prizeSnap.data();
        if (pData?.tracking && Object.keys(pData.tracking).length > 0) {
          const mergedRefreshTracking = { ...(pData.tracking as PrizeTrackingMap) };
          try {
            const rawDirty = localStorage.getItem('stCasimirLuckyDraw2026_dirtyPrizes');
            const dirtyMap: PrizeTrackingMap = rawDirty ? JSON.parse(rawDirty) : {};
            Object.keys(dirtyMap).forEach((prizeNo) => {
              if (dirtyMap[prizeNo]) {
                mergedRefreshTracking[prizeNo] = dirtyMap[prizeNo];
              }
            });
          } catch (e) {}
          setPrizeTrackingState(mergedRefreshTracking);
          if (pData?.lastUpdated) {
            setPrizeStateLastUpdated(pData.lastUpdated);
          }
          try {
            localStorage.setItem('stCasimirLuckyDraw2026_tracking', JSON.stringify(mergedRefreshTracking));
            const colMap: Record<string, boolean> = {};
            Object.keys(mergedRefreshTracking).forEach(k => {
              const s = mergedRefreshTracking[k]?.status;
              colMap[k] = (s === 'SPONSOR' || s === 'TRUST' || s === 'CASH');
            });
            localStorage.setItem('stCasimirLuckyDraw2026_collected', JSON.stringify(colMap));
            localStorage.setItem('luckyDrawCollectedPrizesV11', JSON.stringify(colMap));
          } catch (e) {}
        }
        if (Array.isArray(pData?.receivedAmounts)) {
          try {
            localStorage.setItem('stCasimirLuckyDraw2026_receivedAmounts', JSON.stringify(pData.receivedAmounts));
          } catch (e) {}
        }
        if (typeof pData?.tickerSpeed === 'number' && pData.tickerSpeed >= 5 && pData.tickerSpeed <= 90) {
          try {
            localStorage.setItem('stCasimirLuckyDraw2026_tickerSpeed', pData.tickerSpeed.toString());
          } catch (e) {}
        }
      }

      return true;
    } catch (err) {
      console.warn("Force sync completed with safe fallback:", err);
      return true;
    }
  };

  useEffect(() => {
    const checkNotificationPermission = async () => {
      if ('Notification' in window && Notification.permission === 'default') {
        setShowNotificationPrompt(true);
      }
    };
    checkNotificationPermission();
  }, []);

  const handleRequestPermission = async () => {
    const granted = await requestNotificationPermission();
    if (granted) {
      toggleNotifications(true);
    }
    setShowNotificationPrompt(false);
  };

  const generateSafeId = (): string => {
    if (typeof window !== 'undefined' && window.crypto && typeof window.crypto.randomUUID === 'function') {
      try {
        return window.crypto.randomUUID();
      } catch (e) {
        // fallback
      }
    }
    // High-entropy unique ID fallback
    const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    let result = '';
    for (let i = 0; i < 32; i++) {
      if (i === 8 || i === 12 || i === 16 || i === 20) {
        result += '-';
      }
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
  };

  const cleanUndefined = (obj: any): any => {
    if (obj === null || typeof obj !== 'object') {
      return obj;
    }
    if (Array.isArray(obj)) {
      return obj.map(cleanUndefined);
    }
    const clean: any = {};
    for (const key of Object.keys(obj)) {
      if (obj[key] !== undefined) {
        clean[key] = cleanUndefined(obj[key]);
      }
    }
    return clean;
  };

  // Automated live sync to Google Drive & Google Sheet for ANY permitted team member (Non-blocking background)
  const syncTransactionToDriveAndSheet = (
    action: 'add' | 'update' | 'delete',
    tx: Transaction,
    currentAppData: AppData
  ) => {
    // Run completely in background without blocking UI
    setTimeout(() => {
      // 1. Direct Webhook sync (Google Apps Script) - ALWAYS triggers to guarantee Google Sheet updates
      const webhookUrl = (driveSyncConfig.webhookUrl || DEFAULT_WEBHOOK_URL).trim();
      if (webhookUrl) {
        syncViaWebhook(webhookUrl, {
          action,
          transaction: tx,
          transactions: action === 'delete' ? currentAppData.transactions : [tx],
          syncBackup: false,
        }).then(res => {
          if (res.success) {
            setDriveSyncConfig(prev => ({
              ...prev,
              lastSyncedAt: new Date().toISOString(),
              lastSyncedBy: user?.email || 'Authorized Team Member',
              lastSyncStatus: 'success',
              lastSyncMessage: `Transaction ${tx.id || ''} saved to Sheet`,
            }));
          }
        }).catch(err => {
          console.warn("Webhook transaction sync warning:", err);
        });
      }

      // 2. Direct Google Sheets REST API if direct token is active
      const token = getCachedAccessToken() || driveAccessToken || driveSyncConfig.activeAccessToken;
      if (token) {
        if (action === 'delete') {
          syncAllTransactionsToSheet(token, currentAppData.transactions).catch(console.warn);
        } else {
          recordOrUpdateTransactionInSheet(token, tx).catch(console.warn);
        }
      }
    }, 10);
  };

  // 100% Instant optimistic transaction creation + background cloud sync (0ms latency for user)
  const addTransaction = async (transaction: Omit<Transaction, 'id'>) => {
    if (!userPermissions.canAdd) {
      setFirestoreError("നിങ്ങൾക്ക് ഡാറ്റ ചേർക്കാൻ (Add) അനുവാദമില്ല! (You do not have permission to add transactions.)");
      return;
    }

    const dupCheck = checkTransactionDuplicate(transaction, appDataRef.current.transactions);
    if (dupCheck.hasDuplicate) {
      const details: string[] = [];
      if (dupCheck.overlappingBooks.length > 0) details.push(`Book No: ${dupCheck.overlappingBooks.join(', ')}`);
      if (dupCheck.overlappingCoupons.length > 0) details.push(`Coupon No: ${dupCheck.overlappingCoupons.join(', ')}`);
      const holder = dupCheck.conflicts[0]?.transaction?.name || 'Existing entry';
      setFirestoreError(`Duplicate / Repeat Entry blocked (${details.join(' • ')}) — already added for ${holder}.`);
      return;
    }

    const transactionId = generateSafeId();
    const actorEmail = auth.currentUser?.email || user?.email || '';
    const nowIso = new Date().toISOString();
    const docData: Transaction = {
      ...transaction,
      id: transactionId,
      ...(actorEmail ? { createdBy: actorEmail, updatedBy: actorEmail } : {}),
      updatedAt: nowIso,
    };

    // 1. Instant Optimistic UI Update (0ms delay)
    const updatedList = [docData, ...appDataRef.current.transactions.filter(t => t.id !== transactionId)];
    appDataRef.current = { ...appDataRef.current, transactions: updatedList };
    setAppData(prev => ({
      ...prev,
      transactions: [docData, ...prev.transactions.filter(t => t.id !== transactionId)]
    }));

    if (appData.notificationsEnabled) {
      sendNotification('New Transaction Added', {
        body: `${docData.name} - ₹${docData.totalAmount.toLocaleString('en-IN')}`,
      });
    }

    // 2. Background Firestore write
    commitFirestoreWrite(
      setDoc(doc(db, 'transactions', transactionId), cleanUndefined(docData)),
      `transactions/${transactionId}`
    ).catch(err => {
      setFirestoreError(`Transaction sync failed: ${err instanceof Error ? err.message : String(err)}`);
    });

    // 3. Background non-blocking Google Drive & Google Sheet sync
    syncTransactionToDriveAndSheet('add', docData, { ...appDataRef.current, transactions: updatedList });
  };

  const updateTransaction = async (id: string, updates: Partial<Transaction>) => {
    if (!userPermissions.canEdit) {
      setFirestoreError("നിങ്ങൾക്ക് ഡാറ്റ എഡിറ്റ് ചെയ്യാൻ അനുവാദമില്ല! (You do not have permission to edit transactions.)");
      return;
    }

    const currentExisting = appDataRef.current.transactions.find(t => t.id === id);
    if (currentExisting) {
      const mergedCandidate = { ...currentExisting, ...updates };
      if (
        updates.bookNumber !== undefined ||
        updates.couponNumber !== undefined ||
        updates.books !== undefined ||
        updates.coupons !== undefined
      ) {
        const dupCheck = checkTransactionDuplicate(mergedCandidate, appDataRef.current.transactions, id);
        if (dupCheck.hasDuplicate) {
          const details: string[] = [];
          if (dupCheck.overlappingBooks.length > 0) details.push(`Book No: ${dupCheck.overlappingBooks.join(', ')}`);
          if (dupCheck.overlappingCoupons.length > 0) details.push(`Coupon No: ${dupCheck.overlappingCoupons.join(', ')}`);
          const holder = dupCheck.conflicts[0]?.transaction?.name || 'Existing entry';
          setFirestoreError(`Duplicate / Repeat Entry blocked (${details.join(' • ')}) — already added for ${holder}.`);
          return;
        }
      }
    }

    // 1. Instant Optimistic UI Update (0ms delay) without stale closure
    const updatedTx: Transaction | null = currentExisting ? { ...currentExisting, ...updates } : null;
    const updatedList = updatedTx
      ? appDataRef.current.transactions.map(t => t.id === id ? updatedTx : t)
      : appDataRef.current.transactions;

    if (updatedTx) {
      appDataRef.current = { ...appDataRef.current, transactions: updatedList };
    }
    setAppData(prev => {
      const existing = prev.transactions.find(t => t.id === id);
      if (!existing) return prev;
      const merged = { ...existing, ...updates };
      return {
        ...prev,
        transactions: prev.transactions.map(t => t.id === id ? merged : t)
      };
    });

    const actorEmail = auth.currentUser?.email || user?.email || '';
    const auditedUpdates: Partial<Transaction> = {
      ...updates,
      ...(actorEmail ? { updatedBy: actorEmail } : {}),
      updatedAt: new Date().toISOString(),
    };

    // 2. Background Firestore update
    commitFirestoreWrite(
      updateDoc(doc(db, 'transactions', id), cleanUndefined(auditedUpdates)),
      `transactions/${id}`
    ).catch((err: any) => {
      if (err?.code === 'not-found') {
        setFirestoreError('മറ്റൊരു ഉപയോക്താവ് ഈ രേഖ ഇതിനകം നീക്കം ചെയ്തു. (Another user already deleted this record.)');
      } else {
        setFirestoreError(`Transaction sync failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    });

    // 3. Background Google Drive & Sheet sync
    if (updatedTx) {
      syncTransactionToDriveAndSheet('update', updatedTx, { ...appDataRef.current, transactions: updatedList });
    }
  };

  const recordCreditPayment = async (
    id: string,
    payment: { amount: number; paymentMethod: PaymentMethod; date: string; note?: string }
  ): Promise<{ success: boolean; error?: string }> => {
    if (!userPermissions.canEdit) {
      const msg = "നിങ്ങൾക്ക് ഡാറ്റ എഡിറ്റ് ചെയ്യാൻ അനുവാദമില്ല! (You do not have permission to edit transactions.)";
      setFirestoreError(msg);
      return { success: false, error: msg };
    }

    const payAmount = Math.round(Number(payment.amount) || 0);
    if (payAmount <= 0) {
      return { success: false, error: 'Please enter an amount greater than ₹0.' };
    }

    const actorEmail = auth.currentUser?.email || user?.email || '';
    const nowIso = new Date().toISOString();
    const cleanNote = payment.note?.trim() || '';
    const entryDate = payment.date || nowIso;

    const newEntry = {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      amount: payAmount,
      date: entryDate,
      paymentMethod: payment.paymentMethod,
      ...(cleanNote ? { note: cleanNote } : {}),
      ...(actorEmail ? { recordedBy: actorEmail } : {}),
    };

    try {
      const txRef = doc(db, 'transactions', id);
      const updatedTx = await runTransaction(db, async (tx) => {
        const snap = await tx.get(txRef);
        if (!snap.exists()) {
          throw new Error('NOT_FOUND');
        }
        const current = snap.data() as Transaction;
        const totalAmount = Number(current.totalAmount) || 0;
        const currentPaid = Number(current.paidAmount) || 0;
        const currentCredit = Number(current.creditAmount) || Math.max(0, totalAmount - currentPaid);

        if (currentCredit <= 0) {
          throw new Error('ALREADY_SETTLED');
        }
        if (payAmount > currentCredit) {
          throw new Error(`EXCEEDS_DUE:${currentCredit}`);
        }

        const nextPaid = currentPaid + payAmount;
        const nextCredit = Math.max(0, totalAmount - nextPaid);
        const existingHistory = Array.isArray(current.paymentHistory) ? current.paymentHistory : [];
        const nextHistory = [...existingHistory, newEntry];
        const nextMethod = nextCredit === 0 ? payment.paymentMethod : current.paymentMethod;

        const patch: Partial<Transaction> = {
          paidAmount: nextPaid,
          creditAmount: nextCredit,
          paymentHistory: nextHistory,
          paymentMethod: nextMethod,
          ...(actorEmail ? { updatedBy: actorEmail } : {}),
          updatedAt: nowIso,
        };

        tx.update(txRef, cleanUndefined(patch));
        return { ...current, ...patch, id } as Transaction;
      });

      const updatedList = appDataRef.current.transactions.map((t) => (t.id === id ? updatedTx : t));
      appDataRef.current = { ...appDataRef.current, transactions: updatedList };
      setAppData((prev) => ({
        ...prev,
        transactions: prev.transactions.map((t) => (t.id === id ? updatedTx : t)),
      }));

      syncTransactionToDriveAndSheet('update', updatedTx, { ...appDataRef.current, transactions: updatedList });
      return { success: true };
    } catch (err: any) {
      const code = String(err?.message || '');
      let msg = `Payment update failed: ${err instanceof Error ? err.message : String(err)}`;
      if (code === 'NOT_FOUND') {
        msg = 'മറ്റൊരു ഉപയോക്താവ് ഈ രേഖ നീക്കം ചെയ്തു. (Another user deleted this record.)';
      } else if (code === 'ALREADY_SETTLED') {
        msg = 'ഈ ക്രെഡിറ്റ് ഇതിനകം പൂർണ്ണമായി സെറ്റിൽ ചെയ്തു. (This credit is already fully settled.)';
      } else if (code.startsWith('EXCEEDS_DUE:')) {
        const latestDue = Number(code.split(':')[1] || 0);
        msg = `ബാക്കി തുക ₹${latestDue.toLocaleString('en-IN')} മാത്രമാണ്. (Remaining due is only ₹${latestDue.toLocaleString('en-IN')}.)`;
      }
      setFirestoreError(msg);
      return { success: false, error: msg };
    }
  };

  const recordCouponReturn = async (
    id: string,
    payload: {
      books: number;
      coupons: number;
      date: string;
      couponNumbers?: string;
      note?: string;
    }
  ): Promise<{ success: boolean; error?: string }> => {
    if (!userPermissions.canEdit) {
      const msg = "നിങ്ങൾക്ക് ഡാറ്റ എഡിറ്റ് ചെയ്യാൻ അനുവാദമില്ല! (You do not have permission to edit transactions.)";
      setFirestoreError(msg);
      return { success: false, error: msg };
    }

    const retBooks = Math.max(0, Math.floor(Number(payload.books) || 0));
    const retCoupons = Math.max(0, Math.floor(Number(payload.coupons) || 0));
    const totalRetCoupons = retBooks * COUPONS_PER_BOOK + retCoupons;
    const returnValue = totalRetCoupons * COUPON_PRICE;

    if (totalRetCoupons <= 0) {
      return { success: false, error: 'Please enter at least 1 returned coupon or book.' };
    }

    const actorEmail = auth.currentUser?.email || user?.email || '';
    const nowIso = new Date().toISOString();
    const cleanCouponNumbers = payload.couponNumbers?.trim() || '';
    const cleanNote = payload.note?.trim() || '';

    const returnEntry = {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      books: retBooks,
      coupons: retCoupons,
      totalCoupons: totalRetCoupons,
      amount: returnValue,
      date: payload.date || nowIso,
      ...(cleanCouponNumbers ? { couponNumbers: cleanCouponNumbers } : {}),
      ...(cleanNote ? { note: cleanNote } : {}),
      ...(actorEmail ? { recordedBy: actorEmail } : {}),
    };

    try {
      const txRef = doc(db, 'transactions', id);
      const updatedTx = await runTransaction(db, async (tx) => {
        const snap = await tx.get(txRef);
        if (!snap.exists()) {
          throw new Error('NOT_FOUND');
        }
        const current = snap.data() as Transaction;
        const currentTotal = Number(current.totalAmount) || 0;
        const currentPaid = Number(current.paidAmount) || 0;
        const currentCredit = Number(current.creditAmount) || Math.max(0, currentTotal - currentPaid);
        const currentBooks = Math.max(0, Number(current.books) || 0);
        const currentCoupons = Math.max(0, Number(current.coupons) || 0);
        const currentTotalCoupons = currentBooks * COUPONS_PER_BOOK + currentCoupons;

        if (currentCredit <= 0) {
          throw new Error('ALREADY_SETTLED');
        }
        if (returnValue > currentCredit) {
          throw new Error(`EXCEEDS_DUE:${currentCredit}`);
        }
        if (totalRetCoupons > currentTotalCoupons) {
          throw new Error(`EXCEEDS_COUPONS:${currentTotalCoupons}`);
        }

        const nextTotalCoupons = Math.max(0, currentTotalCoupons - totalRetCoupons);
        const nextBooks = Math.floor(nextTotalCoupons / COUPONS_PER_BOOK);
        const nextCoupons = nextTotalCoupons % COUPONS_PER_BOOK;
        const nextTotalAmount = Math.max(0, currentTotal - returnValue);
        const nextCreditAmount = Math.max(0, nextTotalAmount - currentPaid);
        const existingReturns = Array.isArray(current.returnHistory) ? current.returnHistory : [];
        const nextReturnHistory = [...existingReturns, returnEntry];

        const patch: Partial<Transaction> = {
          books: nextBooks,
          coupons: nextCoupons,
          totalAmount: nextTotalAmount,
          creditAmount: nextCreditAmount,
          returnHistory: nextReturnHistory,
          ...(actorEmail ? { updatedBy: actorEmail } : {}),
          updatedAt: nowIso,
        };

        tx.update(txRef, cleanUndefined(patch));
        return { ...current, ...patch, id } as Transaction;
      });

      const updatedList = appDataRef.current.transactions.map((t) => (t.id === id ? updatedTx : t));
      appDataRef.current = { ...appDataRef.current, transactions: updatedList };
      setAppData((prev) => ({
        ...prev,
        transactions: prev.transactions.map((t) => (t.id === id ? updatedTx : t)),
      }));

      syncTransactionToDriveAndSheet('update', updatedTx, { ...appDataRef.current, transactions: updatedList });
      return { success: true };
    } catch (err: any) {
      const code = String(err?.message || '');
      let msg = `Coupon return failed: ${err instanceof Error ? err.message : String(err)}`;
      if (code === 'NOT_FOUND') {
        msg = 'മറ്റൊരു ഉപയോക്താവ് ഈ രേഖ നീക്കം ചെയ്തു. (Another user deleted this record.)';
      } else if (code === 'ALREADY_SETTLED') {
        msg = 'ഈ ക്രെഡിറ്റ് ഇതിനകം പൂർണ്ണമായി സെറ്റിൽ ചെയ്തു. (This credit is already fully settled.)';
      } else if (code.startsWith('EXCEEDS_DUE:')) {
        const latestDue = Number(code.split(':')[1] || 0);
        msg = `റിട്ടേൺ മൂല്യം ബാക്കി ക്രെഡിറ്റിനേക്കാൾ (₹${latestDue.toLocaleString('en-IN')}) കൂടുതലാണ്.`;
      } else if (code.startsWith('EXCEEDS_COUPONS:')) {
        const avail = Number(code.split(':')[1] || 0);
        msg = `ആകെ കൂപ്പണുകൾ ${avail} മാത്രമാണ്. അതിൽ കൂടുതൽ റിട്ടേൺ ചെയ്യാനാവില്ല.`;
      }
      setFirestoreError(msg);
      return { success: false, error: msg };
    }
  };

  const deleteTransaction = async (ids: string[]) => {
    if (!userPermissions.canDelete) {
      setFirestoreError("You do not have permission to delete Transactions.");
      return;
    }
    if (!ids || ids.length === 0) return;

    // 1. Instant Optimistic UI Update
    const remainingTx = appDataRef.current.transactions.filter(t => !ids.includes(t.id));
    appDataRef.current = { ...appDataRef.current, transactions: remainingTx };
    setAppData(prev => ({
      ...prev,
      transactions: prev.transactions.filter(t => !ids.includes(t.id))
    }));

    // Update localStorage immediately so deleted items are removed from cache
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        parsed.transactions = remainingTx;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
      }
    } catch (e) {
      console.warn("Could not update localStorage on delete:", e);
    }

    // 2. Direct Cloud Firestore delete (chunked batch for multi-delete atomicity & speed)
    try {
      const deleteOps = ids.map(id => (batch: ReturnType<typeof writeBatch>) => {
        batch.delete(doc(db, 'transactions', id));
      });
      await commitBatchOps(deleteOps);
    } catch (err: any) {
      handleFirestoreError(err, OperationType.DELETE, `transactions/${ids.join(',')}`);
    }

    // 3. Background Google Drive & Sheet sync
    syncTransactionToDriveAndSheet('delete', { id: ids[0] } as any, { ...appDataRef.current, transactions: remainingTx });
  };

  const toggleTreasurer = async (id: string) => {
    if (!userPermissions.canEdit) {
      setFirestoreError("നിങ്ങൾക്ക് ട്രഷറർ ഫീൽഡ് മാറ്റാൻ അനുവാദമില്ല! (You do not have permission to edit transactions.)");
      return;
    }
    const tx = appDataRef.current.transactions.find(t => t.id === id);
    if (!tx) return;

    const paidToTreasurer = !tx.paidToTreasurer;
    const treasurerPaidDate = paidToTreasurer ? new Date().toISOString() : null;

    const updatedTx: Transaction = {
      ...tx,
      paidToTreasurer,
      treasurerPaidDate
    };

    // 1. Instant Optimistic UI Update
    const updatedList = appDataRef.current.transactions.map(t => t.id === id ? updatedTx : t);
    appDataRef.current = { ...appDataRef.current, transactions: updatedList };
    setAppData(prev => ({
      ...prev,
      transactions: prev.transactions.map(t => t.id === id ? updatedTx : t)
    }));

    const actorEmail = auth.currentUser?.email || user?.email || '';
    // 2. Background Firestore update
    commitFirestoreWrite(
      updateDoc(doc(db, 'transactions', id), cleanUndefined({
        paidToTreasurer,
        treasurerPaidDate,
        ...(actorEmail ? { updatedBy: actorEmail } : {}),
        updatedAt: new Date().toISOString(),
      })),
      `transactions/${id}`
    ).catch((err: any) => {
      if (err?.code === 'not-found') {
        setFirestoreError('മറ്റൊരു ഉപയോക്താവ് ഈ രേഖ ഇതിനകം നീക്കം ചെയ്തു. (Another user already deleted this record.)');
      } else {
        setFirestoreError(`Transaction sync failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    });

    // 3. Background Google Drive & Sheet sync
    syncTransactionToDriveAndSheet('update', updatedTx, { ...appDataRef.current, transactions: updatedList });
  };

  const addSponsor = async (sponsor: Omit<Sponsor, 'id'>) => {
    if (!userPermissions.canAdd) {
      setFirestoreError("നിങ്ങൾക്ക് സ്പോൺസർ ചേർക്കാൻ അനുവാദമില്ല! (You do not have permission to add sponsors.)");
      return;
    }
    const sponsorId = generateSafeId();
    const actorEmail = auth.currentUser?.email || user?.email || '';
    const docData: Sponsor = {
      ...sponsor,
      id: sponsorId,
      ...(actorEmail ? { createdBy: actorEmail, updatedBy: actorEmail } : {}),
      updatedAt: new Date().toISOString(),
    };

    try {
      await commitFirestoreWrite(
        setDoc(doc(db, 'sponsors', sponsorId), cleanUndefined(docData)),
        `sponsors/${sponsorId}`
      );

      if (appData.notificationsEnabled) {
        sendNotification('New Sponsor Added', {
          body: `${docData.name} - ₹${docData.amount.toLocaleString('en-IN')}`,
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `sponsors/${sponsorId}`);
    }
  };

  const updateSponsor = async (id: string, updates: Partial<Sponsor>) => {
    if (!userPermissions.canEdit) {
      setFirestoreError("നിങ്ങൾക്ക് സ്പോൺസർ എഡിറ്റ് ചെയ്യാൻ അനുവാദമില്ല! (You do not have permission to edit sponsors.)");
      return;
    }
    const oldSponsor = appData.sponsors.find(s => s.id === id);
    const actorEmail = auth.currentUser?.email || user?.email || '';
    try {
      await commitFirestoreWrite(
        updateDoc(doc(db, 'sponsors', id), cleanUndefined({
          ...updates,
          ...(actorEmail ? { updatedBy: actorEmail } : {}),
          updatedAt: new Date().toISOString(),
        })),
        `sponsors/${id}`
      );

      if (appData.notificationsEnabled && updates.status === 'COLLECTED' && oldSponsor?.status !== 'COLLECTED') {
        sendNotification('Sponsor Payment Collected', {
          body: `${oldSponsor?.name} - ₹${oldSponsor?.amount.toLocaleString('en-IN')}`,
        });
      }
    } catch (err: any) {
      if (err?.code === 'not-found') {
        setFirestoreError('മറ്റൊരു ഉപയോക്താവ് ഈ സ്പോൺസർ ഇതിനകം നീക്കം ചെയ്തു. (Another user already deleted this sponsor.)');
        return;
      }
      handleFirestoreError(err, OperationType.UPDATE, `sponsors/${id}`);
    }
  };

  const deleteSponsor = async (id: string) => {
    if (!userPermissions.canDelete) {
      setFirestoreError("നിങ്ങൾക്ക് ഡാറ്റ ഇല്ലാതാക്കാൻ (Delete) അനുവാദമില്ല! (You do not have permission to delete Sponsors.)");
      return;
    }
    try {
      await commitFirestoreWrite(
        deleteDoc(doc(db, 'sponsors', id)),
        `sponsors/${id}`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `sponsors/${id}`);
    }
  };

  const addIncomeExpense = async (entry: Omit<IncomeExpense, 'id'>) => {
    if (!userPermissions.canAdd) {
      setFirestoreError("നിങ്ങൾക്ക് വരവ് ചിലവ് ചേർക്കാൻ അനുവാദമില്ല! (You do not have permission to add income/expense records.)");
      return;
    }
    const entryId = generateSafeId();
    const actorEmail = auth.currentUser?.email || user?.email || '';
    const docData: IncomeExpense = {
      ...entry,
      id: entryId,
      ...(actorEmail ? { createdBy: actorEmail, updatedBy: actorEmail } : {}),
      updatedAt: new Date().toISOString(),
    };

    try {
      await commitFirestoreWrite(
        setDoc(doc(db, 'incomeExpenses', entryId), cleanUndefined(docData)),
        `incomeExpenses/${entryId}`
      );

      if (appData.notificationsEnabled) {
        sendNotification(`New ${docData.type.toLowerCase()} Added`, {
          body: `${docData.description} - ₹${docData.amount.toLocaleString('en-IN')}`,
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `incomeExpenses/${entryId}`);
    }
  };

  const updateIncomeExpense = async (id: string, updates: Partial<IncomeExpense>) => {
    if (!userPermissions.canEdit) {
      setFirestoreError("നിങ്ങൾക്ക് വരവ് ചിലവ് എഡിറ്റ് ചെയ്യാൻ അനുവാദമില്ല! (You do not have permission to edit income/expense records.)");
      return;
    }
    const actorEmail = auth.currentUser?.email || user?.email || '';
    try {
      await commitFirestoreWrite(
        updateDoc(doc(db, 'incomeExpenses', id), cleanUndefined({
          ...updates,
          ...(actorEmail ? { updatedBy: actorEmail } : {}),
          updatedAt: new Date().toISOString(),
        })),
        `incomeExpenses/${id}`
      );
    } catch (err: any) {
      if (err?.code === 'not-found') {
        setFirestoreError('മറ്റൊരു ഉപയോക്താവ് ഈ രേഖ ഇതിനകം നീക്കം ചെയ്തു. (Another user already deleted this entry.)');
        return;
      }
      handleFirestoreError(err, OperationType.UPDATE, `incomeExpenses/${id}`);
    }
  };

  const deleteIncomeExpense = async (ids: string[]) => {
    if (!userPermissions.canDelete) {
      setFirestoreError("നിങ്ങൾക്ക് ഡാറ്റ ഇല്ലാതാക്കാൻ (Delete) അനുവാദമില്ല! (You do not have permission to delete Income/Expense records.)");
      return;
    }
    try {
      for (const id of ids) {
        await commitFirestoreWrite(
          deleteDoc(doc(db, 'incomeExpenses', id)),
          `incomeExpenses/${id}`
        );
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `incomeExpenses/${ids.join(',')}`);
    }
  };

  const addSecretaryHandover = async (handover: Omit<SecretaryHandover, 'id'>) => {
    if (!userPermissions.canAdd) {
      setFirestoreError("നിങ്ങൾക്ക് ഹാൻഡ്ഓവർ ചേർക്കാൻ അനുവാദമില്ല! (You do not have permission to add secretary handover records.)");
      return;
    }
    const handoverId = generateSafeId();
    const actorEmail = auth.currentUser?.email || user?.email || '';
    const docData: SecretaryHandover = {
      ...handover,
      id: handoverId,
      ...(actorEmail ? { createdBy: actorEmail, updatedBy: actorEmail } : {}),
      updatedAt: new Date().toISOString(),
    };

    try {
      await commitFirestoreWrite(
        setDoc(doc(db, 'secretaryHandovers', handoverId), cleanUndefined(docData)),
        `secretaryHandovers/${handoverId}`
      );

      if (appData.notificationsEnabled) {
        sendNotification('Cash Handed Over', {
          body: `${docData.name} - ₹${docData.amount.toLocaleString('en-IN')}`,
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `secretaryHandovers/${handoverId}`);
    }
  };

  const updateSecretaryHandover = async (id: string, updates: Partial<SecretaryHandover>) => {
    if (!userPermissions.canEdit) {
      setFirestoreError("നിങ്ങൾക്ക് ഹാൻഡ്ഓവർ എഡിറ്റ് ചെയ്യാൻ അനുവാദമില്ല! (You do not have permission to edit secretary handover records.)");
      return;
    }
    const actorEmail = auth.currentUser?.email || user?.email || '';
    try {
      await commitFirestoreWrite(
        updateDoc(doc(db, 'secretaryHandovers', id), cleanUndefined({
          ...updates,
          ...(actorEmail ? { updatedBy: actorEmail } : {}),
          updatedAt: new Date().toISOString(),
        })),
        `secretaryHandovers/${id}`
      );
    } catch (err: any) {
      if (err?.code === 'not-found') {
        setFirestoreError('മറ്റൊരു ഉപയോക്താവ് ഈ രേഖ ഇതിനകം നീക്കം ചെയ്തു. (Another user already deleted this entry.)');
        return;
      }
      handleFirestoreError(err, OperationType.UPDATE, `secretaryHandovers/${id}`);
    }
  };

  const deleteSecretaryHandover = async (ids: string[]) => {
    if (!userPermissions.canDelete) {
      setFirestoreError("നിങ്ങൾക്ക് ഡാറ്റ ഇല്ലാതാക്കാൻ (Delete) അനുവാദമില്ല! (You do not have permission to delete Treasury Handover records.)");
      return;
    }
    try {
      for (const id of ids) {
        await commitFirestoreWrite(
          deleteDoc(doc(db, 'secretaryHandovers', id)),
          `secretaryHandovers/${id}`
        );
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `secretaryHandovers/${ids.join(',')}`);
    }
  };

  const addChecklistItem = async (item: Omit<ChecklistItem, 'id' | 'createdAt'>) => {
    if (!userPermissions.canAdd) {
      setFirestoreError("നിങ്ങൾക്ക് ചെക്ക്‌ലിസ്റ്റ് ചേർക്കാൻ അനുവാദമില്ല! (You do not have permission to add checklist items.)");
      return;
    }
    const checklistId = generateSafeId();
    const nowIso = new Date().toISOString();
    const actorEmail = auth.currentUser?.email || user?.email || '';
    const docData: ChecklistItem = {
      ...item,
      id: checklistId,
      createdAt: nowIso,
      updatedAt: nowIso,
      ...(actorEmail && !item.createdBy ? { createdBy: actorEmail } : {}),
    };

    try {
      await commitFirestoreWrite(
        setDoc(doc(db, 'checklistItems', checklistId), cleanUndefined(docData)),
        `checklistItems/${checklistId}`
      );
      if (appData.notificationsEnabled) {
        sendNotification('New Checklist Task', {
          body: docData.title,
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `checklistItems/${checklistId}`);
    }
  };

  const updateChecklistItem = async (id: string, updates: Partial<ChecklistItem>) => {
    if (!userPermissions.canEdit) {
      setFirestoreError("നിങ്ങൾക്ക് ചെക്ക്‌ലിസ്റ്റ് എഡിറ്റ് ചെയ്യാൻ അനുവാദമില്ല! (You do not have permission to edit checklist items.)");
      return;
    }
    try {
      await commitFirestoreWrite(
        updateDoc(doc(db, 'checklistItems', id), cleanUndefined({
          ...updates,
          updatedAt: new Date().toISOString(),
        })),
        `checklistItems/${id}`
      );
    } catch (err: any) {
      if (err?.code === 'not-found') {
        setFirestoreError('മറ്റൊരു ഉപയോക്താവ് ഈ ടാസ്ക് ഇതിനകം നീക്കം ചെയ്തു. (Another user already deleted this task.)');
        return;
      }
      handleFirestoreError(err, OperationType.UPDATE, `checklistItems/${id}`);
    }
  };

  const deleteChecklistItem = async (ids: string[]) => {
    if (!userPermissions.canDelete) {
      setFirestoreError("നിങ്ങൾക്ക് ഡാറ്റ ഇല്ലാതാക്കാൻ (Delete) അനുവാദമില്ല! (You do not have permission to delete checklist items.)");
      return;
    }
    try {
      for (const id of ids) {
        await commitFirestoreWrite(
          deleteDoc(doc(db, 'checklistItems', id)),
          `checklistItems/${id}`
        );
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `checklistItems/${ids.join(',')}`);
    }
  };

  const updateLogo = async (logo: string) => {
    try {
      await commitFirestoreWrite(
        setDoc(doc(db, 'settings', 'global'), { logo }, { merge: true }),
        'settings/global'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/global');
    }
  };

  const updateLogoMobile = async (logoMobile: string) => {
    try {
      await commitFirestoreWrite(
        setDoc(doc(db, 'settings', 'global'), { logoMobile }, { merge: true }),
        'settings/global'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/global');
    }
  };

  const updateLogoDesktop = async (logoDesktop: string) => {
    try {
      await commitFirestoreWrite(
        setDoc(doc(db, 'settings', 'global'), { logoDesktop }, { merge: true }),
        'settings/global'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/global');
    }
  };

  const updateCreditSettings = async (settings: CreditSettings) => {
    try {
      await commitFirestoreWrite(
        setDoc(doc(db, 'settings', 'global'), { creditSettings: settings }, { merge: true }),
        'settings/global'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/global');
    }
  };

  const updatePaymentLabels = async (labels: Record<PaymentMethod, string>) => {
    try {
      await commitFirestoreWrite(
        setDoc(doc(db, 'settings', 'global'), { customPaymentLabels: labels }, { merge: true }),
        'settings/global'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/global');
    }
  };

  const updatePaymentMethodsList = async (list: CustomPaymentMethod[]) => {
    try {
      await commitFirestoreWrite(
        setDoc(doc(db, 'settings', 'global'), { paymentMethodsList: list }, { merge: true }),
        'settings/global'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/global');
    }
  };

  const toggleNotifications = async (enabled: boolean) => {
    try {
      await commitFirestoreWrite(
        setDoc(doc(db, 'settings', 'global'), { notificationsEnabled: enabled }, { merge: true }),
        'settings/global'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/global');
    }
  };

  const updateHiddenPagesForOthers = async (hiddenPagesForOthers: string[]) => {
    if (!isPrimaryAdmin) return;
    setAppData(prev => ({ ...prev, hiddenPagesForOthers }));
    try {
      await commitFirestoreWrite(
        setDoc(doc(db, 'settings', 'global'), { hiddenPagesForOthers }, { merge: true }),
        'settings/global'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/global');
    }
  };

  const backupData = () => {
    const dataStr = JSON.stringify(appData, null, 2);
    const dataUri = 'data:application/json;charset=utf-8,'+ encodeURIComponent(dataStr);
    const exportFileDefaultName = `coupon_app_backup_${new Date().toISOString().split('T')[0]}.json`;
    const linkElement = document.createElement('a');
    linkElement.setAttribute('href', dataUri);
    linkElement.setAttribute('download', exportFileDefaultName);
    linkElement.click();
    try {
      localStorage.setItem('coupon_app_last_backup_at', new Date().toISOString());
      window.dispatchEvent(new Event('coupon-backup-updated'));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  };

  const restoreData = async (data: AppData) => {
    try {
      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

      for (const tx of (data.transactions || [])) {
        ops.push(batch => batch.set(doc(db, 'transactions', tx.id), cleanUndefined(tx)));
      }
      for (const sp of (data.sponsors || [])) {
        ops.push(batch => batch.set(doc(db, 'sponsors', sp.id), cleanUndefined(sp)));
      }
      if (Array.isArray(data.incomeExpenses)) {
        for (const ie of data.incomeExpenses) {
          ops.push(batch => batch.set(doc(db, 'incomeExpenses', ie.id), cleanUndefined(ie)));
        }
      }
      if (Array.isArray(data.secretaryHandovers)) {
        for (const sh of data.secretaryHandovers) {
          ops.push(batch => batch.set(doc(db, 'secretaryHandovers', sh.id), cleanUndefined(sh)));
        }
      }
      if (Array.isArray(data.checklistItems)) {
        for (const ci of data.checklistItems) {
          ops.push(batch => batch.set(doc(db, 'checklistItems', ci.id), cleanUndefined(ci)));
        }
      }

      ops.push(batch =>
        batch.set(doc(db, 'settings', 'global'), {
          logo: data.logo || '',
          logoMobile: data.logoMobile || '',
          logoDesktop: data.logoDesktop || '',
          notificationsEnabled: !!data.notificationsEnabled,
          creditSettings: data.creditSettings || DEFAULT_CREDIT_SETTINGS,
          customPaymentLabels: data.customPaymentLabels || DEFAULT_PAYMENT_LABELS,
          paymentMethodsList: data.paymentMethodsList || [],
          hiddenPagesForOthers: Array.isArray(data.hiddenPagesForOthers) ? data.hiddenPagesForOthers : []
        }, { merge: true })
      );

      await commitBatchOps(ops);
    } catch (err) {
      console.error("Bulk restoration failed:", err);
      setFirestoreError("Failed to sync some imported backup records to Firebase cloud database.");
    }
  };

  const clearData = async () => {
    try {
      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
      const current = appDataRef.current;
      for (const tx of (current.transactions || [])) {
        ops.push(batch => batch.delete(doc(db, 'transactions', tx.id)));
      }
      for (const sp of (current.sponsors || [])) {
        ops.push(batch => batch.delete(doc(db, 'sponsors', sp.id)));
      }
      for (const ie of (current.incomeExpenses || [])) {
        ops.push(batch => batch.delete(doc(db, 'incomeExpenses', ie.id)));
      }
      for (const sh of (current.secretaryHandovers || [])) {
        ops.push(batch => batch.delete(doc(db, 'secretaryHandovers', sh.id)));
      }
      for (const ci of (current.checklistItems || [])) {
        ops.push(batch => batch.delete(doc(db, 'checklistItems', ci.id)));
      }
      await commitBatchOps(ops);
    } catch (e) {
      console.error(e);
      setFirestoreError("Failed to clear some records from Firebase cloud database.");
    }
  };

  const renderContent = () => {
    const labels = appData.customPaymentLabels || DEFAULT_PAYMENT_LABELS;
    if (!isPrimaryAdmin && effectiveHiddenPages.includes(activeTab)) {
      return (
        <div className="p-8 text-center max-w-sm mx-auto mt-20 bg-white border border-slate-150 rounded-3xl shadow-lg shadow-slate-100/50 space-y-4 animate-in fade-in-50 slide-in-from-bottom-5 duration-300">
          <div className="mx-auto w-12 h-12 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center">
            <AlertCircle size={22} className="animate-pulse" />
          </div>
          <div className="space-y-1">
            <h2 className="text-sm font-black text-slate-900 uppercase tracking-tight font-sans">ലോഗിൻ തടഞ്ഞിരിക്കുന്നു (Access Denied)</h2>
            <p className="text-slate-500 text-[10px] font-bold uppercase tracking-wider leading-relaxed">
              ഈ പേജ് കാണാൻ നിങ്ങൾക്ക് അനുവാദമില്ല.
              <span className="block mt-1 font-semibold text-xs border border-rose-100 bg-rose-50/30 py-1.5 px-3 rounded-xl normal-case text-rose-700 font-sans">
                This page has been hidden for other users by the main administrator.
              </span>
            </p>
          </div>
        </div>
      );
    }
    switch (activeTab) {
      case 'dashboard':
        return <Dashboard 
                 transactions={appData.transactions} 
                 sponsors={appData.sponsors} 
                 incomeExpenses={appData.incomeExpenses} 
                 prizeIncomeEntries={prizeIncomeEntries}
                 secretaryHandovers={appData.secretaryHandovers}
                 customPaymentLabels={labels}
                 paymentMethodsList={appData.paymentMethodsList}
                 onDeleteTransaction={deleteTransaction}
                 onToggleTreasurer={toggleTreasurer}
                 onEditTransaction={(t) => {
                   setEditingTransaction(t);
                   setTimeout(() => {
                     const element = document.getElementById('dashboard-add-sale-form-container');
                     if (element) {
                       element.scrollIntoView({ behavior: 'smooth' });
                     }
                   }, 100);
                 }}
                 onAddTransaction={addTransaction}
                 editingTransaction={editingTransaction}
                 onUpdateTransaction={(id, updates) => {
                   updateTransaction(id, updates);
                   setEditingTransaction(null);
                 }}
                 onCancelEdit={() => {
                   setEditingTransaction(null);
                 }}
                 resetTrigger={dashboardResetKey}
                 permissions={effectivePermissions}
               />;
      case 'transactions':
        return (
          <TransactionList 
            transactions={appData.transactions} 
            onDelete={deleteTransaction}
            onToggleTreasurer={toggleTreasurer}
            onAddTransaction={addTransaction}
            onEdit={(t) => {
              setEditingTransaction(t);
              setActiveTab('dashboard');
              setTimeout(() => {
                const element = document.getElementById('dashboard-add-sale-form-container');
                if (element) {
                   element.scrollIntoView({ behavior: 'smooth' });
                }
              }, 100);
            }}
            customPaymentLabels={labels}
            permissions={effectivePermissions}
          />
        );
      case 'book-wise':
        return (
          <BookWiseReport
            transactions={appData.transactions}
            customPaymentLabels={labels}
            onToggleTreasurer={toggleTreasurer}
            onEditTransaction={(t) => {
              setEditingTransaction(t);
              setActiveTab('dashboard');
              setTimeout(() => {
                const element = document.getElementById('dashboard-add-sale-form-container');
                if (element) {
                  element.scrollIntoView({ behavior: 'smooth' });
                }
              }, 100);
            }}
            permissions={effectivePermissions}
          />
        );
      case 'credit':
        return (
          <CreditManagement 
            transactions={appData.transactions} 
            onUpdateTransaction={updateTransaction}
            onRecordPayment={recordCreditPayment}
            onReturnCoupons={recordCouponReturn}
            onEdit={(t) => {
              setEditingTransaction(t);
              setActiveTab('dashboard');
              setTimeout(() => {
                const element = document.getElementById('dashboard-add-sale-form-container');
                if (element) {
                  element.scrollIntoView({ behavior: 'smooth' });
                }
              }, 100);
            }}
            onDelete={deleteTransaction}
            customPaymentLabels={labels}
            paymentMethodsList={appData.paymentMethodsList}
            permissions={effectivePermissions}
          />
        );
      case 'prize-collection':
        return <PrizeCollection setActiveTab={setActiveTab} />;
      case 'winner-list':
        return (
          <WinnerList
            transactions={appData.transactions}
            permissions={effectivePermissions}
            userEmail={user?.email || undefined}
            logoUrl={resolvedLogo || appData.logo || appData.logoDesktop || appData.logoMobile || undefined}
          />
        );
      case 'prize-settings':
        return <PrizeCollectionSettings setActiveTab={setActiveTab} />;
      case 'sponsors':
        return (
          <SponsorsList 
            sponsors={appData.sponsors} 
            onAddSponsor={addSponsor}
            onUpdateSponsor={updateSponsor}
            onDeleteSponsor={deleteSponsor}
            permissions={effectivePermissions}
          />
        );
      case 'income-expense':
        if (effectivePermissions.hideIncomeExpense) {
          return (
            <div className="p-8 text-center max-w-sm mx-auto mt-20 bg-white border border-slate-150 rounded-3xl shadow-lg shadow-slate-100/50 space-y-4 animate-in fade-in-50 slide-in-from-bottom-5 duration-300">
              <div className="mx-auto w-12 h-12 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center">
                <AlertCircle size={22} className="animate-pulse" />
              </div>
              <div className="space-y-1">
                <h2 className="text-sm font-black text-slate-900 uppercase tracking-tight font-sans">ലോഗിൻ തടഞ്ഞിരിക്കുന്നു (Access Denied)</h2>
                <p className="text-slate-500 text-[10px] font-bold uppercase tracking-wider leading-relaxed">
                  ഈ പേജ് കാണാൻ നിങ്ങൾക്ക് അനുവാദമില്ല.
                  <span className="block mt-1 font-semibold text-xs border border-rose-100 bg-rose-50/30 py-1.5 px-3 rounded-xl normal-case text-rose-700 font-sans">You do not have permission to view the Income & Expense tab. Only your main admin can allow this.</span>
                </p>
              </div>
            </div>
          );
        }
        return (
          <IncomeExpenseManagement 
            entries={appData.incomeExpenses}
            prizeIncomeEntries={prizeIncomeEntries}
            onOpenPrizeCollection={() => setActiveTab('prize-collection')}
            onAddEntry={addIncomeExpense}
            onUpdateEntry={updateIncomeExpense}
            onDeleteEntry={deleteIncomeExpense}
            permissions={effectivePermissions}
          />
        );
      case 'secretary-handover':
        if (effectivePermissions.hideSecretaryHandover) {
          return (
            <div className="p-8 text-center max-w-sm mx-auto mt-20 bg-white border border-slate-150 rounded-3xl shadow-lg shadow-slate-100/50 space-y-4 animate-in fade-in-50 slide-in-from-bottom-5 duration-300">
              <div className="mx-auto w-12 h-12 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center">
                <AlertCircle size={22} className="animate-pulse" />
              </div>
              <div className="space-y-1">
                <h2 className="text-sm font-black text-slate-900 uppercase tracking-tight font-sans">ലോഗിൻ തടഞ്ഞിരിക്കുന്നു (Access Denied)</h2>
                <p className="text-slate-500 text-[10px] font-bold uppercase tracking-wider leading-relaxed">
                  ഈ പേജ് കാണാൻ നിങ്ങൾക്ക് അനുവാദമില്ല.
                  <span className="block mt-1 font-semibold text-xs border border-rose-100 bg-rose-50/30 py-1.5 px-3 rounded-xl normal-case text-rose-700 font-sans">You do not have permission to view the Treasury Handover tab. Only your main admin can allow this.</span>
                </p>
              </div>
            </div>
          );
        }
        return (
          <TreasuryHandoverManagement 
            handovers={appData.secretaryHandovers}
            onAddHandover={addSecretaryHandover}
            onUpdateHandover={updateSecretaryHandover}
            onDeleteHandover={deleteSecretaryHandover}
            transactions={appData.transactions}
            paymentMethodsList={appData.paymentMethodsList}
            customPaymentLabels={labels}
            permissions={effectivePermissions}
          />
        );
      case 'checklist':
        return (
          <ChecklistManagement
            items={appData.checklistItems || []}
            currentUserEmail={user?.email}
            currentUserName={user?.displayName}
            onAddItem={addChecklistItem}
            onUpdateItem={updateChecklistItem}
            onDeleteItem={deleteChecklistItem}
            permissions={effectivePermissions}
          />
        );
      case 'settings':
        if (!isPrimaryAdmin) {
          return (
            <div className="p-8 text-center max-w-sm mx-auto mt-20 bg-white border border-slate-150 rounded-3xl shadow-lg shadow-slate-100/50 space-y-4 animate-in fade-in-50 slide-in-from-bottom-5 duration-300">
              <div className="mx-auto w-12 h-12 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center">
                <AlertCircle size={22} className="animate-pulse" />
              </div>
              <div className="space-y-1">
                <h2 className="text-sm font-black text-slate-900 uppercase tracking-tight font-sans">ലോഗിൻ തടഞ്ഞിരിക്കുന്നു (Access Denied)</h2>
                <p className="text-slate-500 text-[10px] font-bold uppercase tracking-wider leading-relaxed">
                  സെറ്റിംഗ്സ് കാണാൻ നിങ്ങൾക്ക് അനുവാദമില്ല.
                  <span className="block mt-1 font-semibold text-xs border border-rose-100 bg-rose-50/30 py-1.5 px-3 rounded-xl normal-case text-rose-700 font-sans">Only the primary developer main administrator can access settings and backup controls.</span>
                </p>
              </div>
            </div>
          );
        }
        return (
          <Settings 
            appData={appData}
            onUpdateLogo={updateLogo}
            onUpdateLogoMobile={updateLogoMobile}
            onUpdateLogoDesktop={updateLogoDesktop}
            onBackup={backupData}
            onRestore={restoreData}
            onClearData={clearData}
            onToggleNotifications={toggleNotifications}
            onUpdatePaymentLabels={updatePaymentLabels}
            onUpdatePaymentMethodsList={updatePaymentMethodsList}
            user={user}
            allowedUsers={allowedUsers}
            onAddAllowedUser={handleAddAllowedUser}
            onDeleteAllowedUser={handleDeleteAllowedUser}
            onToggleAllowedUserDisabled={handleToggleAllowedUserDisabled}
            onUpdateAllowedUserPermission={handleUpdateAllowedUserPermission}
            onUpdateAllowedUserHiddenPages={handleUpdateAllowedUserHiddenPages}
            onUpdateHiddenPagesForOthers={updateHiddenPagesForOthers}
            onGoogleLogin={handleGoogleLogin}
            onGoogleLogout={handleGoogleLogout}
            onSyncLocalToCloud={handleForceSyncLocalToCloud}
            activeSessions={activeSessions}
            driveAccessToken={driveAccessToken}
            driveSyncConfig={driveSyncConfig}
            onUpdateDriveSyncConfig={handleUpdateDriveSyncConfig}
            onConnectDrive={handleConnectDrive}
            isDriveAutoSyncEnabled={isDriveAutoSyncEnabled}
            onToggleDriveAutoSync={(enabled) => {
              setIsDriveAutoSyncEnabled(enabled);
              handleUpdateDriveSyncConfig({ autoSyncEnabled: enabled });
            }}
          />
        );
      default:
        return <Dashboard 
                 transactions={appData.transactions} 
                 sponsors={appData.sponsors} 
                 incomeExpenses={appData.incomeExpenses} 
                 prizeIncomeEntries={prizeIncomeEntries}
                 secretaryHandovers={appData.secretaryHandovers}
                 customPaymentLabels={labels}
                 paymentMethodsList={appData.paymentMethodsList}
                 onDeleteTransaction={deleteTransaction}
                 onToggleTreasurer={toggleTreasurer}
                 onEditTransaction={(t) => {
                   setEditingTransaction(t);
                   setTimeout(() => {
                     const element = document.getElementById('dashboard-add-sale-form-container');
                     if (element) {
                       element.scrollIntoView({ behavior: 'smooth' });
                     }
                   }, 100);
                 }}
                 onAddTransaction={addTransaction}
                 editingTransaction={editingTransaction}
                 onUpdateTransaction={(id, updates) => {
                   updateTransaction(id, updates);
                   setEditingTransaction(null);
                 }}
                 onCancelEdit={() => {
                   setEditingTransaction(null);
                 }}
                 resetTrigger={dashboardResetKey}
                 permissions={effectivePermissions}
               />;
    }
  };

  if (showSplash) {
    return (
      <SplashComponent 
        onComplete={() => setShowSplash(false)} 
        appData={appData} 
      />
    );
  }

  // Loading state gate
  if (loading) {
    return (
      <div className="min-h-screen bg-[#0A3C6E] flex flex-col items-center justify-center font-sans text-white p-8">
        <div className="text-center space-y-6">
          <Loader2 className="w-12 h-12 text-[#1783C1] animate-spin mx-auto" />
          <div className="space-y-1">
            <h2 className="text-xs font-black uppercase tracking-wider text-white">Verifying Security Credentials</h2>
            <p className="text-[10px] text-white/70 font-bold uppercase tracking-widest">Connecting to Firestore server security hub...</p>
          </div>
        </div>
      </div>
    );
  }

  // Security Login Gate block
  if (!user) {
    return (
      <LoginPage 
        onLoginSuccess={() => {
          const token = getCachedAccessToken();
          if (token) setDriveAccessToken(token);
        }}
        isLoggingIn={isLoggingIn}
        setIsLoggingIn={setIsLoggingIn}
        loginError={loginError}
        setLoginError={setLoginError}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#EFF3F7] font-sans text-[#333333]">
      <Sidebar 
        activeTab={activeTab} 
        setActiveTab={setActiveTab} 
        isOpen={isSidebarOpen} 
        setIsOpen={setIsSidebarOpen} 
        onGoHome={handleGoHomeOverview}
        user={user}
        isPrimaryAdmin={isPrimaryAdmin}
        resolvedLogo={resolvedLogo}
        counts={{
          transactions: appData.transactions.length,
          creditPending: appData.transactions.filter(t => (Number(t.creditAmount) || 0) > 0).length,
          checklistPending: (appData.checklistItems || []).filter(i => !i.completed).length,
        }}
        permissions={effectivePermissions}
        onLogout={handleGoogleLogout}
      />

      {/* Main Content */}
      <main className={cn(
        "transition-all duration-300 ease-in-out min-h-screen",
        isSidebarOpen ? "md:ml-[296px]" : "md:ml-[84px]"
      )}>
        {/* Top Header (Mobile Only) */}
        <div className="md:hidden bg-white border-b border-[#0A3C6E]/12 p-3 flex items-center justify-between sticky top-0 z-30 font-sans">
          <div className="flex items-center gap-2 min-w-0">
            <button 
              onClick={() => setIsSidebarOpen(true)}
              className="p-1.5 text-[#333333] hover:bg-[#EAF4FB] rounded-lg transition-all cursor-pointer shrink-0 active:scale-95"
              title="Open Navigation Menu"
              aria-label="Open Navigation Menu"
            >
              <Menu size={22} />
            </button>
            <button 
              onClick={handleGoHomeOverview}
              className="flex items-center gap-2 hover:opacity-90 active:scale-95 transition-all duration-150 text-left text-[#0A3C6E] bg-transparent border-0 min-w-0 cursor-pointer p-1 -m-1 rounded-xl hover:bg-[#EAF4FB]/60 active:bg-[#EAF4FB] select-none"
              title="Go to Home Overview"
            >
              {resolvedLogo ? (
                <img src={resolvedLogo} alt="Logo" className="w-6 h-6 object-contain shrink-0" referrerPolicy="no-referrer" />
              ) : (
                <div className="w-6 h-6 bg-[#0A3C6E] rounded flex items-center justify-center text-white font-bold text-[10px] shrink-0">C</div>
              )}
              <div className="flex flex-col min-w-0">
                <span className="font-bold text-[#0A3C6E] text-xs tracking-tight uppercase truncate">ST.CASIMIR CHARITABLE TRUST</span>
                <span className="text-[9px] font-semibold text-[#1783C1] tracking-wider truncate">SCC TRUST LUCKY COUPON SALE 2026</span>
              </div>
            </button>
          </div>
          
          <div className="flex items-center gap-1.5 shrink-0">
            {activeTab !== homePageId && (isPrimaryAdmin || effectivePermissions.canShareReport !== false) && (
              <button
                type="button"
                onClick={handleShareCurrentPage}
                disabled={isSharingCurrentPage}
                aria-label="Share current page"
                title="Share this page"
                className="p-1.5 text-[#0A3C6E] bg-[#EAF4FB] hover:bg-[#d8ecfa] border border-[#0A3C6E]/15 rounded-lg transition-all cursor-pointer active:scale-95 disabled:opacity-60"
              >
                {isSharingCurrentPage ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <Share2 size={15} />
                )}
              </button>
            )}
            <button 
              onClick={handleGoogleLogout}
              className="px-2.5 py-1 text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-lg transition-all flex items-center gap-1 text-[11px] font-bold border border-rose-200 cursor-pointer active:scale-95"
              title="Sign Out of App"
            >
              <LogOut size={13} />
              <span>Logout</span>
            </button>
          </div>
        </div>

        {/* Desktop Header (Logo/Title) */}
        <div className="hidden md:flex items-center justify-between px-8 py-6 bg-white/90 backdrop-blur-md border-b border-[#0A3C6E]/12 sticky top-0 z-30 font-sans">
          <button 
            onClick={handleGoHomeOverview}
            className="flex items-center gap-4 hover:opacity-90 active:scale-95 transition-all duration-150 text-left bg-transparent border-0 cursor-pointer p-2 -m-2 rounded-2xl hover:bg-[#EAF4FB]/60 active:bg-[#EAF4FB] select-none"
            title="Go to Home Overview"
          >
            {resolvedLogo ? (
              <img src={resolvedLogo} alt="Logo" className="w-10 h-10 object-contain rounded-lg shadow-sm" referrerPolicy="no-referrer" />
            ) : (
              <div className="w-10 h-10 bg-[#0A3C6E] rounded-lg flex items-center justify-center text-white font-bold text-sm shrink-0">C</div>
            )}
            <div className="flex flex-col">
              <h2 className="text-base font-black text-[#0A3C6E] tracking-tight">ST.CASIMIR CHARITABLE TRUST</h2>
              <p className="text-xs font-bold text-[#1783C1] uppercase tracking-widest mt-0.5">SCC TRUST LUCKY COUPON SALE 2026</p>
            </div>
          </button>
          <div className="flex items-center gap-6">
            <div className="text-right">
              <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Inc & Exp Balance</p>
              <p className="text-lg font-black text-slate-900">
                <AnimatedNumber
                  value={
                    [...(appData.incomeExpenses || []), ...prizeIncomeEntries]
                      .filter(e => e.type === 'INCOME')
                      .reduce((acc, e) => acc + (Number(e.amount) || 0), 0) -
                    (appData.incomeExpenses || [])
                      .filter(e => e.type === 'EXPENSE')
                      .reduce((acc, e) => acc + (Number(e.amount) || 0), 0)
                  }
                  prefix="₹"
                />
              </p>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex items-center gap-3 bg-white border border-slate-100 shadow-sm pl-4 pr-1.5 py-1 rounded-2xl">
                <div className="text-right">
                  <p className="text-[10px] font-black text-emerald-600 uppercase tracking-wider flex items-center justify-end gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                    Cloud Synced Team Active
                  </p>
                  <span className="text-[11px] font-bold text-slate-700 block">{user.displayName}</span>
                </div>
                {user.photoURL ? (
                  <img src={user.photoURL} alt="User photo" className="w-10 h-10 rounded-full border border-slate-200 overflow-hidden shrink-0 shadow-inner" referrerPolicy="no-referrer" />
                ) : (
                  <div className="w-10 h-10 rounded-full border border-slate-200 overflow-hidden shrink-0 shadow-inner bg-blue-50 flex items-center justify-center text-xs font-bold text-blue-600">
                    {user.displayName.substring(0, 2).toUpperCase()}
                  </div>
                )}
              </div>

              {activeTab !== homePageId && (isPrimaryAdmin || effectivePermissions.canShareReport !== false) && (
                <button
                  type="button"
                  onClick={handleShareCurrentPage}
                  disabled={isSharingCurrentPage}
                  aria-label="Share current page"
                  title="Share this page"
                  className="flex items-center justify-center w-10 h-10 border border-[#0A3C6E]/20 bg-[#EAF4FB]/80 hover:bg-[#EAF4FB] text-[#0A3C6E] rounded-xl transition-all shadow-sm shrink-0 cursor-pointer active:scale-95 disabled:opacity-60"
                >
                  {isSharingCurrentPage ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <Share2 size={16} />
                  )}
                </button>
              )}

              <button
                onClick={handleGoogleLogout}
                className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 border border-rose-100 bg-rose-50/50 hover:bg-rose-50 hover:border-rose-200 text-rose-600 rounded-xl text-xs font-bold transition-all shadow-sm shrink-0 cursor-pointer"
                title="Sign Out of App"
              >
                <LogOut size={14} />
                <span>Logout</span>
              </button>
            </div>
          </div>
        </div>

        {/* Page Content */}
        <div className="p-4 md:p-8 max-w-7xl mx-auto relative animate-fade-in print-root-container">
          <table className="print-page-shell block w-full">
            <thead className="hidden print:table-header-group print-page-thead">
              <tr className="print-page-tr">
                <th className="print-page-th text-left font-normal">
                  {/* Printable formal header */}
                  <div className="print-header">
                    <div className="flex items-center justify-between border-b-2 pb-2.5 mb-4 border-slate-900 font-sans">
                      <div className="flex items-center gap-3">
                        {resolvedLogo ? (
                          <img src={resolvedLogo} alt="Logo" className="w-10 h-10 object-contain rounded-lg" referrerPolicy="no-referrer" />
                        ) : (
                          <div className="w-10 h-10 bg-blue-600 rounded-lg flex items-center justify-center text-white font-bold text-sm shrink-0">C</div>
                        )}
                        <div className="flex flex-col">
                          <h1 className="text-sm font-black text-slate-900 uppercase tracking-tight">ST.CASIMIR CHARITABLE TRUST</h1>
                          <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mt-0.5">SCC TRUST LUCKY COUPON SALE 2026</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="text-[9px] font-black text-slate-400 uppercase tracking-wider block">Report Date</span>
                        <span className="text-xs font-black text-slate-800">{new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
                      </div>
                    </div>
                  </div>
                </th>
              </tr>
            </thead>
            <tbody className="block w-full print-page-tbody">
              <tr className="block w-full print-page-tr">
                <td className="block w-full p-0 border-0 print-page-td">
                  {firestoreError && (
                    <div className="mb-6 bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 rounded-3xl p-6 text-slate-800 shadow-lg shadow-amber-500/5 flex flex-col md:flex-row items-start justify-between gap-6 animate-in slide-in-from-top-4 duration-500">
                      <div className="flex gap-4 items-start">
                        <div className="p-3 bg-white border border-amber-200 rounded-2xl text-amber-600 shrink-0 shadow-sm">
                          <AlertCircle size={22} className="animate-bounce" />
                        </div>
                        <div className="space-y-1.5">
                          <h3 className="text-sm font-black text-amber-950 uppercase tracking-wider flex items-center gap-2">
                            Firebase Sync Notice <span className="text-[10px] text-amber-700 font-bold uppercase tracking-normal bg-amber-100 px-2 py-0.5 rounded-full">Offline Buffering Active</span>
                          </h3>
                          <div className="text-xs font-semibold leading-relaxed text-slate-700 space-y-2">
                            <p>
                              The app is currently reconnecting to the cloud database. We have successfully configured your Firestore Database for project <strong className="text-slate-900 font-black">coupon-sale-tracker</strong> and deployed security rules.
                            </p>
                            <p className="text-amber-800 font-bold">
                              To troubleshoot: 1) Verify that Firestore is active in the Firebase Console. 2) Click the &quot;Reload Connections&quot; button below.
                            </p>
                            <div className="mt-2 bg-white/70 border border-amber-100 rounded-xl p-3">
                              <span className="text-[9px] font-black text-slate-500 uppercase tracking-widest block mb-1">Detailed Technical Error Code:</span>
                              <code className="text-[10px] font-mono text-rose-700 break-all">{firestoreError}</code>
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 w-full md:w-auto shrink-0 md:self-center">
                        <button 
                          onClick={() => {
                            setFirestoreError(null);
                            window.location.reload();
                          }}
                          className="w-full md:w-auto px-5 py-3 bg-amber-600 hover:bg-amber-700 active:scale-95 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all shadow-md shadow-amber-600/20 cursor-pointer"
                        >
                          Reload Connections
                        </button>
                      </div>
                    </div>
                  )}

                  {showNotificationPrompt && (
                    <div className="mb-6 bg-blue-600 rounded-3xl p-6 text-white shadow-xl shadow-blue-600/20 flex flex-col md:flex-row items-center justify-between gap-6 animate-in slide-in-from-top-4 duration-500">
                      <div className="flex items-center gap-4">
                        <div className="w-12 h-12 bg-white/20 rounded-2xl flex items-center justify-center backdrop-blur-sm">
                          <BellRing className="text-white" size={24} />
                        </div>
                        <div>
                          <h3 className="text-lg font-black tracking-tight">Enable Push Notifications</h3>
                          <p className="text-blue-100 text-sm font-medium">Get real-time updates for sales and sponsor collections.</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 w-full md:w-auto">
                        <button 
                          onClick={() => setShowNotificationPrompt(false)}
                          className="flex-1 md:flex-none px-6 py-3 bg-white/10 hover:bg-white/20 rounded-xl font-bold text-sm transition-all"
                        >
                          Later
                        </button>
                        <button 
                          onClick={handleRequestPermission}
                          className="flex-1 md:flex-none px-6 py-3 bg-white text-blue-600 rounded-xl font-bold text-sm shadow-lg hover:bg-blue-50 transition-all active:scale-95"
                        >
                          Enable Now
                        </button>
                      </div>
                    </div>
                  )}
                  <div id="active-page-capture" key={activeTab} className="page-transition-enter">
                    {renderContent()}
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </main>

      {/* Real-time In-App Notification Toast */}
      {activeToast && (
        <div className="fixed bottom-4 right-4 z-50 max-w-sm w-[calc(100vw-2rem)] sm:w-80 bg-slate-900/95 backdrop-blur-md text-white p-3.5 rounded-2xl shadow-2xl border border-slate-700/80 flex items-start gap-3 animate-in slide-in-from-bottom-3 duration-300">
          <img 
            src={activeToast.icon || publicAsset('splash/mobile.jpg')}
            alt="Notification Icon" 
            className="w-10 h-10 rounded-xl object-contain bg-white/10 p-1 shrink-0 border border-white/10" 
          />
          <div className="flex-1 min-w-0 pr-1">
            <h4 className="text-xs font-black text-white leading-tight truncate">{activeToast.title}</h4>
            {activeToast.body && (
              <p className="text-[11px] text-slate-300 font-medium mt-0.5 leading-snug line-clamp-2">{activeToast.body}</p>
            )}
            <span className="text-[9px] text-blue-400 font-bold uppercase tracking-wider block mt-1">SCC Trust Notification</span>
          </div>
          <button 
            onClick={() => setActiveToast(null)} 
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            title="Dismiss notification"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Double-Back-to-Exit Hint (Mobile) */}
      {showExitHint && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[120] pointer-events-none px-4 py-2.5 rounded-full bg-slate-900/95 text-white text-xs font-bold shadow-2xl border border-white/15 whitespace-nowrap backdrop-blur-md animate-in fade-in slide-in-from-bottom-2 duration-200"
        >
          പുറത്തുകടക്കാൻ വീണ്ടും Back അമർത്തുക
        </div>
      )}
    </div>
  );
}
