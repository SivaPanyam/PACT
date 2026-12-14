import React, {useEffect, useState} from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  Globe,
  LogOut,
  RefreshCw,
  Shield,
  Smartphone,
  Trash2,
} from 'lucide-react';
import {pactApi} from '../services/api';
import type {UserProfile} from '../types/pact';
import {usePWAInstall} from '../hooks/usePWAInstall';

interface SettingsPageProps {
  user: UserProfile | null;
  onProfileUpdated: (user: UserProfile) => void;
  onLoadDemo: () => Promise<void>;
  onResetDemo: () => Promise<void>;
  onDataCleared: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  user,
  onProfileUpdated,
  onLoadDemo,
  onResetDemo,
  onDataCleared,
  onSignOut,
}) => {
  const {isInstallable, isInstalled, install} = usePWAInstall();
  const [displayName, setDisplayName] = useState(user?.displayName ?? 'Guest Workspace');
  const [language, setLanguage] = useState<'en' | 'hi'>(user?.preferences.language ?? 'en');
  const [timezone, setTimezone] = useState(user?.preferences.timezone ?? 'Asia/Kolkata');
  const [theme, setTheme] = useState<'light' | 'dark'>(user?.preferences.theme ?? 'light');
  const [notificationFrequency, setNotificationFrequency] = useState<
    'immediate' | 'daily_digest' | 'muted'
  >(user?.preferences.notificationFrequency ?? 'immediate');
  const [quietHoursEnabled, setQuietHoursEnabled] = useState(
    user?.preferences.quietHoursEnabled ?? true,
  );
  const [quietHoursStart, setQuietHoursStart] = useState(
    user?.preferences.quietHoursStart ?? '22:00',
  );
  const [quietHoursEnd, setQuietHoursEnd] = useState(user?.preferences.quietHoursEnd ?? '07:30');
  const [dataRetentionDays, setDataRetentionDays] = useState(
    user?.preferences.dataRetentionDays ?? 180,
  );
  const [aiProcessingConsent, setAiProcessingConsent] = useState(
    user?.preferences.aiProcessingConsent ?? true,
  );
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setDisplayName(user.displayName);
    setLanguage(user.preferences.language);
    setTimezone(user.preferences.timezone);
    setTheme(user.preferences.theme);
    setNotificationFrequency(user.preferences.notificationFrequency);
    setQuietHoursEnabled(user.preferences.quietHoursEnabled);
    setQuietHoursStart(user.preferences.quietHoursStart);
    setQuietHoursEnd(user.preferences.quietHoursEnd);
    setDataRetentionDays(user.preferences.dataRetentionDays);
    setAiProcessingConsent(user.preferences.aiProcessingConsent);
  }, [user]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await pactApi.updateProfile({
        displayName: displayName.trim() || 'Guest Workspace',
        language,
        timezone,
        theme,
        notificationFrequency,
        quietHoursEnabled,
        quietHoursStart,
        quietHoursEnd,
        dataRetentionDays,
        aiProcessingConsent,
      });
      onProfileUpdated(res.user);
      setNotice('Preferences saved.');
    } finally {
      setSaving(false);
    }
  };

  const handleExport = async () => {
    setBusyAction('export');
    try {
      const data = await pactApi.exportUserData();
      const blob = new Blob([JSON.stringify(data, null, 2)], {type: 'application/json'});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pact-workspace-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setNotice('Workspace JSON export downloaded.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteAll = async () => {
    setBusyAction('delete');
    try {
      await pactApi.deleteUserData(false);
      setConfirmDelete(false);
      await onDataCleared();
      setNotice('All workspace commitments, evidence, and graph edges have been permanently deleted.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      {notice && (
        <div className="rounded-xl bg-[#EDF5F1] dark:bg-[#182E26] border border-[#CBE5D8] dark:border-[#254539] px-4 py-3 text-xs sm:text-sm text-[#123D32] dark:text-[#79D8AE] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Workspace & Localization Form */}
      <form
        onSubmit={(e) => void handleSave(e)}
        className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5 space-y-5"
      >
        <div className="flex items-center gap-2">
          <Globe className="w-4 h-4 text-[#123D32] dark:text-[#79D8AE]" />
          <h2 className="font-display text-base font-bold">Profile, language & notifications</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold mb-1.5">Workspace display name</label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#DCE4DF] dark:border-[#243E35] bg-[#F8FAF9] dark:bg-[#0F1C18] text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">Interface language</label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as 'en' | 'hi')}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#DCE4DF] dark:border-[#243E35] bg-[#F8FAF9] dark:bg-[#0F1C18] text-sm"
            >
              <option value="en">English (en)</option>
              <option value="hi">हिन्दी — Hindi (hi)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">Timezone</label>
            <select
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#DCE4DF] dark:border-[#243E35] bg-[#F8FAF9] dark:bg-[#0F1C18] text-sm"
            >
              <option value="Asia/Kolkata">Asia/Kolkata (IST, UTC+05:30)</option>
              <option value="UTC">UTC</option>
              <option value="America/New_York">America/New_York (ET)</option>
              <option value="Europe/London">Europe/London (GMT/BST)</option>
              <option value="Asia/Singapore">Asia/Singapore (SGT)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">Color theme</label>
            <select
              value={theme}
              onChange={(e) => setTheme(e.target.value as 'light' | 'dark')}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#DCE4DF] dark:border-[#243E35] bg-[#F8FAF9] dark:bg-[#0F1C18] text-sm"
            >
              <option value="light">Light mode</option>
              <option value="dark">Dark mode</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">Notification frequency</label>
            <select
              value={notificationFrequency}
              onChange={(e) =>
                setNotificationFrequency(e.target.value as 'immediate' | 'daily_digest' | 'muted')
              }
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#DCE4DF] dark:border-[#243E35] bg-[#F8FAF9] dark:bg-[#0F1C18] text-sm"
            >
              <option value="immediate">Immediate critical alerts</option>
              <option value="daily_digest">Daily digest only</option>
              <option value="muted">Muted</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">Evidence retention</label>
            <select
              value={dataRetentionDays}
              onChange={(e) => setDataRetentionDays(Number(e.target.value))}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#DCE4DF] dark:border-[#243E35] bg-[#F8FAF9] dark:bg-[#0F1C18] text-sm"
            >
              <option value={30}>30 days</option>
              <option value={90}>90 days</option>
              <option value={180}>180 days</option>
              <option value={365}>365 days</option>
            </select>
          </div>
        </div>

        {/* Quiet hours & AI consent */}
        <div className="pt-4 border-t border-[#E5ECE8] dark:border-[#1E332C] space-y-3">
          <label className="flex items-center justify-between gap-3 text-xs sm:text-sm">
            <span>
              <strong>Quiet hours</strong> (suppress non-critical reminders overnight)
            </span>
            <input
              type="checkbox"
              checked={quietHoursEnabled}
              onChange={(e) => setQuietHoursEnabled(e.target.checked)}
              className="w-4 h-4 accent-[#123D32]"
            />
          </label>

          {quietHoursEnabled && (
            <div className="grid grid-cols-2 gap-3 max-w-xs">
              <div>
                <label className="block text-[11px] text-[#64748B] mb-1">Start</label>
                <input
                  type="time"
                  value={quietHoursStart}
                  onChange={(e) => setQuietHoursStart(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#DCE4DF] dark:border-[#243E35] bg-[#F8FAF9] dark:bg-[#0F1C18] text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#64748B] mb-1">End</label>
                <input
                  type="time"
                  value={quietHoursEnd}
                  onChange={(e) => setQuietHoursEnd(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#DCE4DF] dark:border-[#243E35] bg-[#F8FAF9] dark:bg-[#0F1C18] text-xs font-mono"
                />
              </div>
            </div>
          )}

          <label className="flex items-start justify-between gap-3 pt-2 text-xs sm:text-sm">
            <span>
              <strong>Server-side Gemini AI processing consent</strong>
              <span className="block text-xs text-[#64748B] dark:text-[#94ACA3]">
                OTPs, card numbers, passwords, PAN, and Aadhaar numbers are redacted locally before
                any Gemini API request.
              </span>
            </span>
            <input
              type="checkbox"
              checked={aiProcessingConsent}
              onChange={(e) => setAiProcessingConsent(e.target.checked)}
              className="w-4 h-4 mt-1 accent-[#123D32] shrink-0"
            />
          </label>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] text-sm font-semibold disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Save preferences'}
        </button>
      </form>

      {/* Demo Data & PWA Controls */}
      <section className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Database className="w-4 h-4 text-[#123D32] dark:text-[#79D8AE]" />
          <h2 className="font-display text-base font-bold">Demo workspace & mobile install</h2>
        </div>

        <p className="text-xs text-[#64748B] dark:text-[#94ACA3]">
          Session: {user?.isGuest ? 'Isolated signed guest session' : `Authenticated account (${user?.email ?? 'local'})`} ·
          Media storage: Private AES-256-GCM encrypted evidence files separated from metadata.
        </p>

        <div className="flex flex-wrap gap-2.5">
          <button
            disabled={busyAction !== null}
            onClick={async () => {
              setBusyAction('load');
              try {
                await onLoadDemo();
                setNotice('8 realistic demonstration commitments loaded.');
              } finally {
                setBusyAction(null);
              }
            }}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#E4F7EE] dark:bg-[#1B382E] text-[#123D32] dark:text-[#79D8AE] text-xs font-semibold flex items-center gap-2"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Load / refresh demo dataset</span>
          </button>

          <button
            disabled={busyAction !== null}
            onClick={async () => {
              setBusyAction('reset');
              try {
                await onResetDemo();
                setNotice('Demo records cleared from this workspace.');
              } finally {
                setBusyAction(null);
              }
            }}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-[#DCE4DF] dark:border-[#243E35] text-xs font-semibold"
          >
            Clear demo records only
          </button>

          {!isInstalled && isInstallable && (
            <button
              onClick={() => void install()}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-[#123D32] dark:border-[#79D8AE] text-[#123D32] dark:text-[#79D8AE] text-xs font-semibold flex items-center gap-2"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Install PACT PWA</span>
            </button>
          )}
        </div>
      </section>

      {/* Privacy, Export & Permanent Delete */}
      <section className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-[#123D32] dark:text-[#79D8AE]" />
          <h2 className="font-display text-base font-bold">Data portability & deletion</h2>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            disabled={busyAction !== null}
            onClick={() => void handleExport()}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-[#DCE4DF] dark:border-[#243E35] text-xs font-semibold flex items-center gap-2"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export full workspace JSON</span>
          </button>

          <button
            disabled={busyAction !== null}
            onClick={() => void onSignOut()}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-[#DCE4DF] dark:border-[#243E35] text-xs font-semibold flex items-center gap-2"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out &amp; revoke session</span>
          </button>

          {!confirmDelete ? (
            <button
              onClick={() => setConfirmDelete(true)}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-red-200 dark:border-red-900 text-[#DC2626] dark:text-red-400 text-xs font-semibold flex items-center gap-2"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete all workspace data</span>
            </button>
          ) : (
            <div className="w-full rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-[#DC2626] dark:text-red-300 font-medium">
                Permanently delete every commitment, evidence item, graph edge, and audit log in
                this workspace?
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => setConfirmDelete(false)}
                  className="min-h-[38px] px-3 rounded-lg border border-[#DCE4DF] bg-white dark:bg-[#13231E] text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  disabled={busyAction === 'delete'}
                  onClick={() => void handleDeleteAll()}
                  className="min-h-[38px] px-3.5 rounded-lg bg-[#DC2626] text-white text-xs font-semibold"
                >
                  {busyAction === 'delete' ? 'Deleting...' : 'Confirm delete'}
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
