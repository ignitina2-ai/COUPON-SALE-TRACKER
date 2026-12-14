import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Edit2,
  ListChecks,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Tag,
  Trash2,
  User,
  Calendar,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  X,
} from 'lucide-react';
import { format } from 'date-fns';
import { ChecklistItem, ChecklistPriority } from '@/types';
import { cn } from '@/lib/utils';
import ConfirmationModal from './ConfirmationModal';
import AnimatedNumber from './AnimatedNumber';

interface ChecklistManagementProps {
  items: ChecklistItem[];
  currentUserEmail?: string;
  currentUserName?: string;
  onAddItem: (item: Omit<ChecklistItem, 'id' | 'createdAt'>) => Promise<void> | void;
  onUpdateItem: (id: string, updates: Partial<ChecklistItem>) => Promise<void> | void;
  onDeleteItem: (ids: string[]) => Promise<void> | void;
  permissions?: {
    canAdd: boolean;
    canEdit: boolean;
    canDelete: boolean;
  };
}

const PRESET_CATEGORIES = [
  'General',
  'Coupon Distribution',
  'Prize & Draw',
  'Accounts & Handover',
  'Event Setup',
];

const PRIORITY_ORDER: Record<ChecklistPriority, number> = {
  HIGH: 0,
  MEDIUM: 1,
  LOW: 2,
};

const PRIORITY_BADGES: Record<
  ChecklistPriority,
  { label: string; badgeClass: string; dotClass: string }
> = {
  HIGH: {
    label: 'High',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    dotClass: 'bg-rose-500',
  },
  MEDIUM: {
    label: 'Medium',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
    dotClass: 'bg-amber-500',
  },
  LOW: {
    label: 'Low',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    dotClass: 'bg-slate-400',
  },
};

const getTodayISTStr = (): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

const formatShortDate = (isoOrDate?: string): string => {
  if (!isoOrDate) return '';
  const d = new Date(isoOrDate);
  if (isNaN(d.getTime())) return isoOrDate;
  return format(d, 'dd MMM yyyy');
};

const ChecklistManagement: React.FC<ChecklistManagementProps> = ({
  items = [],
  currentUserEmail,
  currentUserName,
  onAddItem,
  onUpdateItem,
  onDeleteItem,
  permissions,
}) => {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('General');
  const [priority, setPriority] = useState<ChecklistPriority>('MEDIUM');
  const [dueDate, setDueDate] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [notes, setNotes] = useState('');
  const [showDetails, setShowDetails] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'COMPLETED'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | ChecklistPriority>('ALL');
  const [deleteIds, setDeleteIds] = useState<string[]>([]);

  const canAdd = permissions?.canAdd !== false;
  const canEdit = permissions?.canEdit !== false;
  const canDelete = permissions?.canDelete !== false;
  const actorLabel = (currentUserName || currentUserEmail || 'Team Member').slice(0, 254);

  const stats = useMemo(() => {
    const total = items.length;
    const completed = items.filter((i) => i.completed).length;
    const pending = total - completed;
    const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, pending, percent };
  }, [items]);

  const availableCategories = useMemo(() => {
    const set = new Set<string>(PRESET_CATEGORIES);
    for (const item of items) {
      if (item.category && item.category.trim()) {
        set.add(item.category.trim());
      }
    }
    return Array.from(set);
  }, [items]);

  const todayStr = getTodayISTStr();

  const filteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return [...items]
      .filter((item) => {
        if (statusFilter === 'PENDING' && item.completed) return false;
        if (statusFilter === 'COMPLETED' && !item.completed) return false;

        const itemCat = (item.category || 'General').trim();
        if (categoryFilter !== 'ALL' && itemCat !== categoryFilter) return false;

        const itemPriority = item.priority || 'MEDIUM';
        if (priorityFilter !== 'ALL' && itemPriority !== priorityFilter) return false;

        if (!q) return true;
        return (
          item.title.toLowerCase().includes(q) ||
          itemCat.toLowerCase().includes(q) ||
          (item.assignedTo || '').toLowerCase().includes(q) ||
          (item.notes || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.completed !== b.completed) {
          return a.completed ? 1 : -1;
        }
        if (!a.completed) {
          const pA = PRIORITY_ORDER[a.priority || 'MEDIUM'];
          const pB = PRIORITY_ORDER[b.priority || 'MEDIUM'];
          if (pA !== pB) return pA - pB;
          if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
            return a.dueDate.localeCompare(b.dueDate);
          }
          if (a.dueDate && !b.dueDate) return -1;
          if (!a.dueDate && b.dueDate) return 1;
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        }
        return (
          new Date(b.completedAt || b.updatedAt || b.createdAt).getTime() -
          new Date(a.completedAt || a.updatedAt || a.createdAt).getTime()
        );
      });
  }, [items, searchTerm, statusFilter, categoryFilter, priorityFilter]);

  const completedIds = useMemo(
    () => items.filter((i) => i.completed).map((i) => i.id),
    [items]
  );

  const resetForm = () => {
    setTitle('');
    setCategory('General');
    setPriority('MEDIUM');
    setDueDate('');
    setAssignedTo('');
    setNotes('');
    setEditingId(null);
    setFormError(null);
    setShowDetails(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim().slice(0, 200);
    if (!cleanTitle) {
      setFormError('Please enter a checklist task title.');
      return;
    }

    if (editingId && !canEdit) {
      setFormError('Editing checklist items is disabled by the Primary Admin.');
      return;
    }
    if (!editingId && !canAdd) {
      setFormError('Adding checklist items is disabled by the Primary Admin.');
      return;
    }

    const cleanCategory = category.trim().slice(0, 60) || 'General';
    const cleanDueDate = dueDate.trim().slice(0, 32);
    const cleanAssignedTo = assignedTo.trim().slice(0, 100);
    const cleanNotes = notes.trim().slice(0, 500);

    setIsSubmitting(true);
    setFormError(null);

    try {
      if (editingId) {
        await onUpdateItem(editingId, {
          title: cleanTitle,
          category: cleanCategory,
          priority,
          dueDate: cleanDueDate,
          assignedTo: cleanAssignedTo,
          notes: cleanNotes,
          updatedAt: new Date().toISOString(),
        });
      } else {
        await onAddItem({
          title: cleanTitle,
          completed: false,
          category: cleanCategory,
          priority,
          dueDate: cleanDueDate || undefined,
          assignedTo: cleanAssignedTo || undefined,
          notes: cleanNotes || undefined,
          createdBy: actorLabel,
          updatedAt: new Date().toISOString(),
        });
      }
      resetForm();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save checklist item.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStartEdit = (item: ChecklistItem) => {
    if (!canEdit) return;
    setEditingId(item.id);
    setTitle(item.title);
    setCategory(item.category || 'General');
    setPriority(item.priority || 'MEDIUM');
    setDueDate(item.dueDate || '');
    setAssignedTo(item.assignedTo || '');
    setNotes(item.notes || '');
    setShowDetails(true);
    setFormError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleComplete = async (item: ChecklistItem) => {
    if (!canEdit) return;
    const nextCompleted = !item.completed;
    const nowIso = new Date().toISOString();
    await onUpdateItem(item.id, {
      completed: nextCompleted,
      completedAt: nextCompleted ? nowIso : '',
      completedBy: nextCompleted ? actorLabel : '',
      updatedAt: nowIso,
    });
  };

  return (
    <div className="space-y-4 md:space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <ListChecks size={22} className="text-blue-600 shrink-0" />
            <span>Checklist</span>
          </h1>
          <p className="text-slate-500 font-semibold text-xs mt-0.5">
            Track coupon sale, prize collection, and event preparation tasks
          </p>
        </div>

        <div className="flex items-center gap-2 print:hidden">
          {completedIds.length > 0 && canDelete && (
            <button
              type="button"
              onClick={() => setDeleteIds(completedIds)}
              className="px-3 py-2 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
            >
              <Trash2 size={14} />
              <span>Clear Done ({completedIds.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition active:scale-95 cursor-pointer"
            title="Print Checklist"
          >
            <Printer size={14} />
            <span className="hidden sm:inline">Print</span>
          </button>
        </div>
      </header>

      {/* Summary Cards & Progress */}
      <div className="grid grid-cols-3 gap-2.5 md:gap-4">
        <div className="bg-white p-3.5 md:p-4 rounded-2xl border border-slate-200/80 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            Total Tasks
          </span>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="text-xl md:text-2xl font-black text-slate-900 tabular-nums">
              <AnimatedNumber value={stats.total} />
            </span>
            <ClipboardList size={16} className="text-blue-500 hidden sm:block" />
          </div>
        </div>

        <div className="bg-white p-3.5 md:p-4 rounded-2xl border border-amber-200/70 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-600 block">
            Pending
          </span>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="text-xl md:text-2xl font-black text-amber-600 tabular-nums">
              <AnimatedNumber value={stats.pending} />
            </span>
            <Clock size={16} className="text-amber-500 hidden sm:block" />
          </div>
        </div>

        <div className="bg-white p-3.5 md:p-4 rounded-2xl border border-emerald-200/70 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 block">
            Completed
          </span>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="text-xl md:text-2xl font-black text-emerald-600 tabular-nums">
              <AnimatedNumber value={stats.completed} />
            </span>
            <span className="text-[11px] font-extrabold text-emerald-600 tabular-nums">
              <AnimatedNumber value={stats.percent} suffix="%" />
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-500 rounded-full transition-all duration-300"
              style={{ width: `${stats.percent}%` }}
            />
          </div>
        </div>
      </div>

      {/* Add / Edit Task Form */}
      {(canAdd || (editingId && canEdit)) && (
        <form
          onSubmit={handleSubmit}
          className="bg-white p-3.5 md:p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3 print:hidden"
        >
          {editingId && (
            <div className="flex items-center justify-between bg-blue-50 border border-blue-200 text-blue-800 px-3 py-1.5 rounded-xl text-xs font-bold">
              <span>Editing checklist item</span>
              <button
                type="button"
                onClick={resetForm}
                className="text-blue-700 hover:text-blue-900 flex items-center gap-1 cursor-pointer"
              >
                <X size={14} />
                <span>Cancel</span>
              </button>
            </div>
          )}

          {formError && (
            <div className="bg-rose-50 border border-rose-200 text-rose-700 px-3 py-2 rounded-xl flex items-center gap-2 text-xs font-semibold">
              <AlertCircle size={15} className="shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Add a checklist item (e.g., Verify Book #101–120 settlement)..."
              className="flex-1 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 outline-none text-sm font-semibold text-slate-900 placeholder:text-slate-400"
            />
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowDetails((v) => !v)}
                className={cn(
                  'px-3 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-1 transition cursor-pointer',
                  showDetails
                    ? 'bg-slate-100 border-slate-300 text-slate-800'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                )}
                aria-expanded={showDetails}
              >
                <span>Details</span>
                {showDetails ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow-sm transition active:scale-95 cursor-pointer"
              >
                {editingId ? <Check size={15} /> : <Plus size={15} />}
                <span>{editingId ? 'Save' : 'Add Task'}</span>
              </button>
            </div>
          </div>

          {showDetails && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                  Category
                </label>
                <input
                  type="text"
                  list="checklist-category-options"
                  maxLength={60}
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-xs font-semibold text-slate-900"
                  placeholder="General"
                />
                <datalist id="checklist-category-options">
                  {availableCategories.map((cat) => (
                    <option key={cat} value={cat} />
                  ))}
                </datalist>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                  Priority
                </label>
                <div className="grid grid-cols-3 gap-1">
                  {(['LOW', 'MEDIUM', 'HIGH'] as ChecklistPriority[]).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPriority(p)}
                      className={cn(
                        'py-2 rounded-lg text-[11px] font-bold border transition cursor-pointer',
                        priority === p
                          ? PRIORITY_BADGES[p].badgeClass
                          : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'
                      )}
                    >
                      {PRIORITY_BADGES[p].label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                  Due Date (Optional)
                </label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-xs font-semibold text-slate-900"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                  Assigned To (Optional)
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={assignedTo}
                  onChange={(e) => setAssignedTo(e.target.value)}
                  placeholder="Team member name"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-xs font-semibold text-slate-900"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-4 space-y-1">
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  maxLength={500}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Extra details, phone number, or instructions..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-xs font-semibold text-slate-900"
                />
              </div>
            </div>
          )}
        </form>
      )}

      {/* Search & Filters */}
      <div className="bg-white p-3 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col lg:flex-row gap-2.5 items-stretch lg:items-center justify-between print:hidden">
        <div className="relative flex-1">
          <Search
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
          />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search tasks, assignee, notes..."
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-slate-100 p-0.5 rounded-xl border border-slate-200">
            {(['ALL', 'PENDING', 'COMPLETED'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={cn(
                  'px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer',
                  statusFilter === status
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                )}
              >
                {status === 'ALL' ? 'All' : status === 'PENDING' ? 'Pending' : 'Done'}
              </button>
            ))}
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="ALL">All Categories</option>
            {availableCategories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'ALL' | ChecklistPriority)}
            aria-label="Filter by priority"
            className="px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="ALL">All Priorities</option>
            <option value="HIGH">High Priority</option>
            <option value="MEDIUM">Medium Priority</option>
            <option value="LOW">Low Priority</option>
          </select>

          {(searchTerm || statusFilter !== 'ALL' || categoryFilter !== 'ALL' || priorityFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setStatusFilter('ALL');
                setCategoryFilter('ALL');
                setPriorityFilter('ALL');
              }}
              className="px-2.5 py-2 text-xs font-bold text-slate-500 hover:text-slate-900 flex items-center gap-1 cursor-pointer"
              title="Reset filters"
            >
              <RotateCcw size={13} />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Checklist List */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {filteredItems.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
              <CheckCircle2 size={24} />
            </div>
            <p className="text-sm font-bold text-slate-800">
              {items.length === 0 ? 'No checklist items yet' : 'No matching checklist items'}
            </p>
            <p className="text-xs text-slate-500">
              {items.length === 0
                ? 'Add your first task above to coordinate coupon sales, prizes, or handovers.'
                : 'Try adjusting your search or filter selections.'}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {filteredItems.map((item) => {
              const pInfo = PRIORITY_BADGES[item.priority || 'MEDIUM'];
              const isOverdue = Boolean(
                !item.completed && item.dueDate && item.dueDate < todayStr
              );

              return (
                <li
                  key={item.id}
                  className={cn(
                    'p-3.5 md:px-5 md:py-3.5 flex items-start gap-3 transition-colors',
                    item.completed ? 'bg-slate-50/70' : 'hover:bg-slate-50/60'
                  )}
                >
                  <button
                    type="button"
                    disabled={!canEdit}
                    onClick={() => handleToggleComplete(item)}
                    aria-label={
                      item.completed ? `Mark "${item.title}" as pending` : `Mark "${item.title}" as completed`
                    }
                    className={cn(
                      'mt-0.5 w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 transition active:scale-90',
                      canEdit ? 'cursor-pointer' : 'cursor-not-allowed opacity-60',
                      item.completed
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-white border-slate-300 hover:border-blue-500 text-transparent'
                    )}
                  >
                    <Check size={14} strokeWidth={3} />
                  </button>

                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          'text-sm font-bold break-words',
                          item.completed ? 'line-through text-slate-400' : 'text-slate-900'
                        )}
                      >
                        {item.title}
                      </span>

                      <span
                        className={cn(
                          'inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold',
                          item.completed
                            ? 'bg-slate-100 text-slate-400 border-slate-200'
                            : pInfo.badgeClass
                        )}
                      >
                        <span className={cn('w-1.5 h-1.5 rounded-full', item.completed ? 'bg-slate-400' : pInfo.dotClass)} />
                        {pInfo.label}
                      </span>
                    </div>

                    {item.notes && (
                      <p
                        className={cn(
                          'text-xs mt-1 break-words',
                          item.completed ? 'text-slate-400 line-through' : 'text-slate-600'
                        )}
                      >
                        {item.notes}
                      </p>
                    )}

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <Tag size={11} className="text-slate-400" />
                        {item.category || 'General'}
                      </span>

                      {item.assignedTo && (
                        <span className="inline-flex items-center gap-1">
                          <User size={11} className="text-slate-400" />
                          {item.assignedTo}
                        </span>
                      )}

                      {item.dueDate && (
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 tabular-nums',
                            isOverdue ? 'text-rose-600 font-bold' : ''
                          )}
                        >
                          <Calendar size={11} />
                          {formatShortDate(item.dueDate)}
                          {isOverdue ? ' (Overdue)' : ''}
                        </span>
                      )}

                      {item.completed && item.completedBy && (
                        <span className="inline-flex items-center gap-1 text-emerald-600">
                          <CheckCircle2 size={11} />
                          Done by {item.completedBy}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0 print:hidden">
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => handleStartEdit(item)}
                        className="p-2 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition cursor-pointer"
                        title="Edit task"
                        aria-label={`Edit ${item.title}`}
                      >
                        <Edit2 size={15} />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => setDeleteIds([item.id])}
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                        title="Delete task"
                        aria-label={`Delete ${item.title}`}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <ConfirmationModal
        isOpen={deleteIds.length > 0}
        onClose={() => setDeleteIds([])}
        onConfirm={() => {
          if (deleteIds.length > 0) {
            onDeleteItem(deleteIds);
            setDeleteIds([]);
          }
        }}
        title={deleteIds.length > 1 ? 'Clear Completed Tasks?' : 'Delete Checklist Item?'}
        message={
          deleteIds.length > 1
            ? `This will permanently delete ${deleteIds.length} completed checklist items for all team devices.`
            : 'Are you sure you want to permanently remove this checklist item?'
        }
        confirmText="Delete"
        type="danger"
      />
    </div>
  );
};

export default ChecklistManagement;
