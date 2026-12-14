import React, { useMemo, useState, useEffect } from 'react';
import {
  BookOpen,
  Search,
  Printer,
  FileDown,
  Table as TableIcon,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Edit2,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import { format } from 'date-fns';
import Papa from 'papaparse';
import {
  Transaction,
  PaymentMethod,
  DEFAULT_PAYMENT_LABELS,
  COUPONS_PER_BOOK,
} from '@/types';
import { cn, calculateCouponRangeFromBookString } from '@/lib/utils';
import {
  parseNumberSpecs,
  mergeRanges,
  formatRanges,
  NumberRange,
} from '@/lib/duplicateCheck';
import { exportBookWisePDF, BookWisePdfRow } from '@/lib/bookWisePdfExport';
import AnimatedNumber from './AnimatedNumber';

interface BookWiseReportProps {
  transactions: Transaction[];
  customPaymentLabels?: Record<PaymentMethod, string>;
  onEditTransaction?: (transaction: Transaction) => void;
  onToggleTreasurer?: (id: string) => void;
  permissions?: {
    canAdd: boolean;
    canEdit: boolean;
    canDelete: boolean;
    canShareReport?: boolean;
  };
}

interface BookRow {
  rowKey: string;
  transaction: Transaction;
  sortBookNum: number;
  bookLabel: string;
  couponLabel: string;
  couponsCount: number;
  booksCount: number;
  amount: number;
  paidAmount: number;
  creditAmount: number;
  isPartial: boolean;
  bundleLabel?: string;
  numericBookId?: number;
  isRepeat: boolean;
}

type StatusFilter = 'all' | 'paid' | 'credit' | 'treasurer-pending' | 'repeat';
type SortMode = 'book-asc' | 'book-desc' | 'date-desc' | 'date-asc';
type ViewMode = 'individual' | 'entry';

const MAX_BOOKS_EXPAND_PER_TX = 1000;

function distributeAmounts(total: number, parts: number, index: number): number {
  if (parts <= 1) return total;
  const base = Math.floor(total / parts);
  const remainder = total - base * parts;
  return index < remainder ? base + 1 : base;
}

function formatSafeDate(dateStr?: string): string {
  if (!dateStr) return '-';
  const d = new Date(dateStr);
  return isNaN(d.getTime()) ? String(dateStr) : format(d, 'dd.MM.yyyy');
}

function getDateMs(dateStr?: string): number {
  if (!dateStr) return 0;
  const t = new Date(dateStr).getTime();
  return isNaN(t) ? 0 : t;
}

const BookWiseReport: React.FC<BookWiseReportProps> = ({
  transactions,
  customPaymentLabels,
  onEditTransaction,
  onToggleTreasurer,
  permissions,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('date-desc');
  const [viewMode, setViewMode] = useState<ViewMode>('individual');
  const [isPrinting, setIsPrinting] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  useEffect(() => {
    const handleBeforePrint = () => setIsPrinting(true);
    const handleAfterPrint = () => setIsPrinting(false);
    window.addEventListener('beforeprint', handleBeforePrint);
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('beforeprint', handleBeforePrint);
      window.removeEventListener('afterprint', handleAfterPrint);
    };
  }, []);

  // 1. Expand transactions into individual sold book records (and track entry-wise records)
  const { individualRows, entryRows, repeatCount } = useMemo(() => {
    const list = Array.isArray(transactions) ? transactions : [];
    const indRows: BookRow[] = [];
    const entRows: BookRow[] = [];
    const bookClaimCounts = new Map<number, number>();
    const tokenClaimCounts = new Map<string, number>();

    // First pass: count numeric whole-book and partial-book claims to detect repeat books
    for (const tx of list) {
      if (!tx) continue;
      const rawBook = parseNumberSpecs(tx.bookNumber);
      const rawCoupon = parseNumberSpecs(tx.couponNumber);
      const isPartialOnly =
        (Number(tx.books) || 0) === 0 &&
        (rawCoupon.ranges.length > 0 || rawCoupon.tokens.length > 0);

      if (!isPartialOnly) {
        for (const r of rawBook.ranges) {
          const span = r.end - r.start + 1;
          if (span <= MAX_BOOKS_EXPAND_PER_TX) {
            for (let b = r.start; b <= r.end; b++) {
              bookClaimCounts.set(b, (bookClaimCounts.get(b) || 0) + 1);
            }
          }
        }
        for (const tok of rawBook.tokens) {
          tokenClaimCounts.set(tok, (tokenClaimCounts.get(tok) || 0) + 1);
        }
      }
    }

    // Second pass: build individual & entry-wise rows
    for (const tx of list) {
      if (!tx) continue;
      const rawBook = parseNumberSpecs(tx.bookNumber);
      const rawCoupon = parseNumberSpecs(tx.couponNumber);
      const booksNum = Number(tx.books) || 0;
      const couponsNum = Number(tx.coupons) || 0;
      const totalAmt = Number(tx.totalAmount) || 0;
      const paidAmt = Number(tx.paidAmount) || 0;
      const creditAmt = Number(tx.creditAmount) || 0;

      // Determine Entry-wise sort key & repeat state
      let entryMinBook = Number.MAX_SAFE_INTEGER;
      let entryRepeat = false;
      for (const r of rawBook.ranges) {
        if (r.start < entryMinBook) entryMinBook = r.start;
        const span = r.end - r.start + 1;
        if (span <= MAX_BOOKS_EXPAND_PER_TX) {
          for (let b = r.start; b <= r.end; b++) {
            if ((bookClaimCounts.get(b) || 0) > 1) entryRepeat = true;
          }
        }
      }
      for (const tok of rawBook.tokens) {
        if ((tokenClaimCounts.get(tok) || 0) > 1) entryRepeat = true;
      }

      if (entryMinBook === Number.MAX_SAFE_INTEGER && rawCoupon.ranges.length > 0) {
        entryMinBook = Math.ceil(rawCoupon.ranges[0].start / COUPONS_PER_BOOK);
      }

      const entryCouponLabel =
        (tx.couponNumber && tx.couponNumber.trim()) ||
        calculateCouponRangeFromBookString(tx.bookNumber, COUPONS_PER_BOOK) ||
        (couponsNum > 0 ? `${couponsNum} coupons` : '-');

      entRows.push({
        rowKey: `entry_${tx.id}`,
        transaction: tx,
        sortBookNum: entryMinBook,
        bookLabel: tx.bookNumber?.trim() || (booksNum > 0 ? `Unnumbered (${booksNum})` : 'Loose Coupons'),
        couponLabel: entryCouponLabel,
        couponsCount: couponsNum || booksNum * COUPONS_PER_BOOK,
        booksCount: booksNum,
        amount: totalAmt,
        paidAmount: paidAmt,
        creditAmount: creditAmt,
        isPartial: booksNum === 0 && couponsNum > 0,
        isRepeat: entryRepeat,
      });

      // Individual Book expansion
      const isPartialOnly =
        booksNum === 0 &&
        (rawCoupon.ranges.length > 0 || rawCoupon.tokens.length > 0);

      if (isPartialOnly) {
        // Group explicit coupons by book number Math.ceil(coupon / 25)
        const byBook = new Map<number, NumberRange[]>();
        for (const cr of rawCoupon.ranges) {
          const span = cr.end - cr.start + 1;
          if (span > 2500) continue;
          for (let c = cr.start; c <= cr.end; c++) {
            const bNo = Math.ceil(c / COUPONS_PER_BOOK);
            const arr = byBook.get(bNo) || [];
            arr.push({ start: c, end: c });
            byBook.set(bNo, arr);
          }
        }

        if (byBook.size > 0) {
          const entries = Array.from(byBook.entries()).sort((a, b) => a[0] - b[0]);
          const totalSliceCount = entries.reduce(
            (sum, [, rs]) => sum + rs.length,
            0
          );
          entries.forEach(([bNo, rs]) => {
            const merged = mergeRanges(rs);
            const cCount = merged.reduce((s, r) => s + (r.end - r.start + 1), 0);
            const ratio = totalSliceCount > 0 ? cCount / totalSliceCount : 1;
            indRows.push({
              rowKey: `${tx.id}_partial_b${bNo}`,
              transaction: tx,
              sortBookNum: bNo,
              numericBookId: bNo,
              bookLabel: `#${bNo}`,
              couponLabel: `${formatRanges(merged).join(', ')} (${cCount} cp)`,
              couponsCount: cCount,
              booksCount: 0,
              amount: Math.round(totalAmt * ratio),
              paidAmount: Math.round(paidAmt * ratio),
              creditAmount: Math.round(creditAmt * ratio),
              isPartial: true,
              bundleLabel: 'Loose coupons',
              isRepeat: false,
            });
          });
          continue;
        }
      }

      // Expand full books from rawBook.ranges
      const expandedBookNumbers: number[] = [];
      const largeUnexpandedRanges: NumberRange[] = [];

      for (const r of rawBook.ranges) {
        const span = r.end - r.start + 1;
        if (span <= MAX_BOOKS_EXPAND_PER_TX) {
          for (let b = r.start; b <= r.end; b++) {
            expandedBookNumbers.push(b);
          }
        } else {
          largeUnexpandedRanges.push(r);
        }
      }

      const totalParts =
        expandedBookNumbers.length +
        largeUnexpandedRanges.length +
        rawBook.tokens.length;

      if (totalParts > 0) {
        let partIdx = 0;
        const isBundle = totalParts > 1;
        const bundleText = isBundle
          ? `Bundle: Book ${tx.bookNumber || totalParts} (₹${totalAmt.toLocaleString('en-IN')})`
          : undefined;

        for (const bNo of expandedBookNumbers) {
          const cStart = (bNo - 1) * COUPONS_PER_BOOK + 1;
          const cEnd = bNo * COUPONS_PER_BOOK;
          const rowRepeat = (bookClaimCounts.get(bNo) || 0) > 1;
          indRows.push({
            rowKey: `${tx.id}_b${bNo}_${partIdx}`,
            transaction: tx,
            sortBookNum: bNo,
            numericBookId: bNo,
            bookLabel: `#${bNo}`,
            couponLabel: `${cStart} – ${cEnd}`,
            couponsCount: COUPONS_PER_BOOK,
            booksCount: 1,
            amount: distributeAmounts(totalAmt, totalParts, partIdx),
            paidAmount: distributeAmounts(paidAmt, totalParts, partIdx),
            creditAmount: distributeAmounts(creditAmt, totalParts, partIdx),
            isPartial: false,
            bundleLabel: bundleText,
            isRepeat: rowRepeat,
          });
          partIdx++;
        }

        for (const lr of largeUnexpandedRanges) {
          const span = lr.end - lr.start + 1;
          const cStart = (lr.start - 1) * COUPONS_PER_BOOK + 1;
          const cEnd = lr.end * COUPONS_PER_BOOK;
          indRows.push({
            rowKey: `${tx.id}_r${lr.start}_${lr.end}_${partIdx}`,
            transaction: tx,
            sortBookNum: lr.start,
            bookLabel: `#${lr.start}–${lr.end}`,
            couponLabel: `${cStart} – ${cEnd}`,
            couponsCount: span * COUPONS_PER_BOOK,
            booksCount: span,
            amount: distributeAmounts(totalAmt, totalParts, partIdx),
            paidAmount: distributeAmounts(paidAmt, totalParts, partIdx),
            creditAmount: distributeAmounts(creditAmt, totalParts, partIdx),
            isPartial: false,
            isRepeat: false,
          });
          partIdx++;
        }

        for (const tok of rawBook.tokens) {
          const rowRepeat = (tokenClaimCounts.get(tok) || 0) > 1;
          indRows.push({
            rowKey: `${tx.id}_t_${tok}_${partIdx}`,
            transaction: tx,
            sortBookNum: Number.MAX_SAFE_INTEGER - 1,
            bookLabel: tok.toUpperCase(),
            couponLabel: entryCouponLabel,
            couponsCount: couponsNum || COUPONS_PER_BOOK,
            booksCount: booksNum || 1,
            amount: distributeAmounts(totalAmt, totalParts, partIdx),
            paidAmount: distributeAmounts(paidAmt, totalParts, partIdx),
            creditAmount: distributeAmounts(creditAmt, totalParts, partIdx),
            isPartial: false,
            bundleLabel: bundleText,
            isRepeat: rowRepeat,
          });
          partIdx++;
        }
      } else {
        // Fallback when transaction has books/coupons without parseable bookNumber
        indRows.push({
          rowKey: `${tx.id}_fallback`,
          transaction: tx,
          sortBookNum: Number.MAX_SAFE_INTEGER,
          bookLabel: tx.bookNumber?.trim() || (booksNum > 0 ? `Unnumbered (${booksNum})` : 'Loose Coupons'),
          couponLabel: entryCouponLabel,
          couponsCount: couponsNum || booksNum * COUPONS_PER_BOOK,
          booksCount: booksNum,
          amount: totalAmt,
          paidAmount: paidAmt,
          creditAmount: creditAmt,
          isPartial: booksNum === 0,
          isRepeat: false,
        });
      }
    }

    const rCount = indRows.filter((r) => r.isRepeat).length;
    return {
      individualRows: indRows,
      entryRows: entRows,
      repeatCount: rCount,
    };
  }, [transactions]);

  // 2. Apply search, status filter, and sorting
  const activeSourceRows = viewMode === 'individual' ? individualRows : entryRows;

  const filteredRows = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const numericTerm = /^\d+$/.test(term.replace(/^#/, ''))
      ? parseInt(term.replace(/^#/, ''), 10)
      : null;

    return activeSourceRows
      .filter((row) => {
        const tx = row.transaction;
        if (statusFilter === 'paid' && row.creditAmount > 0) return false;
        if (statusFilter === 'credit' && row.creditAmount <= 0) return false;
        if (statusFilter === 'treasurer-pending' && tx.paidToTreasurer) return false;
        if (statusFilter === 'repeat' && !row.isRepeat) return false;

        if (!term) return true;

        if (numericTerm !== null && row.numericBookId === numericTerm) return true;

        const name = (tx.name || '').toLowerCase();
        const area = (tx.area || '').toLowerCase();
        const phone = (tx.phone || '').toLowerCase();
        const bookStr = row.bookLabel.toLowerCase();
        const rawBookStr = (tx.bookNumber || '').toLowerCase();
        const couponStr = row.couponLabel.toLowerCase();
        const rawCouponStr = (tx.couponNumber || '').toLowerCase();
        const payment = (tx.paymentMethod || '').toLowerCase();

        return (
          bookStr.includes(term) ||
          rawBookStr.includes(term) ||
          couponStr.includes(term) ||
          rawCouponStr.includes(term) ||
          name.includes(term) ||
          area.includes(term) ||
          phone.includes(term) ||
          payment.includes(term)
        );
      })
      .sort((a, b) => {
        if (sortMode === 'book-asc') {
          if (a.sortBookNum !== b.sortBookNum) return a.sortBookNum - b.sortBookNum;
          return getDateMs(b.transaction.date) - getDateMs(a.transaction.date);
        }
        if (sortMode === 'book-desc') {
          if (a.sortBookNum !== b.sortBookNum) return b.sortBookNum - a.sortBookNum;
          return getDateMs(b.transaction.date) - getDateMs(a.transaction.date);
        }
        if (sortMode === 'date-asc') {
          const diff = getDateMs(a.transaction.date) - getDateMs(b.transaction.date);
          return diff !== 0 ? diff : a.sortBookNum - b.sortBookNum;
        }
        // date-desc
        const diff = getDateMs(b.transaction.date) - getDateMs(a.transaction.date);
        return diff !== 0 ? diff : a.sortBookNum - b.sortBookNum;
      });
  }, [activeSourceRows, searchTerm, statusFilter, sortMode]);

  // 3. Summary calculations
  const summary = useMemo(() => {
    const uniqueSet = new Set<string>();
    let totalCoupons = 0;
    let totalAmount = 0;
    let paidAmount = 0;
    let creditAmount = 0;
    let treasurerPaidCount = 0;

    for (const row of filteredRows) {
      if (row.numericBookId !== undefined) {
        uniqueSet.add(`n:${row.numericBookId}`);
      } else {
        uniqueSet.add(row.rowKey);
      }
      totalCoupons += row.couponsCount;
      totalAmount += row.amount;
      paidAmount += row.paidAmount;
      creditAmount += row.creditAmount;
      if (row.transaction.paidToTreasurer) treasurerPaidCount++;
    }

    return {
      totalRows: filteredRows.length,
      uniqueBooks: uniqueSet.size,
      totalCoupons,
      totalAmount,
      paidAmount,
      creditAmount,
      treasurerPaidCount,
    };
  }, [filteredRows]);

  const getPaymentLabel = (tx: Transaction): string => {
    const base =
      customPaymentLabels?.[tx.paymentMethod] ||
      DEFAULT_PAYMENT_LABELS[tx.paymentMethod] ||
      tx.paymentMethod ||
      'Cash';
    if (tx.creditAmount > 0) {
      return tx.paidAmount > 0 ? `Part Credit (${base})` : 'Credit';
    }
    return base;
  };

  const canExport = permissions?.canShareReport !== false;

  const handleSavePDF = async () => {
    if (!canExport || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const pdfRows: BookWisePdfRow[] = filteredRows.map((r) => ({
        bookLabel: r.isRepeat ? `${r.bookLabel} (Repeat)` : r.bookLabel,
        couponLabel: r.couponLabel,
        couponsCount: r.couponsCount,
        buyerName: r.transaction.name || '-',
        phone: r.transaction.phone || '-',
        area: r.transaction.area && r.transaction.area !== 'N/A' ? r.transaction.area : '-',
        saleDate: formatSafeDate(r.transaction.date),
        paymentLabel: getPaymentLabel(r.transaction),
        amountText: `Rs. ${r.amount.toLocaleString('en-IN')}`,
        treasurerPaid: !!r.transaction.paidToTreasurer,
        isPartial: r.isPartial,
        isRepeat: r.isRepeat,
      }));

      const activeFilters: string[] = [];
      if (statusFilter !== 'all') activeFilters.push(`Filter: ${statusFilter}`);
      if (searchTerm.trim()) activeFilters.push(`Search: "${searchTerm.trim()}"`);

      await exportBookWisePDF({
        viewMode,
        rows: pdfRows,
        summary,
        filterSummary: activeFilters.join(' · '),
      });
    } catch (err) {
      console.error('Book Wise PDF export failed:', err);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleSaveCSV = () => {
    if (!canExport) return;
    const csvRows = filteredRows.map((r) => ({
      BookNo: r.bookLabel,
      CouponRange: r.couponLabel,
      CouponsCount: r.couponsCount,
      BuyerName: r.transaction.name || '',
      Phone: r.transaction.phone || '',
      Area: r.transaction.area || '',
      SaleDate: formatSafeDate(r.transaction.date),
      PaymentStatus: getPaymentLabel(r.transaction),
      BookAmount: r.amount,
      PaidShare: r.paidAmount,
      CreditShare: r.creditAmount,
      TreasurerHandover: r.transaction.paidToTreasurer ? 'PAID' : 'PENDING',
      RepeatFlag: r.isRepeat ? 'REPEAT BOOK' : '',
    }));

    const csvContent = '\uFEFF' + Papa.unparse(csvRows);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `book_wise_sales_${format(new Date(), 'yyyy-MM-dd')}.csv`);
    document.body.appendChild(link);
    link.click();
    if (link.parentNode) link.parentNode.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    if (!canExport) return;
    setIsPrinting(true);
    requestAnimationFrame(() => {
      setTimeout(() => {
        window.print();
        setTimeout(() => setIsPrinting(false), 1000);
      }, 60);
    });
  };

  const totalTransactionsCount = transactions?.length || 0;

  return (
    <div className="space-y-3 md:space-y-5 animate-in fade-in duration-300">
      {/* Page Header & Save / Print Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 md:gap-3 print:hidden">
        <div>
          <div className="flex items-center gap-2">
            <BookOpen size={20} className="text-blue-600 shrink-0 md:w-[22px] md:h-[22px]" />
            <h1 className="text-lg md:text-2xl font-bold text-slate-900 tracking-tight">
              Book Wise Sales
            </h1>
          </div>
          <p className="text-xs md:text-sm text-slate-500 mt-0.5">
            Sold book numbers, coupon ranges, buyer details, and payment status
          </p>
        </div>

        <div className="grid grid-cols-3 md:flex items-center gap-2 w-full md:w-auto shrink-0">
          <button
            type="button"
            disabled={!canExport || isExportingPdf || filteredRows.length === 0}
            onClick={handleSavePDF}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 px-2.5 md:px-4 py-2 rounded-xl text-[11px] md:text-xs font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer',
              !canExport || filteredRows.length === 0
                ? 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                : 'bg-blue-600 hover:bg-blue-700 text-white shadow-sm'
            )}
            title={canExport ? 'Save Book-Wise Report as PDF' : 'Report export restricted'}
          >
            {isExportingPdf ? (
              <Loader2 size={15} className="animate-spin shrink-0" />
            ) : (
              <FileDown size={15} className="shrink-0" />
            )}
            <span>{isExportingPdf ? 'Saving PDF...' : 'Save PDF'}</span>
          </button>

          <button
            type="button"
            disabled={!canExport || filteredRows.length === 0}
            onClick={handlePrint}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 px-2.5 md:px-4 py-2 rounded-xl text-[11px] md:text-xs font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer border',
              !canExport || filteredRows.length === 0
                ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                : 'bg-white hover:bg-slate-50 text-slate-800 border-slate-200'
            )}
            title="Print Book-Wise Report"
          >
            <Printer size={15} className="text-blue-600 shrink-0" />
            <span>Print</span>
          </button>

          <button
            type="button"
            disabled={!canExport || filteredRows.length === 0}
            onClick={handleSaveCSV}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 px-2.5 md:px-4 py-2 rounded-xl text-[11px] md:text-xs font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer border',
              !canExport || filteredRows.length === 0
                ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                : 'bg-white hover:bg-slate-50 text-slate-800 border-slate-200'
            )}
            title="Save Book-Wise Details as CSV"
          >
            <TableIcon size={15} className="text-emerald-600 shrink-0" />
            <span>Save CSV</span>
          </button>
        </div>
      </div>

      {/* Print-only Formal Summary Banner */}
      <div
        className={cn(
          'items-center justify-between bg-slate-50 border border-slate-300 px-4 py-3 mb-3 print-only-flex',
          isPrinting ? 'flex' : 'hidden print:flex'
        )}
      >
        <div>
          <h2 className="text-sm font-black text-slate-900 uppercase tracking-tight">
            Book Wise Sold Books Register ({viewMode === 'individual' ? 'Book-by-Book' : 'Entry-Wise'})
          </h2>
          <p className="text-[11px] font-medium text-slate-600">
            Generated {format(new Date(), 'dd MMM yyyy, hh:mm a')}
            {searchTerm.trim() ? ` · Filter: ${searchTerm.trim()}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-5 text-right tabular-nums">
          <div>
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Sold Books</span>
            <span className="text-xs font-black text-slate-900">{summary.uniqueBooks}</span>
          </div>
          <div>
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Coupons</span>
            <span className="text-xs font-black text-slate-900">{summary.totalCoupons.toLocaleString('en-IN')}</span>
          </div>
          <div>
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Total Value</span>
            <span className="text-xs font-black text-slate-900">₹{summary.totalAmount.toLocaleString('en-IN')}</span>
          </div>
          <div>
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Credit</span>
            <span className="text-xs font-black text-rose-700">₹{summary.creditAmount.toLocaleString('en-IN')}</span>
          </div>
        </div>
      </div>

      {/* 4-Column Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 md:gap-3 print:hidden">
        <div className="bg-sky-50/70 md:bg-white border border-sky-200/70 md:border-slate-200 rounded-xl p-2.5 md:p-4">
          <div className="text-[10px] md:text-xs font-semibold text-sky-800/80 md:text-slate-500">Sold Books</div>
          <div className="mt-0.5 md:mt-1 text-base md:text-2xl font-bold text-slate-900 tabular-nums font-mono">
            <AnimatedNumber value={summary.totalRows} />
          </div>
          <div className="mt-0.5 md:mt-1 text-[10px] md:text-xs text-slate-500 tabular-nums truncate">
            <AnimatedNumber value={summary.uniqueBooks} suffix=" unique book nos" />
          </div>
        </div>

        <div className="bg-indigo-50/70 md:bg-white border border-indigo-200/70 md:border-slate-200 rounded-xl p-2.5 md:p-4">
          <div className="text-[10px] md:text-xs font-semibold text-indigo-800/80 md:text-slate-500">Coupons Covered</div>
          <div className="mt-0.5 md:mt-1 text-base md:text-2xl font-bold text-slate-900 tabular-nums font-mono">
            <AnimatedNumber value={summary.totalCoupons} />
          </div>
          <div className="mt-0.5 md:mt-1 text-[10px] md:text-xs text-slate-500 tabular-nums truncate">
            {COUPONS_PER_BOOK} coupons per full book
          </div>
        </div>

        <div className="bg-emerald-50/70 md:bg-white border border-emerald-200/70 md:border-slate-200 rounded-xl p-2.5 md:p-4">
          <div className="text-[10px] md:text-xs font-semibold text-emerald-800/80 md:text-slate-500">Total Sale Value</div>
          <div className="mt-0.5 md:mt-1 text-base md:text-2xl font-bold text-slate-900 tabular-nums font-mono">
            <AnimatedNumber value={summary.totalAmount} prefix="₹" />
          </div>
          <div className="mt-0.5 md:mt-1 text-[10px] md:text-xs text-slate-500 tabular-nums truncate">
            Paid <AnimatedNumber value={summary.paidAmount} prefix="₹" /> · Credit <AnimatedNumber value={summary.creditAmount} prefix="₹" />
          </div>
        </div>

        <div className="bg-amber-50/70 md:bg-white border border-amber-200/70 md:border-slate-200 rounded-xl p-2.5 md:p-4">
          <div className="text-[10px] md:text-xs font-semibold text-amber-800/80 md:text-slate-500">Treasurer Handover</div>
          <div className="mt-0.5 md:mt-1 text-base md:text-2xl font-bold text-slate-900 tabular-nums font-mono">
            <AnimatedNumber value={summary.treasurerPaidCount} /> / <AnimatedNumber value={summary.totalRows} />
          </div>
          <div className="mt-0.5 md:mt-1 text-[10px] md:text-xs text-slate-500 tabular-nums truncate">
            <AnimatedNumber value={summary.totalRows - summary.treasurerPaidCount} suffix=" pending handover" />
          </div>
        </div>
      </div>

      {/* Search, View Mode & Filters (Compact 2-line mobile button grids) */}
      <div className="bg-white border border-slate-200 rounded-xl p-2.5 md:p-3 space-y-2 print:hidden">
        <div className="flex flex-col lg:flex-row gap-2 lg:items-center justify-between">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search Book No, Coupon No, Name, Phone, Area..."
              className={cn(
                'w-full pl-8 py-1.5 md:py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs md:text-sm text-slate-900 placeholder:text-slate-400 focus:ring-2 focus:ring-blue-500 focus:bg-white outline-none transition-colors',
                searchTerm || statusFilter !== 'all' ? 'pr-20' : 'pr-3'
              )}
            />
            {(searchTerm || statusFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setStatusFilter('all');
                }}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-md cursor-pointer whitespace-nowrap"
              >
                <RotateCcw size={11} />
                <span>Reset</span>
              </button>
            )}
          </div>

          {/* Filter Line 1: Mode Switch + Sort */}
          <div className="grid grid-cols-2 lg:flex items-center gap-2 shrink-0">
            <div className="grid grid-cols-2 p-0.5 bg-slate-100 rounded-lg border border-slate-200/60">
              <button
                type="button"
                onClick={() => setViewMode('individual')}
                className={cn(
                  'px-2 md:px-3 py-1.5 text-[11px] md:text-xs font-semibold rounded-md transition-colors whitespace-nowrap text-center cursor-pointer',
                  viewMode === 'individual'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                )}
              >
                Book-by-Book
              </button>
              <button
                type="button"
                onClick={() => setViewMode('entry')}
                className={cn(
                  'px-2 md:px-3 py-1.5 text-[11px] md:text-xs font-semibold rounded-md transition-colors whitespace-nowrap text-center cursor-pointer',
                  viewMode === 'entry'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                )}
              >
                Entry-Wise
              </button>
            </div>

            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              aria-label="Sort books"
              className="w-full lg:w-auto px-2.5 md:px-3 py-1.5 md:py-2 bg-slate-50 border border-slate-200 rounded-lg text-[11px] md:text-xs font-semibold text-slate-700 outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer truncate"
            >
              <option value="date-desc">Newest Sale First</option>
              <option value="date-asc">Oldest Sale First</option>
              <option value="book-asc">Book No (1 → 9)</option>
              <option value="book-desc">Book No (9 → 1)</option>
            </select>
          </div>
        </div>

        {/* Filter Line 2: Equal-aligned Status Filter Button Grid */}
        <div
          className={cn(
            'grid gap-1 p-1 bg-slate-100 rounded-lg md:inline-flex md:w-auto',
            repeatCount > 0 ? 'grid-cols-5' : 'grid-cols-4'
          )}
        >
          {(
            [
              { id: 'all', mobileLabel: 'All', desktopLabel: 'All Books' },
              { id: 'paid', mobileLabel: 'Paid', desktopLabel: 'Paid' },
              { id: 'credit', mobileLabel: 'Credit', desktopLabel: 'Credit' },
              { id: 'treasurer-pending', mobileLabel: 'Tr. Due', desktopLabel: 'Treasurer Pending' },
              ...(repeatCount > 0
                ? [{ id: 'repeat', mobileLabel: `Rep (${repeatCount})`, desktopLabel: `Repeat (${repeatCount})` }]
                : []),
            ] as Array<{ id: StatusFilter; mobileLabel: string; desktopLabel: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={cn(
                'px-1.5 md:px-3 py-1.5 text-[11px] md:text-xs font-semibold rounded-md transition-colors whitespace-nowrap text-center cursor-pointer truncate',
                statusFilter === tab.id
                  ? tab.id === 'repeat'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              )}
              title={tab.desktopLabel}
            >
              <span className="md:hidden">{tab.mobileLabel}</span>
              <span className="hidden md:inline">{tab.desktopLabel}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Empty State */}
      {filteredRows.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <BookOpen size={32} className="text-slate-300 mx-auto" />
          <div className="space-y-1">
            <h3 className="text-base font-bold text-slate-900">
              {totalTransactionsCount === 0
                ? 'No sold books recorded yet'
                : 'No sold books match your search'}
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {totalTransactionsCount === 0
                ? 'Once coupon book sales are added from the Dashboard or imported, every sold book number and buyer detail will appear here.'
                : 'Try clearing the search query or switching back to All Books.'}
            </p>
          </div>
          {(searchTerm || statusFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setStatusFilter('all');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white text-xs font-bold rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Show All Sold Books
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Desktop & Print Table View */}
          <div className="hidden md:block print:block bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                    <th className="py-2.5 px-3 w-24">Book No.</th>
                    <th className="py-2.5 px-3">Coupon Range</th>
                    <th className="py-2.5 px-3">Buyer / Sponsor</th>
                    <th className="py-2.5 px-3">Area &amp; Phone</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Sale Date</th>
                    <th className="py-2.5 px-3">Payment</th>
                    <th className="py-2.5 px-3 text-right">Amount</th>
                    <th className="py-2.5 px-3 text-center">Treasurer</th>
                    {onEditTransaction && permissions?.canEdit !== false && (
                      <th className="py-2.5 px-3 text-right print:hidden">Action</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredRows.map((row) => {
                    const tx = row.transaction;
                    const isCredit = row.creditAmount > 0;
                    return (
                      <tr
                        key={row.rowKey}
                        className={cn(
                          'transition-colors hover:bg-slate-50/80',
                          row.isRepeat && 'bg-rose-50/50 hover:bg-rose-50'
                        )}
                      >
                        <td className="py-2.5 px-3 align-top font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                          <div>{row.bookLabel}</div>
                          {row.isRepeat && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-sans font-bold text-rose-700 mt-0.5">
                              <AlertTriangle size={11} />
                              Repeat
                            </span>
                          )}
                          {row.isPartial && (
                            <span className="block text-[10px] font-sans font-medium text-amber-700 mt-0.5">
                              Partial
                            </span>
                          )}
                        </td>

                        <td className="py-2.5 px-3 align-top font-mono text-xs text-slate-700 tabular-nums">
                          <div>{row.couponLabel}</div>
                          {row.bundleLabel && (
                            <div className="text-[11px] font-sans text-slate-400 mt-0.5">
                              {row.bundleLabel}
                            </div>
                          )}
                        </td>

                        <td className="py-2.5 px-3 align-top">
                          <div className="font-semibold text-slate-900">
                            {tx.name || '-'}
                          </div>
                        </td>

                        <td className="py-2.5 px-3 align-top text-xs text-slate-600">
                          <div>
                            {tx.area && tx.area !== 'N/A' ? tx.area : '-'}
                          </div>
                          {tx.phone && (
                            <div className="font-mono text-[11px] text-slate-500 tabular-nums mt-0.5">
                              {tx.phone}
                            </div>
                          )}
                        </td>

                        <td className="py-2.5 px-3 align-top font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                          {formatSafeDate(tx.date)}
                        </td>

                        <td className="py-2.5 px-3 align-top text-xs whitespace-nowrap">
                          <span
                            className={cn(
                              'font-semibold',
                              isCredit ? 'text-rose-700' : 'text-slate-700'
                            )}
                          >
                            {getPaymentLabel(tx)}
                          </span>
                          {isCredit && (
                            <div className="font-mono text-[11px] text-rose-600 tabular-nums mt-0.5">
                              Due ₹{row.creditAmount.toLocaleString('en-IN')}
                            </div>
                          )}
                        </td>

                        <td className="py-2.5 px-3 align-top text-right font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                          ₹{row.amount.toLocaleString('en-IN')}
                        </td>

                        <td className="py-2.5 px-3 align-top text-center whitespace-nowrap">
                          {onToggleTreasurer && permissions?.canEdit !== false ? (
                            <button
                              type="button"
                              onClick={() => onToggleTreasurer(tx.id)}
                              className={cn(
                                'inline-flex items-center gap-1 text-xs font-semibold cursor-pointer hover:underline',
                                tx.paidToTreasurer ? 'text-emerald-700' : 'text-amber-700'
                              )}
                              title="Toggle Treasurer Handover"
                            >
                              {tx.paidToTreasurer ? (
                                <>
                                  <CheckCircle2 size={13} className="shrink-0 print:hidden" />
                                  <span>Paid</span>
                                </>
                              ) : (
                                <>
                                  <Clock size={13} className="shrink-0 print:hidden" />
                                  <span>Pending</span>
                                </>
                              )}
                            </button>
                          ) : (
                            <span
                              className={cn(
                                'text-xs font-semibold',
                                tx.paidToTreasurer ? 'text-emerald-700' : 'text-amber-700'
                              )}
                            >
                              {tx.paidToTreasurer ? 'Paid' : 'Pending'}
                            </span>
                          )}
                        </td>

                        {onEditTransaction && permissions?.canEdit !== false && (
                          <td className="py-2.5 px-3 align-top text-right print:hidden">
                            <button
                              type="button"
                              onClick={() => onEditTransaction(tx)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
                              title="Edit Sale Entry"
                            >
                              <Edit2 size={13} />
                              <span>Edit</span>
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 border-t border-slate-200 text-xs font-bold text-slate-900">
                    <td className="py-2.5 px-3 tabular-nums" colSpan={2}>
                      Total ({summary.totalRows} {viewMode === 'individual' ? 'books' : 'entries'} ·{' '}
                      {summary.totalCoupons.toLocaleString('en-IN')} coupons)
                    </td>
                    <td className="py-2.5 px-3" colSpan={4}>
                      Paid: ₹{summary.paidAmount.toLocaleString('en-IN')} · Credit: ₹
                      {summary.creditAmount.toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      ₹{summary.totalAmount.toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-3 text-center tabular-nums">
                      {summary.treasurerPaidCount}/{summary.totalRows} Paid
                    </td>
                    {onEditTransaction && permissions?.canEdit !== false && (
                      <td className="print:hidden" />
                    )}
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Mobile Card List View (Compact & Light Pastel Colors) */}
          <div className="md:hidden print:hidden space-y-1.5">
            {filteredRows.map((row) => {
              const tx = row.transaction;
              const isCredit = row.creditAmount > 0;
              const mobileCardTone = row.isRepeat
                ? 'bg-rose-50/75 border-rose-200/80'
                : isCredit
                  ? 'bg-amber-50/65 border-amber-200/75'
                  : tx.paidToTreasurer
                    ? 'bg-emerald-50/60 border-emerald-200/70'
                    : 'bg-sky-50/65 border-sky-200/75';

              return (
                <div
                  key={row.rowKey}
                  className={cn(
                    'border rounded-xl px-2.5 py-2 space-y-1 transition-colors',
                    mobileCardTone
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-xs text-blue-700 tabular-nums">
                          Book {row.bookLabel}
                        </span>
                        {row.isRepeat && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-rose-700">
                            <AlertTriangle size={10} />
                            Repeat
                          </span>
                        )}
                        {row.isPartial && (
                          <span className="text-[10px] font-semibold text-amber-700">
                            · Partial
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-bold text-slate-900 truncate leading-tight">
                        {tx.name || '-'}
                      </div>
                    </div>

                    <div className="text-right shrink-0 leading-tight">
                      <div className="font-mono font-bold text-xs text-slate-900 tabular-nums">
                        ₹{row.amount.toLocaleString('en-IN')}
                      </div>
                      <div
                        className={cn(
                          'text-[10px] font-semibold',
                          isCredit ? 'text-rose-700' : 'text-emerald-700'
                        )}
                      >
                        {getPaymentLabel(tx)}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] text-slate-600 tabular-nums leading-tight">
                    <span className="font-mono">Cp: {row.couponLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatSafeDate(tx.date)}</span>
                    {tx.area && tx.area !== 'N/A' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="truncate max-w-[110px]">{tx.area}</span>
                      </>
                    )}
                    {tx.phone && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{tx.phone}</span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-1 border-t border-slate-200/60 text-[10px]">
                    <div className="flex items-center gap-2">
                      {onToggleTreasurer && permissions?.canEdit !== false ? (
                        <button
                          type="button"
                          onClick={() => onToggleTreasurer(tx.id)}
                          className={cn(
                            'inline-flex items-center gap-1 font-semibold cursor-pointer',
                            tx.paidToTreasurer ? 'text-emerald-700' : 'text-amber-700'
                          )}
                        >
                          {tx.paidToTreasurer ? (
                            <>
                              <CheckCircle2 size={11} />
                              <span>Treasurer: Paid</span>
                            </>
                          ) : (
                            <>
                              <Clock size={11} />
                              <span>Treasurer: Pending</span>
                            </>
                          )}
                        </button>
                      ) : (
                        <span
                          className={cn(
                            'font-semibold',
                            tx.paidToTreasurer ? 'text-emerald-700' : 'text-amber-700'
                          )}
                        >
                          Treasurer: {tx.paidToTreasurer ? 'Paid' : 'Pending'}
                        </span>
                      )}
                    </div>

                    {onEditTransaction && permissions?.canEdit !== false && (
                      <button
                        type="button"
                        onClick={() => onEditTransaction(tx)}
                        className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                      >
                        <Edit2 size={11} />
                        <span>Edit</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};

export default BookWiseReport;
