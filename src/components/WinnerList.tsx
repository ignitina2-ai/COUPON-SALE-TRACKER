import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Trophy,
  Search,
  Share2,
  FileDown,
  LayoutGrid,
  Table as TableIcon,
  Check,
  Loader2,
  X,
  Ticket,
  UserCheck,
  Copy,
  CheckCircle2,
  Clock,
  ArrowUpDown,
} from 'lucide-react';
import { INITIAL_PRIZES_DATA, PrizeItem, PrizeWinnerMap } from '@/data/prizesData';
import { Transaction } from '@/types';
import { cn } from '@/lib/utils';
import { auth } from '@/lib/firebase';
import {
  clearDirtyWinnerEntry,
  findCouponBuyerMatch,
  isWinnerListAdmin,
  readLocalWinnersMap,
  saveSinglePrizeWinnerToFirestore,
  setDirtyWinnerEntry,
  subscribeToPrizeWinners,
  writeLocalWinnersMap,
} from '@/lib/winnerSync';
import { exportWinnerListPDF, shareSingleWinnerCard } from '@/lib/winnerPdfExport';
import AnimatedNumber from './AnimatedNumber';

interface WinnerListProps {
  transactions?: Transaction[];
  permissions?: {
    canAdd?: boolean;
    canEdit?: boolean;
    canDelete?: boolean;
    canShareReport?: boolean;
  };
  userEmail?: string;
  logoUrl?: string;
}

type WinnerFilter = 'ALL' | 'DECLARED' | 'PENDING';
type SortOrder = 'ASC' | 'DESC';
type ViewMode = 'table' | 'grid';

const WinnerList: React.FC<WinnerListProps> = ({
  transactions = [],
  permissions,
  userEmail,
  logoUrl,
}) => {
  const [prizes] = useState<PrizeItem[]>(INITIAL_PRIZES_DATA);
  const [winners, setWinners] = useState<PrizeWinnerMap>(() => readLocalWinnersMap());
  const [couponDrafts, setCouponDrafts] = useState<Record<string, string>>({});
  const [savingPrizeNo, setSavingPrizeNo] = useState<string | null>(null);
  const [savedPrizeNo, setSavedPrizeNo] = useState<string | null>(null);
  const [sharingPrizeNo, setSharingPrizeNo] = useState<string | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isSharingList, setIsSharingList] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterMode, setFilterMode] = useState<WinnerFilter>('ALL');
  const [sortOrder, setSortOrder] = useState<SortOrder>('ASC');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [isMobileScreen, setIsMobileScreen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  const winnersRef = useRef<PrizeWinnerMap>(winners);
  useEffect(() => {
    winnersRef.current = winners;
  }, [winners]);

  const pendingEditsRef = useRef<Record<string, { prizeNo: string; couponNumber: string }>>({});
  const debounceTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const effectiveEmail = (auth.currentUser?.email || userEmail || '').toLowerCase().trim();
  const canModify = isWinnerListAdmin(effectiveEmail);
  const canShare = permissions?.canShareReport !== false;

  const canModifyRef = useRef(canModify);
  useEffect(() => {
    canModifyRef.current = canModify;
  }, [canModify]);

  useEffect(() => {
    const handleResize = () => setIsMobileScreen(window.innerWidth < 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    const unsub = subscribeToPrizeWinners(
      (cloudMerged) => {
        setWinners(cloudMerged);
      },
      () => {
        // Keep local cache on offline/error
      }
    );
    return () => unsub();
  }, []);

  const persistWinnerCoupon = async (prizeNo: string, rawValue: string, showSavedBadge = true) => {
    if (!canModifyRef.current || !isWinnerListAdmin(auth.currentUser?.email || userEmail)) {
      return;
    }
    const trimmed = rawValue.trim();
    const existing = (winnersRef.current[prizeNo]?.couponNumber || '').trim();
    if (trimmed === existing && !pendingEditsRef.current[prizeNo]) {
      return;
    }

    const updatedAt = new Date().toISOString();
    const email = auth.currentUser?.email || userEmail || '';
    const nextEntry = {
      couponNumber: trimmed,
      updatedAt,
      updatedBy: email,
    };

    const nextMap: PrizeWinnerMap = {
      ...winnersRef.current,
      [prizeNo]: nextEntry,
    };
    winnersRef.current = nextMap;
    setWinners(nextMap);
    writeLocalWinnersMap(nextMap);
    setDirtyWinnerEntry(prizeNo, nextEntry);
    delete pendingEditsRef.current[prizeNo];

    setSavingPrizeNo(prizeNo);
    try {
      const res = await saveSinglePrizeWinnerToFirestore(prizeNo, trimmed, email);
      if (res.success) {
        if (!res.pending) {
          clearDirtyWinnerEntry(prizeNo, trimmed);
        }
        if (showSavedBadge) {
          setSavedPrizeNo(prizeNo);
          setTimeout(() => {
            setSavedPrizeNo((prev) => (prev === prizeNo ? null : prev));
          }, 1600);
        }
      } else {
        setStatusMessage({ type: 'error', text: res.error || 'Only ignitina2@gmail.com can modify Winner List.' });
      }
    } catch {
      setStatusMessage({ type: 'error', text: 'Saved locally. Cloud sync will retry automatically.' });
    } finally {
      setSavingPrizeNo((prev) => (prev === prizeNo ? null : prev));
    }
  };

  useEffect(() => {
    return () => {
      Object.keys(debounceTimersRef.current).forEach((k) => {
        clearTimeout(debounceTimersRef.current[k]);
      });
      const pending = { ...pendingEditsRef.current };
      Object.keys(pending).forEach((prizeNo) => {
        const item = pending[prizeNo];
        if (item) {
          void persistWinnerCoupon(item.prizeNo, item.couponNumber, false);
        }
      });
    };
  }, []);

  const handleCouponDraftChange = (prizeNo: string, value: string) => {
    if (!canModify) return;
    setCouponDrafts((prev) => ({ ...prev, [prizeNo]: value }));
    pendingEditsRef.current[prizeNo] = { prizeNo, couponNumber: value };

    if (debounceTimersRef.current[prizeNo]) {
      clearTimeout(debounceTimersRef.current[prizeNo]);
    }
    debounceTimersRef.current[prizeNo] = setTimeout(() => {
      delete debounceTimersRef.current[prizeNo];
      const latest = pendingEditsRef.current[prizeNo];
      if (latest) {
        void persistWinnerCoupon(latest.prizeNo, latest.couponNumber, true);
      }
    }, 700);
  };

  const commitCouponDraft = (prizeNo: string, value: string) => {
    if (!canModify) return;
    if (debounceTimersRef.current[prizeNo]) {
      clearTimeout(debounceTimersRef.current[prizeNo]);
      delete debounceTimersRef.current[prizeNo];
    }
    setCouponDrafts((prev) => {
      if (!(prizeNo in prev)) return prev;
      const next = { ...prev };
      delete next[prizeNo];
      return next;
    });
    void persistWinnerCoupon(prizeNo, value, true);
  };

  const stats = useMemo(() => {
    const total = prizes.length;
    let declared = 0;
    prizes.forEach((p) => {
      const val = (winners[p.prize_no]?.couponNumber || '').trim();
      if (val) declared++;
    });
    return {
      total,
      declared,
      pending: total - declared,
    };
  }, [prizes, winners]);

  const orderedPrizes = useMemo(() => {
    return sortOrder === 'DESC' ? [...prizes].reverse() : prizes;
  }, [prizes, sortOrder]);

  const filteredPrizes = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return orderedPrizes.filter((p) => {
      const savedCoupon = (winners[p.prize_no]?.couponNumber || '').trim();
      const draftCoupon = couponDrafts[p.prize_no];
      const activeCoupon = (draftCoupon !== undefined ? draftCoupon : savedCoupon).trim();

      if (filterMode === 'DECLARED' && !activeCoupon) return false;
      if (filterMode === 'PENDING' && activeCoupon) return false;

      if (!q) return true;
      return (
        p.prize_no.toLowerCase().includes(q) ||
        p.prize_item.toLowerCase().includes(q) ||
        (p.display_sponsor || '').toLowerCase().includes(q) ||
        activeCoupon.toLowerCase().includes(q)
      );
    });
  }, [orderedPrizes, winners, couponDrafts, filterMode, searchTerm]);

  const buyerMatchesByPrize = useMemo(() => {
    const map: Record<string, Transaction | null> = {};
    filteredPrizes.forEach((p) => {
      const raw = couponDrafts[p.prize_no] !== undefined
        ? couponDrafts[p.prize_no]
        : (winners[p.prize_no]?.couponNumber || '');
      if (raw.trim()) {
        map[p.prize_no] = findCouponBuyerMatch(raw, transactions);
      } else {
        map[p.prize_no] = null;
      }
    });
    return map;
  }, [filteredPrizes, couponDrafts, winners, transactions]);

  const getExportSubset = (): { list: PrizeItem[]; label: string } => {
    const baseLabel =
      filterMode === 'DECLARED'
        ? 'Declared Winners'
        : filterMode === 'PENDING'
          ? 'Pending Draw'
          : 'All Prizes';
    const orderSuffix = sortOrder === 'DESC' ? ' · 111 - 1' : '';
    return { list: filteredPrizes, label: `${baseLabel}${orderSuffix}` };
  };

  const handleExportPdf = async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const { list, label } = getExportSubset();
      await exportWinnerListPDF({
        prizes: list,
        winners,
        transactions,
        filterLabel: label,
        mode: 'download',
        logoUrl,
      });
      setStatusMessage({ type: 'success', text: 'Winner List PDF downloaded.' });
    } catch (err) {
      console.error(err);
      setStatusMessage({ type: 'error', text: 'Failed generating Winner List PDF.' });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleShareListPdf = async () => {
    if (!canShare || isSharingList) return;
    setIsSharingList(true);
    try {
      const { list, label } = getExportSubset();
      await exportWinnerListPDF({
        prizes: list,
        winners,
        transactions,
        filterLabel: label,
        mode: 'share',
        logoUrl,
      });
    } catch (err) {
      console.error(err);
      setStatusMessage({ type: 'error', text: 'Failed sharing Winner List.' });
    } finally {
      setIsSharingList(false);
    }
  };

  const handleCopyShareText = async () => {
    const declaredRows = orderedPrizes
      .map((p) => ({
        prize: p,
        coupon: (winners[p.prize_no]?.couponNumber || '').trim(),
      }))
      .filter((item) => item.coupon !== '');

    const rowsToShare =
      declaredRows.length > 0
        ? declaredRows
        : filteredPrizes.map((p) => ({
            prize: p,
            coupon: (winners[p.prize_no]?.couponNumber || '').trim() || 'Pending',
          }));

    const lines = [
      '🏆 *ST. CASIMIR CHARITABLE TRUST — LUCKY DRAW 2026 WINNER LIST*',
      `Declared: ${stats.declared} / ${stats.total}`,
      '',
      ...rowsToShare.map(
        ({ prize, coupon }) =>
          `• *${prize.prize_no}* (${prize.prize_item})\n  Sponsor: ${prize.display_sponsor}\n  Winner Coupon: *${coupon}*`
      ),
      '',
      '📞 വിജയികൾ കൂപ്പൺ സഹിതം ഈ നമ്പറീൽ കോണ്ടാക്ട് ചെയ്യുക 9497351377',
    ];

    const shareBody = lines.join('\n');

    if (navigator.share) {
      try {
        await navigator.share({
          title: 'St. Casimir Lucky Draw 2026 — Winner List',
          text: shareBody,
        });
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }

    try {
      await navigator.clipboard.writeText(shareBody);
      setCopiedText(true);
      setStatusMessage({ type: 'success', text: 'Winner List text copied to clipboard.' });
      setTimeout(() => setCopiedText(false), 2000);
    } catch {
      setStatusMessage({ type: 'error', text: 'Unable to copy winner list.' });
    }
  };

  const handleShareSinglePrize = async (p: PrizeItem) => {
    if (!canShare || sharingPrizeNo) return;
    const rawCoupon =
      couponDrafts[p.prize_no] !== undefined
        ? couponDrafts[p.prize_no]
        : (winners[p.prize_no]?.couponNumber || '');

    setSharingPrizeNo(p.prize_no);
    try {
      await shareSingleWinnerCard({
        prizeNo: p.prize_no,
        prizeItem: p.prize_item,
        displaySponsor: p.display_sponsor,
        couponNumber: rawCoupon,
        logoUrl,
      });
    } finally {
      setSharingPrizeNo(null);
    }
  };

  useEffect(() => {
    if (!statusMessage) return;
    const t = setTimeout(() => setStatusMessage(null), 3500);
    return () => clearTimeout(t);
  }, [statusMessage]);

  const effectiveViewMode: ViewMode = isMobileScreen && viewMode === 'table' ? viewMode : viewMode;

  return (
    <div className="space-y-4 sm:space-y-5 pb-12">
      {/* Print-Only Header */}
      <div className="hidden print:block border-b-2 border-slate-800 pb-3 mb-4">
        <h1 className="text-lg font-black text-slate-900 uppercase">
          St. Casimir Charitable Trust, Kadavoor — Lucky Draw 2026 Winner List
        </h1>
        <p className="text-xs font-semibold text-slate-600 mt-0.5">
          Printed: {new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} · Total Prizes: {stats.total} · Winners Declared: {stats.declared}
        </p>
      </div>

      {/* Screen Header */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-3 sm:p-5 shadow-xs space-y-2.5 sm:space-y-4 print:hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-amber-50 border border-amber-200/80 text-amber-700 flex items-center justify-center shrink-0">
              <Trophy size={16} className="sm:hidden" />
              <Trophy size={20} className="hidden sm:block" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-xl font-black text-[#0A3C6E] tracking-tight uppercase truncate">
                Lucky Draw 2026 — Winner List
              </h1>
              <p className="text-[11px] sm:text-xs text-slate-500 font-semibold mt-0.5 flex flex-wrap items-center gap-x-1.5 sm:gap-x-2 gap-y-0.5">
                <span>Total: <strong className="text-slate-800 tabular-nums"><AnimatedNumber value={stats.total} /></strong></span>
                <span aria-hidden="true">·</span>
                <span>Declared: <strong className="text-emerald-700 tabular-nums"><AnimatedNumber value={stats.declared} /></strong></span>
                <span aria-hidden="true">·</span>
                <span>Pending: <strong className="text-amber-700 tabular-nums"><AnimatedNumber value={stats.pending} /></strong></span>
              </p>
            </div>
          </div>

          {/* Action Toolbar: Share & PDF */}
          <div
            className={cn(
              'gap-1.5 sm:gap-2 w-full lg:w-auto',
              canShare ? 'grid grid-cols-3 sm:flex sm:items-center' : 'flex items-center justify-end'
            )}
          >
            {canShare && (
              <>
                <button
                  type="button"
                  onClick={() => void handleShareListPdf()}
                  disabled={isSharingList}
                  className="h-8 sm:h-9 inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3.5 py-1 rounded-lg sm:rounded-xl bg-[#0A3C6E] hover:bg-[#083059] text-white text-[11px] sm:text-xs font-black transition active:scale-95 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  title="Share Winner List PDF"
                >
                  {isSharingList ? <Loader2 size={13} className="animate-spin shrink-0" /> : <Share2 size={13} className="shrink-0" />}
                  <span>Share PDF</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleCopyShareText()}
                  className="h-8 sm:h-9 inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3.5 py-1 rounded-lg sm:rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] sm:text-xs font-black transition active:scale-95 cursor-pointer whitespace-nowrap"
                  title="Share or copy winner list text"
                >
                  {copiedText ? <Check size={13} className="shrink-0" /> : <Copy size={13} className="shrink-0" />}
                  <span>{copiedText ? 'Copied' : 'Share Text'}</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => void handleExportPdf()}
              disabled={isExportingPdf}
              className="h-8 sm:h-9 inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-1 rounded-lg sm:rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 text-[11px] sm:text-xs font-black transition active:scale-95 cursor-pointer disabled:opacity-60 whitespace-nowrap"
              title="Download A4 PDF"
            >
              {isExportingPdf ? <Loader2 size={13} className="animate-spin shrink-0" /> : <FileDown size={13} className="text-rose-600 shrink-0" />}
              <span>PDF</span>
            </button>
          </div>
        </div>

        {statusMessage && (
          <div
            className={cn(
              'px-3.5 py-2 rounded-xl text-xs font-bold border flex items-center justify-between gap-2',
              statusMessage.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-rose-50 text-rose-800 border-rose-200'
            )}
          >
            <span>{statusMessage.text}</span>
            <button type="button" onClick={() => setStatusMessage(null)} className="p-0.5 cursor-pointer">
              <X size={14} />
            </button>
          </div>
        )}

        {/* Search, Filter & View Switcher */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <div className="relative flex-1">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search prize no., item, sponsor, or coupon..."
              className="w-full h-8 sm:h-9 pl-8 pr-7 py-1 bg-slate-50 border border-slate-200 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#1783C1]"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2">
            {/* Segmented Filter */}
            <div className="grid grid-cols-3 sm:flex items-center gap-1 p-0.5 sm:p-1 bg-slate-100 rounded-lg sm:rounded-xl w-full sm:w-auto">
              {(
                [
                  { id: 'ALL', label: `All (${stats.total})` },
                  { id: 'DECLARED', label: `Declared (${stats.declared})` },
                  { id: 'PENDING', label: `Pending (${stats.pending})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterMode(tab.id)}
                  className={cn(
                    'h-7 sm:h-8 px-1.5 sm:px-3 py-0.5 rounded-md sm:rounded-lg text-[11px] sm:text-xs font-black transition cursor-pointer tabular-nums whitespace-nowrap text-center',
                    filterMode === tab.id
                      ? 'bg-[#0A3C6E] text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Order Dropdown & Table/Card View Switcher */}
            <div className="grid grid-cols-2 sm:flex items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
              {/* Order Dropdown (1-111 / 111-1) */}
              <div className="flex items-center gap-1 p-0.5 sm:p-1 bg-slate-100 rounded-lg sm:rounded-xl w-full sm:w-auto">
                <ArrowUpDown size={12} className="text-[#0A3C6E] ml-1.5 shrink-0" />
                <select
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value as SortOrder)}
                  aria-label="Prize order filter"
                  className="w-full sm:w-auto h-7 sm:h-8 bg-white text-[#0A3C6E] text-[11px] sm:text-xs font-black rounded-md sm:rounded-lg px-1.5 sm:px-2.5 py-0.5 border border-slate-200/80 shadow-2xs focus:outline-none focus:border-[#1783C1] cursor-pointer tabular-nums"
                >
                  <option value="ASC">1 - 111</option>
                  <option value="DESC">111 - 1</option>
                </select>
              </div>

              {/* Table / Card View Toggle */}
              <div className="grid grid-cols-2 sm:flex items-center gap-1 p-0.5 sm:p-1 bg-slate-100 rounded-lg sm:rounded-xl w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={cn(
                    'h-7 sm:h-8 px-2 sm:px-2.5 py-0.5 rounded-md sm:rounded-lg text-[11px] sm:text-xs font-black inline-flex items-center justify-center gap-1 transition cursor-pointer whitespace-nowrap',
                    effectiveViewMode === 'table'
                      ? 'bg-white text-[#0A3C6E] shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  )}
                >
                  <TableIcon size={13} />
                  <span>Table</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={cn(
                    'h-7 sm:h-8 px-2 sm:px-2.5 py-0.5 rounded-md sm:rounded-lg text-[11px] sm:text-xs font-black inline-flex items-center justify-center gap-1 transition cursor-pointer whitespace-nowrap',
                    effectiveViewMode === 'grid'
                      ? 'bg-white text-[#0A3C6E] shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  )}
                >
                  <LayoutGrid size={13} />
                  <span>Cards</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Print-Only Complete Table */}
      <div className="hidden print:block">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-slate-100 border border-slate-400">
              <th className="py-2 px-2.5 text-left border border-slate-400 font-black">#</th>
              <th className="py-2 px-2.5 text-left border border-slate-400 font-black">Prize Number</th>
              <th className="py-2 px-2.5 text-left border border-slate-400 font-black">Prize Item</th>
              <th className="py-2 px-2.5 text-left border border-slate-400 font-black">Sponsor Name</th>
              <th className="py-2 px-2.5 text-center border border-slate-400 font-black">Winner Coupon No.</th>
            </tr>
          </thead>
          <tbody>
            {filteredPrizes.map((p, idx) => {
              const coupon = (winners[p.prize_no]?.couponNumber || '').trim();
              const buyer = buyerMatchesByPrize[p.prize_no];
              return (
                <tr key={`print-${p.prize_no}`} className="border border-slate-300">
                  <td className="py-1.5 px-2.5 border border-slate-300 tabular-nums">{idx + 1}</td>
                  <td className="py-1.5 px-2.5 border border-slate-300 font-bold whitespace-nowrap">{p.prize_no}</td>
                  <td className="py-1.5 px-2.5 border border-slate-300 font-semibold">{p.prize_item}</td>
                  <td className="py-1.5 px-2.5 border border-slate-300 font-malayalam">{p.display_sponsor || '-'}</td>
                  <td className="py-1.5 px-2.5 border border-slate-300 text-center font-black tabular-nums">
                    {coupon || 'Pending'}
                    {buyer ? (
                      <div className="text-[10px] font-normal text-slate-600">
                        {buyer.name}{buyer.area ? ` · ${buyer.area}` : ''}
                      </div>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Screen Content */}
      <div className="print:hidden">
        {filteredPrizes.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
            <Trophy size={28} className="mx-auto text-slate-300" />
            <h3 className="text-sm font-black text-slate-800">No prizes match this filter</h3>
            <p className="text-xs text-slate-500">
              Try clearing the search box or switching to All prizes.
            </p>
          </div>
        ) : effectiveViewMode === 'table' ? (
          <div className="bg-white rounded-2xl border border-slate-200/90 overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="bg-[#0A3C6E] text-white text-[11px] font-black uppercase tracking-wider">
                    <th className="py-3 px-3.5 whitespace-nowrap">Prize Number</th>
                    <th className="py-3 px-3.5 min-w-[240px]">Sponsor Name</th>
                    <th className="py-3 px-3.5 min-w-[210px]">Winner Coupon No.</th>
                    {canShare && <th className="py-3 px-3 text-center whitespace-nowrap">Share</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPrizes.map((p) => {
                    const savedVal = winners[p.prize_no]?.couponNumber || '';
                    const inputVal = couponDrafts[p.prize_no] !== undefined ? couponDrafts[p.prize_no] : savedVal;
                    const hasWinner = inputVal.trim() !== '';
                    const isSaving = savingPrizeNo === p.prize_no;
                    const isSaved = savedPrizeNo === p.prize_no;
                    const buyer = buyerMatchesByPrize[p.prize_no];

                    return (
                      <tr
                        key={p.prize_no}
                        className={cn(
                          'transition-colors',
                          hasWinner ? 'bg-emerald-50/35 hover:bg-emerald-50/60' : 'hover:bg-slate-50/80'
                        )}
                      >
                        <td className="py-3 px-3.5 align-top whitespace-nowrap">
                          <div className="font-black text-[#0A3C6E] tabular-nums">{p.prize_no}</div>
                          <div className="text-[11px] font-bold text-slate-600 mt-0.5 max-w-[180px] whitespace-normal">
                            {p.prize_item}
                          </div>
                        </td>

                        <td className="py-3 px-3.5 align-top">
                          <p className="font-malayalam text-xs sm:text-[13px] font-bold text-slate-800 leading-snug">
                            {p.display_sponsor || '-'}
                          </p>
                        </td>

                        <td className="py-3 px-3.5 align-top">
                          <div className="flex items-center gap-1.5">
                            <div className="relative flex-1 min-w-[130px] max-w-[200px]">
                              <Ticket
                                size={13}
                                className={cn(
                                  'absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none',
                                  hasWinner ? 'text-emerald-700' : 'text-slate-400'
                                )}
                              />
                              <input
                                type="text"
                                inputMode="text"
                                disabled={!canModify}
                                placeholder="Enter coupon no."
                                value={inputVal}
                                onChange={(e) => handleCouponDraftChange(p.prize_no, e.target.value)}
                                onBlur={(e) => commitCouponDraft(p.prize_no, e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    commitCouponDraft(p.prize_no, (e.target as HTMLInputElement).value);
                                    (e.target as HTMLInputElement).blur();
                                  }
                                }}
                                aria-label={`Winner coupon number for ${p.prize_no}`}
                                className={cn(
                                  'w-full min-h-[38px] sm:min-h-[34px] pl-8 pr-7 py-1 text-xs font-black rounded-xl border-[1.5px] tabular-nums focus:outline-none focus:ring-2 transition',
                                  hasWinner
                                    ? 'bg-white border-emerald-400 text-emerald-950 focus:border-emerald-600 focus:ring-emerald-500/20'
                                    : 'bg-white border-slate-300 text-slate-900 focus:border-[#1783C1] focus:ring-[#1783C1]/20',
                                  !canModify && 'bg-slate-100 text-slate-500 cursor-not-allowed'
                                )}
                              />
                              {canModify && inputVal && (
                                <button
                                  type="button"
                                  onClick={() => commitCouponDraft(p.prize_no, '')}
                                  title="Clear winner coupon number"
                                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-rose-600 cursor-pointer"
                                >
                                  <X size={13} />
                                </button>
                              )}
                            </div>

                            {isSaving ? (
                              <Loader2 size={14} className="text-[#1783C1] animate-spin shrink-0" />
                            ) : isSaved ? (
                              <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                            ) : null}
                          </div>

                          {buyer && (
                            <p className="mt-1 text-[11px] font-bold text-emerald-800 flex items-center gap-1">
                              <UserCheck size={12} className="shrink-0 text-emerald-600" />
                              <span>
                                Coupon Seller: {buyer.name}
                                {buyer.area ? ` · ${buyer.area}` : ''}
                                {buyer.phone ? ` · ${buyer.phone}` : ''}
                              </span>
                            </p>
                          )}
                        </td>

                        {canShare && (
                          <td className="py-3 px-3 text-center align-top">
                            <button
                              type="button"
                              onClick={() => void handleShareSinglePrize(p)}
                              disabled={sharingPrizeNo === p.prize_no}
                              title={`Share ${p.prize_no} winner card`}
                              aria-label={`Share ${p.prize_no} winner`}
                              className="min-h-[38px] min-w-[38px] sm:min-h-[34px] sm:min-w-[34px] inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white hover:bg-[#EAF4FB] text-[#0A3C6E] transition cursor-pointer active:scale-95 disabled:opacity-60"
                            >
                              {sharingPrizeNo === p.prize_no ? (
                                <Loader2 size={14} className="animate-spin" />
                              ) : (
                                <Share2 size={14} />
                              )}
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          /* CARD VIEW */
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
            {filteredPrizes.map((p) => {
              const savedVal = winners[p.prize_no]?.couponNumber || '';
              const inputVal = couponDrafts[p.prize_no] !== undefined ? couponDrafts[p.prize_no] : savedVal;
              const hasWinner = inputVal.trim() !== '';
              const isSaving = savingPrizeNo === p.prize_no;
              const isSaved = savedPrizeNo === p.prize_no;
              const buyer = buyerMatchesByPrize[p.prize_no];

              return (
                <div
                  key={p.prize_no}
                  className={cn(
                    'bg-white rounded-xl sm:rounded-2xl border-[1.5px] overflow-hidden shadow-xs flex flex-col justify-between transition',
                    hasWinner ? 'border-emerald-300' : 'border-slate-200'
                  )}
                >
                  <div
                    className={cn(
                      'px-3 py-2 sm:px-3.5 sm:py-2.5 flex items-center justify-between gap-2 text-white',
                      hasWinner ? 'bg-emerald-600' : 'bg-[#0A3C6E]'
                    )}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-black tracking-tight tabular-nums">{p.prize_no}</div>
                      <div className="text-[11px] font-bold text-white/90 truncate">{p.prize_item}</div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[10px] font-black uppercase tracking-wider text-white/90 inline-flex items-center gap-1">
                        {hasWinner ? <CheckCircle2 size={11} /> : <Clock size={11} />}
                        {hasWinner ? 'Declared' : 'Pending'}
                      </span>
                      {canShare && (
                        <button
                          type="button"
                          onClick={() => void handleShareSinglePrize(p)}
                          disabled={sharingPrizeNo === p.prize_no}
                          aria-label={`Share ${p.prize_no} winner`}
                          className="h-7 w-7 sm:h-8 sm:w-8 flex items-center justify-center rounded-lg sm:rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 transition cursor-pointer disabled:opacity-60"
                        >
                          {sharingPrizeNo === p.prize_no ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <Share2 size={13} />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="relative overflow-hidden p-3 sm:p-3.5 space-y-2 sm:space-y-3 flex-1 flex flex-col justify-between">
                    {hasWinner && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-hidden z-0"
                      >
                        <span className="-rotate-[18deg] text-3xl sm:text-4xl font-black uppercase tracking-[0.2em] text-emerald-600/[0.12] border-2 border-emerald-600/[0.12] px-3 py-0.5 rounded-lg whitespace-nowrap">
                          WINNER
                        </span>
                      </div>
                    )}

                    <div className="relative z-10">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                        Sponsor Name
                      </span>
                      <p className="font-malayalam text-xs sm:text-[13px] font-bold text-slate-900 leading-snug mt-0.5 sm:mt-1">
                        {p.display_sponsor || '-'}
                      </p>
                    </div>

                    <div className="relative z-10 pt-2 sm:pt-2.5 border-t border-slate-100 space-y-1 sm:space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor={`winner-input-${p.prize_no}`}
                          className="text-[10px] font-black uppercase tracking-wider text-slate-500"
                        >
                          Winner Coupon Number
                        </label>
                        {isSaving ? (
                          <span className="text-[10px] font-bold text-[#1783C1] inline-flex items-center gap-1">
                            <Loader2 size={11} className="animate-spin" /> Saving
                          </span>
                        ) : isSaved ? (
                          <span className="text-[10px] font-bold text-emerald-700 inline-flex items-center gap-1">
                            <Check size={11} /> Saved
                          </span>
                        ) : null}
                      </div>

                      <div className="relative">
                        <Ticket
                          size={13}
                          className={cn(
                            'absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none',
                            hasWinner ? 'text-emerald-700' : 'text-slate-400'
                          )}
                        />
                        <input
                          id={`winner-input-${p.prize_no}`}
                          type="text"
                          inputMode="text"
                          disabled={!canModify}
                          placeholder="Enter winner coupon number"
                          value={inputVal}
                          onChange={(e) => handleCouponDraftChange(p.prize_no, e.target.value)}
                          onBlur={(e) => commitCouponDraft(p.prize_no, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              commitCouponDraft(p.prize_no, (e.target as HTMLInputElement).value);
                              (e.target as HTMLInputElement).blur();
                            }
                          }}
                          className={cn(
                            'w-full h-9 sm:h-10 pl-8 pr-8 py-1 text-xs sm:text-sm font-black rounded-lg sm:rounded-xl border-[1.5px] tabular-nums focus:outline-none focus:ring-2 transition',
                            hasWinner
                              ? 'bg-emerald-50/40 border-emerald-400 text-emerald-950 focus:border-emerald-600 focus:ring-emerald-500/20'
                              : 'bg-slate-50 border-slate-300 text-slate-900 focus:bg-white focus:border-[#1783C1] focus:ring-[#1783C1]/20',
                            !canModify && 'opacity-70 cursor-not-allowed'
                          )}
                        />
                        {canModify && inputVal && (
                          <button
                            type="button"
                            onClick={() => commitCouponDraft(p.prize_no, '')}
                            title="Clear coupon number"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <X size={14} />
                          </button>
                        )}
                      </div>

                      {buyer && (
                        <p className="text-[11px] font-bold text-emerald-800 flex items-center gap-1 pt-0.5">
                          <UserCheck size={12} className="shrink-0 text-emerald-600" />
                          <span>
                            Coupon Seller: {buyer.name}
                            {buyer.area ? ` · ${buyer.area}` : ''}
                            {buyer.phone ? ` · ${buyer.phone}` : ''}
                          </span>
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default WinnerList;
