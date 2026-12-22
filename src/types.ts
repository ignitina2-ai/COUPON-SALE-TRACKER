export type PaymentMethod = string;

export interface CustomPaymentMethod {
  id: string;
  label: string;
  isDisabled: boolean;
  isSystem: boolean;
  upiId?: string;
}

export interface PaymentHistoryEntry {
  id: string;
  amount: number;
  date: string;
  paymentMethod?: PaymentMethod;
  note?: string;
  recordedBy?: string;
}

export interface CouponReturnEntry {
  id: string;
  books: number;
  coupons: number;
  totalCoupons: number;
  amount: number;
  date: string;
  couponNumbers?: string;
  note?: string;
  recordedBy?: string;
}

export interface Transaction {
  id: string;
  date: string;
  name: string;
  phone?: string;
  email?: string;
  area: string;
  books: number;
  coupons: number;
  bookNumber?: string;
  couponNumber?: string;
  totalAmount: number;
  paidAmount: number;
  creditAmount: number;
  paymentMethod: PaymentMethod;
  paidToTreasurer: boolean;
  treasurerPaidDate?: string;
  paymentHistory?: PaymentHistoryEntry[];
  returnHistory?: CouponReturnEntry[];
  createdBy?: string;
  updatedBy?: string;
  updatedAt?: string;
}

export interface Sponsor {
  id: string;
  name: string;
  area: string;
  prizeDescription: string;
  prizeNumber?: number;
  amount: number;
  collectedAmount: number;
  status: 'COLLECTED' | 'PENDING' | 'FLAGGED';
  collectedDate?: string;
  prizeImageUrl?: string;
  prizeImageName?: string;
  createdBy?: string;
  updatedBy?: string;
  updatedAt?: string;
}

export interface CreditSettings {
  reminderEmailTemplate: string;
  reminderSMSTemplate: string;
  overdueThresholds: number[];
}

export interface SecretaryHandover {
  id: string;
  date: string;
  name: string;
  description: string;
  amount: number;
  createdBy?: string;
  updatedBy?: string;
  updatedAt?: string;
}

export interface AppData {
  transactions: Transaction[];
  sponsors: Sponsor[];
  incomeExpenses: IncomeExpense[];
  secretaryHandovers: SecretaryHandover[];
  checklistItems?: ChecklistItem[];
  logo?: string;
  logoMobile?: string;
  logoDesktop?: string;
  notificationsEnabled?: boolean;
  creditSettings?: CreditSettings;
  customPaymentLabels?: Record<PaymentMethod, string>;
  paymentMethodsList?: CustomPaymentMethod[];
  hiddenPagesForOthers?: string[];
}

export const APP_HIDEABLE_PAGES = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Dashboard' },
  { id: 'add-sale', label: 'Add Sale Card', shortLabel: 'Add Sale' },
  { id: 'transactions', label: 'Transaction History', shortLabel: 'History' },
  { id: 'book-wise', label: 'Book Wise', shortLabel: 'Book Wise' },
  { id: 'credit', label: 'Credit Management', shortLabel: 'Credit' },
  { id: 'secretary-handover', label: 'Treasury Handover', shortLabel: 'Treasury' },
  { id: 'prize-collection', label: 'Prize Collection', shortLabel: 'Prizes' },
  { id: 'prize-settings', label: 'Prize Settings', shortLabel: 'Prize Set.' },
  { id: 'winner-list', label: 'Winner List', shortLabel: 'Winners' },
  { id: 'income-expense', label: 'Income & Expense', shortLabel: 'Inc & Exp' },
  { id: 'checklist', label: 'Checklist', shortLabel: 'Checklist' },
] as const;

export type HideablePageId = (typeof APP_HIDEABLE_PAGES)[number]['id'];

export const DEFAULT_PAYMENT_LABELS: Record<PaymentMethod, string> = {
  CASH: 'Cash',
  CREDIT: 'Credit',
  'TRUST GPAY': 'TRUST GPAY',
  'SOFIA GPAY': 'SOFIA GPAY',
  'JOHNY GPAY': 'JOHNY GPAY',
  OTHER_UPI: 'Other UPI',
};

export const TRUST_UPI_ID = 'Mswipe.1420101426000874@axisbank';
export const TRUST_UPI_PHONE = '9497351377';
export const TRUST_UPI_NAME = 'St.Casimir charitable Trust Kadavoor';
export const TRUST_UPI_QR_IMAGE = '/assets/aistudio/Untitled-1_97623b8e.jpg';

export const getDefaultPaymentMethodsList = (customPaymentLabels?: Record<string, string>): CustomPaymentMethod[] => {
  return [
    { id: 'CASH', label: customPaymentLabels?.CASH || 'Cash', isDisabled: false, isSystem: true },
    { id: 'CREDIT', label: customPaymentLabels?.CREDIT || 'Credit', isDisabled: false, isSystem: true },
    { id: 'TRUST GPAY', label: customPaymentLabels?.['TRUST GPAY'] || 'TRUST GPAY', isDisabled: false, isSystem: false, upiId: TRUST_UPI_ID },
    { id: 'SOFIA GPAY', label: customPaymentLabels?.['SOFIA GPAY'] || 'SOFIA GPAY', isDisabled: false, isSystem: false },
    { id: 'JOHNY GPAY', label: customPaymentLabels?.['JOHNY GPAY'] || 'JOHNY GPAY', isDisabled: false, isSystem: false },
    { id: 'OTHER_UPI', label: customPaymentLabels?.OTHER_UPI || 'Other UPI', isDisabled: false, isSystem: false }
  ];
};

export type EntryType = 'INCOME' | 'EXPENSE';

export interface IncomeExpense {
  id: string;
  date: string;
  description: string;
  amount: number;
  type: EntryType;
  category?: string;
  receiptUrl?: string;
  receiptName?: string;
  createdBy?: string;
  updatedBy?: string;
  updatedAt?: string;
}

export type ChecklistPriority = 'LOW' | 'MEDIUM' | 'HIGH';

export interface ChecklistItem {
  id: string;
  title: string;
  completed: boolean;
  category?: string;
  priority?: ChecklistPriority;
  dueDate?: string;
  assignedTo?: string;
  notes?: string;
  createdAt: string;
  createdBy?: string;
  completedAt?: string;
  completedBy?: string;
  updatedAt?: string;
}

export const COUPON_PRICE = 100;
export const COUPONS_PER_BOOK = 25;
