import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Trophy,
  Search,
  Share2,
  FileDown,
  Check,
  Loader2,
  X,
  Ticket,
  UserCheck,
  Copy,
  CheckCircle2,
  Clock,
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  Phone,
  User,
  PackageCheck,
  CheckSquare,
  Square,
  Images,
  Send,
  Download,
} from 'lucide-react';
import { INITIAL_PRIZES_DATA, PrizeItem, PrizeWinnerEntry, PrizeWinnerMap } from '@/data/prizesData';
import { Transaction } from '@/types';
import { cn } from '@/lib/utils';
import { auth } from '@/lib/firebase';
import {
  clearDirtyWinnerEntry,
  findCouponBuyerMatch,
  isWinnerListAdmin,
  readLocalWinnersMap,
  savePrizeWinnerEntryToFirestore,
  setDirtyWinnerEntry,
  subscribeToPrizeWinners,
  writeLocalWinnersMap,
} from '@/lib/winnerSync';
import {
  exportWinnerListPDF,
  shareSingleWinnerCard,
  shareMultipleWinnerCards,
  exportMultipleWinnerCardsPdf,
  triggerPreparedFilesShare,
  downloadPreparedFiles,
  WinnerCardOptions,
} from '@/lib/winnerPdfExport';
import AnimatedNumber from './AnimatedNumber';

interface WinnerListProps {
  transactions?: Transaction[];
  permissions?: {
    canAdd?: boolean;
    canEdit?: boolean;
    canDelete?: boolean;
    canShareReport?: boolean;
    canManageWinners?: boolean;
  };
  userEmail?: string;
  logoUrl?: string;
}

type WinnerFilter = 'ALL' | 'DECLARED' | 'COLLECTED' | 'PENDING';
type SortOrder = 'ASC' | 'DESC';

const WinnerList: React.FC<WinnerListProps> = ({
  transactions = [],
  permissions,
  userEmail,
  logoUrl,
}) => {
  const [prizes] = useState<PrizeItem[]>(INITIAL_PRIZES_DATA);
  const [winners, setWinners] = useState<PrizeWinnerMap>(() => readLocalWinnersMap());
  const [couponDrafts, setCouponDrafts] = useState<Record<string, string>>({});
  const [collectorDrafts, setCollectorDrafts] = useState<Record<string, { name?: string; phone?: string }>>({});
  const [expandedCollected, setExpandedCollected] = useState<Record<string, boolean>>({});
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

  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectedPrizeNos, setSelectedPrizeNos] = useState<Set<string>>(() => new Set());
  const [multiAction, setMultiAction] = useState<{ kind: 'images' | 'pdf'; done: number; total: number } | null>(null);
  const [readyToShare, setReadyToShare] = useState<{
    files: File[];
    title: string;
    text: string;
    count: number;
    kind: 'images' | 'pdf';
  } | null>(null);

  const winnersRef = useRef<PrizeWinnerMap>(winners);
  useEffect(() => {
    winnersRef.current = winners;
  }, [winners]);

  const pendingEditsRef = useRef<Record<string, Partial<PrizeWinnerEntry>>>({});
  const debounceTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const effectiveEmail = (auth.currentUser?.email || userEmail || '').toLowerCase().trim();
  const canModify = isWinnerListAdmin(effectiveEmail) || permissions?.canManageWinners === true;
  const canShare = permissions?.canShareReport !== false;

  const canModifyRef = useRef(canModify);
  useEffect(() => {
    canModifyRef.current = canModify;
  }, [canModify]);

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

  const persistWinnerEntry = async (
    prizeNo: string,
    patch: Partial<PrizeWinnerEntry>,
    showSavedBadge = true
  ) => {
    if (!canModifyRef.current) {
      return;
    }

    const current = winnersRef.current[prizeNo] || { couponNumber: '' };
    const nextCoupon =
      patch.couponNumber !== undefined ? patch.couponNumber.trim() : (current.couponNumber || '').trim();
    const nextCollected =
      patch.collected !== undefined ? Boolean(patch.collected) : Boolean(current.collected);
    const nextCollectorName =
      patch.collectorName !== undefined ? patch.collectorName.trim() : (current.collectorName || '').trim();
    const nextCollectorPhone =
      patch.collectorPhone !== undefined ? patch.collectorPhone.trim() : (current.collectorPhone || '').trim();
    const nextCollectedAt = nextCollected
      ? patch.collectedAt || current.collectedAt || new Date().toISOString()
      : '';

    const hasPending = Boolean(pendingEditsRef.current[prizeNo]);
    const noChange =
      nextCoupon === (current.couponNumber || '').trim() &&
      nextCollected === Boolean(current.collected) &&
      nextCollectorName === (current.collectorName || '').trim() &&
      nextCollectorPhone === (current.collectorPhone || '').trim();

    if (noChange && !hasPending) {
      return;
    }

    const updatedAt = new Date().toISOString();
    const email = auth.currentUser?.email || userEmail || '';
    const nextEntry: PrizeWinnerEntry = {
      couponNumber: nextCoupon,
      updatedAt,
      updatedBy: email,
      collected: nextCollected,
      collectorName: nextCollectorName,
      collectorPhone: nextCollectorPhone,
      collectedAt: nextCollectedAt,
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
      const res = await savePrizeWinnerEntryToFirestore(prizeNo, nextEntry, email, canModifyRef.current);
      if (res.success) {
        if (!res.pending) {
          clearDirtyWinnerEntry(prizeNo, nextCoupon, updatedAt);
        }
        if (showSavedBadge) {
          setSavedPrizeNo(prizeNo);
          setTimeout(() => {
            setSavedPrizeNo((prev) => (prev === prizeNo ? null : prev));
          }, 1600);
        }
      } else {
        setStatusMessage({ type: 'error', text: res.error || 'Winner List editing requires permission from ignitina2@gmail.com in Settings.' });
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
        const patch = pending[prizeNo];
        if (patch) {
          void persistWinnerEntry(prizeNo, patch, false);
        }
      });
    };
  }, []);

  const schedulePrizePatch = (prizeNo: string, patch: Partial<PrizeWinnerEntry>) => {
    pendingEditsRef.current[prizeNo] = {
      ...(pendingEditsRef.current[prizeNo] || {}),
      ...patch,
    };

    if (debounceTimersRef.current[prizeNo]) {
      clearTimeout(debounceTimersRef.current[prizeNo]);
    }
    debounceTimersRef.current[prizeNo] = setTimeout(() => {
      delete debounceTimersRef.current[prizeNo];
      const latest = pendingEditsRef.current[prizeNo];
      if (latest) {
        void persistWinnerEntry(prizeNo, latest, true);
      }
    }, 700);
  };

  const handleCouponDraftChange = (prizeNo: string, value: string) => {
    if (!canModify) return;
    setCouponDrafts((prev) => ({ ...prev, [prizeNo]: value }));
    schedulePrizePatch(prizeNo, { couponNumber: value });
  };

  const commitCouponDraft = (prizeNo: string, value: string) => {
    if (!canModify) return;
    if (debounceTimersRef.current[prizeNo]) {
      clearTimeout(debounceTimersRef.current[prizeNo]);
      delete debounceTimersRef.current[prizeNo];
    }
    const existingPending = pendingEditsRef.current[prizeNo] || {};
    setCouponDrafts((prev) => {
      if (!(prizeNo in prev)) return prev;
      const next = { ...prev };
      delete next[prizeNo];
      return next;
    });
    void persistWinnerEntry(prizeNo, { ...existingPending, couponNumber: value }, true);
  };

  const handleCollectorDraftChange = (prizeNo: string, field: 'name' | 'phone', value: string) => {
    if (!canModify) return;
    setCollectorDrafts((prev) => ({
      ...prev,
      [prizeNo]: {
        ...(prev[prizeNo] || {}),
        [field]: value,
      },
    }));
    schedulePrizePatch(prizeNo, field === 'name' ? { collectorName: value } : { collectorPhone: value });
  };

  const commitCollectorDraft = (prizeNo: string, field: 'name' | 'phone', value: string) => {
    if (!canModify) return;
    if (debounceTimersRef.current[prizeNo]) {
      clearTimeout(debounceTimersRef.current[prizeNo]);
      delete debounceTimersRef.current[prizeNo];
    }
    const existingPending = pendingEditsRef.current[prizeNo] || {};
    setCollectorDrafts((prev) => {
      const current = prev[prizeNo];
      if (!current || !(field in current)) return prev;
      const updated = { ...current };
      delete updated[field];
      const next = { ...prev };
      if (Object.keys(updated).length === 0) {
        delete next[prizeNo];
      } else {
        next[prizeNo] = updated;
      }
      return next;
    });
    void persistWinnerEntry(
      prizeNo,
      {
        ...existingPending,
        ...(field === 'name' ? { collectorName: value } : { collectorPhone: value }),
      },
      true
    );
  };

  const handleToggleCollected = (prizeNo: string) => {
    if (!canModify) return;
    if (debounceTimersRef.current[prizeNo]) {
      clearTimeout(debounceTimersRef.current[prizeNo]);
      delete debounceTimersRef.current[prizeNo];
    }
    const currentEntry = winnersRef.current[prizeNo];
    const nextCollected = !Boolean(currentEntry?.collected);
    const existingPending = pendingEditsRef.current[prizeNo] || {};
    const draft = collectorDrafts[prizeNo];
    void persistWinnerEntry(
      prizeNo,
      {
        ...existingPending,
        collected: nextCollected,
        ...(draft?.name !== undefined ? { collectorName: draft.name } : {}),
        ...(draft?.phone !== undefined ? { collectorPhone: draft.phone } : {}),
        collectedAt: nextCollected ? new Date().toISOString() : '',
      },
      true
    );
  };

  const toggleCollectedExpand = (prizeNo: string) => {
    setExpandedCollected((prev) => ({ ...prev, [prizeNo]: !prev[prizeNo] }));
  };

  const stats = useMemo(() => {
    const total = prizes.length;
    let declared = 0;
    let collected = 0;
    prizes.forEach((p) => {
      const entry = winners[p.prize_no];
      if ((entry?.couponNumber || '').trim()) declared++;
      if (entry?.collected) collected++;
    });
    return {
      total,
      declared,
      collected,
      pending: total - declared,
    };
  }, [prizes, winners]);

  const orderedPrizes = useMemo(() => {
    return sortOrder === 'DESC' ? [...prizes].reverse() : prizes;
  }, [prizes, sortOrder]);

  const filteredPrizes = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return orderedPrizes.filter((p) => {
      const entry = winners[p.prize_no];
      const savedCoupon = (entry?.couponNumber || '').trim();
      const draftCoupon = couponDrafts[p.prize_no];
      const activeCoupon = (draftCoupon !== undefined ? draftCoupon : savedCoupon).trim();
      const isCollected = Boolean(entry?.collected);
      const collectorName = (collectorDrafts[p.prize_no]?.name ?? entry?.collectorName ?? '').trim();
      const collectorPhone = (collectorDrafts[p.prize_no]?.phone ?? entry?.collectorPhone ?? '').trim();

      if (filterMode === 'DECLARED' && !activeCoupon) return false;
      if (filterMode === 'COLLECTED' && !isCollected) return false;
      if (filterMode === 'PENDING' && activeCoupon) return false;

      if (!q) return true;
      return (
        p.prize_no.toLowerCase().includes(q) ||
        p.prize_item.toLowerCase().includes(q) ||
        (p.display_sponsor || '').toLowerCase().includes(q) ||
        activeCoupon.toLowerCase().includes(q) ||
        collectorName.toLowerCase().includes(q) ||
        collectorPhone.toLowerCase().includes(q)
      );
    });
  }, [orderedPrizes, winners, couponDrafts, collectorDrafts, filterMode, searchTerm]);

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
        : filterMode === 'COLLECTED'
          ? 'Collected Prizes'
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
      const exportWinners: PrizeWinnerMap = { ...winners };
      Object.keys(collectorDrafts).forEach((prizeNo) => {
        const draft = collectorDrafts[prizeNo];
        if (!draft) return;
        const base = exportWinners[prizeNo] || { couponNumber: '' };
        exportWinners[prizeNo] = {
          ...base,
          ...(draft.name !== undefined ? { collectorName: draft.name } : {}),
          ...(draft.phone !== undefined ? { collectorPhone: draft.phone } : {}),
        };
      });
      await exportWinnerListPDF({
        prizes: list,
        winners: exportWinners,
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

    let copied = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(shareBody);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied) {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = shareBody;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        textarea.style.left = '-9999px';
        document.body.appendChild(textarea);
        textarea.select();
        textarea.setSelectionRange(0, shareBody.length);
        copied = document.execCommand('copy');
        document.body.removeChild(textarea);
      } catch {
        copied = false;
      }
    }

    if (copied) {
      setCopiedText(true);
      setStatusMessage({ type: 'success', text: 'Winner List text copied to clipboard.' });
      setTimeout(() => setCopiedText(false), 2000);
    } else {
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
        collected: Boolean(winners[p.prize_no]?.collected),
        logoUrl,
      });
    } finally {
      setSharingPrizeNo(null);
    }
  };

  const toggleSelectMode = () => {
    setIsSelectMode((prev) => {
      if (prev) {
        setSelectedPrizeNos(new Set());
        setReadyToShare(null);
      }
      return !prev;
    });
  };

  const togglePrizeSelection = (prizeNo: string) => {
    setReadyToShare(null);
    setSelectedPrizeNos((prev) => {
      const next = new Set(prev);
      if (next.has(prizeNo)) {
        next.delete(prizeNo);
      } else {
        next.add(prizeNo);
      }
      return next;
    });
  };

  const selectAllVisible = () => {
    setReadyToShare(null);
    setSelectedPrizeNos(new Set(filteredPrizes.map((p) => p.prize_no)));
  };

  const selectDeclaredVisible = () => {
    setReadyToShare(null);
    const declared = filteredPrizes.filter((p) => {
      const raw =
        couponDrafts[p.prize_no] !== undefined
          ? couponDrafts[p.prize_no]
          : (winners[p.prize_no]?.couponNumber || '');
      return raw.trim() !== '';
    });
    setSelectedPrizeNos(new Set(declared.map((p) => p.prize_no)));
  };

  const clearSelection = () => {
    setReadyToShare(null);
    setSelectedPrizeNos(new Set());
  };

  const getSelectedCardOptions = (): WinnerCardOptions[] => {
    return orderedPrizes
      .filter((p) => selectedPrizeNos.has(p.prize_no))
      .map((p) => {
        const rawCoupon =
          couponDrafts[p.prize_no] !== undefined
            ? couponDrafts[p.prize_no]
            : (winners[p.prize_no]?.couponNumber || '');
        return {
          prizeNo: p.prize_no,
          prizeItem: p.prize_item,
          displaySponsor: p.display_sponsor,
          couponNumber: rawCoupon,
          collected: Boolean(winners[p.prize_no]?.collected),
          logoUrl,
        };
      });
  };

  const handleSendSelectedCards = async () => {
    if (!canShare || multiAction) return;
    const cards = getSelectedCardOptions();
    if (cards.length === 0) {
      setStatusMessage({ type: 'error', text: 'Select at least one winner card first.' });
      return;
    }
    setReadyToShare(null);
    setMultiAction({ kind: 'images', done: 0, total: cards.length });
    try {
      const res = await shareMultipleWinnerCards(cards, (done, total) => {
        setMultiAction({ kind: 'images', done, total });
      });
      if (res.status === 'shared') {
        setStatusMessage({ type: 'success', text: `Sent ${res.count} winner card(s).` });
      } else if (res.status === 'downloaded') {
        setStatusMessage({ type: 'success', text: `Downloaded ${res.count} winner card image(s).` });
      } else if (res.status === 'needs_gesture' && res.files && res.title && res.text) {
        setReadyToShare({
          files: res.files,
          title: res.title,
          text: res.text,
          count: res.count,
          kind: 'images',
        });
      } else if (res.status === 'error') {
        setStatusMessage({ type: 'error', text: res.error || 'Failed sending winner cards.' });
      }
    } finally {
      setMultiAction(null);
    }
  };

  const handleSendSelectedCardsPdf = async () => {
    if (!canShare || multiAction) return;
    const cards = getSelectedCardOptions();
    if (cards.length === 0) {
      setStatusMessage({ type: 'error', text: 'Select at least one winner card first.' });
      return;
    }
    setReadyToShare(null);
    setMultiAction({ kind: 'pdf', done: 0, total: cards.length });
    try {
      const res = await exportMultipleWinnerCardsPdf(cards, 'share', (done, total) => {
        setMultiAction({ kind: 'pdf', done, total });
      });
      if (res.status === 'shared') {
        setStatusMessage({ type: 'success', text: `Shared PDF with ${res.count} winner card(s).` });
      } else if (res.status === 'downloaded') {
        setStatusMessage({ type: 'success', text: `Downloaded PDF with ${res.count} winner card(s).` });
      } else if (res.status === 'needs_gesture' && res.files && res.title && res.text) {
        setReadyToShare({
          files: res.files,
          title: res.title,
          text: res.text,
          count: res.count,
          kind: 'pdf',
        });
      } else if (res.status === 'error') {
        setStatusMessage({ type: 'error', text: res.error || 'Failed generating winner cards PDF.' });
      }
    } finally {
      setMultiAction(null);
    }
  };

  const handleTriggerReadyShare = async () => {
    if (!readyToShare) return;
    const { files, title, text, count, kind } = readyToShare;
    const status = await triggerPreparedFilesShare(files, title, text);
    if (status === 'shared') {
      setReadyToShare(null);
      setStatusMessage({
        type: 'success',
        text: kind === 'pdf' ? `Shared PDF with ${count} winner card(s).` : `Sent ${count} winner card(s).`,
      });
    } else if (status === 'aborted') {
      // Keep readyToShare in case user wants to retry or download
    } else {
      await downloadPreparedFiles(files);
      setReadyToShare(null);
      setStatusMessage({
        type: 'success',
        text: kind === 'pdf' ? `Downloaded PDF with ${count} winner card(s).` : `Downloaded ${count} winner card image(s).`,
      });
    }
  };

  const handleDownloadReadyFiles = async () => {
    if (!readyToShare) return;
    const { files, count, kind } = readyToShare;
    await downloadPreparedFiles(files);
    setReadyToShare(null);
    setStatusMessage({
      type: 'success',
      text: kind === 'pdf' ? `Downloaded PDF with ${count} winner card(s).` : `Downloaded ${count} winner card image(s).`,
    });
  };

  useEffect(() => {
    if (!statusMessage) return;
    const t = setTimeout(() => setStatusMessage(null), 3500);
    return () => clearTimeout(t);
  }, [statusMessage]);

  const selectedCount = selectedPrizeNos.size;

  return (
    <div className={cn('space-y-4 sm:space-y-5', isSelectMode ? 'pb-36 sm:pb-28' : 'pb-12')}>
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
                <span>Collected: <strong className="text-teal-700 tabular-nums"><AnimatedNumber value={stats.collected} /></strong></span>
                <span aria-hidden="true">·</span>
                <span>Pending: <strong className="text-amber-700 tabular-nums"><AnimatedNumber value={stats.pending} /></strong></span>
              </p>
            </div>
          </div>

          {/* Action Toolbar: Share, Copy Text & PDF */}
          <div
            className={cn(
              'flex items-center gap-1.5 sm:gap-2 w-full lg:w-auto',
              !canShare && 'justify-end'
            )}
          >
            {canShare && (
              <>
                <button
                  type="button"
                  onClick={() => void handleShareListPdf()}
                  disabled={isSharingList}
                  className="flex-1 sm:flex-none h-8 sm:h-9 inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-1 rounded-lg sm:rounded-xl bg-[#0A3C6E] hover:bg-[#083059] text-white text-[11px] sm:text-xs font-black transition active:scale-95 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  title="Share Winner List PDF"
                >
                  {isSharingList ? <Loader2 size={13} className="animate-spin shrink-0" /> : <Share2 size={13} className="shrink-0" />}
                  <span>Share PDF</span>
                </button>

                <button
                  type="button"
                  onClick={toggleSelectMode}
                  aria-pressed={isSelectMode}
                  className={cn(
                    'flex-1 sm:flex-none h-8 sm:h-9 inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-1 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-black transition active:scale-95 cursor-pointer whitespace-nowrap border',
                    isSelectMode
                      ? 'bg-amber-500 hover:bg-amber-600 text-white border-amber-500 shadow-xs'
                      : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200/90'
                  )}
                  title="Select multiple winner cards to send"
                >
                  {isSelectMode ? <X size={13} className="shrink-0" /> : <Images size={13} className="shrink-0" />}
                  <span>
                    {isSelectMode ? 'Cancel' : 'Multi'}
                    <span className="hidden sm:inline">{isSelectMode ? '' : ' Card'}</span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleCopyShareText()}
                  aria-label={copiedText ? 'Winner list text copied' : 'Copy winner list text'}
                  title={copiedText ? 'Copied!' : 'Copy Winner List Text'}
                  className="h-8 w-8 sm:h-9 sm:w-9 shrink-0 inline-flex items-center justify-center rounded-lg sm:rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white transition active:scale-95 cursor-pointer"
                >
                  {copiedText ? <Check size={14} className="shrink-0" /> : <Copy size={14} className="shrink-0" />}
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => void handleExportPdf()}
              disabled={isExportingPdf}
              className="flex-1 sm:flex-none h-8 sm:h-9 inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-1 rounded-lg sm:rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 text-[11px] sm:text-xs font-black transition active:scale-95 cursor-pointer disabled:opacity-60 whitespace-nowrap"
              title="Download A4 PDF"
            >
              {isExportingPdf ? <Loader2 size={13} className="animate-spin shrink-0" /> : <FileDown size={13} className="text-rose-600 shrink-0" />}
              <span>PDF</span>
            </button>
          </div>
        </div>

        {/* Collection Progress Bar */}
        {stats.total > 0 && (
          <div className="space-y-1 print:hidden">
            <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-bold text-slate-500 tabular-nums">
              <span>
                Collection Progress: <strong className="text-teal-700">{stats.collected}</strong> / {stats.declared > 0 ? stats.declared : stats.total} {stats.declared > 0 ? 'declared' : 'prizes'}
                {stats.declared > 0 && stats.declared - stats.collected > 0 ? (
                  <span className="text-amber-700"> · {stats.declared - stats.collected} awaiting pickup</span>
                ) : null}
              </span>
              <span className="font-black text-slate-700">
                {Math.round(((stats.collected) / (stats.total || 1)) * 100)}%
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden flex">
              <div
                className="h-full bg-teal-600 transition-all duration-300"
                style={{ width: `${Math.min(100, (stats.collected / stats.total) * 100)}%` }}
              />
              <div
                className="h-full bg-emerald-400/80 transition-all duration-300"
                style={{ width: `${Math.min(100, (Math.max(0, stats.declared - stats.collected) / stats.total) * 100)}%` }}
              />
            </div>
          </div>
        )}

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
            <div className="grid grid-cols-2 sm:flex items-center gap-1 p-0.5 sm:p-1 bg-slate-100 rounded-lg sm:rounded-xl w-full sm:w-auto">
              {(
                [
                  { id: 'ALL', label: `All (${stats.total})` },
                  { id: 'DECLARED', label: `Declared (${stats.declared})` },
                  { id: 'COLLECTED', label: `Collected (${stats.collected})` },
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
                      ? tab.id === 'COLLECTED'
                        ? 'bg-teal-700 text-white shadow-2xs'
                        : 'bg-[#0A3C6E] text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Order Dropdown */}
            <div className="flex items-center w-full sm:w-auto">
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
              const entry = winners[p.prize_no];
              const coupon = (entry?.couponNumber || '').trim();
              const buyer = buyerMatchesByPrize[p.prize_no];
              const isCollected = Boolean(entry?.collected);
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
                    {isCollected ? (
                      <div className="text-[10px] font-bold text-teal-800 mt-0.5">
                        Collected{entry?.collectorName ? `: ${entry.collectorName}` : ''}
                        {entry?.collectorPhone ? ` (${entry.collectorPhone})` : ''}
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
        ) : (
          /* CARD VIEW */
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
            {filteredPrizes.map((p) => {
              const entry = winners[p.prize_no];
              const savedVal = entry?.couponNumber || '';
              const inputVal = couponDrafts[p.prize_no] !== undefined ? couponDrafts[p.prize_no] : savedVal;
              const hasWinner = inputVal.trim() !== '';
              const isCollected = Boolean(entry?.collected);
              const isExpanded = Boolean(expandedCollected[p.prize_no]);
              const collectorNameVal = collectorDrafts[p.prize_no]?.name ?? entry?.collectorName ?? '';
              const collectorPhoneVal = collectorDrafts[p.prize_no]?.phone ?? entry?.collectorPhone ?? '';
              const isSaving = savingPrizeNo === p.prize_no;
              const isSaved = savedPrizeNo === p.prize_no;
              const buyer = buyerMatchesByPrize[p.prize_no];
              const isSelected = selectedPrizeNos.has(p.prize_no);

              return (
                <div
                  key={p.prize_no}
                  className={cn(
                    'bg-white rounded-xl sm:rounded-2xl border-[1.5px] overflow-hidden shadow-xs flex flex-col justify-between transition',
                    isSelectMode && isSelected
                      ? 'border-amber-500 ring-2 ring-amber-400/70 shadow-md'
                      : isCollected
                        ? 'border-slate-400'
                        : hasWinner
                          ? 'border-emerald-300'
                          : 'border-slate-200'
                  )}
                >
                  <div
                    onClick={() => {
                      if (isSelectMode) togglePrizeSelection(p.prize_no);
                    }}
                    className={cn(
                      'px-3 py-2 sm:px-3.5 sm:py-2.5 flex items-center justify-between gap-2 text-white',
                      isSelectMode && 'cursor-pointer select-none',
                      isCollected
                        ? 'bg-slate-600'
                        : hasWinner
                          ? 'bg-emerald-600'
                          : 'bg-[#0A3C6E]'
                    )}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {isSelectMode && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            togglePrizeSelection(p.prize_no);
                          }}
                          aria-label={`${isSelected ? 'Deselect' : 'Select'} ${p.prize_no} winner card`}
                          aria-pressed={isSelected}
                          className={cn(
                            'h-6 w-6 rounded-md flex items-center justify-center shrink-0 border transition cursor-pointer',
                            isSelected
                              ? 'bg-amber-400 border-amber-200 text-slate-950 shadow-2xs'
                              : 'bg-white/15 border-white/50 text-white hover:bg-white/25'
                          )}
                        >
                          {isSelected ? <CheckSquare size={15} /> : <Square size={15} />}
                        </button>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-black tracking-tight tabular-nums">{p.prize_no}</div>
                        <div className="text-[11px] font-bold text-white/90 truncate">{p.prize_item}</div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[10px] font-black uppercase tracking-wider text-white/95 inline-flex items-center gap-1">
                        {isCollected ? (
                          <PackageCheck size={11} />
                        ) : hasWinner ? (
                          <CheckCircle2 size={11} />
                        ) : (
                          <Clock size={11} />
                        )}
                        {isCollected ? 'Collected' : hasWinner ? 'Declared' : 'Pending'}
                      </span>
                      {canShare && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleShareSinglePrize(p);
                          }}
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
                    {(isCollected || hasWinner) && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-hidden z-0"
                      >
                        {isCollected ? (
                          <span className="-rotate-[18deg] text-2xl sm:text-3xl font-black uppercase tracking-[0.2em] text-slate-600/[0.18] border-2 border-slate-600/[0.18] px-3 py-0.5 rounded-lg whitespace-nowrap">
                            COLLECTED
                          </span>
                        ) : (
                          <span className="-rotate-[18deg] text-3xl sm:text-4xl font-black uppercase tracking-[0.2em] text-emerald-600/[0.12] border-2 border-emerald-600/[0.12] px-3 py-0.5 rounded-lg whitespace-nowrap">
                            WINNER
                          </span>
                        )}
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

                      {/* Winner Name & Contact Number (always visible outside collapse) */}
                      {canModify ? (
                        <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                          <div className="relative">
                            <User size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                            <input
                              type="text"
                              placeholder="Winner Name"
                              aria-label={`Winner or collected person name for ${p.prize_no}`}
                              value={collectorNameVal}
                              onChange={(e) => handleCollectorDraftChange(p.prize_no, 'name', e.target.value)}
                              onBlur={(e) => commitCollectorDraft(p.prize_no, 'name', e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  commitCollectorDraft(p.prize_no, 'name', (e.target as HTMLInputElement).value);
                                  (e.target as HTMLInputElement).blur();
                                }
                              }}
                              className="w-full h-8 pl-6.5 pr-2 text-[11px] font-bold bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 placeholder:font-medium focus:outline-none focus:bg-white focus:border-teal-600 focus:ring-2 focus:ring-teal-500/15"
                            />
                          </div>

                          <div className="relative">
                            <Phone size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                            <input
                              type="tel"
                              inputMode="tel"
                              placeholder="Contact No."
                              aria-label={`Contact number for ${p.prize_no}`}
                              value={collectorPhoneVal}
                              onChange={(e) => handleCollectorDraftChange(p.prize_no, 'phone', e.target.value)}
                              onBlur={(e) => commitCollectorDraft(p.prize_no, 'phone', e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  commitCollectorDraft(p.prize_no, 'phone', (e.target as HTMLInputElement).value);
                                  (e.target as HTMLInputElement).blur();
                                }
                              }}
                              className={cn(
                                'w-full h-8 pl-6.5 text-[11px] font-bold tabular-nums bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 placeholder:font-medium focus:outline-none focus:bg-white focus:border-teal-600 focus:ring-2 focus:ring-teal-500/15',
                                collectorPhoneVal.trim() ? 'pr-7' : 'pr-2'
                              )}
                            />
                            {collectorPhoneVal.trim() && (
                              <a
                                href={`tel:${collectorPhoneVal.trim().replace(/\s+/g, '')}`}
                                onClick={(e) => e.stopPropagation()}
                                title={`Call ${collectorPhoneVal.trim()}`}
                                aria-label={`Call ${collectorPhoneVal.trim()}`}
                                className="absolute right-1 top-1/2 -translate-y-1/2 w-6 h-6 rounded-md bg-teal-50 hover:bg-teal-100 text-teal-700 flex items-center justify-center transition"
                              >
                                <Phone size={11} />
                              </a>
                            )}
                          </div>
                        </div>
                      ) : (collectorNameVal.trim() || collectorPhoneVal.trim()) ? (
                        <div
                          className={cn(
                            'flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold',
                            isCollected
                              ? 'bg-teal-50/80 border-teal-200/90 text-teal-900'
                              : 'bg-blue-50/70 border-blue-200/80 text-[#0A3C6E]'
                          )}
                        >
                          <span className="inline-flex items-center gap-1.5 min-w-0">
                            <User
                              size={12}
                              className={cn('shrink-0', isCollected ? 'text-teal-700' : 'text-[#1783C1]')}
                            />
                            <span className="truncate font-black">
                              {collectorNameVal.trim() || 'Winner'}
                            </span>
                          </span>
                          {collectorPhoneVal.trim() && (
                            <a
                              href={`tel:${collectorPhoneVal.trim().replace(/\s+/g, '')}`}
                              onClick={(e) => e.stopPropagation()}
                              className={cn(
                                'inline-flex items-center gap-1 text-[10px] font-bold tabular-nums shrink-0 hover:underline',
                                isCollected ? 'text-teal-700' : 'text-[#1783C1]'
                              )}
                            >
                              <Phone size={10} />
                              <span>{collectorPhoneVal.trim()}</span>
                            </a>
                          )}
                        </div>
                      ) : null}

                      {/* Collapsible Mark as Collected Only (Card View) */}
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() => toggleCollectedExpand(p.prize_no)}
                          className={cn(
                            'w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] font-black transition cursor-pointer',
                            isCollected
                              ? 'bg-teal-50/90 border-teal-200 text-teal-800 hover:bg-teal-100/70'
                              : 'bg-slate-50/90 border-slate-200 text-slate-600 hover:bg-slate-100'
                          )}
                        >
                          <span className="inline-flex items-center gap-1.5 min-w-0">
                            <PackageCheck size={13} className={cn('shrink-0', isCollected ? 'text-teal-700' : 'text-slate-400')} />
                            <span className="truncate">
                              {isCollected ? 'Collected' : 'Mark as Collected'}
                            </span>
                          </span>
                          {isExpanded ? <ChevronUp size={14} className="shrink-0" /> : <ChevronDown size={14} className="shrink-0" />}
                        </button>

                        {isExpanded && (
                          <div className="mt-1.5 p-2 rounded-xl border border-slate-200 bg-white/95 shadow-2xs">
                            <label
                              className={cn(
                                'flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg border text-[11px] font-black select-none transition',
                                isCollected
                                  ? 'bg-teal-50 border-teal-300 text-teal-900'
                                  : 'bg-slate-50 border-slate-200 text-slate-700',
                                canModify ? 'cursor-pointer' : 'cursor-not-allowed opacity-75'
                              )}
                            >
                              <span className="inline-flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={isCollected}
                                  disabled={!canModify}
                                  onChange={() => handleToggleCollected(p.prize_no)}
                                  className="w-4 h-4 rounded accent-teal-700 cursor-pointer disabled:cursor-not-allowed"
                                />
                                <span>{isCollected ? 'Collected' : 'Mark as Collected'}</span>
                              </span>
                              {isCollected && <Check size={13} className="text-teal-700" />}
                            </label>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Floating Multi-Card Send Bar */}
      {isSelectMode && canShare && (
        <div className="fixed bottom-3 left-2.5 right-2.5 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-auto sm:min-w-[460px] max-w-xl z-40 print:hidden animate-in slide-in-from-bottom-3 duration-200">
          <div className="bg-slate-900/95 backdrop-blur-md text-white rounded-2xl border border-white/15 shadow-2xl p-2.5 sm:p-3 space-y-2">
            {/* Top row: count + quick select pills + close */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-400 text-slate-950 text-[11px] font-black tabular-nums whitespace-nowrap">
                  <Images size={12} />
                  {selectedCount} selected
                </span>
                <button
                  type="button"
                  onClick={selectDeclaredVisible}
                  disabled={Boolean(multiAction)}
                  className="px-2 py-0.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/30 text-emerald-200 text-[10px] font-bold transition cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  Declared
                </button>
                <button
                  type="button"
                  onClick={selectAllVisible}
                  disabled={Boolean(multiAction)}
                  className="px-2 py-0.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-white text-[10px] font-bold transition cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  All ({filteredPrizes.length})
                </button>
                {selectedCount > 0 && (
                  <button
                    type="button"
                    onClick={clearSelection}
                    disabled={Boolean(multiAction)}
                    className="px-2 py-0.5 rounded-lg bg-white/5 hover:bg-white/15 text-slate-300 text-[10px] font-bold transition cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    Clear
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={toggleSelectMode}
                disabled={Boolean(multiAction)}
                aria-label="Exit multi-card selection"
                className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0 disabled:opacity-50"
              >
                <X size={15} />
              </button>
            </div>

            {/* Bottom row: Ready-to-send prompt (after async mobile gesture expiry) OR Send actions */}
            {readyToShare ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleTriggerReadyShare()}
                  className="flex-1 h-9 inline-flex items-center justify-center gap-1.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black transition active:scale-95 cursor-pointer whitespace-nowrap"
                >
                  <Send size={13} />
                  <span>
                    Tap to Send {readyToShare.count} {readyToShare.kind === 'pdf' ? 'Card PDF' : 'Cards'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadReadyFiles()}
                  className="h-9 inline-flex items-center justify-center gap-1 px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition active:scale-95 cursor-pointer whitespace-nowrap"
                >
                  <Download size={13} />
                  <span>Save</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleSendSelectedCards()}
                  disabled={selectedCount === 0 || Boolean(multiAction)}
                  className="flex-1 h-9 inline-flex items-center justify-center gap-1.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-white/10 disabled:text-slate-400 text-slate-950 text-xs font-black transition active:scale-95 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                >
                  {multiAction?.kind === 'images' ? (
                    <>
                      <Loader2 size={13} className="animate-spin shrink-0" />
                      <span>Preparing {multiAction.done}/{multiAction.total}...</span>
                    </>
                  ) : (
                    <>
                      <Send size={13} className="shrink-0" />
                      <span>Send Cards{selectedCount > 0 ? ` (${selectedCount})` : ''}</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void handleSendSelectedCardsPdf()}
                  disabled={selectedCount === 0 || Boolean(multiAction)}
                  className="h-9 inline-flex items-center justify-center gap-1.5 px-3 rounded-xl bg-[#1783C1] hover:bg-[#1e93d6] disabled:bg-white/10 disabled:text-slate-400 text-white text-xs font-black transition active:scale-95 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                  title="Combine selected winner cards into a single shareable PDF"
                >
                  {multiAction?.kind === 'pdf' ? (
                    <>
                      <Loader2 size={13} className="animate-spin shrink-0" />
                      <span>{multiAction.done}/{multiAction.total}...</span>
                    </>
                  ) : (
                    <>
                      <FileDown size={13} className="shrink-0" />
                      <span>Cards PDF{selectedCount > 0 ? ` (${selectedCount})` : ''}</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default WinnerList;
