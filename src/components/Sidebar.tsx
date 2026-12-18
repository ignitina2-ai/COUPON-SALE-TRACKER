import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutDashboard,
  History,
  Users,
  Settings as SettingsIcon,
  CreditCard,
  Gift,
  SlidersHorizontal,
  Banknote,
  LogOut,
  Download,
  CheckCircle2,
  BookOpen,
  ListChecks,
  Search,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Printer,
  Trophy,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { version } from '../../package.json';

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  isOpen: boolean;
  setIsOpen: (isOpen: boolean) => void;
  onGoHome?: () => void;
  user?: any;
  onLogout?: () => void;
  isPrimaryAdmin?: boolean;
  resolvedLogo?: string;
  counts?: {
    transactions?: number;
    creditPending?: number;
    checklistPending?: number;
  };
  permissions?: {
    canAdd: boolean;
    canEdit: boolean;
    canDelete: boolean;
    hideIncomeExpense?: boolean;
    hideSecretaryHandover?: boolean;
    hiddenPages?: string[];
  };
}

interface NavItemConfig {
  id: string;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  group: 'primary' | 'management';
  badge?: number;
  dotColor?: string;
}

const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  setActiveTab,
  isOpen,
  setIsOpen,
  onGoHome,
  user,
  onLogout,
  isPrimaryAdmin = false,
  resolvedLogo,
  counts,
  permissions,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [isInstalled, setIsInstalled] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const allMenuItems: NavItemConfig[] = useMemo(
    () =>
      [
        {
          id: 'dashboard',
          label: 'Dashboard',
          icon: LayoutDashboard,
          group: 'primary' as const,
        },
        {
          id: 'transactions',
          label: 'Transaction History',
          icon: History,
          group: 'primary' as const,
          badge: counts?.transactions && counts.transactions > 0 ? counts.transactions : undefined,
        },
        {
          id: 'book-wise',
          label: 'Book Wise',
          icon: BookOpen,
          group: 'primary' as const,
        },
        {
          id: 'credit',
          label: 'Credit Management',
          icon: CreditCard,
          group: 'primary' as const,
          badge: counts?.creditPending && counts.creditPending > 0 ? counts.creditPending : undefined,
        },
        {
          id: 'secretary-handover',
          label: 'Treasury Handover',
          icon: Users,
          group: 'primary' as const,
        },
        {
          id: 'prize-collection',
          label: 'Prize Collection',
          icon: Gift,
          group: 'management' as const,
          dotColor: 'bg-emerald-400',
        },
        {
          id: 'prize-settings',
          label: 'Prize Settings',
          icon: SlidersHorizontal,
          group: 'management' as const,
          dotColor: 'bg-amber-400',
        },
        {
          id: 'winner-list',
          label: 'Winner List',
          icon: Trophy,
          group: 'management' as const,
          dotColor: 'bg-amber-400',
        },
        {
          id: 'income-expense',
          label: 'Income & Expense',
          icon: Banknote,
          group: 'management' as const,
          dotColor: 'bg-sky-400',
        },
        {
          id: 'checklist',
          label: 'Checklist',
          icon: ListChecks,
          group: 'management' as const,
          badge: counts?.checklistPending && counts.checklistPending > 0 ? counts.checklistPending : undefined,
          dotColor: 'bg-rose-400',
        },
        {
          id: 'settings',
          label: 'Settings & Backup',
          icon: SettingsIcon,
          group: 'management' as const,
          dotColor: 'bg-violet-400',
        },
      ].filter((item) => {
        if (!isPrimaryAdmin) {
          if (permissions?.hiddenPages?.includes(item.id)) return false;
          if (item.id === 'income-expense' && permissions?.hideIncomeExpense) return false;
          if (item.id === 'secretary-handover' && permissions?.hideSecretaryHandover) return false;
        }
        if (item.id === 'settings' && !isPrimaryAdmin) return false;
        return true;
      }),
    [counts, permissions, isPrimaryAdmin]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allMenuItems;
    return allMenuItems.filter((item) => item.label.toLowerCase().includes(q));
  }, [allMenuItems, searchQuery]);

  const primaryItems = filteredItems.filter((i) => i.group === 'primary');
  const managementItems = filteredItems.filter((i) => i.group === 'management');

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone;
    setIsInstalled(!!isStandalone);

    const handleAppInstalled = () => {
      setIsInstalled(true);
      (window as any).deferredInstallPrompt = null;
    };

    window.addEventListener('appinstalled', handleAppInstalled);
    return () => window.removeEventListener('appinstalled', handleAppInstalled);
  }, []);

  // Keyboard shortcut Cmd/Ctrl + K to focus sidebar search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (!isOpen) {
          setIsOpen(true);
        }
        setTimeout(() => searchInputRef.current?.focus(), 80);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, setIsOpen]);

  const handleInstallClick = async () => {
    const promptEvent = (window as any).deferredInstallPrompt;
    if (promptEvent) {
      promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice && choice.outcome === 'accepted') {
        setIsInstalled(true);
        (window as any).deferredInstallPrompt = null;
      }
    } else {
      const isStandalone =
        window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone;
      if (isStandalone) {
        setIsInstalled(true);
      }
    }
  };

  const handleSelectTab = (tabId: string) => {
    setActiveTab(tabId);
    if (typeof window !== 'undefined') {
      if (window.innerWidth < 768) {
        setIsOpen(false);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleQuickAddSale = () => {
    setActiveTab('dashboard');
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setIsOpen(false);
    }
    setTimeout(() => {
      const el = document.getElementById('dashboard-add-sale-form-container');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' });
      }
    }, 100);
  };

  const userInitials = useMemo(() => {
    const name = (user?.displayName || user?.email || 'AD').trim();
    const parts = name.split(/\s+/);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }, [user]);

  const renderExpandedNavButton = (item: NavItemConfig, showDot = false) => {
    const isActive = activeTab === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => handleSelectTab(item.id)}
        aria-label={item.label}
        className={cn(
          'group relative w-full flex items-center justify-between gap-2 px-3 py-2 text-left transition-all duration-150 cursor-pointer select-none',
          isActive
            ? 'bg-white text-[#0A3C6E] font-bold rounded-l-xl rounded-r-none -mr-2.5 pr-5 shadow-md'
            : 'text-white/75 hover:text-white hover:bg-white/[0.1] rounded-xl'
        )}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {showDot && item.dotColor ? (
            <span
              className={cn(
                'w-2.5 h-2.5 rounded-sm shrink-0 transition-transform group-hover:scale-110',
                item.dotColor
              )}
            />
          ) : (
            <item.icon
              size={17}
              className={cn(
                'shrink-0 transition-transform duration-150 group-hover:scale-105',
                isActive ? 'text-[#1783C1]' : 'text-white/60 group-hover:text-white'
              )}
            />
          )}
          <span className="text-[13px] truncate">{item.label}</span>
        </div>

        {typeof item.badge === 'number' && (
          <span
            className={cn(
              'text-[11px] font-bold tabular-nums px-1.5 py-0.5 rounded-md shrink-0',
              isActive
                ? 'bg-[#EAF4FB] text-[#0A3C6E]'
                : 'bg-white/15 text-white/85'
            )}
          >
            {item.badge}
          </span>
        )}
      </button>
    );
  };

  const renderCollapsedNavButton = (item: NavItemConfig, showDot = false) => {
    const isActive = activeTab === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => handleSelectTab(item.id)}
        aria-label={item.label}
        className={cn(
          'group relative w-10 h-10 mx-auto flex items-center justify-center rounded-xl transition-all duration-150 cursor-pointer active:scale-95',
          isActive
            ? 'bg-white text-[#0A3C6E] shadow-lg'
            : 'text-white/75 hover:text-white hover:bg-white/10'
        )}
      >
        {showDot && item.dotColor ? (
          <span className="relative flex items-center justify-center">
            <item.icon
              size={17}
              className={cn(isActive ? 'text-[#1783C1]' : 'text-white/75 group-hover:text-white')}
            />
            <span
              className={cn(
                'w-1.5 h-1.5 rounded-full absolute -top-1 -right-1.5',
                item.dotColor
              )}
            />
          </span>
        ) : (
          <item.icon
            size={18}
            className={cn(isActive ? 'text-[#1783C1]' : 'text-white/75 group-hover:text-white')}
          />
        )}

        <span
          role="tooltip"
          className="pointer-events-none hidden md:inline-flex items-center gap-1.5 absolute left-full top-1/2 -translate-y-1/2 ml-3.5 px-3 py-1.5 rounded-xl bg-[#333333] text-white text-xs font-bold whitespace-nowrap shadow-xl border border-white/15 opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 group-focus-visible:opacity-100 group-focus-visible:translate-x-0 transition-all duration-150 z-50"
        >
          <span>{item.label}</span>
          {typeof item.badge === 'number' && (
            <span className="text-[10px] text-[#6FB6E4] tabular-nums">{item.badge}</span>
          )}
        </span>
      </button>
    );
  };

  return (
    <>
      {/* Mobile Backdrop */}
      <div
        className={cn(
          'fixed inset-0 bg-[#0A3C6E]/60 backdrop-blur-xs z-40 md:hidden transition-opacity duration-300 ease-out print:hidden',
          isOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        )}
        onClick={() => setIsOpen(false)}
        aria-hidden={!isOpen}
      />

      {/* Floating Two-Tone Capsule Sidebar */}
      <aside
        className={cn(
          'fixed top-2.5 bottom-2.5 left-2.5 md:top-3 md:bottom-3 md:left-3 z-50 transform-gpu will-change-transform print:hidden',
          'rounded-[28px] border border-white/15 shadow-[0_24px_60px_-15px_rgba(10,60,110,0.55)]',
          'transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]',
          isOpen
            ? 'translate-x-0 w-[280px] max-w-[calc(100vw-20px)] overflow-hidden'
            : '-translate-x-[120%] md:translate-x-0 md:w-[62px] overflow-visible'
        )}
      >
        {isOpen ? (
          /* ================= EXPANDED TWO-PANEL SHELL ================= */
          <div className="flex h-full w-full">
            {/* Left Deep Navy Panel */}
            <div className="flex-1 min-w-0 bg-gradient-to-b from-[#0A3C6E] via-[#08315c] to-[#062445] text-white flex flex-col">
              {/* Brand Header */}
              <div className="px-3.5 pt-4 pb-3 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    if (onGoHome) {
                      onGoHome();
                    } else {
                      handleSelectTab('dashboard');
                    }
                  }}
                  className="flex items-center gap-2.5 min-w-0 text-left group cursor-pointer active:scale-95 transition-transform"
                  aria-label="Go to Home Overview"
                >
                  <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#1783C1] to-[#0A3C6E] ring-2 ring-white/25 shadow-lg shadow-[#1783C1]/30 flex items-center justify-center shrink-0 overflow-hidden">
                    {resolvedLogo ? (
                      <img
                        src={resolvedLogo}
                        alt="Logo"
                        className="w-6 h-6 object-contain"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <span className="font-black text-sm text-white">C</span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-sm tracking-tight text-white truncate">
                      COUPON SALE
                    </div>
                    <div className="text-[10px] font-medium text-white/70 truncate">
                      SCC Trust Workspace
                    </div>
                  </div>
                </button>
              </div>

              {/* Search Input */}
              <div className="px-3 pb-2.5">
                <div className="flex items-center gap-2 px-2.5 py-2 rounded-xl bg-white/[0.08] border border-white/15 focus-within:bg-white/[0.14] focus-within:border-[#1783C1] transition-colors">
                  <Search size={14} className="text-white/65 shrink-0" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search..."
                    aria-label="Search side menu"
                    className="w-full bg-transparent text-xs font-medium text-white placeholder:text-white/60 outline-none"
                  />
                  {searchQuery ? (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="text-white/65 hover:text-white cursor-pointer"
                      aria-label="Clear search"
                    >
                      <X size={13} />
                    </button>
                  ) : (
                    <span className="hidden sm:inline-block text-[10px] font-semibold text-white/75 bg-white/15 px-1.5 py-0.5 rounded shrink-0">
                      ⌘K
                    </span>
                  )}
                </div>
              </div>

              {/* Scrollable Navigation Groups */}
              <nav className="flex-1 overflow-y-auto overflow-x-hidden px-2.5 py-1 space-y-1">
                {primaryItems.map((item) => renderExpandedNavButton(item, false))}

                {managementItems.length > 0 && (
                  <div className="pt-2.5 mt-2 border-t border-white/15 space-y-1">
                    <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-widest text-white/60">
                      Operations
                    </div>
                    {managementItems.map((item) => renderExpandedNavButton(item, true))}
                  </div>
                )}

                {filteredItems.length === 0 && (
                  <div className="px-3 py-6 text-center text-xs text-white/65">
                    No matching sections
                  </div>
                )}
              </nav>

              {/* Bottom APK Card & User Profile */}
              <div className="p-2.5 space-y-2 border-t border-white/15">
                <div className="bg-white/[0.08] border border-white/15 rounded-2xl p-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className={cn(
                        'w-7 h-7 rounded-xl flex items-center justify-center shrink-0',
                        isInstalled
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-[#1783C1]/25 text-sky-200'
                      )}
                    >
                      {isInstalled ? <CheckCircle2 size={15} /> : <Download size={15} />}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold text-white truncate">
                        {isInstalled ? 'App Active' : 'Install App'}
                      </div>
                      <div className="text-[9px] text-white/65 truncate">v{version}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleInstallClick}
                    className={cn(
                      'px-2.5 py-1 rounded-lg text-[10px] font-bold shrink-0 transition active:scale-95 cursor-pointer',
                      isInstalled
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-white text-[#0A3C6E] hover:bg-[#EAF4FB]'
                    )}
                  >
                    {isInstalled ? 'Ready' : 'APK'}
                  </button>
                </div>

                <div className="flex items-center gap-2.5 px-1.5 py-1">
                  {user?.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'User'}
                      className="w-8 h-8 rounded-full object-cover ring-2 ring-white/15 shrink-0"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-gradient-to-br from-amber-300 to-orange-400 text-slate-900 font-black text-xs flex items-center justify-center shrink-0">
                      {userInitials}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-white truncate">
                      {user?.displayName || 'Admin User'}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {user?.email || 'SCC Trust'}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Slim White Utility Rail */}
            <div className="w-[46px] bg-white text-[#333333] flex flex-col items-center justify-between py-3.5 border-l border-[#0A3C6E]/12 shrink-0">
              {/* Top: Collapse / Close Toggle */}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="w-8 h-8 rounded-full bg-[#EFF3F7] hover:bg-[#D1E8F7] text-[#0A3C6E] flex items-center justify-center transition active:scale-90 cursor-pointer"
                title="Collapse sidebar"
                aria-label="Collapse sidebar"
              >
                <PanelLeftClose size={16} />
              </button>

              {/* Middle Quick Actions */}
              <div className="flex flex-col items-center gap-2">
                {(isPrimaryAdmin || (!permissions?.hiddenPages?.includes('dashboard') && !permissions?.hiddenPages?.includes('add-sale'))) && (
                  <button
                    type="button"
                    onClick={handleQuickAddSale}
                    className="w-8 h-8 rounded-full bg-[#EAF4FB] hover:bg-[#D1E8F7] text-[#1783C1] flex items-center justify-center transition active:scale-90 cursor-pointer"
                    title="New Coupon Sale"
                    aria-label="New Coupon Sale"
                  >
                    <Plus size={16} />
                  </button>
                )}
                {(isPrimaryAdmin || !permissions?.hiddenPages?.includes('book-wise')) && (
                  <button
                    type="button"
                    onClick={() => handleSelectTab('book-wise')}
                    className={cn(
                      'w-8 h-8 rounded-full flex items-center justify-center transition active:scale-90 cursor-pointer',
                      activeTab === 'book-wise'
                        ? 'bg-[#0A3C6E] text-white'
                        : 'hover:bg-[#EFF3F7] text-[#333333]/75'
                    )}
                    title="Book Wise"
                    aria-label="Book Wise"
                  >
                    <BookOpen size={15} />
                  </button>
                )}
                {(isPrimaryAdmin || !permissions?.hiddenPages?.includes('checklist')) && (
                  <button
                    type="button"
                    onClick={() => handleSelectTab('checklist')}
                    className={cn(
                      'w-8 h-8 rounded-full flex items-center justify-center transition active:scale-90 cursor-pointer',
                      activeTab === 'checklist'
                        ? 'bg-[#0A3C6E] text-white'
                        : 'hover:bg-[#EFF3F7] text-[#333333]/75'
                    )}
                    title="Checklist"
                    aria-label="Checklist"
                  >
                    <ListChecks size={15} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="w-8 h-8 rounded-full hover:bg-[#EFF3F7] text-[#333333]/75 flex items-center justify-center transition active:scale-90 cursor-pointer"
                  title="Print Current Page"
                  aria-label="Print Current Page"
                >
                  <Printer size={15} />
                </button>
              </div>

              {/* Bottom: Sign Out */}
              {onLogout ? (
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    onLogout();
                  }}
                  className="w-8 h-8 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-600 flex items-center justify-center transition active:scale-90 cursor-pointer"
                  title="Sign Out"
                  aria-label="Sign Out"
                >
                  <LogOut size={15} />
                </button>
              ) : (
                <div className="w-8 h-8" />
              )}
            </div>
          </div>
        ) : (
          /* ================= COLLAPSED COMPACT NAVY RAIL ================= */
          <div className="h-full w-full bg-gradient-to-b from-[#0A3C6E] via-[#08315c] to-[#062445] text-white rounded-[28px] flex flex-col items-center py-3 px-1.5">
            {/* Top Brand + Expand Trigger */}
            <div className="flex flex-col items-center gap-2 pb-2 border-b border-white/15 w-full">
              <button
                type="button"
                onClick={() => setIsOpen(true)}
                className="group relative w-10 h-10 rounded-full bg-gradient-to-br from-[#1783C1] to-[#0A3C6E] ring-2 ring-white/25 shadow-lg shadow-[#1783C1]/30 flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
                aria-label="Expand sidebar"
              >
                {resolvedLogo ? (
                  <img
                    src={resolvedLogo}
                    alt="Logo"
                    className="w-6 h-6 object-contain"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <PanelLeftOpen size={17} className="text-white" />
                )}
                <span
                  role="tooltip"
                  className="pointer-events-none hidden md:inline-flex items-center absolute left-full top-1/2 -translate-y-1/2 ml-3.5 px-3 py-1.5 rounded-xl bg-[#333333] text-white text-xs font-bold whitespace-nowrap shadow-xl border border-white/15 opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-150 z-50"
                >
                  Expand
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsOpen(true);
                  setTimeout(() => searchInputRef.current?.focus(), 100);
                }}
                className="group relative w-9 h-9 rounded-xl bg-white/[0.1] hover:bg-white/[0.18] text-white/80 hover:text-white flex items-center justify-center transition cursor-pointer"
                aria-label="Search menu"
              >
                <Search size={16} />
                <span
                  role="tooltip"
                  className="pointer-events-none hidden md:inline-flex items-center absolute left-full top-1/2 -translate-y-1/2 ml-3.5 px-3 py-1.5 rounded-xl bg-[#333333] text-white text-xs font-bold whitespace-nowrap shadow-xl border border-white/15 opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-150 z-50"
                >
                  Search (⌘K)
                </span>
              </button>
            </div>

            {/* Primary & Management Icons */}
            <nav className="flex-1 w-full py-2 space-y-1.5 overflow-y-auto md:overflow-visible">
              {allMenuItems
                .filter((i) => i.group === 'primary')
                .map((item) => renderCollapsedNavButton(item, false))}

              <div className="w-7 h-px bg-white/15 mx-auto my-2" />

              {allMenuItems
                .filter((i) => i.group === 'management')
                .map((item) => renderCollapsedNavButton(item, true))}
            </nav>

            {/* Bottom Avatar & Sign Out */}
            <div className="pt-2 border-t border-white/15 w-full flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={() => setIsOpen(true)}
                className="group relative w-9 h-9 rounded-full overflow-hidden ring-2 ring-white/20 cursor-pointer active:scale-95 transition-transform"
                aria-label="Account & Expand"
              >
                {user?.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'User'}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-full h-full bg-[#1783C1] text-white font-black text-xs flex items-center justify-center">
                    {userInitials}
                  </div>
                )}
                <span
                  role="tooltip"
                  className="pointer-events-none hidden md:inline-flex items-center absolute left-full top-1/2 -translate-y-1/2 ml-3.5 px-3 py-1.5 rounded-xl bg-[#333333] text-white text-xs font-bold whitespace-nowrap shadow-xl border border-white/15 opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-150 z-50"
                >
                  {user?.displayName || 'Account'}
                </span>
              </button>

              {onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  className="group relative w-9 h-9 rounded-xl text-rose-400 hover:bg-rose-500/15 hover:text-rose-300 flex items-center justify-center transition cursor-pointer"
                  aria-label="Sign Out"
                >
                  <LogOut size={16} />
                  <span
                    role="tooltip"
                    className="pointer-events-none hidden md:inline-flex items-center absolute left-full top-1/2 -translate-y-1/2 ml-3.5 px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold whitespace-nowrap shadow-xl opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-150 z-50"
                  >
                    Sign Out
                  </span>
                </button>
              )}
            </div>
          </div>
        )}
      </aside>
    </>
  );
};

export default Sidebar;
