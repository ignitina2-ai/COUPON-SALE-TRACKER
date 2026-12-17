import React, { useState } from 'react';
import { Eye, EyeOff, RotateCcw, ShieldCheck } from 'lucide-react';
import { APP_HIDEABLE_PAGES } from '@/types';
import { cn } from '@/lib/utils';
import ToggleSwitch from '../ToggleSwitch';

interface PageVisibilitySettingsProps {
  hiddenPagesForOthers: string[];
  onUpdateHiddenPagesForOthers: (pages: string[]) => Promise<void>;
  isPrimaryAdmin: boolean;
  showNotification: (type: 'success' | 'error', message: string) => void;
}

export function PageVisibilitySettings({
  hiddenPagesForOthers,
  onUpdateHiddenPagesForOthers,
  isPrimaryAdmin,
  showNotification,
}: PageVisibilitySettingsProps) {
  const [savingPageId, setSavingPageId] = useState<string | null>(null);

  const handleTogglePage = async (pageId: string, pageLabel: string) => {
    if (!isPrimaryAdmin || savingPageId) return;
    const isCurrentlyHidden = hiddenPagesForOthers.includes(pageId);
    const nextPages = isCurrentlyHidden
      ? hiddenPagesForOthers.filter((id) => id !== pageId)
      : [...hiddenPagesForOthers, pageId];

    setSavingPageId(pageId);
    try {
      await onUpdateHiddenPagesForOthers(nextPages);
      showNotification(
        'success',
        isCurrentlyHidden
          ? `"${pageLabel}" is now visible to other users.`
          : `"${pageLabel}" is now hidden from other users.`
      );
    } catch (err) {
      showNotification('error', 'Failed updating page visibility settings.');
    } finally {
      setSavingPageId(null);
    }
  };

  const handleShowAll = async () => {
    if (!isPrimaryAdmin || savingPageId || hiddenPagesForOthers.length === 0) return;
    setSavingPageId('__ALL__');
    try {
      await onUpdateHiddenPagesForOthers([]);
      showNotification('success', 'All pages are now visible to authorized team users.');
    } catch (err) {
      showNotification('error', 'Failed resetting page visibility.');
    } finally {
      setSavingPageId(null);
    }
  };

  const hiddenCount = hiddenPagesForOthers.length;

  return (
    <div id="settings-card-page-visibility" className="bg-white p-6 md:p-8 rounded-3xl border border-slate-100 shadow-sm space-y-5 text-left">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="bg-indigo-50 p-2.5 rounded-2xl text-[#0A3C6E] shrink-0">
            {hiddenCount > 0 ? <EyeOff size={20} /> : <Eye size={20} />}
          </div>
          <div>
            <h3 className="text-sm font-black text-slate-900 tracking-tight uppercase leading-tight">
              Hide App Pages From Other Users
            </h3>
            <p className="text-[11px] text-slate-500 font-semibold mt-0.5">
              Select pages to hide from non-primary team members (Primary Admin always sees all pages)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
          <span
            className={cn(
              'text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-xl border',
              hiddenCount > 0
                ? 'bg-rose-50 text-rose-700 border-rose-200'
                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
            )}
          >
            {hiddenCount > 0 ? `${hiddenCount} Hidden` : 'All Pages Visible'}
          </span>

          {isPrimaryAdmin && hiddenCount > 0 && (
            <button
              type="button"
              onClick={handleShowAll}
              disabled={savingPageId !== null}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[10px] font-black uppercase tracking-wider bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 transition cursor-pointer disabled:opacity-50"
              title="Make all pages visible to other users"
            >
              <RotateCcw size={11} />
              <span>Show All</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {APP_HIDEABLE_PAGES.map((page) => {
          const isHidden = hiddenPagesForOthers.includes(page.id);
          const isBusy = savingPageId === page.id || savingPageId === '__ALL__';

          return (
            <div
              key={page.id}
              onClick={() => void handleTogglePage(page.id, page.label)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  void handleTogglePage(page.id, page.label);
                }
              }}
              className={cn(
                'flex items-center justify-between gap-3 px-3.5 py-3 rounded-2xl border transition-all select-none cursor-pointer',
                isHidden
                  ? 'bg-rose-50/60 border-rose-200 hover:bg-rose-50'
                  : 'bg-slate-50/70 border-slate-200/80 hover:bg-slate-100/70',
                (!isPrimaryAdmin || isBusy) && 'opacity-65 pointer-events-none'
              )}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={cn(
                    'w-7 h-7 rounded-xl flex items-center justify-center shrink-0 border',
                    isHidden
                      ? 'bg-rose-100 text-rose-700 border-rose-200'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  )}
                >
                  {isHidden ? <EyeOff size={14} /> : <Eye size={14} />}
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-black text-slate-800 truncate">{page.label}</p>
                  <p
                    className={cn(
                      'text-[10px] font-bold uppercase tracking-wider',
                      isHidden ? 'text-rose-600' : 'text-emerald-700'
                    )}
                  >
                    {isHidden ? 'Hidden for others' : 'Visible to all'}
                  </p>
                </div>
              </div>

              <div onClick={(e) => e.stopPropagation()} className="shrink-0">
                <ToggleSwitch
                  size="sm"
                  checked={isHidden}
                  disabled={!isPrimaryAdmin || isBusy}
                  onChange={() => void handleTogglePage(page.id, page.label)}
                  title={isHidden ? `Unhide ${page.label}` : `Hide ${page.label} from other users`}
                />
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-500 bg-slate-50 border border-slate-200/70 rounded-xl px-3.5 py-2.5">
        <ShieldCheck size={15} className="text-[#0A3C6E] shrink-0" />
        <span>
          Settings & Backup is always restricted to the primary admin (<strong className="text-slate-800">ignitina2@gmail.com</strong>). You can also customize visibility for individual team users below.
        </span>
      </div>
    </div>
  );
}
