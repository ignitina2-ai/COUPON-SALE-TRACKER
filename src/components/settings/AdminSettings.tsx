import React, { useState } from 'react';
import { Shield, Plus, Trash2, Check, X, ShieldAlert, BadgeCheck, CheckCircle2 } from 'lucide-react';
import { APP_HIDEABLE_PAGES } from '@/types';
import { cn } from '@/lib/utils';
import ToggleSwitch from '../ToggleSwitch';

export interface AllowedUser {
  email: string;
  role: 'Super Admin' | 'Helper Admin' | 'Secretary';
  status: 'ACTIVE' | 'DISABLED';
  canAdd: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canShareReport?: boolean;
  canManageWinners?: boolean;
  hideIncomeExpense?: boolean;
  hideSecretaryHandover?: boolean;
  hiddenPages?: string[];
  addedAt: string;
  addedBy: string;
}

interface AdminSettingsProps {
  user: { email: string; displayName: string; photoURL?: string } | null;
  allowedUsers: AllowedUser[];
  onAddAllowedUser: (email: string, role: AllowedUser['role'], perms: { canAdd: boolean; canEdit: boolean; canDelete: boolean; canManageWinners?: boolean }) => Promise<void>;
  onToggleAllowedUserDisabled: (email: string, currentStatus: AllowedUser['status']) => Promise<void>;
  onUpdateAllowedUserPermission: (email: string, field: 'canAdd' | 'canEdit' | 'canDelete' | 'canShareReport' | 'canManageWinners' | 'hideIncomeExpense' | 'hideSecretaryHandover', val: boolean) => Promise<void>;
  onUpdateAllowedUserHiddenPages?: (email: string, hiddenPages: string[]) => Promise<void>;
  setUserToRevoke: (email: string | null) => void;
  showNotification: (type: 'success' | 'error', text: string) => void;
}

export function AdminSettings({
  user,
  allowedUsers,
  onAddAllowedUser,
  onToggleAllowedUserDisabled,
  onUpdateAllowedUserPermission,
  onUpdateAllowedUserHiddenPages,
  setUserToRevoke,
  showNotification,
}: AdminSettingsProps) {
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<'Super Admin' | 'Helper Admin' | 'Secretary'>('Helper Admin');
  const [perms, setPerms] = useState({ canAdd: true, canEdit: true, canDelete: false, canManageWinners: false });
  const [isAdding, setIsAdding] = useState(false);

  // Strict check to ensure the primary trust administrator has full edit and administrative controls over helpers
  const isPrimary = user?.email?.toLowerCase().trim() === 'ignitina2@gmail.com';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const emailToRegister = newEmail.trim().toLowerCase();
    if (!emailToRegister) return;
    if (!emailToRegister.includes('@')) {
      showNotification('error', 'Please enter a valid email address.');
      return;
    }

    if (emailToRegister === 'ignitina2@gmail.com') {
      showNotification('error', 'This email is already recognized as the Trust Super Administrator.');
      return;
    }

    if (allowedUsers.some(u => u.email === emailToRegister)) {
      showNotification('error', 'This email address is already listed in the allowed users registry.');
      return;
    }

    setIsAdding(true);
    try {
      await onAddAllowedUser(emailToRegister, newRole, perms);
      showNotification('success', `Success! Registered "${emailToRegister}" as an authorized team member.`);
      setNewEmail('');
      setPerms({ canAdd: true, canEdit: true, canDelete: false, canManageWinners: false });
    } catch (err) {
      showNotification('error', 'Failed to register the new user. Please try again.');
    } finally {
      setIsAdding(false);
    }
  };

  const [isExpanded, setIsExpanded] = useState(false);

  return (
    <div id="settings-card-admin" className="bg-white p-6 md:p-8 rounded-3xl border border-slate-100 shadow-sm space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3 text-left">
          <div className="bg-blue-50 p-2.5 rounded-2xl text-blue-600">
            <Shield size={20} />
          </div>
          <div>
            <h3 className="text-sm font-black text-slate-900 tracking-tight uppercase leading-tight">Trust Admin Team & Permissions</h3>
            <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mt-0.5">Control other user emails allowed to log in and update database</p>
          </div>
        </div>

        {/* Toggle Switch */}
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest hidden sm:inline">
            {isExpanded ? "Setup open" : "Setup hidden"}
          </span>
          <ToggleSwitch
            checked={isExpanded}
            onChange={() => setIsExpanded(!isExpanded)}
            title={isExpanded ? "Collapse Admin Settings" : "Expand Admin Settings"}
          />
        </div>
      </div>

      {!isExpanded ? (
        /* Collapsed summary layout to save massive amount of space */
        <div className="p-4 bg-slate-50/75 hover:bg-slate-50 border border-slate-100 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-4 transition-colors animate-in fade-in duration-300 text-left font-sans">
          <div className="space-y-1.5 w-full sm:w-auto">
            <h4 className="text-xs font-black text-slate-800 uppercase tracking-wider">Authorized Team Status</h4>
            <div className="font-mono text-[9px] text-slate-500 font-bold flex flex-wrap gap-1.5">
              <span className="inline-flex items-center gap-1 bg-blue-50/50 text-blue-700 border border-blue-100/50 px-2.5 py-0.5 rounded-lg">
                Super Admin: ignitina2@gmail.com
              </span>
              <span className="inline-flex items-center gap-1 bg-slate-100/60 text-slate-700 border border-slate-200/40 px-2.5 py-0.5 rounded-lg">
                Authorized helpers: {allowedUsers.length}
              </span>
            </div>
          </div>
          <span className="self-end sm:self-center text-[9px] text-slate-500 font-black uppercase tracking-wider bg-slate-200/50 border border-slate-200/20 px-3 py-1.5 rounded-xl">
            Team Security Live
          </span>
        </div>
      ) : (
        /* Expanded layout */
        <div className="space-y-6 animate-in fade-in slide-in-from-top-2 duration-300">
          <div className="p-3.5 rounded-2xl bg-blue-50/70 border border-blue-100 text-[11px] font-semibold text-blue-900 leading-relaxed text-left">
            ഒരേ സമയത്ത് ഒന്നിലധികം ആളുകൾക്ക് ഈ ആപ്പ് ഉപയോഗിക്കാനും വിവരങ്ങൾ ചേർക്കാനും എഡിറ്റ് ചെയ്യാനും, അവരുടെ Google (Gmail) വിലാസങ്ങൾ താഴെ ചേർത്ത് <strong>ADD</strong> / <strong>EDIT</strong> ഓൺ ചെയ്യുക. മാറ്റങ്ങൾ എല്ലാവർക്കും ഉടൻ തന്നെ തത്സമയം (real-time) കാണാം.
          </div>
          {isPrimary ? (
            <form onSubmit={handleSubmit} className="bg-slate-50 p-4 rounded-xl border border-slate-100 grid grid-cols-1 md:grid-cols-12 gap-3.5 items-end text-left">
              <div className="md:col-span-4 space-y-1 col-span-1">
                <label className="text-[9px] font-black uppercase text-slate-500 tracking-wider">Email Address to Allow</label>
                <input
                  type="email"
                  required
                  placeholder="e.g. couponhelper@gmail.com"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs font-semibold focus:outline-none focus:border-blue-500 shadow-sm transition-colors placeholder:text-slate-400"
                />
              </div>

          <div className="md:col-span-3 space-y-1 col-span-1">
            <label className="text-[9px] font-black uppercase text-slate-500 tracking-wider">Default Role</label>
            <select
              value={newRole}
              onChange={(e) => {
                const roleValue = e.target.value as AllowedUser['role'];
                setNewRole(roleValue);
                if (roleValue === 'Super Admin') {
                  setPerms(prev => ({ ...prev, canAdd: true, canEdit: true, canDelete: true }));
                } else if (roleValue === 'Helper Admin') {
                  setPerms(prev => ({ ...prev, canAdd: true, canEdit: true, canDelete: false }));
                } else {
                  setPerms(prev => ({ ...prev, canAdd: true, canEdit: false, canDelete: false }));
                }
              }}
              className="w-full bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs font-semibold focus:outline-none focus:border-blue-500 shadow-sm transition-colors cursor-pointer"
            >
              <option value="Super Admin">Super Admin (All Access)</option>
              <option value="Helper Admin">Helper Admin (Add & Edit)</option>
              <option value="Secretary">Secretary (Add Only)</option>
            </select>
          </div>

          <div className="md:col-span-3 space-y-1 col-span-1">
            <label className="text-[9px] font-black uppercase text-slate-500 tracking-wider block">Explicit Actions</label>
            <div className="flex flex-wrap gap-1 items-center min-h-[34px] select-none">
              <label className="inline-flex items-center gap-1 text-[9px] font-black cursor-pointer bg-white px-2 py-1 rounded-md border border-slate-200 shrink-0">
                <input
                  type="checkbox"
                  checked={perms.canAdd}
                  disabled={newRole === 'Super Admin'}
                  onChange={(e) => setPerms(prev => ({ ...prev, canAdd: e.target.checked }))}
                  className="rounded text-blue-600 focus:ring-0 focus:ring-offset-0 w-3 h-3"
                />
                ADD
              </label>
              <label className="inline-flex items-center gap-1 text-[9px] font-black cursor-pointer bg-white px-2 py-1 rounded-md border border-slate-200 shrink-0">
                <input
                  type="checkbox"
                  checked={perms.canEdit}
                  disabled={newRole === 'Super Admin'}
                  onChange={(e) => setPerms(prev => ({ ...prev, canEdit: e.target.checked }))}
                  className="rounded text-blue-600 focus:ring-0 focus:ring-offset-0 w-3 h-3"
                />
                EDIT
              </label>
              <label className="inline-flex items-center gap-1 text-[9px] font-black cursor-pointer bg-white px-2 py-1 rounded-md border border-slate-200 shrink-0">
                <input
                  type="checkbox"
                  checked={perms.canDelete}
                  disabled={newRole === 'Super Admin'}
                  onChange={(e) => setPerms(prev => ({ ...prev, canDelete: e.target.checked }))}
                  className="rounded text-blue-600 focus:ring-0 focus:ring-offset-0 w-3 h-3"
                />
                DEL
              </label>
              <label
                className="inline-flex items-center gap-1 text-[9px] font-black cursor-pointer bg-white px-2 py-1 rounded-md border border-teal-200 text-teal-800 shrink-0"
                title="Allow adding/editing winner coupon numbers and marking prizes collected"
              >
                <input
                  type="checkbox"
                  checked={perms.canManageWinners}
                  onChange={(e) => setPerms(prev => ({ ...prev, canManageWinners: e.target.checked }))}
                  className="rounded accent-teal-700 focus:ring-0 focus:ring-offset-0 w-3 h-3"
                />
                WINNERS
              </label>
            </div>
          </div>

          <div className="md:col-span-2 col-span-1 space-y-1">
            <span className="text-[9px] font-black uppercase text-slate-500 tracking-wider block opacity-0 select-none">Add User</span>
            <button
              type="submit"
              disabled={isAdding}
              className="w-full h-8.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[10px] font-black tracking-wide flex items-center justify-center gap-1 shadow-md shadow-blue-500/5 cursor-pointer transition-all active:scale-95 disabled:opacity-50"
            >
              <Plus size={12} />
              <span>{isAdding ? 'ADDING...' : 'ADD USER'}</span>
            </button>
          </div>
        </form>
      ) : (
        <div className="bg-amber-50/50 border border-amber-100 p-4 rounded-2xl text-left flex items-start gap-3">
          <ShieldAlert className="text-amber-600 shrink-0 mt-0.5" size={16} />
          <div className="space-y-0.5">
            <p className="text-xs font-black text-amber-900">Permission Management Locked</p>
            <p className="text-[10px] text-amber-700 leading-relaxed font-semibold">
              You are currently logged in as a secondary administrator. Only the primary developer main administrator (<strong className="font-extrabold text-slate-800">ignitina2@gmail.com</strong>) has access authorization to grant, revoke, or modify permissions for other parish registry helpers.
            </p>
          </div>
        </div>
      )}

      {/* Allowed Users List Table */}
      <div className="border border-slate-100 rounded-3xl overflow-hidden bg-slate-50/50">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-100/80 border-b border-slate-200 text-slate-500 select-none font-bold text-[10px] uppercase tracking-wider">
                <th className="px-3 sm:px-4 py-3">Helper Email Address</th>
                <th className="px-3 sm:px-4 py-3">Assigned Role</th>
                <th className="px-3 sm:px-4 py-3">Login Status</th>
                <th className="px-3 sm:px-4 py-3 text-center">Permitted Actions</th>
                <th className="px-3 sm:px-4 py-3 text-center">Tab Visibility Controls</th>
                {isPrimary && <th className="px-3 sm:px-4 py-3 text-center">Revoke Access</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {/* Implicit Primary Admin is always active */}
              <tr className="bg-white hover:bg-slate-50/50 transition-colors">
                <td className="px-3 sm:px-4 py-3">
                  <div className="font-extrabold text-slate-950 flex items-center gap-1.5">
                    ignitina2@gmail.com
                    <BadgeCheck size={14} className="text-blue-500" />
                  </div>
                </td>
                <td className="px-3 sm:px-4 py-3">
                  <span className="bg-blue-100 text-blue-800 text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded">
                    Primary Owner
                  </span>
                </td>
                <td className="px-3 sm:px-4 py-3">
                  <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full border border-emerald-100">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                    ACTIVE INDEFINITELY
                  </span>
                </td>
                <td className="px-3 sm:px-4 py-3 text-center">
                  <div className="inline-flex flex-wrap gap-1 justify-center">
                    <span className="bg-slate-100 text-slate-700 text-[9px] font-black px-1.5 py-0.5 rounded-lg">ADD</span>
                    <span className="bg-slate-100 text-slate-700 text-[9px] font-black px-1.5 py-0.5 rounded-lg">EDIT</span>
                    <span className="bg-slate-100 text-slate-700 text-[9px] font-black px-1.5 py-0.5 rounded-lg">DEL</span>
                    <span className="bg-slate-100 text-slate-700 text-[9px] font-black px-1.5 py-0.5 rounded-lg">SHARE</span>
                    <span className="bg-teal-50 text-teal-800 border border-teal-200 text-[9px] font-black px-1.5 py-0.5 rounded-lg">WINNERS</span>
                  </div>
                </td>
                <td className="px-3 sm:px-4 py-3 text-center">
                  <span className="bg-emerald-100 text-emerald-800 text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md">
                    ALL TABS ACTIVE
                  </span>
                </td>
                {isPrimary && <td className="px-3 sm:px-4 py-3 text-center text-slate-400 font-bold text-[10px]">—</td>}
              </tr>

              {allowedUsers.length === 0 ? (
                <tr>
                  <td colSpan={isPrimary ? 6 : 5} className="px-3 sm:px-4 py-12 text-center text-slate-400 font-medium">
                    No secondary administrators are registered yet. All logged-in Google users besides the primary owner will be blocked until listed above!
                  </td>
                </tr>
              ) : (
                allowedUsers.map((userObj) => (
                  <tr key={userObj.email} className="bg-white hover:bg-slate-50/50 transition-colors">
                    <td className="px-3 sm:px-4 py-3">
                      <div className="font-semibold text-slate-800">{userObj.email}</div>
                      <div className="text-[9px] text-slate-400 font-bold">Added {new Date(userObj.addedAt).toLocaleDateString()}</div>
                    </td>
                    <td className="px-3 sm:px-4 py-3">
                      <span className={cn(
                        "text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded",
                        userObj.role === 'Super Admin' 
                          ? "bg-purple-100 text-purple-700" 
                          : userObj.role === 'Helper Admin'
                            ? "bg-slate-100 text-slate-700"
                            : "bg-amber-100 text-amber-700"
                      )}>
                        {userObj.role}
                      </span>
                    </td>
                    <td className="px-3 sm:px-4 py-3">
                      <div className="flex items-center gap-2 select-none">
                        <ToggleSwitch
                          size="sm"
                          checked={userObj.status === 'ACTIVE'}
                          disabled={!isPrimary}
                          onChange={() => onToggleAllowedUserDisabled(userObj.email, userObj.status)}
                          title={userObj.status === 'ACTIVE' ? "Deactivate helper email id login access" : "Activate helper email id login access"}
                        />
                        <span className={cn(
                          "text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border",
                          userObj.status === 'ACTIVE'
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-rose-50 text-rose-700 border-rose-200"
                        )}>
                          {userObj.status === 'ACTIVE' ? "ENABLED" : "DISABLED"}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 sm:px-4 py-3 text-center">
                      <div className="flex flex-wrap gap-1.5 justify-center items-center max-w-[210px] mx-auto">
                        <button
                          type="button"
                          disabled={!isPrimary || userObj.role === 'Super Admin'}
                          onClick={() => onUpdateAllowedUserPermission(userObj.email, 'canAdd', !userObj.canAdd)}
                          className={cn(
                            "text-[9px] font-black px-1.5 py-0.5 rounded-lg border cursor-pointer select-none transition-colors",
                            userObj.canAdd 
                              ? "bg-blue-50 text-blue-700 border-blue-100" 
                              : "bg-slate-50 text-slate-400 border-slate-200"
                          )}
                        >
                          ADD
                        </button>
                        <button
                          type="button"
                          disabled={!isPrimary || userObj.role === 'Super Admin'}
                          onClick={() => onUpdateAllowedUserPermission(userObj.email, 'canEdit', !userObj.canEdit)}
                          className={cn(
                            "text-[9px] font-black px-1.5 py-0.5 rounded-lg border cursor-pointer select-none transition-colors",
                            userObj.canEdit 
                              ? "bg-blue-50 text-blue-700 border-blue-100" 
                              : "bg-slate-50 text-slate-400 border-slate-200"
                          )}
                        >
                          EDIT
                        </button>
                        <button
                          type="button"
                          disabled={!isPrimary || userObj.role === 'Super Admin'}
                          onClick={() => onUpdateAllowedUserPermission(userObj.email, 'canDelete', !userObj.canDelete)}
                          className={cn(
                            "text-[9px] font-black px-1.5 py-0.5 rounded-lg border cursor-pointer select-none transition-colors",
                            userObj.canDelete 
                              ? "bg-blue-50 text-blue-700 border-blue-100" 
                              : "bg-slate-50 text-slate-400 border-slate-200"
                          )}
                        >
                          DEL
                        </button>
                        <button
                          type="button"
                          disabled={!isPrimary || userObj.role === 'Super Admin'}
                          onClick={() => onUpdateAllowedUserPermission(userObj.email, 'canShareReport', userObj.canShareReport !== false ? false : true)}
                          className={cn(
                            "text-[9px] font-black px-1.5 py-0.5 rounded-lg border cursor-pointer select-none transition-colors",
                            userObj.canShareReport !== false 
                              ? "bg-blue-50 text-blue-700 border-blue-100" 
                              : "bg-slate-50 text-slate-400 border-slate-200"
                          )}
                          title={userObj.canShareReport !== false ? "Can download and share reports" : "Restricted from sharing reports"}
                        >
                          SHARE
                        </button>
                        <button
                          type="button"
                          disabled={!isPrimary}
                          onClick={() => onUpdateAllowedUserPermission(userObj.email, 'canManageWinners', userObj.canManageWinners === true ? false : true)}
                          className={cn(
                            "text-[9px] font-black px-1.5 py-0.5 rounded-lg border cursor-pointer select-none transition-colors whitespace-nowrap",
                            userObj.canManageWinners === true
                              ? "bg-teal-50 text-teal-800 border-teal-300"
                              : "bg-slate-50 text-slate-400 border-slate-200"
                          )}
                          title={userObj.canManageWinners === true ? "Can add/edit winner coupon numbers and mark prizes collected" : "Restricted from editing Winner List & Collected status"}
                        >
                          WINNERS
                        </button>
                      </div>
                    </td>
                    <td className="px-3 sm:px-4 py-3 text-center">
                      <div className="flex flex-wrap gap-1 justify-center items-center max-w-[260px] mx-auto">
                        {APP_HIDEABLE_PAGES.map((page) => {
                          const legacyHidden =
                            (page.id === 'income-expense' && !!userObj.hideIncomeExpense) ||
                            (page.id === 'secretary-handover' && !!userObj.hideSecretaryHandover);
                          const isHidden = (userObj.hiddenPages || []).includes(page.id) || legacyHidden;

                          const handleToggleUserPage = () => {
                            if (onUpdateAllowedUserHiddenPages) {
                              const baseSet = new Set<string>(userObj.hiddenPages || []);
                              if (userObj.hideIncomeExpense) baseSet.add('income-expense');
                              if (userObj.hideSecretaryHandover) baseSet.add('secretary-handover');
                              if (isHidden) {
                                baseSet.delete(page.id);
                              } else {
                                baseSet.add(page.id);
                              }
                              void onUpdateAllowedUserHiddenPages(userObj.email, Array.from(baseSet));
                            } else if (page.id === 'income-expense') {
                              void onUpdateAllowedUserPermission(userObj.email, 'hideIncomeExpense', !userObj.hideIncomeExpense);
                            } else if (page.id === 'secretary-handover') {
                              void onUpdateAllowedUserPermission(userObj.email, 'hideSecretaryHandover', !userObj.hideSecretaryHandover);
                            }
                          };

                          return (
                            <button
                              key={page.id}
                              type="button"
                              disabled={!isPrimary}
                              onClick={handleToggleUserPage}
                              className={cn(
                                "text-[9px] font-black px-1.5 py-0.5 rounded-lg border cursor-pointer select-none transition-colors duration-150 flex items-center gap-1 whitespace-nowrap",
                                isHidden
                                  ? "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100"
                                  : "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
                              )}
                              title={isHidden ? `${page.label} is HIDDEN for ${userObj.email}` : `${page.label} is VISIBLE for ${userObj.email}`}
                            >
                              <span className={cn("w-1 h-1 rounded-full shrink-0", isHidden ? "bg-rose-500" : "bg-emerald-500")} />
                              <span>{page.shortLabel}</span>
                            </button>
                          );
                        })}
                      </div>
                    </td>
                    {isPrimary && (
                      <td className="px-3 sm:px-4 py-3 text-center">
                        <button
                          type="button"
                          onClick={() => setUserToRevoke(userObj.email)}
                          className="text-slate-400 hover:text-rose-600 transition-colors bg-transparent border-0 cursor-pointer p-1"
                          title="Revoke access immediately"
                        >
                          <Trash2 size={16} />
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
    )}
    </div>
  );
};
