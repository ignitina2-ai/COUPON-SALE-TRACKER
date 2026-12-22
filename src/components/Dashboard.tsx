import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { 
  IndianRupee, 
  CreditCard, 
  Wallet, 
  ArrowUpRight, 
  TrendingUp,
  TrendingDown,
  Smartphone,
  QrCode,
  PlusCircle,
  Trophy,
  Users,
  Share2,
  Ticket,
  Gift,
  Database
} from 'lucide-react';
import { shareDailySalesCard, shareUPIReceiptCard } from '../utils/shareUtils';
import { 
  ResponsiveContainer, 
  AreaChart, 
  Area, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  Legend 
} from 'recharts';
import { Transaction, Sponsor, IncomeExpense, SecretaryHandover, PaymentMethod, DEFAULT_PAYMENT_LABELS, CustomPaymentMethod, getDefaultPaymentMethodsList, COUPONS_PER_BOOK, COUPON_PRICE } from '@/types';
import { cn } from '@/lib/utils';
import TransactionList from './TransactionList';
import TransactionForm from './TransactionForm';
import AnimatedNumber from './AnimatedNumber';

interface DashboardProps {
  transactions: Transaction[];
  sponsors: Sponsor[];
  incomeExpenses: IncomeExpense[];
  prizeIncomeEntries?: IncomeExpense[];
  secretaryHandovers: SecretaryHandover[];
  customPaymentLabels?: Record<PaymentMethod, string>;
  paymentMethodsList?: CustomPaymentMethod[];
  onDeleteTransaction: (ids: string[]) => void;
  onToggleTreasurer: (id: string) => void;
  onEditTransaction?: (transaction: Transaction) => void;
  onAddTransaction: (transaction: Omit<Transaction, 'id'>) => void;
  editingTransaction?: Transaction | null;
  onUpdateTransaction?: (id: string, updates: Partial<Transaction>) => void;
  onCancelEdit?: () => void;
  resetTrigger?: number;
  permissions?: {
    canAdd: boolean;
    canEdit: boolean;
    canDelete: boolean;
    canShareReport?: boolean;
    hideIncomeExpense?: boolean;
    hideSecretaryHandover?: boolean;
    hiddenPages?: string[];
  };
}

const Dashboard: React.FC<DashboardProps> = ({ 
  transactions = [], 
  sponsors = [], 
  incomeExpenses = [], 
  prizeIncomeEntries = [],
  secretaryHandovers = [],
  customPaymentLabels = DEFAULT_PAYMENT_LABELS,
  paymentMethodsList,
  onDeleteTransaction,
  onToggleTreasurer,
  onEditTransaction,
  onAddTransaction,
  editingTransaction,
  onUpdateTransaction,
  onCancelEdit,
  resetTrigger,
  permissions
}) => {
  const [timeframe, setTimeframe] = useState<'overall' | 'today'>('overall');
  const [currentTimeStr, setCurrentTimeStr] = useState<string>('');
  const [isShareModalOpen, setIsShareModalOpen] = useState<boolean>(false);

  useEffect(() => {
    if (resetTrigger && resetTrigger > 0) {
      setTimeframe('overall');
      setIsShareModalOpen(false);
    }
  }, [resetTrigger]);

  useEffect(() => {
    if (isShareModalOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isShareModalOpen]);

  const getTodayFormattedIST = (dateObj: Date = new Date()) => {
    const datePart = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(dateObj);
    const [year, month, day] = datePart.split('-');
    
    const timePart = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    }).format(dateObj);

    return `${day}.${month}.${year}, ${timePart}`;
  };

  const [lastBackupAt, setLastBackupAt] = useState<string | null>(() => {
    try {
      return localStorage.getItem('coupon_app_last_backup_at');
    } catch {
      return null;
    }
  });

  useEffect(() => {
    const syncBackupTime = () => {
      try {
        setLastBackupAt(localStorage.getItem('coupon_app_last_backup_at'));
      } catch {
        setLastBackupAt(null);
      }
    };
    window.addEventListener('coupon-backup-updated', syncBackupTime);
    window.addEventListener('storage', syncBackupTime);
    return () => {
      window.removeEventListener('coupon-backup-updated', syncBackupTime);
      window.removeEventListener('storage', syncBackupTime);
    };
  }, []);

  const daysSinceBackup = lastBackupAt
    ? Math.floor((Date.now() - new Date(lastBackupAt).getTime()) / (1000 * 60 * 60 * 24))
    : null;
  const showBackupReminder =
    !permissions?.hiddenPages?.includes('settings') &&
    (daysSinceBackup === null || daysSinceBackup >= 7);

  useEffect(() => {
    setCurrentTimeStr(getTodayFormattedIST());
    const interval = setInterval(() => {
      setCurrentTimeStr(getTodayFormattedIST());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  // Helper to share modern daily sales overview report card by specific timeframe
  const shareDailyCardByTimeframe = async (selectedTimeframe: 'today' | 'overall') => {
    const todayIST = getTodayISTStr();
    
    // Filter transactions list based on chosen timeframe
    const txList = selectedTimeframe === 'today' 
      ? transactions.filter(t => getLocalDatePart(t.date) === todayIST)
      : transactions;

    const salesSum = (txList || []).reduce((acc, t) => acc + t.totalAmount, 0);
    const creditSum = (txList || []).reduce((acc, t) => acc + t.creditAmount, 0);
    const cashSum = getAmountByMethod('CASH', selectedTimeframe);
    
    const methods = paymentMethodsList && paymentMethodsList.length > 0
      ? paymentMethodsList
      : getDefaultPaymentMethodsList(customPaymentLabels);

    const nonCashCreditMethods = methods.filter(m => m.id !== 'CASH' && m.id !== 'CREDIT');
    const upiSum = nonCashCreditMethods.reduce((sum, m) => sum + getAmountByMethod(m.id, selectedTimeframe), 0);

    const handoverSum = selectedTimeframe === 'today'
      ? (secretaryHandovers || []).filter(h => getLocalDatePart(h.date) === todayIST).reduce((acc, h) => acc + h.amount, 0)
      : (secretaryHandovers || []).reduce((acc, h) => acc + h.amount, 0);

    const upiBreakdown = nonCashCreditMethods.map(m => ({
      label: m.label,
      amount: getAmountByMethod(m.id, selectedTimeframe),
    })).filter(item => item.amount > 0);

    const couponsSum = (txList || []).reduce((acc, t) => {
      const fromFields = (t.books || 0) * COUPONS_PER_BOOK + (t.coupons || 0);
      if (fromFields > 0) return acc + fromFields;
      if (t.totalAmount && COUPON_PRICE > 0) {
        return acc + Math.round(t.totalAmount / COUPON_PRICE);
      }
      return acc;
    }, 0);

    await shareDailySalesCard({
      date: selectedTimeframe === 'today' ? todayIST : 'Overall',
      totalSales: salesSum,
      totalCredit: creditSum,
      totalCashSale: cashSum,
      totalUPI: upiSum,
      totalHandover: handoverSum,
      upiBreakdown,
      totalCoupons: couponsSum,
    });
  };

  // Unified string-based date helpers for consistent calculation across timezones to match Asia/Kolkata perfectly
  const getTodayISTStr = () => {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  };

  const getLocalDatePart = (dateString: string) => {
    if (!dateString) return '';
    try {
      const d = new Date(dateString);
      if (isNaN(d.getTime())) {
        return dateString.split('T')[0];
      }
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
    } catch (e) {
      return dateString.split('T')[0];
    }
  };

  // Filter lists based on timeframe
  const filteredTransactionsList = timeframe === 'today' 
    ? transactions.filter(t => {
        return getLocalDatePart(t.date) === getTodayISTStr();
      })
    : transactions;

  // Helper to calculate total received amount for a payment method across the filtered transactions
  const getAmountByMethod = (method: PaymentMethod, viewTimeframe: 'overall' | 'today') => {
    const todayIST = getTodayISTStr();
    return (transactions || []).reduce((acc, t) => {
      // 1. Filter payment history entries based on timeframe
      const relevantHistory = (t.paymentHistory || []).filter(entry => {
        const matchesMethod = entry.paymentMethod === method;
        if (!matchesMethod) return false;
        
        if (viewTimeframe === 'today') {
          return getLocalDatePart(entry.date) === todayIST;
        }
        return true; // overall
      });
      
      const historySum = relevantHistory.reduce((sum, entry) => sum + entry.amount, 0);

      // 2. Account for initial paid amount (not in payment history)
      const totalHistoryAmount = (t.paymentHistory || []).reduce((sum, entry) => sum + entry.amount, 0);
      const unaccountedPaid = Math.max(0, t.paidAmount - totalHistoryAmount);

      let initialPaidAllocated = 0;
      if (unaccountedPaid > 0) {
        let timeframeMatches = true;
        if (viewTimeframe === 'today') {
          timeframeMatches = getLocalDatePart(t.date) === todayIST;
        }

        if (timeframeMatches) {
          if (t.paymentMethod === method) {
            initialPaidAllocated = unaccountedPaid;
          } else if (t.paymentMethod === 'CREDIT' && method === 'CASH') {
            // If the transaction's main method was CREDIT, attribute initial partial payment to CASH
            initialPaidAllocated = unaccountedPaid;
          }
        }
      }

      return acc + historySum + initialPaidAllocated;
    }, 0);
  };

  // Calculations
  const totalSales = (filteredTransactionsList || []).reduce((acc, t) => acc + t.totalAmount, 0);
  const totalCoupons = (filteredTransactionsList || []).reduce((acc, t) => {
    const fromFields = (t.books || 0) * COUPONS_PER_BOOK + (t.coupons || 0);
    if (fromFields > 0) return acc + fromFields;
    if (t.totalAmount && COUPON_PRICE > 0) {
      return acc + Math.round(t.totalAmount / COUPON_PRICE);
    }
    return acc;
  }, 0);
  const totalBooks = (filteredTransactionsList || []).reduce((acc, t) => acc + (t.books || 0), 0);
  const totalCredit = (filteredTransactionsList || []).reduce((acc, t) => acc + t.creditAmount, 0);
  const totalCash = getAmountByMethod('CASH', timeframe);
  
  const methods = paymentMethodsList && paymentMethodsList.length > 0
    ? paymentMethodsList
    : getDefaultPaymentMethodsList(customPaymentLabels);

  const nonCashCreditMethods = methods.filter(m => m.id !== 'CASH' && m.id !== 'CREDIT');
  const totalUPI = nonCashCreditMethods.reduce((sum, m) => sum + getAmountByMethod(m.id, timeframe), 0);
  const totalCashSale = totalCash;

  const totalHandover = timeframe === 'today'
    ? (secretaryHandovers || []).filter(h => {
        return getLocalDatePart(h.date) === getTodayISTStr();
      }).reduce((acc, h) => acc + h.amount, 0)
    : (secretaryHandovers || []).reduce((acc, h) => acc + h.amount, 0);

  // Income & Expense totals (including Prize Cash Collected, filtered by timeframe if 'today')
  const combinedIncomeExpenses = [
    ...(incomeExpenses || []),
    ...(prizeIncomeEntries || []),
  ];

  const filteredIncomeExpenses = timeframe === 'today'
    ? combinedIncomeExpenses.filter(e => getLocalDatePart(e.date) === getTodayISTStr())
    : combinedIncomeExpenses;

  const filteredPrizeIncome = timeframe === 'today'
    ? (prizeIncomeEntries || []).filter(e => getLocalDatePart(e.date) === getTodayISTStr())
    : (prizeIncomeEntries || []);

  const prizeCashIncome = filteredPrizeIncome
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

  const totalIncome = (filteredIncomeExpenses || [])
    .filter(e => e.type === 'INCOME')
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

  const totalExpense = (filteredIncomeExpenses || [])
    .filter(e => e.type === 'EXPENSE')
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

  const incomeExpenseBalance = totalIncome - totalExpense;

  // calculations for monthly chart
  const getMonthlyChartData = () => {
    const today = new Date();
    const currentMonth = today.getMonth();
    const currentYear = today.getFullYear();

    // Get number of days in the current month
    const totalDays = new Date(currentYear, currentMonth + 1, 0).getDate();

    // Initialize array of days
    const chartData = Array.from({ length: totalDays }, (_, i) => {
      const day = i + 1;
      return {
        day,
        dateLabel: `${day} ${today.toLocaleString('en-IN', { month: 'short' })}`,
        'Total Sales': 0,
        'Amount Collected': 0,
      };
    });

    // Populate with transaction data using exact string-based Asia/Kolkata split to be immune to timezone shifts
    (transactions || []).forEach(t => {
      if (!t.date) return;
      const datePart = getLocalDatePart(t.date);
      const parts = datePart.split('-');
      if (parts.length === 3) {
        const year = parseInt(parts[0], 10);
        const month = parseInt(parts[1], 10) - 1; // 0-indexed month
        const day = parseInt(parts[2], 10);
        
        if (month === currentMonth && year === currentYear) {
          const dayIndex = day - 1;
          if (dayIndex >= 0 && dayIndex < totalDays) {
            chartData[dayIndex]['Total Sales'] += t.totalAmount || 0;
            chartData[dayIndex]['Amount Collected'] += t.paidAmount || 0;
          }
        }
      }
    });

    return chartData;
  };

  const monthlyChartData = getMonthlyChartData();
  const currentMonthTotalSales = monthlyChartData.reduce((sum, item) => sum + item['Total Sales'], 0);
  const currentMonthTotalCollected = monthlyChartData.reduce((sum, item) => sum + item['Amount Collected'], 0);
  const currentMonthCollectionRate = currentMonthTotalSales > 0 
    ? Math.round((currentMonthTotalCollected / currentMonthTotalSales) * 100) 
    : 0;

  const CustomChartTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-[#333333] text-white p-3 rounded-xl shadow-lg border border-[#0A3C6E] text-xs text-left">
          <p className="font-bold text-white/80 mb-1">{label} Jun</p>
          {payload.map((entry: any, index: number) => (
            <p key={index} className="font-mono flex justify-between gap-4" style={{ color: entry.stroke || entry.color }}>
              <span className="uppercase font-bold tracking-wider">{entry.name}:</span>
              <span>₹{entry.value.toLocaleString('en-IN')}</span>
            </p>
          ))}
        </div>
      );
    }
    return null;
  };

  const getCardTone = (color?: string) => {
    switch (color) {
      case 'bg-blue-600':
        return {
          iconWrap: 'bg-[#EAF4FB] text-[#1783C1] ring-1 ring-[#1783C1]/20',
          valuePill: 'bg-[#EFF3F7] text-[#0A3C6E] border-[#0A3C6E]/12',
        };
      case 'bg-amber-500':
        return {
          iconWrap: 'bg-amber-50 text-amber-600 ring-1 ring-amber-100/90',
          valuePill: 'bg-amber-50/55 text-[#333333] border-amber-100/80',
        };
      case 'bg-red-600':
      case 'bg-rose-600':
      case 'bg-rose-500':
        return {
          iconWrap: 'bg-rose-50 text-rose-600 ring-1 ring-rose-100/90',
          valuePill: 'bg-rose-50/65 text-rose-600 border-rose-100/80',
        };
      case 'bg-green-600':
      case 'bg-emerald-600':
        return {
          iconWrap: 'bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100/90',
          valuePill: 'bg-emerald-50/65 text-emerald-600 border-emerald-100/80',
        };
      case 'bg-indigo-600':
        return {
          iconWrap: 'bg-[#E9F0F7] text-[#0A3C6E] ring-1 ring-[#0A3C6E]/20',
          valuePill: 'bg-[#EFF3F7] text-[#0A3C6E] border-[#0A3C6E]/15',
        };
      case 'bg-teal-600':
        return {
          iconWrap: 'bg-teal-50 text-teal-600 ring-1 ring-teal-100/90',
          valuePill: 'bg-teal-50/60 text-teal-700 border-teal-100/80',
        };
      case 'bg-orange-500':
        return {
          iconWrap: 'bg-orange-50 text-orange-600 ring-1 ring-orange-100/90',
          valuePill: 'bg-orange-50/60 text-orange-700 border-orange-100/80',
        };
      case 'bg-violet-600':
        return {
          iconWrap: 'bg-violet-50 text-violet-600 ring-1 ring-violet-100/90',
          valuePill: 'bg-violet-50/60 text-violet-700 border-violet-100/80',
        };
      default:
        return {
          iconWrap: 'bg-[#333333]/10 text-[#333333] ring-1 ring-[#333333]/20',
          valuePill: 'bg-[#EFF3F7] text-[#333333] border-[#333333]/15',
        };
    }
  };

  const StatCard = ({ title, value, icon: Icon, color, subValue, subLabel, subSuffix = '', className, isCurrency = true, subIsCurrency = true, cardBg, hideIcon = false, hideIconOnMobile = false, fullAmountMobile = false, onClick }: any) => {
    const isCustomBg = Boolean(cardBg);
    const tone = getCardTone(color);
    return (
      <div 
        onClick={onClick}
        className={cn(
          "rounded-2xl flex flex-col items-center justify-center text-center transition-all tap-card select-none",
          hideIcon
            ? "px-2 py-2.5 sm:p-3.5"
            : hideIconOnMobile
              ? "px-2 py-2.5 sm:p-3.5 sm:gap-2"
              : "p-2.5 sm:p-3.5 gap-1.5 sm:gap-2",
          isCustomBg
            ? cardBg
            : "bg-white border border-[#0A3C6E]/10 shadow-[0_6px_20px_-6px_rgba(10,60,110,0.08),0_2px_6px_-2px_rgba(10,60,110,0.04)] hover:shadow-[0_12px_26px_-8px_rgba(10,60,110,0.14)]",
          onClick && "cursor-pointer active:scale-95",
          className
        )}
      >
        {!hideIcon && Icon && (
          <div className={cn(
            "w-7 h-7 sm:w-9 sm:h-9 rounded-full items-center justify-center shrink-0",
            hideIconOnMobile ? "hidden sm:flex" : "flex",
            isCustomBg ? color : tone.iconWrap
          )}>
            <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </div>
        )}
        <div className="min-w-0 w-full text-center">
          <span className={cn(
            "text-[10px] sm:text-xs font-semibold tracking-tight block truncate",
            isCustomBg ? "text-red-100" : "text-[#333333]/80"
          )}>
            {title}
          </span>
          <div className="mt-1 sm:mt-1.5 flex items-center justify-center">
            <h3 className={cn(
              "inline-flex items-center justify-center rounded-lg border py-0.5 text-sm font-extrabold tabular-nums",
              fullAmountMobile
                ? "px-1 sm:px-2 whitespace-nowrap tracking-tighter sm:tracking-tight"
                : "max-w-full truncate px-1.5 sm:px-2 tracking-tight",
              isCustomBg ? "bg-white/15 border-white/20 text-white" : tone.valuePill
            )}>
              {typeof value === 'number' ? (
                <AnimatedNumber value={value} prefix={isCurrency ? '₹' : ''} />
              ) : (
                value
              )}
            </h3>
          </div>
          {subValue !== undefined && subLabel && (
            <p className={cn(
              "text-[9px] sm:text-[10px] font-medium flex items-center justify-center gap-1 mt-1 truncate",
              isCustomBg ? "text-red-200" : "text-[#333333]/55"
            )}>
              <span>{subLabel}:</span>
              <span className={cn("font-semibold", isCustomBg ? "text-white" : "text-[#0A3C6E]")}>
                {typeof subValue === 'number' ? (
                  <AnimatedNumber value={subValue} prefix={subIsCurrency ? '₹' : ''} suffix={subSuffix} />
                ) : (
                  subValue
                )}
              </span>
            </p>
          )}
        </div>
      </div>
    );
  };


  return (
    <div id="dashboard-overview-top" className="space-y-6 animate-in fade-in duration-500">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-3 md:gap-4">
        <div className="hidden md:block">
          <h2 className="text-xl font-black text-[#0A3C6E] tracking-tight uppercase">Overview</h2>
        </div>
        <div className="flex items-center justify-between gap-1.5 w-full md:w-auto">
          <div className="flex items-center justify-between md:justify-start gap-1.5 w-full md:w-auto">
            <div className="flex items-center gap-0.5 md:gap-1 bg-white/85 p-0.5 md:p-1 rounded-xl md:rounded-2xl border border-[#0A3C6E]/15 shadow-inner shrink-0">
              <button
                onClick={() => setTimeframe('overall')}
                className={cn(
                  "px-2 py-1 md:px-3 md:py-1.5 rounded-lg md:rounded-xl text-[10px] md:text-xs font-black transition-all uppercase tracking-wider cursor-pointer",
                  timeframe === 'overall'
                    ? "bg-[#0A3C6E] text-white shadow-sm"
                    : "text-[#333333]/75 hover:text-[#0A3C6E]"
                )}
              >
                Overall
              </button>
              <button
                onClick={() => setTimeframe('today')}
                className={cn(
                  "px-2 py-1 md:px-3 md:py-1.5 rounded-lg md:rounded-xl text-[10px] md:text-xs font-black transition-all uppercase tracking-wider cursor-pointer",
                  timeframe === 'today'
                    ? "bg-[#0A3C6E] text-white shadow-sm"
                    : "text-[#333333]/75 hover:text-[#0A3C6E]"
                )}
              >
                Today's Sale
              </button>
            </div>
            <div className="bg-white px-2 py-1 md:px-4 md:py-2 rounded-xl md:rounded-2xl border border-[#1783C1]/25 shrink-0">
              <span className="text-[#0A3C6E] font-extrabold text-[10px] md:text-xs font-mono whitespace-nowrap"> {currentTimeStr || getTodayFormattedIST()}</span>
            </div>
          </div>
          
          <div className="flex items-center gap-1.5 shrink-0">
            {/* Quick Access Prize Collection Icon Button */}
            {!permissions?.hiddenPages?.includes('prize-collection') && (
              <button 
                onClick={() => (window as any).setActiveTab?.('prize-collection')}
                title="Open Prize Collection"
                className="flex items-center gap-1.5 px-2.5 py-1 md:px-3 md:py-2 rounded-xl md:rounded-2xl text-[10px] md:text-xs font-black uppercase tracking-wider transition-all cursor-pointer shrink-0 bg-[#0A3C6E] hover:bg-[#083059] active:scale-95 text-white shadow-md shadow-[#0A3C6E]/20"
              >
                <Gift size={14} className="text-white" />
                <span className="hidden sm:inline">Prizes</span>
              </button>
            )}

            <button 
              disabled={permissions?.canShareReport === false}
              onClick={() => permissions?.canShareReport !== false && setIsShareModalOpen(true)}
              title="Share Report"
              className={cn(
                "hidden md:flex items-center gap-1.5 px-3 py-1.5 md:px-4 md:py-2 rounded-xl md:rounded-2xl text-[10px] md:text-xs font-black uppercase tracking-wider transition-all cursor-pointer shrink-0",
                permissions?.canShareReport === false
                  ? "bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed opacity-65"
                  : "bg-gradient-to-r from-[#0A3C6E] to-[#1783C1] hover:from-[#083059] hover:to-[#136fa5] active:scale-95 text-white shadow-md shadow-[#1783C1]/25"
              )}
            >
              <Share2 size={13} className={permissions?.canShareReport === false ? "" : "animate-pulse"} />
              <span>Share Report</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile-only Share Daily Report button moved to between Each UPI Receipts and Add New Sale */}

      {/* Quick Actions Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 md:gap-3">
        {!permissions?.hiddenPages?.includes('add-sale') && (
          <button 
            onClick={() => {
              const el = document.getElementById('dashboard-add-sale-form-container');
              if (el) el.scrollIntoView({ behavior: 'smooth' });
            }}
            className="flex flex-col items-center justify-center p-3 md:p-4 bg-[#1783C1] text-white rounded-xl md:rounded-2xl shadow-md hover:bg-[#136fa5] transition-all active:scale-95 cursor-pointer text-center"
          >
            <PlusCircle className="mb-1.5 w-5 h-5" />
            <span className="text-[10px] md:text-xs font-bold uppercase tracking-wider">Add Sale</span>
          </button>
        )}
        {!permissions?.hiddenPages?.includes('credit') && (
          <button 
            onClick={() => (window as any).setActiveTab?.('credit')}
            className="flex flex-col items-center justify-center p-3 md:p-4 bg-[#841717] text-white rounded-xl md:rounded-2xl shadow-md hover:bg-[#083059] transition-all active:scale-95 cursor-pointer text-center"
          >
            <CreditCard className="mb-1.5 w-5 h-5" />
            <span className="text-[10px] md:text-xs font-bold uppercase tracking-wider">Credit</span>
          </button>
        )}
        {!permissions?.hiddenPages?.includes('prize-collection') && (
          <button 
            onClick={() => (window as any).setActiveTab?.('prize-collection')}
            className="flex flex-col items-center justify-center p-3 md:p-4 bg-gradient-to-br from-[#0A3C6E] to-[#1783C1] text-white rounded-xl md:rounded-2xl shadow-md hover:from-[#083059] hover:to-[#136fa5] transition-all active:scale-95 cursor-pointer text-center"
          >
            <Gift className="mb-1.5 w-5 h-5" />
            <span className="text-[10px] md:text-xs font-bold uppercase tracking-wider">Prize Collection</span>
          </button>
        )}
        {!permissions?.hiddenPages?.includes('winner-list') && (
          <button 
            onClick={() => (window as any).setActiveTab?.('winner-list')}
            className="flex flex-col items-center justify-center p-3 md:p-4 bg-[#005c57] text-white rounded-xl md:rounded-2xl shadow-md hover:bg-[#004743] transition-all active:scale-95 cursor-pointer text-center"
          >
            <Trophy className="mb-1.5 w-5 h-5" />
            <span className="text-[10px] md:text-xs font-bold uppercase tracking-wider">Winner List</span>
          </button>
        )}
        {permissions?.hideSecretaryHandover !== true && !permissions?.hiddenPages?.includes('secretary-handover') && (
          <button 
            onClick={() => (window as any).setActiveTab?.('secretary-handover')}
            className="flex flex-col items-center justify-center p-3 md:p-4 bg-[#1783C1] text-white rounded-xl md:rounded-2xl shadow-md hover:bg-[#136fa5] transition-all active:scale-95 cursor-pointer text-center"
          >
            <Users className="mb-1.5 w-5 h-5" />
            <span className="text-[10px] md:text-xs font-bold uppercase tracking-wider">Treasury Handover</span>
          </button>
        )}
        {permissions?.hideIncomeExpense !== true && !permissions?.hiddenPages?.includes('income-expense') && (
          <button 
            onClick={() => (window as any).setActiveTab?.('income-expense')}
            className="flex flex-col items-center justify-center p-3 md:p-4 bg-[#0A3C6E] text-white rounded-xl md:rounded-2xl shadow-md hover:bg-[#083059] transition-all active:scale-95 cursor-pointer text-center"
          >
            <TrendingDown className="mb-1.5 w-5 h-5" />
            <span className="text-[10px] md:text-xs font-bold uppercase tracking-wider">Income & Expense</span>
          </button>
        )}
      </div>

      {/* SECTION 1: Coupon Sales Ledger */}
      <section className="space-y-3">
        <div className="flex items-center gap-2 border-l-4 border-[#1783C1] pl-2">
          <h3 className="font-black text-[#0A3C6E] text-xs md:text-sm uppercase tracking-widest">Coupon Sales</h3>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-3">
          <StatCard 
            title="Total Coupon Sale" 
            value={totalSales} 
            icon={IndianRupee} 
            color="bg-blue-600" 
            hideIconOnMobile={true}
          />
          <StatCard 
            title="No of Coupons" 
            value={totalCoupons} 
            icon={Ticket} 
            color="bg-amber-500" 
            hideIconOnMobile={true}
            isCurrency={false}
            subLabel="Books"
            subValue={totalBooks > 0 ? totalBooks : undefined}
            subSuffix=" Books"
            subIsCurrency={false}
          />
          <StatCard 
            title="Total Credits" 
            value={totalCredit} 
            icon={CreditCard} 
            color="bg-red-600" 
            hideIconOnMobile={true}
          />
          <StatCard 
            title="Total Cash sales" 
            value={totalCashSale} 
            icon={Wallet} 
            color="bg-green-600" 
            hideIconOnMobile={true}
          />
          <StatCard 
            title="All UPI Receipts" 
            value={totalUPI} 
            icon={QrCode} 
            color="bg-indigo-600" 
            hideIconOnMobile={true}
          />
          <StatCard 
            title="Tre Handover" 
            value={totalHandover} 
            icon={Users} 
            color="bg-teal-600" 
            hideIconOnMobile={true}
          />
        </div>

        {/* Dynamic Payment methods sub-row */}
        {nonCashCreditMethods.filter(m => !m.isDisabled || getAmountByMethod(m.id, timeframe) > 0).length > 0 && (
          <div className="space-y-3 pt-2">
            <div className="flex items-center gap-2 border-l-4 border-[#0A3C6E] pl-2">
              <h4 className="font-black text-[#0A3C6E] text-xs md:text-sm uppercase tracking-widest">Each UPI Receipts</h4>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
              {nonCashCreditMethods
                .filter(m => !m.isDisabled || getAmountByMethod(m.id, timeframe) > 0)
                .map(method => {
                  const IconComponent = method.id === 'TRUST GPAY' ? QrCode : Smartphone;
                  let cardColor = 'bg-indigo-600';
                  if (method.id === 'TRUST GPAY') cardColor = 'bg-blue-600';
                  else if (method.id === 'SOFIA GPAY') cardColor = 'bg-orange-500';
                  else if (method.id === 'JOHNY GPAY') cardColor = 'bg-violet-600';
                  else if (method.id === 'OTHER_UPI') cardColor = 'bg-rose-500';

                  const amount = getAmountByMethod(method.id, timeframe);
                  const methodTxnsCount = (transactions || []).filter(t => {
                    const sameMethod = t.paymentMethod === method.id;
                    if (!sameMethod) return false;
                    if (timeframe === 'today') {
                      return getLocalDatePart(t.date) === getTodayISTStr();
                    }
                    return true;
                  }).length;

                  return (
                    <div key={method.id}>
                      <StatCard 
                        title={method.label} 
                        value={amount} 
                        icon={IconComponent} 
                        color={cardColor} 
                        hideIconOnMobile={true}
                      />
                    </div>
                  );
                })}
            </div>
          </div>
        )}
      </section>

      {/* SECTION 2: Income & Expense Summary */}
      {permissions?.hideIncomeExpense !== true && !permissions?.hiddenPages?.includes('income-expense') && (
        <section className="space-y-3">
          <div className="flex items-center justify-between border-l-4 border-[#1783C1] pl-2">
            <div className="flex items-center gap-2">
              <TrendingDown className="w-4 h-4 text-[#1783C1]" />
              <h3 className="font-black text-[#0A3C6E] text-xs md:text-sm uppercase tracking-widest">
                Income & Expense
              </h3>
            </div>
            <button 
              type="button"
              onClick={() => (window as any).setActiveTab?.('income-expense')}
              className="text-[10px] md:text-xs font-black uppercase tracking-wider text-[#1783C1] hover:text-[#0A3C6E] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>Open Income & Expense</span>
              <ArrowUpRight size={13} />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-3">
            <StatCard 
              title="Total Income" 
              value={totalIncome} 
              color="bg-emerald-600" 
              hideIcon={true}
              fullAmountMobile={true}
              subLabel={prizeCashIncome > 0 ? "Prize Income" : undefined}
              subValue={prizeCashIncome > 0 ? prizeCashIncome : undefined}
              onClick={() => (window as any).setActiveTab?.('income-expense')}
            />
            <StatCard 
              title="Total Expense" 
              value={totalExpense} 
              color="bg-rose-600" 
              hideIcon={true}
              fullAmountMobile={true}
              onClick={() => (window as any).setActiveTab?.('income-expense')}
            />
            <StatCard 
              title="Net Balance" 
              value={incomeExpenseBalance} 
              color={incomeExpenseBalance >= 0 ? "bg-blue-600" : "bg-slate-800"} 
              hideIcon={true}
              fullAmountMobile={true}
              className="col-span-2 sm:col-span-1"
              onClick={() => (window as any).setActiveTab?.('income-expense')}
            />
          </div>
        </section>
      )}

      {/* Mobile-only Share Daily Report button placed between Each UPI Receipts and Add New Sale */}
      <div className="block md:hidden pb-4 md:py-0 px-0.5">
        <button 
          disabled={permissions?.canShareReport === false}
          onClick={() => permissions?.canShareReport !== false && setIsShareModalOpen(true)}
          className={cn(
            "w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer",
            permissions?.canShareReport === false
              ? "bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed opacity-65"
              : "bg-gradient-to-r from-[#0A3C6E] to-[#1783C1] active:scale-95 text-white shadow-md shadow-[#1783C1]/25"
          )}
        >
          <Share2 size={14} className={permissions?.canShareReport === false ? "" : "animate-pulse"} />
          <span>Share Report</span>
        </button>
      </div>

      {/* Add New Sale / Edit Sale Section */}
      {(!permissions?.hiddenPages?.includes('add-sale') || !!editingTransaction) && (
        <div id="dashboard-add-sale-form-container" className="scroll-mt-6 border-y border-slate-900/10 py-6 md:py-8">
          <div className="max-w-2xl mx-auto">
            <TransactionForm 
              onAddTransaction={onAddTransaction}
              editingTransaction={editingTransaction}
              onUpdateTransaction={onUpdateTransaction}
              onCancelEdit={onCancelEdit}
              transactions={transactions}
              onDelete={onDeleteTransaction}
              onToggleTreasurer={onToggleTreasurer}
              onEdit={onEditTransaction || (() => {})}
              customPaymentLabels={customPaymentLabels}
              paymentMethodsList={paymentMethodsList}
              permissions={permissions}
              hideList={true}
            />
          </div>
        </div>
      )}

      {/* Backup Status Reminder (shown when never backed up or 7+ days old) */}
      {showBackupReminder && (
        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl bg-amber-50/90 border border-amber-200/90 text-amber-900">
          <div className="flex items-center gap-2 min-w-0">
            <Database size={15} className="text-amber-700 shrink-0" />
            <span className="text-[11px] sm:text-xs font-bold truncate">
              {daysSinceBackup === null
                ? 'No local JSON backup saved yet on this device.'
                : `Last backup was ${daysSinceBackup} days ago. Save a fresh backup.`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => (window as any).setActiveTab?.('settings')}
            className="shrink-0 px-2.5 py-1 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[10px] sm:text-[11px] font-black uppercase tracking-wider transition cursor-pointer whitespace-nowrap"
          >
            Backup Now
          </button>
        </div>
      )}

      {/* Transaction History Section */}
      <div id="transaction-history-section" className="scroll-mt-6 border-t border-slate-900/10 pt-6">
        <TransactionList 
          transactions={transactions} 
          onDelete={onDeleteTransaction}
          onToggleTreasurer={onToggleTreasurer}
          onEdit={onEditTransaction}
          customPaymentLabels={customPaymentLabels}
          permissions={permissions}
        />
      </div>

      {isShareModalOpen && typeof document !== 'undefined' && createPortal(
        <div 
          onClick={(e) => { if (e.target === e.currentTarget) setIsShareModalOpen(false); }}
          className="fixed inset-0 bg-[#0A3C6E]/60 backdrop-blur-sm flex items-center justify-center p-4 z-[99999] animate-in fade-in duration-200"
        >
          <div className="bg-white rounded-2xl md:rounded-3xl p-6 md:p-8 max-w-sm w-full shadow-2xl border border-[#0A3C6E]/15 transform scale-100 animate-in zoom-in duration-300">
            <div className="text-center mb-6">
              <h2 className="mx-auto w-12 h-12 bg-[#EAF4FB] border border-[#1783C1]/25 text-[#1783C1] rounded-full flex items-center justify-center mb-3">
                <Share2 size={24} />
              </h2>
              <h3 className="font-black text-[#0A3C6E] text-lg uppercase tracking-tight">Share Report</h3>
              <p className="text-[#333333] text-xs mt-1 font-bold">Select Report Period</p>
              <p className="text-[#333333]/60 text-[10px] mt-0.5">Choose report timeframe to download & share</p>
            </div>
            
            <div className="space-y-2.5">
              <button
                onClick={async () => {
                  setIsShareModalOpen(false);
                  await shareDailyCardByTimeframe('today');
                }}
                className="w-full flex flex-col items-center justify-center gap-0.5 p-3.5 bg-gradient-to-r from-[#0A3C6E] to-[#1783C1] hover:from-[#083059] hover:to-[#136fa5] font-bold text-white rounded-xl active:scale-[0.98] transition-all shadow-md cursor-pointer"
              >
                <span className="text-xs font-black uppercase tracking-wider">Today's Report</span>
                <span className="text-[10px] opacity-90 font-medium">Daily summary of today's sales</span>
              </button>
              
              <button
                onClick={async () => {
                  setIsShareModalOpen(false);
                  await shareDailyCardByTimeframe('overall');
                }}
                className="w-full flex flex-col items-center justify-center gap-0.5 p-3.5 bg-white border border-[#0A3C6E]/20 hover:bg-[#EAF4FB]/50 text-[#0A3C6E] rounded-xl font-bold active:scale-[0.98] transition-all shadow-sm cursor-pointer"
              >
                <span className="text-xs font-black uppercase tracking-wider">Overall Report</span>
                <span className="text-[10px] text-[#333333]/65 font-semibold">Complete ledger breakdown</span>
              </button>
              
              <button
                onClick={() => setIsShareModalOpen(false)}
                className="w-full py-2.5 bg-[#EFF3F7] hover:bg-[#D1E8F7]/60 text-[#333333] font-bold rounded-xl text-xs uppercase tracking-wider active:scale-[0.98] transition-all cursor-pointer mt-2"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default Dashboard;
