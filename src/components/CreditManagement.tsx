import React, { useState } from 'react';
import { 
  Search, 
  Calendar, 
  Phone, 
  Mail, 
  AlertCircle, 
  CheckCircle2, 
  MessageSquare, 
  Clock,
  ChevronRight,
  ArrowRight,
  Settings as SettingsIcon,
  X,
  Save,
  Plus,
  Trash2,
  FileText,
  Download,
  Eye,
  EyeOff,
  Edit2,
  QrCode,
  Copy,
  Check,
  Printer,
  ChevronDown,
  ChevronUp,
  Loader2,
  RotateCcw
} from 'lucide-react';
import { Transaction, CreditSettings, PaymentMethod, DEFAULT_PAYMENT_LABELS, CustomPaymentMethod, TRUST_UPI_ID, TRUST_UPI_NAME, TRUST_UPI_PHONE, TRUST_UPI_QR_IMAGE, COUPON_PRICE, COUPONS_PER_BOOK } from '@/types';
import { cn, calculateCouponRangeFromBookString } from '@/lib/utils';
import UpiQrCode from './UpiQrCode';
import { format, differenceInDays } from 'date-fns';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import Papa from 'papaparse';
import AnimatedNumber from './AnimatedNumber';
import ConfirmationModal from './ConfirmationModal';

interface CreditManagementProps {
  transactions: Transaction[];
  onUpdateTransaction: (id: string, updates: Partial<Transaction>) => void;
  onRecordPayment?: (
    id: string,
    payment: { amount: number; paymentMethod: PaymentMethod; date: string; note?: string }
  ) => Promise<{ success: boolean; error?: string }>;
  onReturnCoupons?: (
    id: string,
    payload: { books: number; coupons: number; date: string; couponNumbers?: string; note?: string }
  ) => Promise<{ success: boolean; error?: string }>;
  onEdit: (transaction: Transaction) => void;
  onDelete?: (ids: string[]) => void;
  customPaymentLabels?: Record<PaymentMethod, string>;
  paymentMethodsList?: CustomPaymentMethod[];
  permissions?: {
    canAdd: boolean;
    canEdit: boolean;
    canDelete: boolean;
  };
}

interface PaymentModalState {
  id: string;
  mode: 'partial' | 'full' | 'return';
  amount: string;
  paymentMethod: PaymentMethod;
  date: string;
  note: string;
  returnBooks: string;
  returnCoupons: string;
  returnCouponNumbers: string;
}

const CreditManagement: React.FC<CreditManagementProps> = ({ 
  transactions, 
  onUpdateTransaction,
  onRecordPayment,
  onReturnCoupons,
  onEdit,
  onDelete,
  customPaymentLabels,
  paymentMethodsList,
  permissions
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [overdueDaysFilter, setOverdueDaysFilter] = useState<number>(0);
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [paymentModal, setPaymentModal] = useState<PaymentModalState | null>(null);
  const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [isCollapsedMode, setIsCollapsedMode] = useState(true);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [creditShowQr, setCreditShowQr] = useState(false);
  const [creditCopied, setCreditCopied] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const openSettleModal = (t: Transaction, mode: 'partial' | 'full' | 'return' = 'partial') => {
    const due = Math.max(0, Number(t.creditAmount) || 0);
    setPaymentError(null);
    setCreditShowQr(false);
    setCreditCopied(false);
    setPaymentModal({
      id: t.id,
      mode,
      amount: mode === 'full' ? String(due) : '',
      paymentMethod: 'CASH',
      date: format(new Date(), 'yyyy-MM-dd'),
      note: '',
      returnBooks: '',
      returnCoupons: '',
      returnCouponNumbers: '',
    });
  };

  const toggleExpand = (id: string) => {
    const newSet = new Set(expandedIds);
    if (newSet.has(id)) {
      newSet.delete(id);
    } else {
      newSet.add(id);
    }
    setExpandedIds(newSet);
  };

  const creditTransactions = (transactions || []).filter(t => t.creditAmount > 0);

  const filteredCredits = creditTransactions
    .filter(t => {
      const days = differenceInDays(new Date(), new Date(t.date));
      const matchesSearch = (t.name || '').toLowerCase().includes(searchTerm.toLowerCase()) || 
                           (t.area || '').toLowerCase().includes(searchTerm.toLowerCase());
      const matchesOverdue = days >= overdueDaysFilter;
      return matchesSearch && matchesOverdue;
    })
    .sort((a, b) => {
      const dateA = a.date ? new Date(a.date).getTime() : 0;
      const dateB = b.date ? new Date(b.date).getTime() : 0;

      const valA = isNaN(dateA) ? 0 : dateA;
      const valB = isNaN(dateB) ? 0 : dateB;

      const diff = sortOrder === 'desc' ? valB - valA : valA - valB;
      if (diff !== 0) return diff;

      const idA = a.id || '';
      const idB = b.id || '';
      return sortOrder === 'desc' ? idB.localeCompare(idA) : idA.localeCompare(idB);
    });

  const handleRecordPayment = async () => {
    if (!paymentModal || isSubmittingPayment) return;
    const transaction = transactions.find(t => t.id === paymentModal.id);
    if (!transaction) return;

    const totalAmount = Number(transaction.totalAmount) || 0;
    const currentPaid = Number(transaction.paidAmount) || 0;
    const currentDue = Math.max(0, Number(transaction.creditAmount) || (totalAmount - currentPaid));
    const parsedAmount = Math.round(Number(paymentModal.amount) || 0);

    if (parsedAmount <= 0) {
      setPaymentError('Please enter an amount greater than ₹0.');
      return;
    }
    if (parsedAmount > currentDue) {
      setPaymentError(`Amount cannot exceed balance due (₹${currentDue.toLocaleString('en-IN')}).`);
      return;
    }

    const todayStr = format(new Date(), 'yyyy-MM-dd');
    const paymentDateIso =
      paymentModal.date && paymentModal.date !== todayStr
        ? new Date(`${paymentModal.date}T12:00:00`).toISOString()
        : new Date().toISOString();
    const cleanNote = paymentModal.note.trim();

    setPaymentError(null);
    setIsSubmittingPayment(true);
    try {
      if (onRecordPayment) {
        const res = await onRecordPayment(paymentModal.id, {
          amount: parsedAmount,
          paymentMethod: paymentModal.paymentMethod,
          date: paymentDateIso,
          note: cleanNote || undefined,
        });
        if (!res.success) {
          setPaymentError(res.error || 'Failed to record payment.');
          return;
        }
      } else {
        const newPaidAmount = currentPaid + parsedAmount;
        const newCreditAmount = Math.max(0, totalAmount - newPaidAmount);
        const paymentHistory = Array.isArray(transaction.paymentHistory) ? transaction.paymentHistory : [];
        const newHistoryEntry = {
          id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
          amount: parsedAmount,
          date: paymentDateIso,
          paymentMethod: paymentModal.paymentMethod,
          ...(cleanNote ? { note: cleanNote } : {}),
        };
        onUpdateTransaction(paymentModal.id, {
          paidAmount: newPaidAmount,
          creditAmount: newCreditAmount,
          paymentHistory: [...paymentHistory, newHistoryEntry],
          paymentMethod: newCreditAmount === 0 ? paymentModal.paymentMethod : transaction.paymentMethod,
        });
      }

      const remainingAfter = Math.max(0, currentDue - parsedAmount);
      setToastMessage(
        remainingAfter === 0
          ? `Full settlement of ₹${parsedAmount.toLocaleString('en-IN')} recorded for ${transaction.name}.`
          : `Partial payment of ₹${parsedAmount.toLocaleString('en-IN')} recorded for ${transaction.name}. Remaining: ₹${remainingAfter.toLocaleString('en-IN')}.`
      );
      setTimeout(() => setToastMessage(null), 4000);
      setPaymentModal(null);
    } finally {
      setIsSubmittingPayment(false);
    }
  };

  const handleRecordCouponReturn = async () => {
    if (!paymentModal || isSubmittingPayment) return;
    const transaction = transactions.find(t => t.id === paymentModal.id);
    if (!transaction) return;

    const currentTotal = Math.max(0, Number(transaction.totalAmount) || 0);
    const currentPaid = Math.max(0, Number(transaction.paidAmount) || 0);
    const currentDue = Math.max(0, Number(transaction.creditAmount) || (currentTotal - currentPaid));
    const currentBooks = Math.max(0, Number(transaction.books) || 0);
    const currentCoupons = Math.max(0, Number(transaction.coupons) || 0);
    const currentTotalCoupons = currentBooks * COUPONS_PER_BOOK + currentCoupons;

    const retBooks = Math.max(0, Math.floor(Number(paymentModal.returnBooks) || 0));
    const retCoupons = Math.max(0, Math.floor(Number(paymentModal.returnCoupons) || 0));
    const totalRetCoupons = retBooks * COUPONS_PER_BOOK + retCoupons;
    const returnValue = totalRetCoupons * COUPON_PRICE;

    if (totalRetCoupons <= 0) {
      setPaymentError('Please enter at least 1 returned coupon or book.');
      return;
    }
    if (returnValue > currentDue) {
      setPaymentError(`Return value (₹${returnValue.toLocaleString('en-IN')}) exceeds balance due (₹${currentDue.toLocaleString('en-IN')}).`);
      return;
    }
    if (totalRetCoupons > currentTotalCoupons) {
      setPaymentError(`Cannot return more than ${currentTotalCoupons} coupons.`);
      return;
    }

    const todayStr = format(new Date(), 'yyyy-MM-dd');
    const returnDateIso =
      paymentModal.date && paymentModal.date !== todayStr
        ? new Date(`${paymentModal.date}T12:00:00`).toISOString()
        : new Date().toISOString();
    const cleanCouponNumbers = paymentModal.returnCouponNumbers.trim();
    const cleanNote = paymentModal.note.trim();

    setPaymentError(null);
    setIsSubmittingPayment(true);
    try {
      if (onReturnCoupons) {
        const res = await onReturnCoupons(paymentModal.id, {
          books: retBooks,
          coupons: retCoupons,
          date: returnDateIso,
          couponNumbers: cleanCouponNumbers || undefined,
          note: cleanNote || undefined,
        });
        if (!res.success) {
          setPaymentError(res.error || 'Failed to record coupon return.');
          return;
        }
      } else {
        const nextTotalCoupons = Math.max(0, currentTotalCoupons - totalRetCoupons);
        const nextBooks = Math.floor(nextTotalCoupons / COUPONS_PER_BOOK);
        const nextCoupons = nextTotalCoupons % COUPONS_PER_BOOK;
        const nextTotalAmount = Math.max(0, currentTotal - returnValue);
        const nextCreditAmount = Math.max(0, nextTotalAmount - currentPaid);
        const existingReturns = Array.isArray(transaction.returnHistory) ? transaction.returnHistory : [];
        onUpdateTransaction(paymentModal.id, {
          books: nextBooks,
          coupons: nextCoupons,
          totalAmount: nextTotalAmount,
          creditAmount: nextCreditAmount,
          returnHistory: [
            ...existingReturns,
            {
              id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
              books: retBooks,
              coupons: retCoupons,
              totalCoupons: totalRetCoupons,
              amount: returnValue,
              date: returnDateIso,
              ...(cleanCouponNumbers ? { couponNumbers: cleanCouponNumbers } : {}),
              ...(cleanNote ? { note: cleanNote } : {}),
            },
          ],
        });
      }

      const remainingAfter = Math.max(0, currentDue - returnValue);
      setToastMessage(
        remainingAfter === 0
          ? `${totalRetCoupons} coupon(s) returned (₹${returnValue.toLocaleString('en-IN')}) — Credit cleared for ${transaction.name}.`
          : `${totalRetCoupons} coupon(s) returned (₹${returnValue.toLocaleString('en-IN')}) for ${transaction.name}. Remaining due: ₹${remainingAfter.toLocaleString('en-IN')}.`
      );
      setTimeout(() => setToastMessage(null), 4500);
      setPaymentModal(null);
    } finally {
      setIsSubmittingPayment(false);
    }
  };

  const exportPDF = () => {
    const doc = new jsPDF({
      orientation: 'p',
      unit: 'mm',
      format: 'a4',
      putOnlyUsedFonts: true
    });
    
    const totalAmountSum = filteredCredits.reduce((sum, t) => sum + t.totalAmount, 0);
    const paidAmountSum = filteredCredits.reduce((sum, t) => sum + t.paidAmount, 0);
    const creditAmountSum = filteredCredits.reduce((sum, t) => sum + t.creditAmount, 0);
    const casesCount = filteredCredits.length;

    // 1. Draw top branding & registry title banner
    doc.setFillColor(15, 23, 42); // slate-900
    doc.rect(14, 10, 4, 18, 'F');

    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(15, 23, 42);
    doc.text('ST. CASIMIR CHARITABLE TRUST', 22, 14);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(51, 65, 85); // slate-700
    doc.text('SCC TRUST LUCKY COUPON SALE 2026', 22, 19);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139); // slate-500
    doc.text(`CREDIT REGISTRY & RECOVERY LEDGER  |  Generated on ${format(new Date(), 'dd MMMM yyyy, hh:mm a')}   |   Scope: Outstanding Credit Cases (${casesCount} Record${casesCount === 1 ? '' : 's'})`, 22, 24);

    doc.setDrawColor(226, 232, 240); // slate-200
    doc.setLineWidth(0.5);
    doc.line(14, 28, 196, 28);

    // 2. Draw 4 modern horizontal metric summary cards
    const cardWidth = 42.5;
    const cardHeight = 20;
    const cardGap = 4;
    const startY = 34;

    const drawSummaryCard = (
      x: number, 
      y: number, 
      w: number, 
      h: number, 
      fillColor: [number, number, number], 
      strokeColor: [number, number, number], 
      label: string, 
      value: string, 
      labelColor: [number, number, number], 
      valueColor: [number, number, number]
    ) => {
      doc.setFillColor(...fillColor);
      doc.setDrawColor(...strokeColor);
      doc.setLineWidth(0.3);
      doc.rect(x, y, w, h, 'FD');
      
      doc.setFillColor(...strokeColor);
      doc.rect(x, y, 2.5, h, 'F');

      // Card Label
      doc.setFontSize(6.5);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(...labelColor);
      doc.text(label, x + 5, y + 7);

      // Card Value
      doc.setFontSize(9.5);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(...valueColor);
      doc.text(value, x + 5, y + 15);
    };

    // Card 1: Sales Amount
    drawSummaryCard(
      14, 
      startY, 
      cardWidth, 
      cardHeight, 
      [248, 250, 252], // slate-50
      [203, 213, 225], // slate-300
      "SALES VALUE", 
      `₹${totalAmountSum.toLocaleString('en-IN')}`, 
      [100, 116, 139], 
      [15, 23, 42]
    );

    // Card 2: Recovered / Paid amount
    drawSummaryCard(
      14 + (cardWidth + cardGap), 
      startY, 
      cardWidth, 
      cardHeight, 
      [230, 244, 234], // light green
      [52, 211, 153], 
      "RECOVERED AMOUNT", 
      `₹${paidAmountSum.toLocaleString('en-IN')}`, 
      [4, 120, 87], 
      [6, 95, 70]
    );

    // Card 3: Outstanding Credit remaining
    drawSummaryCard(
      14 + 2 * (cardWidth + cardGap), 
      startY, 
      cardWidth, 
      cardHeight, 
      [252, 232, 230], // light red
      [252, 165, 165], 
      "OUTSTANDING BALANCE", 
      `₹${creditAmountSum.toLocaleString('en-IN')}`, 
      [185, 28, 28], 
      [153, 27, 27]
    );

    // Card 4: Cases Count
    drawSummaryCard(
      14 + 3 * (cardWidth + cardGap), 
      startY, 
      cardWidth, 
      cardHeight, 
      [254, 243, 199], // warm amber
      [252, 211, 77], 
      "ACTIVE COLLECTIONS", 
      `${casesCount} Case${casesCount === 1 ? '' : 's'}`, 
      [180, 83, 9], 
      [146, 64, 14]
    );

    // 3. Prepare table report rows & headers
    const tableData = [
      ...filteredCredits.map(t => [
        format(new Date(t.date), 'dd.MM.yyyy'),
        t.name,
        t.phone || '-',
        t.area && t.area !== 'N/A' ? t.area : '-',
        `Rs. ${t.totalAmount.toLocaleString('en-IN')}`,
        `Rs. ${t.paidAmount.toLocaleString('en-IN')}`,
        `Rs. ${t.creditAmount.toLocaleString('en-IN')}`,
        t.bookNumber || '-',
        t.couponNumber || calculateCouponRangeFromBookString(t.bookNumber) || '-'
      ]),
      [
        'TOTAL SUMMARY',
        '',
        '',
        '',
        `Rs. ${totalAmountSum.toLocaleString('en-IN')}`,
        `Rs. ${paidAmountSum.toLocaleString('en-IN')}`,
        `Rs. ${creditAmountSum.toLocaleString('en-IN')}`,
        '',
        ''
      ]
    ];

    autoTable(doc, {
      head: [['Sale Date', 'Customer Name', 'Mobile', 'Location', 'Committed', 'Collected', 'Credit Due', 'Book No', 'Coupon No']],
      body: tableData,
      startY: startY + cardHeight + 8,
      theme: 'grid',
      margin: { left: 14, right: 14, top: 30, bottom: 25 },
      headStyles: {
        fillColor: [15, 23, 42], // deep slate
        textColor: [255, 255, 255],
        fontSize: 7.5,
        fontStyle: 'bold',
        halign: 'left',
        valign: 'middle',
      },
      columnStyles: {
        0: { cellWidth: 18, halign: 'center' }, // Sale Date
        1: { cellWidth: 24, fontStyle: 'bold' }, // Customer Name
        2: { cellWidth: 18, halign: 'center' }, // Mobile (phone)
        3: { cellWidth: 18 }, // Location / Area
        4: { cellWidth: 20, halign: 'right' }, // Committed
        5: { cellWidth: 20, halign: 'right' }, // Collected
        6: { cellWidth: 24, halign: 'right', fontStyle: 'bold' }, // Credit Balance
        7: { cellWidth: 20, halign: 'center' }, // Book No
        8: { cellWidth: 20, halign: 'center' }, // Coupon No
      }, // Sum of column widths = 18 + 24 + 18 + 18 + 20 + 20 + 24 + 20 + 20 = 182mm (Perfect fit for A4 width: 210mm - 28mm margins = 182mm)
      styles: {
        fontSize: 7.5,
        cellPadding: 2.5,
        textColor: [51, 65, 85], // slate-700
        lineColor: [226, 232, 240], // slate-200
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252], // slate-50
      },
      didParseCell: function(data) {
        const isLastRow = data.row.index === tableData.length - 1;
        
        if (isLastRow) {
          data.cell.styles.fillColor = [241, 245, 249]; // slate-100
          data.cell.styles.textColor = [15, 23, 42]; // slate-900
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.fontSize = 8;
        }

        if (data.section === 'body' && !isLastRow) {
          // Highlight credit due column with soft red styling
          if (data.column.index === 6) {
            data.cell.styles.fillColor = [252, 232, 230]; // Light red (#fce8e6)
            data.cell.styles.textColor = [185, 28, 28]; // Dark red
            data.cell.styles.fontStyle = 'bold';
          }
          // Highlight customer name text in deep dark-slate color
          if (data.column.index === 1) {
            data.cell.styles.textColor = [15, 23, 42];
          }
        }
      },
      didDrawPage: function(data) {
        const pageCount = doc.getNumberOfPages();
        doc.setFontSize(7.5);
        doc.setFont("helvetica", "normal");
        doc.setTextColor(148, 163, 184); // slate-400
        
        doc.setDrawColor(241, 245, 249);
        doc.setLineWidth(0.5);
        doc.line(14, 278, 196, 278);
        
        doc.text(`Official Outstanding Credits Recovery Statement • 2026`, 14, 283);
        
        const pageText = `Page ${data.pageNumber} of ${pageCount}`;
        doc.text(pageText, 196 - doc.getTextWidth(pageText), 283);
      }
    });

    doc.save(`outstanding_credits_${format(new Date(), 'yyyyMMdd_HHmmss')}.pdf`);
  };

  const exportCSV = () => {
    const csvData = filteredCredits.map(t => ({
      Date: format(new Date(t.date), 'dd.MM.yyyy'),
      Name: t.name,
      Mobile: t.phone || '',
      Area: t.area,
      TotalAmount: t.totalAmount,
      PaidAmount: t.paidAmount,
      CreditAmount: t.creditAmount,
      BookNumber: t.bookNumber || '',
      CouponNumber: t.couponNumber || calculateCouponRangeFromBookString(t.bookNumber) || ''
    }));

    const csv = Papa.unparse(csvData);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `outstanding_credits_${format(new Date(), 'yyyy-MM-dd')}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    if (link.parentNode) {
      link.parentNode.removeChild(link);
    }
  };

  return (
    <div className="space-y-4 md:space-y-6 animate-in fade-in duration-500">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-3 md:gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight">Credit Management</h1>
          <p className="text-slate-500 font-semibold text-xs mt-0.5">Track and recover outstanding balances</p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={exportCSV}
            title="Export as CSV"
            className="p-2.5 bg-white border border-slate-200 text-slate-600 rounded-lg md:rounded-xl hover:bg-slate-50 hover:text-emerald-600 transition-all shadow-sm active:scale-95 cursor-pointer"
          >
            <Download size={16} />
          </button>
          <button
            onClick={() => window.print()}
            title="Print Ledger"
            className="p-2.5 bg-white border border-slate-200 text-slate-600 rounded-lg md:rounded-xl hover:bg-slate-50 hover:text-blue-600 transition-all shadow-sm active:scale-95 cursor-pointer"
          >
            <Printer size={16} />
          </button>
          <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl md:rounded-2xl border border-slate-100 shadow-sm">
            <div className="px-2 py-0.5 md:px-3 md:py-1 bg-amber-50 rounded-lg md:rounded-xl">
              <p className="text-[7px] md:text-[8px] font-black text-amber-600 uppercase tracking-wider">Outstanding</p>
              <p className="text-[11px] md:text-sm font-black text-amber-700">
                <AnimatedNumber value={creditTransactions.reduce((acc, t) => acc + t.creditAmount, 0)} prefix="₹" />
              </p>
            </div>
            <div className="px-2 py-0.5 md:px-3 md:py-1 bg-blue-50 rounded-lg md:rounded-xl">
              <p className="text-[7px] md:text-[8px] font-black text-blue-600 uppercase tracking-wider">Cases</p>
              <p className="text-[11px] md:text-sm font-black text-blue-700">
                <AnimatedNumber value={creditTransactions.length} />
              </p>
            </div>
          </div>
        </div>
      </header>

      {/* Print-only Title & Summary Header */}
      <div className="hidden print:flex items-center justify-between bg-slate-50 border border-slate-300 px-3 py-2 mb-3">
        <div>
          <h2 className="text-sm font-black text-slate-900 uppercase tracking-tight">Credit Management — Outstanding Ledger</h2>
          <p className="text-[10px] font-semibold text-slate-600">Outstanding Credit &amp; Book Details Report</p>
        </div>
        <div className="flex items-center gap-4 text-right">
          <div>
            <span className="text-[8px] font-black text-slate-500 uppercase tracking-wider block">Cases</span>
            <span className="text-xs font-black text-slate-900">{filteredCredits.length}</span>
          </div>
          <div>
            <span className="text-[8px] font-black text-slate-500 uppercase tracking-wider block">Books</span>
            <span className="text-xs font-black text-slate-900">{filteredCredits.reduce((acc, t) => acc + (t.books || 0), 0)}</span>
          </div>
          <div>
            <span className="text-[8px] font-black text-slate-500 uppercase tracking-wider block">Total Due</span>
            <span className="text-xs font-black text-rose-700">₹{filteredCredits.reduce((acc, t) => acc + t.creditAmount, 0).toLocaleString('en-IN')}</span>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 bg-white p-2 md:p-3 rounded-xl md:rounded-2xl border border-slate-100 shadow-sm print:hidden">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
          <input 
            type="text"
            placeholder="Search customer or area..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg md:rounded-xl focus:ring-2 focus:ring-blue-500 outline-none transition-all text-xs md:text-sm"
          />
        </div>
        <div className="flex items-center gap-2">
          <Clock className="text-slate-400 shrink-0" size={14} />
          <select 
            value={overdueDaysFilter}
            onChange={(e) => setOverdueDaysFilter(parseInt(e.target.value))}
            className="w-full px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg md:rounded-xl focus:ring-2 focus:ring-blue-500 outline-none transition-all text-xs md:text-sm appearance-none cursor-pointer"
          >
            <option value={0}>All Overdue</option>
            <option value={7}>7+ Days Overdue</option>
            <option value={15}>15+ Days Overdue</option>
            <option value={30}>30+ Days Overdue</option>
          </select>
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setSortOrder(sortOrder === 'desc' ? 'asc' : 'desc')}
            className="flex-1 flex items-center justify-center gap-1 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg md:rounded-xl text-slate-700 font-semibold hover:bg-slate-100 transition-all text-[10px] md:text-xs cursor-pointer"
          >
            {sortOrder === 'desc' ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
            <span>{sortOrder === 'desc' ? 'Date: Newest First' : 'Date: Oldest First'}</span>
          </button>
        </div>
      </div>

      {toastMessage && (
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold shadow-xs animate-in fade-in duration-200 print:hidden">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
            <span>{toastMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-emerald-600 hover:text-emerald-900 p-0.5 cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* List */}
      <div className="space-y-2 md:space-y-3">
        {filteredCredits.length === 0 ? (
          <div className="text-center py-8 bg-white rounded-2xl border border-dashed border-slate-200">
            <div className="bg-slate-50 w-10 h-10 rounded-full flex items-center justify-center mx-auto mb-2">
              <CheckCircle2 size={20} className="text-emerald-300" />
            </div>
            <h3 className="text-slate-900 font-bold text-sm">No outstanding credits</h3>
            <p className="text-slate-400 text-xs">All payments are up to date!</p>
          </div>
        ) : (
          filteredCredits.map((t) => {
            const days = differenceInDays(new Date(), new Date(t.date));
            const isExpanded = !isCollapsedMode || expandedIds.has(t.id);
            const resolvedCouponRange = t.couponNumber || (t.bookNumber ? calculateCouponRangeFromBookString(t.bookNumber) : '');
            const totalVal = Math.max(0, Number(t.totalAmount) || 0);
            const paidVal = Math.max(0, Number(t.paidAmount) || 0);
            const isPartial = paidVal > 0 && t.creditAmount > 0;
            const paidPercent = totalVal > 0 ? Math.min(100, Math.round((paidVal / totalVal) * 100)) : 0;
            const returnedCount = (t.returnHistory || []).reduce((sum, r) => sum + (Number(r.totalCoupons) || 0), 0);
            const returnedAmount = (t.returnHistory || []).reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
            return (
              <div 
                key={t.id} 
                className={cn(
                  "bg-white p-3 md:p-4 rounded-xl md:rounded-2xl border transition-all group relative overflow-hidden page-break-inside-avoid",
                  isCollapsedMode ? "cursor-pointer hover:border-blue-200" : "",
                  isExpanded ? "border-slate-200 shadow-sm" : "border-slate-100 shadow-sm"
                )}
                onClick={() => isCollapsedMode && toggleExpand(t.id)}
              >
                {days >= 30 && <div className="absolute top-0 left-0 w-1 h-full bg-rose-500 print:hidden" />}
                
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 print:flex-row print:items-center">
                  <div className="space-y-1.5 flex-1">
                    <div className="flex items-start gap-2.5">
                      <div className="bg-blue-50 p-2 rounded-lg md:rounded-xl text-blue-600 shrink-0 print:hidden">
                        <IndianRupee size={16} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h3 className="font-bold text-slate-900 text-sm md:text-base leading-tight">{t.name}</h3>
                          {isPartial && (
                            <span className="text-[8px] md:text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200/80">
                              Partial ({paidPercent}%)
                            </span>
                          )}
                          {returnedCount > 0 && (
                            <span className="text-[8px] md:text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200/80">
                              Returned: {returnedCount} (₹{returnedAmount.toLocaleString('en-IN')})
                            </span>
                          )}
                          {isCollapsedMode && (
                            <span className="text-[8px] md:text-[9px] text-slate-400 font-bold bg-slate-50 group-hover:bg-blue-50 group-hover:text-blue-600 px-1 py-0.5 rounded transition-colors shrink-0 print:hidden">
                              {expandedIds.has(t.id) ? '▲ Hide' : '▼ Details'}
                            </span>
                          )}
                        </div>
                        <p className="text-slate-500 text-[9px] md:text-xs font-semibold flex items-center gap-1 mt-0.5">
                          <Calendar size={10} /> {format(new Date(t.date), 'dd.MM.yyyy')} • {t.area}
                        </p>
                        <div className="flex items-center gap-2 mt-1 flex-wrap">
                          <span className={cn(
                            "text-[8px] md:text-[9px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded-md",
                            days >= 30 ? "bg-rose-50 text-rose-600" : 
                            days >= 15 ? "bg-amber-50 text-amber-600" : 
                            "bg-blue-50 text-blue-600"
                          )}>
                            {days} Days Overdue
                          </span>
                          {isPartial && (
                            <div className="flex items-center gap-1.5 min-w-[90px]">
                              <div className="h-1.5 w-16 rounded-full bg-slate-100 overflow-hidden">
                                <div
                                  className="h-full bg-emerald-500 rounded-full transition-all"
                                  style={{ width: `${paidPercent}%` }}
                                />
                              </div>
                              <span className="text-[9px] font-bold text-emerald-700 tabular-nums">
                                ₹{paidVal.toLocaleString('en-IN')} paid
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-row items-center justify-between sm:justify-end gap-3" onClick={(e) => e.stopPropagation()}>
                    <div className="flex flex-col sm:text-right print:text-right">
                      <span className="text-slate-400 text-[8px] font-black uppercase tracking-wider">Balance Due</span>
                      <span className="text-base md:text-xl font-black text-rose-600 leading-tight tabular-nums">₹{t.creditAmount.toLocaleString('en-IN')}</span>
                      <span className="text-[9px] text-slate-500 font-semibold tabular-nums">
                        {isPartial ? `Paid: ₹${paidVal.toLocaleString('en-IN')} • ` : ''}Total: ₹{totalVal.toLocaleString('en-IN')}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 print:hidden">
                      <button
                        type="button"
                        disabled={permissions?.canEdit === false}
                        onClick={() => permissions?.canEdit !== false && openSettleModal(t, 'partial')}
                        title="Partial or full credit settlement"
                        className={cn(
                          "px-2.5 py-1.5 md:px-3.5 md:py-2 rounded-lg md:rounded-xl font-bold text-[11px] md:text-xs transition-all active:scale-95 shadow-xs flex items-center gap-1 whitespace-nowrap",
                          permissions?.canEdit === false
                            ? "bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed opacity-55 shadow-none"
                            : "bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
                        )}
                      >
                        <span>Settle</span>
                        <ArrowRight size={13} />
                      </button>
                    </div>
                  </div>
                </div>

                <div
                  className={cn(
                    "mt-3 pt-2.5 border-t border-slate-100 space-y-2.5 print-details-panel",
                    isExpanded ? "block animate-in slide-in-from-top-1 duration-200" : "hidden print:block"
                  )}
                  onClick={(e) => e.stopPropagation()}
                >
                  {t.paymentHistory && t.paymentHistory.length > 0 && (
                    <div>
                      <p className="text-[8px] md:text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Payment History</p>
                      <div className="flex flex-wrap gap-1.5">
                        {[...t.paymentHistory]
                          .sort((a, b) => {
                            const dA = a.date ? new Date(a.date).getTime() : 0;
                            const dB = b.date ? new Date(b.date).getTime() : 0;
                            return (isNaN(dB) ? 0 : dB) - (isNaN(dA) ? 0 : dA);
                          })
                          .map((entry) => {
                            const mLabel = entry.paymentMethod 
                              ? (customPaymentLabels?.[entry.paymentMethod] || DEFAULT_PAYMENT_LABELS[entry.paymentMethod] || entry.paymentMethod)
                              : 'Cash';
                            const parsedEntryDate = entry.date ? new Date(entry.date) : null;
                            const formattedEntryDate = parsedEntryDate && !isNaN(parsedEntryDate.getTime())
                              ? format(parsedEntryDate, 'dd.MM.yyyy')
                              : (entry.date || '-');
                            return (
                              <div key={entry.id} className="bg-slate-50 px-2 py-1 rounded-lg flex items-center gap-1 flex-wrap border border-slate-100">
                                <CheckCircle2 size={10} className="text-emerald-500 shrink-0" />
                                <span className="text-[10px] font-bold text-slate-700 font-sans tabular-nums">₹{entry.amount.toLocaleString('en-IN')}</span>
                                <span className="text-[8px] text-slate-500 font-black uppercase tracking-wider bg-white px-1 py-0.5 rounded border border-slate-100">
                                  {mLabel}
                                </span>
                                <span className="text-[9px] text-slate-400">{formattedEntryDate}</span>
                                {entry.note && (
                                  <span className="text-[9px] text-slate-600 italic">• {entry.note}</span>
                                )}
                              </div>
                            );
                          })}
                      </div>
                    </div>
                  )}

                  {t.returnHistory && t.returnHistory.length > 0 && (
                    <div>
                      <p className="text-[8px] md:text-[9px] font-black text-indigo-500 uppercase tracking-widest mb-1.5">Returned Coupons</p>
                      <div className="flex flex-wrap gap-1.5">
                        {[...t.returnHistory]
                          .sort((a, b) => {
                            const dA = a.date ? new Date(a.date).getTime() : 0;
                            const dB = b.date ? new Date(b.date).getTime() : 0;
                            return (isNaN(dB) ? 0 : dB) - (isNaN(dA) ? 0 : dA);
                          })
                          .map((ret) => {
                            const parsedRetDate = ret.date ? new Date(ret.date) : null;
                            const formattedRetDate = parsedRetDate && !isNaN(parsedRetDate.getTime())
                              ? format(parsedRetDate, 'dd.MM.yyyy')
                              : (ret.date || '-');
                            return (
                              <div key={ret.id} className="bg-indigo-50/70 px-2 py-1 rounded-lg flex items-center gap-1 flex-wrap border border-indigo-200/80">
                                <RotateCcw size={10} className="text-indigo-600 shrink-0" />
                                <span className="text-[10px] font-bold text-indigo-900 tabular-nums">
                                  {ret.totalCoupons} coupon{ret.totalCoupons === 1 ? '' : 's'} (₹{ret.amount.toLocaleString('en-IN')})
                                </span>
                                {ret.couponNumbers && (
                                  <span className="text-[8px] text-indigo-700 font-mono font-bold bg-white px-1 py-0.5 rounded border border-indigo-100">
                                    #{ret.couponNumbers}
                                  </span>
                                )}
                                <span className="text-[9px] text-indigo-500">{formattedRetDate}</span>
                                {ret.note && (
                                  <span className="text-[9px] text-indigo-700 italic">• {ret.note}</span>
                                )}
                              </div>
                            );
                          })}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2 text-[9px] md:text-[10px] font-semibold text-slate-500 pt-1">
                    <div className="bg-slate-50 px-1.5 py-0.5 rounded-md">
                      Books: <span className="text-slate-900 font-bold">{t.books}</span>
                    </div>
                    <div className="bg-slate-50 px-1.5 py-0.5 rounded-md">
                      Coupons: <span className="text-slate-900 font-bold">{t.coupons}</span>
                    </div>
                    {t.bookNumber && (
                      <div className="bg-slate-50 px-1.5 py-0.5 rounded-md">
                        Book No: <span className="text-slate-900 font-bold">{t.bookNumber}</span>
                      </div>
                    )}
                    {t.phone && (
                      <div className="bg-slate-50 px-1.5 py-0.5 rounded-md">
                        Mobile: <span className="text-slate-900 font-bold">{t.phone}</span>
                      </div>
                    )}
                    {resolvedCouponRange ? (
                      <div className="bg-blue-50 text-blue-900 border border-blue-100/90 px-1.5 py-0.5 rounded-md flex items-center gap-1 font-semibold">
                        <span className="text-blue-700">Coupon No:</span>
                        <span className="text-blue-950 font-bold font-mono">
                          {resolvedCouponRange}
                        </span>
                      </div>
                    ) : null}
                  </div>

                  {/* Action buttons inside expanded card */}
                  {isExpanded && (
                    <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-slate-100 print:hidden">
                      <button 
                        disabled={permissions?.canEdit === false}
                        onClick={() => permissions?.canEdit !== false && onEdit(t)}
                        className={cn(
                          "p-1.5 border rounded-lg transition-all",
                          permissions?.canEdit === false
                            ? "bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed opacity-55"
                            : "bg-blue-50 text-blue-600 border-blue-100 hover:bg-blue-100 cursor-pointer"
                        )}
                        title="Edit Transaction"
                      >
                        <Edit2 size={14} />
                      </button>
                      {onDelete && (
                        <button 
                          disabled={permissions?.canDelete === false}
                          onClick={() => permissions?.canDelete !== false && setDeleteId(t.id)}
                          className={cn(
                            "p-1.5 border rounded-lg transition-all",
                            permissions?.canDelete === false
                              ? "bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed opacity-55"
                              : "bg-rose-50 text-rose-600 border-rose-100 hover:bg-rose-100 cursor-pointer"
                          )}
                          title="Delete Transaction"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Partial / Full Credit Settlement Modal */}
      {paymentModal && (() => {
        const activeTx = transactions.find(t => t.id === paymentModal.id);
        const totalAmt = Math.max(0, Number(activeTx?.totalAmount) || 0);
        const alreadyPaid = Math.max(0, Number(activeTx?.paidAmount) || 0);
        const currentDue = Math.max(0, Number(activeTx?.creditAmount) || (totalAmt - alreadyPaid));
        const enteredAmount = Math.round(Number(paymentModal.amount) || 0);
        const isInvalidAmount = enteredAmount <= 0 || enteredAmount > currentDue;
        const remainingAfter = Math.max(0, currentDue - Math.max(0, enteredAmount));
        const isFullSettlement = enteredAmount === currentDue && currentDue > 0;

        // Coupon return calculations
        const txBooks = Math.max(0, Number(activeTx?.books) || 0);
        const txCoupons = Math.max(0, Number(activeTx?.coupons) || 0);
        const txTotalCoupons = txBooks * COUPONS_PER_BOOK + txCoupons;
        const retBooksNum = Math.max(0, Math.floor(Number(paymentModal.returnBooks) || 0));
        const retCouponsNum = Math.max(0, Math.floor(Number(paymentModal.returnCoupons) || 0));
        const retTotalCoupons = retBooksNum * COUPONS_PER_BOOK + retCouponsNum;
        const retValue = retTotalCoupons * COUPON_PRICE;
        const retExceedsDue = retValue > currentDue;
        const retExceedsCoupons = retTotalCoupons > txTotalCoupons;
        const isInvalidReturn = retTotalCoupons <= 0 || retExceedsDue || retExceedsCoupons;
        const remainingAfterReturn = Math.max(0, currentDue - Math.max(0, retValue));
        const maxReturnableByDue = Math.floor(currentDue / COUPON_PRICE);
        const maxFillCoupons = Math.min(maxReturnableByDue, txTotalCoupons);
        const fillBooks = Math.floor(maxFillCoupons / COUPONS_PER_BOOK);
        const fillCoupons = maxFillCoupons % COUPONS_PER_BOOK;

        const quickPresets = [
          { label: '25%', value: Math.max(1, Math.round(currentDue * 0.25)) },
          { label: '50%', value: Math.max(1, Math.round(currentDue * 0.5)) },
          { label: '75%', value: Math.max(1, Math.round(currentDue * 0.75)) },
        ].filter((p, idx, arr) => p.value < currentDue && arr.findIndex(x => x.value === p.value) === idx);

        const isReturnMode = paymentModal.mode === 'return';

        return (
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200 overflow-y-auto"
            onClick={() => !isSubmittingPayment && setPaymentModal(null)}
          >
            <div
              className="bg-white w-full max-w-md rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200 my-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-lg font-black text-slate-900 leading-tight">
                    {isReturnMode ? 'Balance Coupon Return' : 'Settle Credit'}
                  </h3>
                  {activeTx && (
                    <p className="text-xs font-semibold text-slate-500 mt-0.5 truncate">
                      {activeTx.name}{activeTx.area ? ` • ${activeTx.area}` : ''}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  disabled={isSubmittingPayment}
                  onClick={() => setPaymentModal(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
                {/* Summary Strip */}
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="bg-slate-50 border border-slate-100 rounded-xl py-2 px-1">
                    <span className="text-[9px] font-black uppercase tracking-wider text-slate-400 block">Total</span>
                    <span className="text-xs sm:text-sm font-black text-slate-800 tabular-nums">₹{totalAmt.toLocaleString('en-IN')}</span>
                  </div>
                  <div className="bg-emerald-50 border border-emerald-100 rounded-xl py-2 px-1">
                    <span className="text-[9px] font-black uppercase tracking-wider text-emerald-600 block">Paid</span>
                    <span className="text-xs sm:text-sm font-black text-emerald-700 tabular-nums">₹{alreadyPaid.toLocaleString('en-IN')}</span>
                  </div>
                  <div className="bg-rose-50 border border-rose-100 rounded-xl py-2 px-1">
                    <span className="text-[9px] font-black uppercase tracking-wider text-rose-600 block">Balance Due</span>
                    <span className="text-xs sm:text-sm font-black text-rose-700 tabular-nums">₹{currentDue.toLocaleString('en-IN')}</span>
                  </div>
                </div>

                {/* Settlement Mode Toggle */}
                <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentError(null);
                      setPaymentModal({
                        ...paymentModal,
                        mode: 'partial',
                        amount: enteredAmount > 0 && enteredAmount < currentDue ? String(enteredAmount) : '',
                      });
                    }}
                    className={cn(
                      "py-2 px-1 rounded-lg text-[11px] font-black transition cursor-pointer whitespace-nowrap",
                      paymentModal.mode === 'partial'
                        ? "bg-amber-500 text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    )}
                  >
                    Partial Pay
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentError(null);
                      setPaymentModal({
                        ...paymentModal,
                        mode: 'full',
                        amount: String(currentDue),
                      });
                    }}
                    className={cn(
                      "py-2 px-1 rounded-lg text-[11px] font-black transition cursor-pointer whitespace-nowrap",
                      paymentModal.mode === 'full'
                        ? "bg-emerald-600 text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    )}
                  >
                    Full Settle
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentError(null);
                      setCreditShowQr(false);
                      setPaymentModal({
                        ...paymentModal,
                        mode: 'return',
                      });
                    }}
                    className={cn(
                      "py-2 px-1 rounded-lg text-[11px] font-black transition cursor-pointer inline-flex items-center justify-center gap-1 whitespace-nowrap",
                      isReturnMode
                        ? "bg-indigo-600 text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    )}
                  >
                    <RotateCcw size={11} className="shrink-0" />
                    <span>Return</span>
                  </button>
                </div>

                {isReturnMode ? (
                  <div className="space-y-3.5">
                    <div className="flex items-center justify-between gap-2 bg-indigo-50/70 border border-indigo-100 rounded-xl px-3 py-2">
                      <div className="text-[10px] font-semibold text-indigo-800 leading-snug">
                        <span className="font-black block">1 Book = {COUPONS_PER_BOOK} Coupons = ₹{(COUPONS_PER_BOOK * COUPON_PRICE).toLocaleString('en-IN')}</span>
                        <span>1 Coupon = ₹{COUPON_PRICE} • Current: {txTotalCoupons} coupons</span>
                      </div>
                      {maxFillCoupons > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setPaymentError(null);
                            setPaymentModal({
                              ...paymentModal,
                              returnBooks: fillBooks > 0 ? String(fillBooks) : '',
                              returnCoupons: fillCoupons > 0 ? String(fillCoupons) : '',
                            });
                          }}
                          className="shrink-0 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-black transition cursor-pointer whitespace-nowrap"
                        >
                          Fill Balance ({maxFillCoupons})
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">Returned Books</label>
                        <input
                          type="number"
                          min={0}
                          step={1}
                          inputMode="numeric"
                          placeholder="0"
                          value={paymentModal.returnBooks}
                          onChange={(e) => {
                            setPaymentError(null);
                            setPaymentModal({ ...paymentModal, returnBooks: e.target.value });
                          }}
                          className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-black text-base tabular-nums text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">Returned Coupons</label>
                        <input
                          type="number"
                          min={0}
                          step={1}
                          inputMode="numeric"
                          autoFocus
                          placeholder="0"
                          value={paymentModal.returnCoupons}
                          onChange={(e) => {
                            setPaymentError(null);
                            setPaymentModal({ ...paymentModal, returnCoupons: e.target.value });
                          }}
                          className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-black text-base tabular-nums text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
                        />
                      </div>
                    </div>

                    {/* Return Value & Remaining Credit Preview */}
                    {retExceedsDue ? (
                      <p className="text-[11px] font-bold text-rose-600 flex items-center gap-1">
                        <AlertCircle size={12} className="shrink-0" />
                        <span>Return value (₹{retValue.toLocaleString('en-IN')}) exceeds balance due (₹{currentDue.toLocaleString('en-IN')}).</span>
                      </p>
                    ) : retExceedsCoupons ? (
                      <p className="text-[11px] font-bold text-rose-600 flex items-center gap-1">
                        <AlertCircle size={12} className="shrink-0" />
                        <span>Cannot return {retTotalCoupons} coupons (only {txTotalCoupons} in this entry).</span>
                      </p>
                    ) : retTotalCoupons > 0 ? (
                      <div
                        className={cn(
                          "px-3 py-2.5 rounded-xl border space-y-1 text-xs font-bold",
                          remainingAfterReturn === 0
                            ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                            : "bg-indigo-50 border-indigo-200 text-indigo-800"
                        )}
                      >
                        <div className="flex items-center justify-between">
                          <span>Return Value ({retTotalCoupons} coupon{retTotalCoupons === 1 ? '' : 's'})</span>
                          <span className="font-black tabular-nums">₹{retValue.toLocaleString('en-IN')}</span>
                        </div>
                        <div className="flex items-center justify-between border-t border-current/15 pt-1">
                          <span>{remainingAfterReturn === 0 ? 'Credit Cleared After Return' : 'Remaining Credit After Return'}</span>
                          <span className="font-black tabular-nums">₹{remainingAfterReturn.toLocaleString('en-IN')}</span>
                        </div>
                      </div>
                    ) : null}

                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Returned Book / Coupon Nos. (Optional)</label>
                      <input
                        type="text"
                        maxLength={80}
                        placeholder="e.g. 0039-0050"
                        value={paymentModal.returnCouponNumbers}
                        onChange={(e) => setPaymentModal({ ...paymentModal, returnCouponNumbers: e.target.value })}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-semibold text-slate-800 focus:ring-2 focus:ring-indigo-500 outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Return Date</label>
                        <input
                          type="date"
                          value={paymentModal.date}
                          onChange={(e) => setPaymentModal({ ...paymentModal, date: e.target.value })}
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-indigo-500 outline-none"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Note (Optional)</label>
                        <input
                          type="text"
                          maxLength={80}
                          placeholder="e.g. Unsold balance"
                          value={paymentModal.note}
                          onChange={(e) => setPaymentModal({ ...paymentModal, note: e.target.value })}
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-indigo-500 outline-none"
                        />
                      </div>
                    </div>

                    <p className="text-[10px] text-slate-500 font-medium bg-slate-50 border border-slate-100 rounded-lg px-2.5 py-1.5 leading-relaxed">
                      Returned coupons reduce the total &amp; credit balance without changing Cash/UPI collected amount.
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Amount Input + Quick Presets */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                          Amount Received
                        </label>
                        {paymentModal.mode === 'partial' && quickPresets.length > 0 && (
                          <div className="flex items-center gap-1">
                            {quickPresets.map((preset) => (
                              <button
                                key={preset.label}
                                type="button"
                                onClick={() => {
                                  setPaymentError(null);
                                  setPaymentModal({ ...paymentModal, mode: 'partial', amount: String(preset.value) });
                                }}
                                className={cn(
                                  "px-2 py-0.5 rounded-md text-[10px] font-black border transition cursor-pointer tabular-nums",
                                  enteredAmount === preset.value
                                    ? "bg-amber-100 border-amber-400 text-amber-900"
                                    : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-amber-50 hover:border-amber-200"
                                )}
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="relative">
                        <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-black text-base">₹</div>
                        <input
                          type="number"
                          min={1}
                          max={currentDue}
                          step={1}
                          inputMode="numeric"
                          autoFocus
                          disabled={paymentModal.mode === 'full'}
                          placeholder={paymentModal.mode === 'partial' ? `Enter amount (max ₹${currentDue.toLocaleString('en-IN')})` : ''}
                          value={paymentModal.amount}
                          onChange={(e) => {
                            setPaymentError(null);
                            const val = e.target.value;
                            const num = Math.round(Number(val) || 0);
                            setPaymentModal({
                              ...paymentModal,
                              amount: val,
                              mode: num === currentDue && currentDue > 0 ? 'full' : 'partial',
                            });
                          }}
                          className={cn(
                            "w-full pl-8 pr-3 py-2.5 bg-slate-50 border rounded-xl outline-none transition-all font-black text-lg tabular-nums",
                            enteredAmount > currentDue
                              ? "border-rose-400 focus:ring-2 focus:ring-rose-500/20 text-rose-700"
                              : "border-slate-200 focus:ring-2 focus:ring-blue-500 text-slate-900",
                            paymentModal.mode === 'full' && "bg-emerald-50/50 border-emerald-200 text-emerald-900 cursor-not-allowed"
                          )}
                        />
                      </div>

                      {/* Live Balance Preview */}
                      {enteredAmount > currentDue ? (
                        <p className="text-[11px] font-bold text-rose-600 flex items-center gap-1 pt-0.5">
                          <AlertCircle size={12} />
                          <span>Amount exceeds balance due of ₹{currentDue.toLocaleString('en-IN')}.</span>
                        </p>
                      ) : enteredAmount > 0 ? (
                        <div
                          className={cn(
                            "px-3 py-2 rounded-xl border flex items-center justify-between text-xs font-bold",
                            isFullSettlement
                              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                              : "bg-amber-50 border-amber-200 text-amber-800"
                          )}
                        >
                          <span>{isFullSettlement ? 'Credit Fully Settled' : 'Remaining Credit After Payment'}</span>
                          <span className="font-black tabular-nums">₹{remainingAfter.toLocaleString('en-IN')}</span>
                        </div>
                      ) : null}
                    </div>

                    {/* Date & Optional Note */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Payment Date</label>
                        <input
                          type="date"
                          value={paymentModal.date}
                          onChange={(e) => setPaymentModal({ ...paymentModal, date: e.target.value })}
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Note (Optional)</label>
                        <input
                          type="text"
                          maxLength={80}
                          placeholder="e.g. 1st installment"
                          value={paymentModal.note}
                          onChange={(e) => setPaymentModal({ ...paymentModal, note: e.target.value })}
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none"
                        />
                      </div>
                    </div>

                    {/* Payment Method Selector Grid */}
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-600 uppercase tracking-wider">Payment Method</label>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {(paymentMethodsList && paymentMethodsList.length > 0
                          ? paymentMethodsList.filter(m => m.id !== 'CREDIT' && !m.isDisabled)
                          : [
                              { id: 'CASH', label: customPaymentLabels?.CASH || 'Cash' },
                              { id: 'GOOGLE_PAY', label: customPaymentLabels?.GOOGLE_PAY || 'Google Pay' },
                              { id: 'PHONE_PAY', label: customPaymentLabels?.PHONE_PAY || 'PhonePe' },
                              { id: 'PAYTM', label: customPaymentLabels?.PAYTM || 'Paytm' },
                              { id: 'OTHER_UPI', label: customPaymentLabels?.OTHER_UPI || 'Other UPI' }
                            ]
                        ).map((methodObj) => {
                          const method = methodObj.id;
                          const customLabel = methodObj.label;
                          return (
                            <button
                              key={method}
                              type="button"
                              onClick={() => {
                                setPaymentModal({ ...paymentModal, paymentMethod: method });
                                setCreditShowQr(false);
                                setCreditCopied(false);
                              }}
                              className={cn(
                                "px-3 py-2 border rounded-xl text-[10px] font-bold transition-all text-center truncate cursor-pointer",
                                paymentModal.paymentMethod === method
                                  ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                                  : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                              )}
                            >
                              {customLabel}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {paymentModal.paymentMethod !== 'CASH' && (() => {
                      const matchedMethod = (paymentMethodsList || []).find(m => m.id === paymentModal.paymentMethod);
                      const isTrustUpi = paymentModal.paymentMethod === 'TRUST GPAY';
                      const currentUpiId = isTrustUpi ? TRUST_UPI_ID : (matchedMethod?.upiId?.trim() || '');
                      const currentLabel = matchedMethod?.label || paymentModal.paymentMethod;

                      return (
                        <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-100 flex flex-col gap-2.5 text-left animate-in fade-in-50 duration-300">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <div className="bg-blue-50 p-1 rounded-lg text-blue-600">
                                <QrCode size={14} />
                              </div>
                              <div>
                                <h4 className="text-[11px] font-bold text-slate-800">QR Code for Credit Payment</h4>
                                <p className="text-[9px] text-slate-500 font-medium">
                                  {isTrustUpi ? TRUST_UPI_NAME : 'Scan-and-pay for credit clearance'}
                                </p>
                              </div>
                            </div>
                            {currentUpiId ? (
                              <button
                                type="button"
                                onClick={() => setCreditShowQr(!creditShowQr)}
                                className={cn(
                                  "px-2 py-1 rounded-lg text-[9px] font-extrabold uppercase tracking-wider transition-all cursor-pointer",
                                  creditShowQr
                                    ? "bg-slate-200 text-slate-700 hover:bg-slate-300"
                                    : "bg-blue-600 text-white hover:bg-blue-700 shadow-sm"
                                )}
                              >
                                {creditShowQr ? 'Hide' : 'Show'}
                              </button>
                            ) : (
                              <span className="text-[9px] font-bold text-amber-700 bg-amber-50 border border-amber-100 px-1.5 py-0.5 rounded-md flex items-center gap-0.5">
                                <AlertCircle size={10} />
                                Not Set Up
                              </span>
                            )}
                          </div>

                          {!currentUpiId ? (
                            <p className="text-[9px] text-amber-700 font-semibold leading-relaxed bg-amber-50/50 p-2 rounded-xl border border-dashed border-amber-200">
                              ⚠️ No UPI ID has been configured for <strong>{currentLabel}</strong> under Settings &gt; Payment Methods Manager.
                            </p>
                          ) : creditShowQr ? (
                            <div className="bg-white p-3 rounded-xl border border-slate-200 flex flex-col items-center justify-center text-center space-y-2 animate-in zoom-in-95 duration-200">
                              <div className="text-[9px] font-black text-slate-500 uppercase tracking-widest">
                                Scan With Any UPI App
                              </div>

                              <div className="p-2 bg-white border border-slate-100 rounded-xl shadow-inner flex items-center justify-center">
                                {isTrustUpi || enteredAmount > 0 ? (
                                  <UpiQrCode
                                    upiId={currentUpiId}
                                    payeeName={currentLabel}
                                    amount={enteredAmount > 0 ? enteredAmount : 0}
                                    fallbackImage={isTrustUpi ? TRUST_UPI_QR_IMAGE : undefined}
                                    alt={isTrustUpi ? 'SCC Trust UPI Payment QR Code' : 'Credit Payment QR Code'}
                                    className={isTrustUpi && enteredAmount <= 0 ? 'w-48 max-w-full h-auto rounded-lg object-contain' : 'w-36 h-36 object-contain rounded-lg'}
                                  />
                                ) : (
                                  <div className="w-36 h-36 flex flex-col items-center justify-center text-slate-400 gap-1">
                                    <AlertCircle size={20} />
                                    <span className="text-[9px] font-bold">Enter amount first</span>
                                  </div>
                                )}
                              </div>

                              <div className="space-y-1 w-full max-w-xs">
                                {enteredAmount > 0 && (
                                  <div className="flex flex-col items-center">
                                    <div className="text-xs font-black text-slate-800">
                                      ₹{enteredAmount.toLocaleString('en-IN')}
                                    </div>
                                    <div className="text-[9px] font-semibold text-emerald-700">
                                      Amount included in QR
                                    </div>
                                  </div>
                                )}
                                {isTrustUpi && (
                                  <div className="text-[10px] font-bold text-[#0A3C6E]">
                                    {TRUST_UPI_NAME} · {TRUST_UPI_PHONE}
                                  </div>
                                )}
                                <div className="flex items-center justify-center gap-1 bg-slate-50 border border-slate-100 rounded-lg py-0.5 px-2.5 w-fit mx-auto">
                                  <span className="font-mono text-[9px] text-slate-600 font-semibold">{currentUpiId}</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard.writeText(currentUpiId);
                                      setCreditCopied(true);
                                      setTimeout(() => setCreditCopied(false), 2000);
                                    }}
                                    className="text-slate-400 hover:text-blue-600 p-0.5 rounded transition-all cursor-pointer"
                                    title="Copy UPI ID"
                                  >
                                    {creditCopied ? <Check size={10} className="text-emerald-500" /> : <Copy size={10} />}
                                  </button>
                                </div>
                                {creditCopied && (
                                  <p className="text-[8px] text-emerald-600 font-extrabold uppercase tracking-wider">
                                    Copied!
                                  </p>
                                )}
                              </div>
                            </div>
                          ) : null}
                        </div>
                      );
                    })()}
                  </>
                )}

                {paymentError && (
                  <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-1.5">
                    <AlertCircle size={14} className="shrink-0" />
                    <span>{paymentError}</span>
                  </div>
                )}

                <div className="flex items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={isSubmittingPayment}
                    onClick={() => setPaymentModal(null)}
                    className="px-5 py-2.5 bg-slate-100 text-slate-600 rounded-xl font-bold text-xs sm:text-sm hover:bg-slate-200 transition-all cursor-pointer disabled:opacity-60"
                  >
                    Cancel
                  </button>
                  {isReturnMode ? (
                    <button
                      type="button"
                      disabled={isInvalidReturn || isSubmittingPayment}
                      onClick={() => void handleRecordCouponReturn()}
                      className="flex-1 px-4 py-2.5 text-white rounded-xl font-black text-xs sm:text-sm transition-all shadow-md bg-indigo-600 hover:bg-indigo-700 shadow-indigo-600/20 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none"
                    >
                      {isSubmittingPayment && <Loader2 size={14} className="animate-spin" />}
                      <span>
                        {isInvalidReturn
                          ? 'Enter Returned Coupons'
                          : `Return ${retTotalCoupons} Coupon${retTotalCoupons === 1 ? '' : 's'} (₹${retValue.toLocaleString('en-IN')})`}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isInvalidAmount || isSubmittingPayment}
                      onClick={() => void handleRecordPayment()}
                      className={cn(
                        "flex-1 px-4 py-2.5 text-white rounded-xl font-black text-xs sm:text-sm transition-all shadow-md flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none",
                        isFullSettlement
                          ? "bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/20"
                          : "bg-blue-600 hover:bg-blue-700 shadow-blue-600/20"
                      )}
                    >
                      {isSubmittingPayment && <Loader2 size={14} className="animate-spin" />}
                      <span>
                        {isInvalidAmount
                          ? 'Enter Valid Amount'
                          : isFullSettlement
                            ? `Settle Full ₹${enteredAmount.toLocaleString('en-IN')}`
                            : `Settle ₹${enteredAmount.toLocaleString('en-IN')} (Partial)`}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      <ConfirmationModal
        isOpen={!!deleteId}
        onClose={() => setDeleteId(null)}
        onConfirm={() => {
          if (deleteId && onDelete) {
            onDelete([deleteId]);
          }
          setDeleteId(null);
        }}
        title="Delete Credit Transaction"
        message="Are you sure you want to delete this transaction? This action cannot be undone."
        confirmText="Delete"
        variant="danger"
      />
    </div>
  );
};

const IndianRupee = ({ size }: { size: number }) => (
  <span style={{ fontSize: size, fontWeight: 'bold' }}>₹</span>
);

export default CreditManagement;
