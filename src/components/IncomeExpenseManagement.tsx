import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { 
  Plus, 
  Minus, 
  TrendingUp, 
  TrendingDown, 
  Trash2, 
  Edit2,
  Calendar, 
  Tag, 
  IndianRupee,
  Search,
  Filter,
  CheckCircle2,
  Save,
  FileText,
  Download,
  Eye,
  EyeOff,
  Loader2,
  X,
  Upload,
  AlertCircle,
  Printer,
  Calculator,
  Gift,
  ArrowUpRight
} from 'lucide-react';
import { IncomeExpense, EntryType } from '@/types';
import { PrizeCashIncomeEntry, PRIZE_INCOME_CATEGORY } from '@/lib/prizeSync';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import Papa from 'papaparse';
import { uploadFile, deleteFileFromStorage } from '../lib/storage';
import { auth } from '../lib/firebase';
import ConfirmationModal from './ConfirmationModal';
import AmountCalculatorModal from './AmountCalculatorModal';
import AnimatedNumber from './AnimatedNumber';

type CombinedLedgerEntry = IncomeExpense | PrizeCashIncomeEntry;

function isPrizeCashEntry(entry: CombinedLedgerEntry): entry is PrizeCashIncomeEntry {
  return 'isPrizeCash' in entry && entry.isPrizeCash === true;
}

interface IncomeExpenseManagementProps {
  entries: IncomeExpense[];
  prizeIncomeEntries?: PrizeCashIncomeEntry[];
  onOpenPrizeCollection?: () => void;
  onAddEntry: (entry: Omit<IncomeExpense, 'id'>) => void;
  onUpdateEntry?: (id: string, updates: Partial<IncomeExpense>) => void;
  onDeleteEntry: (ids: string[]) => void;
  permissions?: {
    canAdd: boolean;
    canEdit: boolean;
    canDelete: boolean;
  };
}

const IncomeExpenseManagement: React.FC<IncomeExpenseManagementProps> = ({ 
  entries = [], 
  prizeIncomeEntries = [],
  onOpenPrizeCollection,
  onAddEntry, 
  onUpdateEntry,
  onDeleteEntry,
  permissions
}) => {
  const [showForm, setShowForm] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<'ALL' | EntryType>('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [filterCategory, setFilterCategory] = useState('ALL');
  const [deleteIds, setDeleteIds] = useState<string[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const getTodayISTStr = () => {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  };

  const [formData, setFormData] = useState({
    description: '',
    amount: '',
    type: 'EXPENSE' as EntryType,
    category: '',
    date: getTodayISTStr(),
    receiptUrl: '',
    receiptName: ''
  });
  const [isUploadingReceipt, setIsUploadingReceipt] = useState(false);
  const [isCalculatorOpen, setIsCalculatorOpen] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittingError, setSubmittingError] = useState<string | null>(null);
  const [previewReceipt, setPreviewReceipt] = useState<{
    url: string;
    name: string;
    description?: string;
    amount?: number;
    date?: string;
    type?: EntryType;
  } | null>(null);
  const [imageLoadError, setImageLoadError] = useState(false);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);

  useEffect(() => {
    setImageLoadError(false);
    let activeBlobUrl: string | null = null;

    if (previewReceipt?.url && previewReceipt.url.startsWith('data:')) {
      try {
        const [meta, base64Data] = previewReceipt.url.split(',');
        if (meta && base64Data) {
          const mimeMatch = meta.match(/data:([^;]+)/);
          const mimeType = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
          const byteChars = atob(base64Data);
          const byteNumbers = new Array(byteChars.length);
          for (let i = 0; i < byteChars.length; i++) {
            byteNumbers[i] = byteChars.charCodeAt(i);
          }
          const blob = new Blob([new Uint8Array(byteNumbers)], { type: mimeType });
          activeBlobUrl = URL.createObjectURL(blob);
          setPreviewBlobUrl(activeBlobUrl);
        } else {
          setPreviewBlobUrl(null);
        }
      } catch (err) {
        console.warn('Could not convert data URL to blob URL for preview:', err);
        setPreviewBlobUrl(null);
      }
    } else {
      setPreviewBlobUrl(null);
    }

    return () => {
      if (activeBlobUrl) {
        URL.revokeObjectURL(activeBlobUrl);
      }
    };
  }, [previewReceipt]);

  useEffect(() => {
    if (!previewReceipt) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewReceipt(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewReceipt]);

  const isPdfReceipt = (receipt: { url: string; name: string }) => {
    const lowerUrl = receipt.url.toLowerCase();
    const lowerName = receipt.name.toLowerCase();
    return lowerUrl.startsWith('data:application/pdf') || lowerName.endsWith('.pdf') || lowerUrl.includes('.pdf?');
  };

  const handleDownloadReceipt = async () => {
    if (!previewReceipt) return;
    const fileName = previewReceipt.name || 'receipt';
    try {
      const targetHref = previewBlobUrl || previewReceipt.url;
      if (previewReceipt.url.startsWith('http')) {
        const res = await fetch(previewReceipt.url);
        const blob = await res.blob();
        const objUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = objUrl;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(objUrl), 2000);
      } else {
        const link = document.createElement('a');
        link.href = targetHref;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        link.remove();
      }
    } catch (err) {
      const link = document.createElement('a');
      link.href = previewBlobUrl || previewReceipt.url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
    }
  };

  const handleReceiptUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setSubmittingError(null);
    setIsUploadingReceipt(true);
    try {
      if (file.size > 5 * 1024 * 1024) {
        setSubmittingError("Maximum attachment size: 5MB to ensure optimal performance.");
        setIsUploadingReceipt(false);
        return;
      }

      if (auth.currentUser) {
        // If logged in, upload directly to Firebase Cloud Storage
        const fileExtension = file.name.split('.').pop() || 'png';
        const storagePath = `receipts/${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${fileExtension}`;
        
        try {
          const downloadUrl = await uploadFile(file, storagePath);

          // Delete previous receipt image if it was a storage upload
          if (formData.receiptUrl && formData.receiptUrl.includes('firebasestorage')) {
            await deleteFileFromStorage(formData.receiptUrl);
          }

          setFormData(prev => ({
            ...prev,
            receiptUrl: downloadUrl,
            receiptName: file.name
          }));
          setIsUploadingReceipt(false);
        } catch (err: any) {
          console.warn("Cloud Storage receipt upload failed or timed out, falling back to local base64 representation:", err);
          
          // Fall back gracefully to direct local base64 reader so user is never blocked by storage bucket rules
          const reader = new FileReader();
          reader.onloadend = () => {
            setFormData(prev => ({
              ...prev,
              receiptUrl: reader.result as string,
              receiptName: file.name
            }));
            setIsUploadingReceipt(false);
          };
          reader.readAsDataURL(file);
        }
      } else {
        // Local offline base64 fallback
        const reader = new FileReader();
        reader.onloadend = () => {
          setFormData(prev => ({
            ...prev,
            receiptUrl: reader.result as string,
            receiptName: file.name
          }));
          setIsUploadingReceipt(false);
        }
        reader.readAsDataURL(file);
      }
    } catch (err: any) {
      console.error("Receipt upload failed:", err);
      setSubmittingError("Failed to process attachment file: " + (err.message || err));
      setIsUploadingReceipt(false);
    }
  };

  const handleDeleteReceipt = async () => {
    if (formData.receiptUrl && formData.receiptUrl.includes('firebasestorage')) {
      try {
        await deleteFileFromStorage(formData.receiptUrl);
      } catch (e) {
        console.warn("Could not delete from storage bucket:", e);
      }
    }

    setFormData(prev => ({
      ...prev,
      receiptUrl: '',
      receiptName: ''
    }));
  };
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isCollapsedMode, setIsCollapsedMode] = useState(true);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const toggleExpand = (id: string) => {
    const newSet = new Set(expandedIds);
    if (newSet.has(id)) {
      newSet.delete(id);
    } else {
      newSet.add(id);
    }
    setExpandedIds(newSet);
  };

  const allEntries: CombinedLedgerEntry[] = [
    ...(entries || []),
    ...(prizeIncomeEntries || []),
  ];

  const prizeIncomeTotal = (prizeIncomeEntries || [])
    .reduce((acc, e) => acc + (Number(e.amount) || 0), 0);

  const totalIncome = allEntries
    .filter(e => e.type === 'INCOME')
    .reduce((acc, e) => acc + (Number(e.amount) || 0), 0);

  const totalExpense = allEntries
    .filter(e => e.type === 'EXPENSE')
    .reduce((acc, e) => acc + (Number(e.amount) || 0), 0);

  const balance = totalIncome - totalExpense;

  const categories = Array.from(new Set(allEntries.map(e => e.category).filter(Boolean)));

  const handleEdit = (entry: IncomeExpense) => {
    setFormData({
      description: entry.description,
      amount: entry.amount.toString(),
      type: entry.type,
      category: entry.category || '',
      date: entry.date.split('T')[0],
      receiptUrl: entry.receiptUrl || '',
      receiptName: entry.receiptName || ''
    });
    setEditingId(entry.id);
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const filteredEntries = allEntries
    .filter(e => {
      const matchesSearch = e.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          (e.category?.toLowerCase() || '').includes(searchTerm.toLowerCase());
      const matchesType = filterType === 'ALL' || e.type === filterType;
      
      const entryDate = new Date(e.date).getTime();
      const matchesStartDate = !startDate || entryDate >= new Date(startDate).getTime();
      const matchesEndDate = !endDate || entryDate <= new Date(endDate).getTime() + 86400000; // Include full day
      
      const matchesCategory = filterCategory === 'ALL' || e.category === filterCategory;

      return matchesSearch && matchesType && matchesStartDate && matchesEndDate && matchesCategory;
    })
    .sort((a, b) => {
      const dateA = a.date ? new Date(a.date).getTime() : 0;
      const dateB = b.date ? new Date(b.date).getTime() : 0;
      const valA = isNaN(dateA) ? 0 : dateA;
      const valB = isNaN(dateB) ? 0 : dateB;
      if (valB !== valA) return valB - valA;
      return (b.id || '').localeCompare(a.id || '');
    });

  const deletableFilteredEntries = filteredEntries.filter(e => !isPrizeCashEntry(e));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.description || !formData.amount) return;

    const parsedAmount = Number(formData.amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setSubmittingError('Please enter a valid amount greater than 0.');
      return;
    }

    setIsSubmitting(true);
    setSubmittingError(null);

    const now = new Date();
    const pad = (num: number, size: number = 2) => String(num).padStart(size, '0');
    const timeStr = `T${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}.${pad(now.getMilliseconds(), 3)}`;
    const finalDateStr = new Date(formData.date + timeStr).toISOString();

    try {
      if (editingId && onUpdateEntry) {
         await onUpdateEntry(editingId, {
          description: formData.description,
          amount: Number(formData.amount),
          type: formData.type,
          category: formData.category,
          date: finalDateStr,
          receiptUrl: formData.receiptUrl || undefined,
          receiptName: formData.receiptName || undefined
        });
        setEditingId(null);
      } else {
        await onAddEntry({
          description: formData.description,
          amount: Number(formData.amount),
          type: formData.type,
          category: formData.category,
          date: finalDateStr,
          receiptUrl: formData.receiptUrl || undefined,
          receiptName: formData.receiptName || undefined
        });
      }

      setFormData({
        description: '',
        amount: '',
        type: 'EXPENSE',
        category: '',
        date: getTodayISTStr(),
        receiptUrl: '',
        receiptName: ''
      });
      setShowForm(false);
      setShowSuccess(true);
      setTimeout(() => setShowSuccess(false), 3000);
    } catch (err: any) {
      console.error("Failed to save Income & Expense entry:", err);
      setSubmittingError(err?.message || "Verify your connection. Ensure all data fields are populated correctly.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const exportPDF = () => {
    const doc = new jsPDF({
      orientation: 'p',
      unit: 'mm',
      format: 'a4',
      putOnlyUsedFonts: true
    });
    
    const totalIncome = filteredEntries.filter(e => e.type === 'INCOME').reduce((acc, e) => acc + e.amount, 0);
    const totalExpense = filteredEntries.filter(e => e.type === 'EXPENSE').reduce((acc, e) => acc + e.amount, 0);
    const netAmount = totalIncome - totalExpense;
    const ledgerCount = filteredEntries.length;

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
    doc.text(`INCOME & EXPENDITURE CASH LEDGER  |  Generated on ${format(new Date(), 'dd MMMM yyyy, hh:mm a')}   |   Scope: All Logged Cash Accounts (${ledgerCount} Record${ledgerCount === 1 ? '' : 's'})`, 22, 24);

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

    // Card 1: Total Earnings / Inflow
    drawSummaryCard(
      14, 
      startY, 
      cardWidth, 
      cardHeight, 
      [230, 244, 234], // light green (#e6f4ea)
      [52, 211, 153], 
      "TOTAL INCOME INFLOW", 
      `₹${totalIncome.toLocaleString('en-IN')}`, 
      [4, 120, 87], 
      [6, 95, 70]
    );

    // Card 2: Total spending / Outflow
    drawSummaryCard(
      14 + (cardWidth + cardGap), 
      startY, 
      cardWidth, 
      cardHeight, 
      [252, 232, 230], // light red (#fce8e6)
      [252, 165, 165], 
      "TOTAL EXPENDITURES", 
      `₹${totalExpense.toLocaleString('en-IN')}`, 
      [185, 28, 28], 
      [153, 27, 27]
    );

    // Card 3: Net Cash Balance
    drawSummaryCard(
      14 + 2 * (cardWidth + cardGap), 
      startY, 
      cardWidth, 
      cardHeight, 
      netAmount >= 0 ? [234, 244, 255] : [254, 243, 199], // blue vs amber
      netAmount >= 0 ? [147, 197, 253] : [252, 211, 77], 
      "NET SURPLUS POSITION", 
      `₹${netAmount.toLocaleString('en-IN')}`, 
      netAmount >= 0 ? [29, 78, 216] : [180, 83, 9], 
      netAmount >= 0 ? [30, 58, 138] : [146, 64, 14]
    );

    // Card 4: Ledger volume counts
    drawSummaryCard(
      14 + 3 * (cardWidth + cardGap), 
      startY, 
      cardWidth, 
      cardHeight, 
      [248, 250, 252], // slate-50
      [203, 213, 225], 
      "TOTAL LEDGER ITEMS", 
      `${ledgerCount} Entry`, 
      [100, 116, 139], 
      [15, 23, 42]
    );

    // 3. Prepare table rows
    const tableData = [
      ...filteredEntries.map(e => [
        format(new Date(e.date), 'dd.MM.yyyy'),
        e.description,
        e.category || '-',
        e.type === 'INCOME' ? 'INCOME' : 'EXPENSE',
        `Rs. ${e.amount.toLocaleString('en-IN')}`
      ]),
      [
        'TOTAL SUMMARY',
        `Total Incomes: Rs. ${totalIncome.toLocaleString('en-IN')}  |  Total Expenses: Rs. ${totalExpense.toLocaleString('en-IN')}`,
        '',
        '',
        `Net Balance: Rs. ${netAmount.toLocaleString('en-IN')}`
      ]
    ];

    autoTable(doc, {
      head: [['Date', 'Description / Transaction Particulars', 'Category', 'Flow Type', 'Amount']],
      body: tableData,
      startY: startY + cardHeight + 8,
      theme: 'grid',
      margin: { left: 14, right: 14, top: 30, bottom: 25 },
      headStyles: {
        fillColor: [15, 23, 42], // slate-900
        textColor: [255, 255, 255],
        fontSize: 8,
        fontStyle: 'bold',
        halign: 'left',
        valign: 'middle',
      },
      columnStyles: {
        0: { cellWidth: 22, halign: 'center' }, // Date
        1: { cellWidth: 65, fontStyle: 'bold' }, // Description
        2: { cellWidth: 35 }, // Category
        3: { cellWidth: 25, halign: 'center' }, // Type (INCOME / EXPENSE)
        4: { cellWidth: 35, halign: 'right' }, // Amount
      }, // Sum of column widths = 22 + 65 + 35 + 25 + 35 = 182mm (Perfect fit for A4 width: 210mm - 28mm margins = 182mm)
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
          // Color flow types nicely
          if (data.column.index === 3) {
            const flowType = data.row.raw[3];
            if (flowType === 'INCOME') {
              data.cell.styles.fillColor = [230, 244, 234]; // green
              data.cell.styles.textColor = [16, 124, 65]; 
              data.cell.styles.fontStyle = 'bold';
            } else {
              data.cell.styles.fillColor = [252, 232, 230]; // red
              data.cell.styles.textColor = [185, 28, 28];
              data.cell.styles.fontStyle = 'bold';
            }
          }
          // Make amount columns clear & premium
          if (data.column.index === 4) {
            data.cell.styles.fontStyle = 'bold';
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
        
        doc.text(`Official Income & Expenditure Ledger Statement • 2026`, 14, 283);
        
        const pageText = `Page ${data.pageNumber} of ${pageCount}`;
        doc.text(pageText, 196 - doc.getTextWidth(pageText), 283);
      }
    });

    doc.save(`income_expense_${format(new Date(), 'yyyyMMdd_HHmmss')}.pdf`);
  };

  const exportCSV = () => {
    const csvData = filteredEntries.map(e => ({
      Date: format(new Date(e.date), 'dd.MM.yyyy'),
      Description: e.description,
      Category: e.category || '',
      Type: e.type,
      Amount: e.amount
    }));

    const csv = Papa.unparse(csvData);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `income_expense_${format(new Date(), 'yyyy-MM-dd')}.csv`);
    link.style.visibility = 'hidden';
    link.click();
    if (link.parentNode) {
      link.parentNode.removeChild(link);
    }
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === deletableFilteredEntries.length && deletableFilteredEntries.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(deletableFilteredEntries.map(e => e.id)));
    }
  };

  const toggleSelect = (id: string) => {
    const newSet = new Set(selectedIds);
    if (newSet.has(id)) {
      newSet.delete(id);
    } else {
      newSet.add(id);
    }
    setSelectedIds(newSet);
  };

  return (
    <div className="space-y-4 md:space-y-6 animate-in fade-in duration-500">
      {permissions && !permissions.canAdd && (
        <div className="bg-amber-50 border border-amber-200 text-amber-800 p-3.5 rounded-xl flex items-center gap-2.5 text-xs font-semibold">
          <AlertCircle size={16} className="text-amber-600 shrink-0" />
          <span>Adding entries has been disabled by the Primary Admin.</span>
        </div>
      )}

      {permissions && !permissions.canEdit && editingId && (
        <div className="bg-amber-50 border border-amber-200 text-amber-800 p-3.5 rounded-xl flex items-center gap-2.5 text-xs font-semibold">
          <AlertCircle size={16} className="text-amber-600 shrink-0" />
          <span>Editing entries has been disabled by the Primary Admin.</span>
        </div>
      )}

      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 md:gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight">Income & Expense</h1>
          <p className="text-slate-500 font-semibold text-xs mt-0.5">Manage your daily cash flow</p>
        </div>
        <div className="flex items-center gap-1.5">
          {selectedIds.size > 0 && (
            <button 
              disabled={permissions?.canDelete === false}
              onClick={() => permissions?.canDelete !== false && setDeleteIds(Array.from(selectedIds))}
              className={cn(
                "p-2 border rounded-lg md:rounded-xl transition-all font-bold text-xs flex items-center gap-1",
                permissions?.canDelete === false
                  ? "bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed opacity-55"
                  : "bg-rose-50 border-rose-200 text-rose-600 hover:bg-rose-100 cursor-pointer"
              )}
            >
              <Trash2 size={14} />
              <span>Delete ({selectedIds.size})</span>
            </button>
          )}
          <button 
            onClick={exportCSV}
            className="p-2 bg-white border border-slate-200 rounded-lg md:rounded-xl text-slate-600 hover:bg-slate-50 transition-all shadow-sm active:scale-95 cursor-pointer"
            title="Export CSV"
          >
            <Download size={14} />
          </button>
          <button 
            onClick={() => window.print()}
            className="p-2 bg-white border border-slate-200 rounded-lg md:rounded-xl text-slate-600 hover:bg-slate-50 transition-all shadow-sm active:scale-95 cursor-pointer"
            title="Print Ledger"
          >
            <Printer size={14} />
          </button>
          <button 
            disabled={permissions?.canAdd === false}
            onClick={() => permissions?.canAdd !== false && setShowForm(!showForm)}
            className={cn(
              "px-3 py-1.5 rounded-lg md:rounded-xl transition-all shadow-md active:scale-95 flex items-center gap-1 font-bold text-xs",
              permissions?.canAdd === false
                ? "bg-slate-100 border border-slate-200 text-slate-400 cursor-not-allowed opacity-55 shadow-none"
                : (showForm ? "bg-slate-150 text-slate-600 border border-slate-200 cursor-pointer" : "bg-blue-600 text-white shadow-blue-600/10 cursor-pointer")
            )}
          >
            {showForm ? <Minus size={14} /> : <Plus size={14} />}
            <span>{showForm ? "Cancel" : "Add Entry"}</span>
          </button>
        </div>
      </header>

      {showSuccess && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 p-2.5 rounded-lg flex items-center gap-2 animate-in fade-in zoom-in duration-300">
          <CheckCircle2 size={16} />
          <span className="font-bold text-xs">Entry added successfully!</span>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3 items-stretch">
        <div className="bg-[#015609] p-2.5 sm:p-3.5 rounded-xl text-white shadow-sm flex flex-col justify-between min-w-0">
          <div className="flex items-center justify-between gap-1 mb-1">
            <TrendingUp size={14} className="text-emerald-100 shrink-0 sm:w-4 sm:h-4" />
            <span className="text-[8px] sm:text-[9px] font-black uppercase tracking-wider bg-white/15 px-1.5 py-0.5 rounded shrink-0">Income</span>
          </div>
          <h2 className="text-sm sm:text-xl font-black leading-tight tabular-nums truncate">
            <AnimatedNumber value={totalIncome} prefix="₹" />
          </h2>
          <div className="mt-1 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
            <p className="text-emerald-100/80 text-[8px] sm:text-[10px] font-bold uppercase tracking-wider truncate">Total Earnings</p>
            {prizeIncomeTotal > 0 && (
              <button
                type="button"
                onClick={() => {
                  setFilterType('INCOME');
                  setFilterCategory(prev => prev === PRIZE_INCOME_CATEGORY ? 'ALL' : PRIZE_INCOME_CATEGORY);
                }}
                className="inline-flex items-center gap-1 bg-white/15 hover:bg-white/25 text-white text-[8px] sm:text-[9px] font-bold px-1.5 py-0.5 rounded-md w-fit max-w-full transition cursor-pointer shrink-0"
                title="Filter Prize Income entries"
              >
                <Gift size={9} className="shrink-0" />
                <span className="truncate">Prize: ₹{prizeIncomeTotal.toLocaleString('en-IN')}</span>
              </button>
            )}
          </div>
        </div>

        <div className="bg-[#890522] p-2.5 sm:p-3.5 rounded-xl text-white shadow-sm flex flex-col justify-between min-w-0">
          <div className="flex items-center justify-between gap-1 mb-1">
            <TrendingDown size={14} className="text-rose-100 shrink-0 sm:w-4 sm:h-4" />
            <span className="text-[8px] sm:text-[9px] font-black uppercase tracking-wider bg-white/15 px-1.5 py-0.5 rounded shrink-0">Expense</span>
          </div>
          <h2 className="text-sm sm:text-xl font-black leading-tight tabular-nums truncate">
            <AnimatedNumber value={totalExpense} prefix="₹" />
          </h2>
          <div className="mt-1 flex items-center min-w-0">
            <p className="text-rose-100/80 text-[8px] sm:text-[10px] font-bold uppercase tracking-wider truncate">Total Spending</p>
          </div>
        </div>

        <div className={cn(
          "p-2.5 sm:p-3.5 rounded-xl text-white shadow-sm flex flex-col justify-between min-w-0",
          balance >= 0 ? "bg-[#024e7b]" : "bg-slate-800"
        )}>
          <div className="flex items-center justify-between gap-1 mb-1">
            <IndianRupee size={14} className="text-white/75 shrink-0 sm:w-4 sm:h-4" />
            <span className="text-[8px] sm:text-[9px] font-black uppercase tracking-wider bg-white/15 px-1.5 py-0.5 rounded shrink-0">Balance</span>
          </div>
          <h2 className="text-sm sm:text-xl font-black leading-tight tabular-nums truncate">
            <AnimatedNumber value={balance} prefix="₹" />
          </h2>
          <div className="mt-1 flex items-center min-w-0">
            <p className="text-white/75 text-[8px] sm:text-[10px] font-bold uppercase tracking-wider truncate">Net Cash Flow</p>
          </div>
        </div>
      </div>

      {showForm && (
        <div className="bg-white p-4 rounded-xl md:rounded-2xl border border-slate-100 shadow-lg animate-in slide-in-from-top-4 duration-300">
          <form onSubmit={handleSubmit} className="space-y-4">
            {submittingError && (
              <div className="bg-rose-50 border border-rose-200 text-rose-700 p-3 rounded-xl flex items-center gap-2.5 text-xs font-semibold leading-tight animate-in shake duration-300">
                <AlertCircle size={16} className="text-rose-600 shrink-0" />
                <span>{submittingError}</span>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-600 ml-1 uppercase tracking-wider">Type</label>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, type: 'INCOME' })}
                    className={cn(
                      "flex-1 py-1.5 rounded-lg font-bold text-xs transition-all border-2 cursor-pointer",
                      formData.type === 'INCOME' 
                        ? "bg-emerald-50 border-emerald-500 text-emerald-700" 
                        : "bg-white border-slate-100 text-slate-400"
                    )}
                  >
                    Income
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, type: 'EXPENSE' })}
                    className={cn(
                      "flex-1 py-1.5 rounded-lg font-bold text-xs transition-all border-2 cursor-pointer",
                      formData.type === 'EXPENSE' 
                        ? "bg-rose-50 border-rose-500 text-rose-700" 
                        : "bg-white border-slate-100 text-slate-400"
                    )}
                  >
                    Expense
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-600 ml-0.5 uppercase tracking-wider block">
                  Amount
                </label>
                <div className="flex items-center gap-2.5">
                  <div className="flex-1 flex items-center gap-1.5 border-b-2 border-teal-500 focus-within:border-teal-600 pb-1.5 pt-1 bg-transparent transition-colors">
                    <span className="text-teal-600 font-bold text-sm select-none">₹</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={formData.amount}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (/^\d*(\.\d{0,2})?$/.test(raw)) {
                          setFormData({ ...formData, amount: raw });
                        }
                      }}
                      className="w-full bg-transparent outline-none text-sm font-bold text-slate-900 tabular-nums placeholder:text-slate-300"
                      placeholder="0"
                      aria-label="Amount"
                      required
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsCalculatorOpen(true)}
                    className="w-8 h-8 rounded-full bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center shadow-sm transition active:scale-95 shrink-0 cursor-pointer"
                    title="Open calculator"
                    aria-label="Open amount calculator"
                  >
                    <Calculator size={15} />
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-600 ml-1 uppercase tracking-wider">Description</label>
                <input 
                  type="text"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-xs font-semibold text-slate-900"
                  placeholder="e.g., Office Rent, Sales Commission"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-600 ml-1 uppercase tracking-wider">Category (Optional)</label>
                <div className="relative">
                  <Tag className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                  <input 
                    type="text"
                    value={formData.category}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                    className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-xs font-semibold text-slate-900"
                    placeholder="e.g., Rent, Salary, Sale"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-600 ml-1 uppercase tracking-wider">Date</label>
                <div className="relative">
                  <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                  <input 
                    type="date"
                    value={formData.date}
                    onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                    className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-xs font-semibold text-slate-900"
                    required
                  />
                </div>
              </div>
            </div>

            {/* Receipt Attachment Section */}
            <div className="bg-slate-50/50 p-4 rounded-xl border border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4 mt-2">
              <div className="space-y-0.5">
                <span className="text-[10px] font-bold text-slate-700 block uppercase tracking-wider">Receipt / Attachment (Optional)</span>
                <p className="text-slate-450 text-[10px] font-medium leading-relaxed">
                  Securely upload bill invoice, cash proof, or digital receipt onto the Cloud.
                </p>
              </div>
              
              <div className="flex items-center gap-3">
                {isUploadingReceipt ? (
                  <div className="flex items-center gap-2 text-xs font-bold text-blue-600 bg-blue-50/50 px-3 py-2 rounded-xl">
                    <Loader2 size={13} className="animate-spin" />
                    <span className="text-[10px]">Cloud Uploading...</span>
                  </div>
                ) : formData.receiptUrl ? (
                  <div className="flex items-center gap-2 bg-emerald-50 text-emerald-800 border border-emerald-100/60 px-3 py-1.5 rounded-xl text-xs font-bold shadow-sm">
                    <span className="max-w-[130px] truncate text-[11px] font-black">{formData.receiptName || 'Receipt'}</span>
                    <button
                      type="button"
                      onClick={() => setPreviewReceipt({
                        url: formData.receiptUrl,
                        name: formData.receiptName || 'Receipt Attachment',
                        description: formData.description || 'Receipt Preview',
                        amount: formData.amount ? Number(formData.amount) : undefined,
                        date: formData.date,
                        type: formData.type,
                      })}
                      className="text-blue-600 hover:text-blue-700 transition cursor-pointer"
                      title="Preview attachment"
                    >
                      <Eye size={13} />
                    </button>
                    <button 
                      type="button"
                      onClick={handleDeleteReceipt}
                      className="text-rose-500 hover:text-rose-700 transition cursor-pointer"
                      title="Remove attachment"
                    >
                      <X size={13} />
                    </button>
                  </div>
                ) : (
                  <div>
                    <input 
                      type="file"
                      id="receipt-file-input"
                      onChange={handleReceiptUpload}
                      className="hidden"
                      accept="image/*,application/pdf"
                    />
                    <button
                      type="button"
                      onClick={() => document.getElementById('receipt-file-input')?.click()}
                      className="bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 px-3.5 py-1.5 rounded-xl font-bold text-[11px] flex items-center gap-1.5 transition cursor-pointer shadow-sm"
                    >
                      <Upload size={12} />
                      <span>Upload Receipt</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            <button 
              type="submit"
              disabled={isSubmitting || (editingId ? (permissions?.canEdit === false) : (permissions?.canAdd === false))}
              className={cn(
                "w-full py-2.5 rounded-lg font-bold shadow-md transition-all active:scale-95 text-xs cursor-pointer flex items-center justify-center gap-2",
                (isSubmitting || (editingId ? (permissions?.canEdit === false) : (permissions?.canAdd === false)))
                  ? "bg-slate-300 border border-slate-400 cursor-not-allowed opacity-50 shadow-none text-slate-500"
                  : "bg-blue-600 hover:bg-blue-700 text-white shadow-blue-600/15"
              )}
            >
              {isSubmitting && <Loader2 size={14} className="animate-spin" />}
              <span>{isSubmitting ? 'Saving Entry...' : (editingId ? 'Update Entry' : 'Save Entry')}</span>
            </button>
          </form>
        </div>
      )}

      {/* Search & Filter */}
      <div className="space-y-2">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
            <input 
              type="text"
              placeholder="Search entries..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-lg md:rounded-xl focus:ring-2 focus:ring-blue-500 outline-none text-xs shadow-sm"
            />
          </div>
          <div className="flex gap-1 flex-wrap">
            {(['ALL', 'INCOME', 'EXPENSE'] as const).map((type) => (
              <button
                key={type}
                onClick={() => setFilterType(type)}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-[10px] md:text-xs font-extrabold transition-all border cursor-pointer",
                  filterType === type 
                    ? "bg-slate-900 border-slate-900 text-white" 
                    : "bg-white border-slate-200 text-slate-500 hover:bg-slate-50"
                )}
              >
                {type}
              </button>
            ))}
            {prizeIncomeEntries.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (filterCategory === PRIZE_INCOME_CATEGORY) {
                    setFilterCategory('ALL');
                  } else {
                    setFilterType('ALL');
                    setFilterCategory(PRIZE_INCOME_CATEGORY);
                  }
                }}
                className={cn(
                  "px-2.5 py-1.5 rounded-lg text-[10px] md:text-xs font-extrabold transition-all border cursor-pointer inline-flex items-center gap-1",
                  filterCategory === PRIZE_INCOME_CATEGORY
                    ? "bg-amber-500 border-amber-600 text-white shadow-xs"
                    : "bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100"
                )}
              >
                <Gift size={12} />
                <span>Prize Income ({prizeIncomeEntries.length})</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5 sm:gap-2 bg-white p-1.5 sm:p-2 rounded-xl border border-slate-100 shadow-sm">
          <div className="relative min-w-0">
            <Calendar className="absolute left-2 sm:left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={11} />
            <input 
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full min-w-0 pl-6 sm:pl-8 pr-1 sm:pr-2 py-1.5 sm:py-1 bg-slate-50 border border-slate-200 rounded-lg text-[9.5px] sm:text-xs font-semibold focus:ring-2 focus:ring-blue-500 outline-none"
              placeholder="Start Date"
              aria-label="Start Date"
            />
          </div>
          <div className="relative min-w-0">
            <Calendar className="absolute left-2 sm:left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={11} />
            <input 
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full min-w-0 pl-6 sm:pl-8 pr-1 sm:pr-2 py-1.5 sm:py-1 bg-slate-50 border border-slate-200 rounded-lg text-[9.5px] sm:text-xs font-semibold focus:ring-2 focus:ring-blue-500 outline-none"
              placeholder="End Date"
              aria-label="End Date"
            />
          </div>
          <div className="relative min-w-0">
            <Tag className="absolute left-2 sm:left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={11} />
            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              aria-label="Filter by category"
              className="w-full min-w-0 pl-6 sm:pl-8 pr-1.5 sm:pr-2 py-1.5 sm:py-1 bg-slate-50 border border-slate-200 rounded-lg text-[9.5px] sm:text-xs font-semibold focus:ring-2 focus:ring-blue-500 outline-none appearance-none cursor-pointer truncate"
            >
              <option value="ALL">All Categories</option>
              {categories.map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {deletableFilteredEntries.length > 0 && (
          <button 
            onClick={toggleSelectAll}
            className="px-2 py-1 bg-slate-100 font-extrabold text-[10px] text-slate-650 rounded-md hover:bg-slate-200 transition-all shadow-sm cursor-pointer"
          >
            {selectedIds.size === deletableFilteredEntries.length ? 'Deselect All' : 'Select All'}
          </button>
        )}
      </div>

      {/* Entries List */}
      <div className="space-y-2">
        {filteredEntries.length === 0 ? (
          <div className="text-center py-8 bg-white rounded-2xl border border-dashed border-slate-200">
            <div className="bg-slate-50 w-10 h-10 rounded-full flex items-center justify-center mx-auto mb-2 text-slate-300">
              <Filter size={18} />
            </div>
            <p className="text-slate-400 font-bold text-xs">No entries found</p>
          </div>
        ) : (
          filteredEntries.map((entry) => {
            const isPrizeCash = isPrizeCashEntry(entry);
            const isExpanded = !isCollapsedMode || expandedIds.has(entry.id);
            return (
              <div 
                key={entry.id}
                className={cn(
                  "bg-white p-3 md:p-4 rounded-xl md:rounded-2xl border transition-all relative overflow-hidden group/card",
                  isCollapsedMode ? "cursor-pointer hover:border-blue-200" : "",
                  isPrizeCash
                    ? "border-amber-200/90 bg-amber-50/20 shadow-sm"
                    : isExpanded ? "border-slate-200 shadow-sm" : "border-slate-100 shadow-sm"
                )}
                onClick={() => isCollapsedMode && toggleExpand(entry.id)}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                      {isPrizeCash ? (
                        <div className="w-5 h-5 rounded-md bg-amber-100 text-amber-700 border border-amber-200 flex items-center justify-center" title="Synced from Prize Collection">
                          <Gift size={11} />
                        </div>
                      ) : (
                        <input 
                          type="checkbox"
                          checked={selectedIds.has(entry.id)}
                          onChange={() => toggleSelect(entry.id)}
                          className="rounded border-slate-305 text-blue-600 focus:ring-blue-500 w-3.5 h-3.5 cursor-pointer"
                        />
                      )}
                    </div>
                    <div className="flex items-center gap-2 min-w-0">
                      <div className={cn(
                        "p-1.5 rounded-lg text-white shrink-0",
                        entry.type === 'INCOME' ? "bg-emerald-500" : "bg-rose-500"
                      )}>
                        {entry.type === 'INCOME' ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-slate-900 font-extrabold text-[13px] md:text-sm line-clamp-1">{entry.description}</span>
                          {isCollapsedMode && (
                            <span className="text-[8px] text-slate-400 font-black bg-slate-50 px-1 py-0.5 rounded transition-colors uppercase shrink-0">
                              {expandedIds.has(entry.id) ? '▲' : '▼'}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5 leading-none">
                          <span className="text-slate-400 text-[9px] font-bold uppercase tracking-wider flex items-center gap-1">
                            <Calendar size={10} /> <span className="font-sans">{format(new Date(entry.date), 'dd.MM.yyyy')}</span>
                          </span>
                          {entry.category && (
                            <span className={cn(
                              "inline-flex items-center gap-1 text-[8px] font-black px-1.5 py-0.5 rounded font-sans uppercase",
                              isPrizeCash
                                ? "text-amber-800 bg-amber-100 border border-amber-200"
                                : "text-blue-600 bg-blue-50"
                            )}>
                              <Tag size={6} /> {entry.category}
                            </span>
                          )}
                          {isPrizeCash && (
                            <span className="inline-flex items-center gap-1 text-[8px] font-black text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded font-sans uppercase">
                              Cash Collected
                            </span>
                          )}
                          {entry.receiptUrl && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPreviewReceipt({
                                  url: entry.receiptUrl!,
                                  name: entry.receiptName || 'Receipt Attachment',
                                  description: entry.description,
                                  amount: entry.amount,
                                  date: entry.date,
                                  type: entry.type,
                                });
                              }}
                              className="inline-flex items-center gap-0.5 text-[8px] font-black text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/60 px-1.5 py-0.5 rounded font-sans uppercase cursor-pointer"
                              title="View Receipt"
                            >
                              <FileText size={8} /> Attachment
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="text-right whitespace-nowrap leading-none">
                    <p className={cn(
                      "text-xs md:text-sm font-black",
                      entry.type === 'INCOME' ? "text-emerald-600" : "text-rose-600"
                    )}>
                      {entry.type === 'INCOME' ? '+' : '-'}₹{entry.amount.toLocaleString('en-IN')}
                    </p>
                    <p className="text-[8px] text-slate-400 font-black uppercase tracking-wider mt-0.5">
                      {isPrizeCash ? 'PRIZE INCOME' : entry.type}
                    </p>
                  </div>
                </div>

                {isExpanded && (
                  <div className="mt-2 pt-2 border-t border-slate-100 space-y-2.5 animate-in slide-in-from-top-1 duration-200" onClick={(e) => e.stopPropagation()}>
                    <div className="grid grid-cols-2 gap-2 text-[10px]">
                      <div className="bg-slate-50 p-2 rounded-lg">
                        <span className="text-[8px] text-slate-400 font-black uppercase tracking-wider">Type</span>
                        <p className={cn("font-extrabold text-[10px] mt-0.5", entry.type === 'INCOME' ? "text-emerald-700" : "text-rose-700")}>
                          {isPrizeCash ? 'INCOME (PRIZE CASH)' : entry.type}
                        </p>
                      </div>
                      <div className="bg-slate-50 p-2 rounded-lg">
                        <span className="text-[8px] text-slate-400 font-black uppercase tracking-wider">Category</span>
                        <p className="text-slate-700 font-extrabold text-[10px] mt-0.5">
                          {entry.category || 'Uncategorized'}
                        </p>
                      </div>
                    </div>

                    {entry.receiptUrl && (
                      <div className="bg-blue-50/40 p-2 rounded-lg flex items-center justify-between border border-blue-100/30">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <FileText size={12} className="text-blue-500 shrink-0" />
                          <span className="text-[10px] font-bold text-slate-700 truncate max-w-[150px] md:max-w-[200px]">
                            {entry.receiptName || 'Receipt Attachment'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPreviewReceipt({
                              url: entry.receiptUrl!,
                              name: entry.receiptName || 'Receipt Attachment',
                              description: entry.description,
                              amount: entry.amount,
                              date: entry.date,
                              type: entry.type,
                            });
                          }}
                          className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-md text-[10px] font-black shrink-0 flex items-center gap-1 cursor-pointer shadow-xs active:scale-95 transition-all"
                        >
                          <Eye size={12} />
                          <span>View Receipt</span>
                        </button>
                      </div>
                    )}

                    {isPrizeCash ? (
                      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-amber-100">
                        <span className="text-[10px] font-bold text-amber-800">
                          Synced automatically from Prize Collection
                        </span>
                        {onOpenPrizeCollection && (
                          <button
                            type="button"
                            onClick={onOpenPrizeCollection}
                            className="flex items-center gap-1 px-2.5 py-1 rounded-md font-bold text-[10px] bg-amber-100 text-amber-900 border border-amber-200 hover:bg-amber-200 transition-all cursor-pointer shrink-0"
                          >
                            <span>Edit in Prize Collection</span>
                            <ArrowUpRight size={11} />
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center justify-end gap-1.5 pt-1.5 border-t border-slate-100">
                        <button 
                          disabled={permissions?.canEdit === false}
                          onClick={() => permissions?.canEdit !== false && handleEdit(entry)}
                          className={cn(
                            "flex items-center gap-1 px-2 py-1 rounded-md font-bold text-[10px] transition-all shadow-sm",
                            permissions?.canEdit === false
                              ? "bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed opacity-55"
                              : "bg-blue-50 text-blue-600 border border-blue-100 hover:bg-blue-100 cursor-pointer"
                          )}
                        >
                          <Edit2 size={10} />
                          <span>Edit</span>
                        </button>
                        <button 
                          disabled={permissions?.canDelete === false}
                          onClick={() => permissions?.canDelete !== false && setDeleteIds([entry.id])}
                          className={cn(
                            "flex items-center gap-1 px-2 py-1 rounded-md font-bold text-[10px] transition-all shadow-sm",
                            permissions?.canDelete === false
                              ? "bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed opacity-55"
                              : "bg-rose-50 text-rose-600 border-rose-100 hover:bg-rose-100 cursor-pointer"
                          )}
                        >
                          <Trash2 size={10} />
                          <span>Delete</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <ConfirmationModal
        isOpen={deleteIds.length > 0}
        onClose={() => setDeleteIds([])}
        onConfirm={() => {
          onDeleteEntry(deleteIds);
          setSelectedIds(new Set([...selectedIds].filter(id => !deleteIds.includes(id))));
          setDeleteIds([]);
        }}
        title="Delete Entry"
        message={deleteIds.length > 1 
          ? `Are you sure you want to delete ${deleteIds.length} entries? This action cannot be undone.`
          : "Are you sure you want to delete this specific entry? This action cannot be undone."
        }
        confirmText="Delete"
        variant="danger"
      />

      {previewReceipt && typeof document !== 'undefined' && createPortal(
        <div
          onClick={(e) => { if (e.target === e.currentTarget) setPreviewReceipt(null); }}
          className="fixed inset-0 z-[99999] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-150"
        >
          <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh] animate-modal-pop">
            {/* Modal Header */}
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <FileText size={16} className="text-blue-600 shrink-0" />
                  <h3 className="text-xs sm:text-sm font-black text-slate-900 truncate">
                    {previewReceipt.description || previewReceipt.name || 'Receipt Preview'}
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[10px] font-bold text-slate-500">
                  <span className="truncate max-w-[200px]">{previewReceipt.name}</span>
                  {typeof previewReceipt.amount === 'number' && !isNaN(previewReceipt.amount) && (
                    <span className={cn(
                      "px-1.5 py-0.2 rounded font-black",
                      previewReceipt.type === 'INCOME' ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
                    )}>
                      ₹{previewReceipt.amount.toLocaleString('en-IN')}
                    </span>
                  )}
                  {previewReceipt.date && (
                    <span>{(() => {
                      const d = new Date(previewReceipt.date);
                      return isNaN(d.getTime()) ? previewReceipt.date : format(d, 'dd.MM.yyyy');
                    })()}</span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewReceipt(null)}
                className="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer shrink-0 active:scale-95"
                aria-label="Close receipt preview"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Viewer Body */}
            <div className="flex-1 overflow-auto bg-slate-900/5 p-3 sm:p-4 flex items-center justify-center min-h-[240px]">
              {isPdfReceipt(previewReceipt) ? (
                <div className="w-full flex flex-col items-center gap-3">
                  <iframe
                    src={previewBlobUrl || previewReceipt.url}
                    title={previewReceipt.name}
                    className="w-full h-[60vh] rounded-xl border border-slate-200 bg-white"
                  />
                  <p className="text-[11px] font-semibold text-slate-500 text-center">
                    If the PDF preview does not display on mobile, tap Download below to open it.
                  </p>
                </div>
              ) : !imageLoadError ? (
                <img
                  src={previewBlobUrl || previewReceipt.url}
                  alt={previewReceipt.name}
                  onError={() => setImageLoadError(true)}
                  className="max-w-full max-h-[68vh] w-auto h-auto object-contain rounded-xl shadow-md bg-white"
                />
              ) : (
                <div className="text-center p-6 bg-white rounded-2xl border border-slate-200 max-w-sm space-y-2">
                  <AlertCircle size={28} className="text-amber-500 mx-auto" />
                  <p className="text-xs font-bold text-slate-800">Unable to display preview directly</p>
                  <p className="text-[11px] text-slate-500">Tap Download Receipt below to view this file on your device.</p>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-4 py-3 bg-white border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleDownloadReceipt}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow-sm transition cursor-pointer active:scale-95"
              >
                <Download size={14} />
                <span>Download Receipt</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewReceipt(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition cursor-pointer active:scale-95"
              >
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      <AmountCalculatorModal
        isOpen={isCalculatorOpen}
        initialAmount={formData.amount}
        onApply={(calculatedAmount) => {
          setSubmittingError(null);
          setFormData((prev) => ({ ...prev, amount: calculatedAmount }));
        }}
        onClose={() => setIsCalculatorOpen(false)}
      />
    </div>
  );
};

export default IncomeExpenseManagement;
