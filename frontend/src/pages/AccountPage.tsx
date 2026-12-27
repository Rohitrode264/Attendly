import React, { useState } from 'react';
import { LogOut, Moon, Sun } from 'lucide-react';
import { M3Button, M3Card, M3TextField } from '../components/m3/M3Components';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { api } from '../lib/api';

export const AccountPage: React.FC = () => {
  const { user, logout } = useAuth();
  const { isDark, toggleDark } = useTheme();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    setErr('');
    setSaving(true);
    try {
      await api.post('/auth/change-password', { currentPassword, newPassword });
      setMsg('Password updated successfully');
      setCurrentPassword('');
      setNewPassword('');
    } catch (error: unknown) {
      setErr(
        (error as { response?: { data?: { error?: string } } })?.response?.data?.error ||
          'Failed to change password'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6 max-w-xl">
      <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Account</h1>

      <M3Card variant="elevated" className="p-5 sm:p-6 space-y-2.5">
        <div className="text-base sm:text-lg font-bold">{user?.name}</div>
        <div className="text-xs sm:text-sm text-on-surface-variant">
          {user?.email} • <span className="font-mono font-semibold">{user?.cpId}</span>
        </div>
        <div className="flex items-center gap-2.5 pt-1.5 flex-wrap">
          <span className="text-xs font-semibold px-3.5 py-1.5 rounded-full bg-primary-container text-on-primary-container">
            {user?.role}
          </span>
          {user?.role === 'COORDINATOR' && (
            <span className="text-xs font-medium px-3.5 py-1.5 rounded-full bg-secondary-container text-on-secondary-container">
              Absentee Mail: {user.isReportRecipient ? 'Enabled' : 'Disabled'}
            </span>
          )}
        </div>
      </M3Card>

      <M3Card variant="elevated" className="p-5 sm:p-6 flex items-center justify-between gap-4">
        <div className="space-y-0.5">
          <div className="text-sm sm:text-base font-bold">Material Design 3 Theme</div>
          <div className="text-xs sm:text-sm text-on-surface-variant">
            {isDark ? 'Dark tonal palette active' : 'Light tonal palette active'}
          </div>
        </div>
        <M3Button variant="tonal" size="sm" onClick={toggleDark}>
          {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          {isDark ? 'Light' : 'Dark'}
        </M3Button>
      </M3Card>

      <M3Card variant="elevated" className="p-5 sm:p-6 space-y-4">
        <h2 className="text-base font-bold">Change Password</h2>
        <form onSubmit={handlePasswordChange} className="space-y-4">
          {msg && (
            <div className="p-3 rounded-2xl bg-primary-container text-on-primary-container text-xs font-semibold">
              {msg}
            </div>
          )}
          {err && (
            <div className="p-3 rounded-2xl bg-error-container text-on-error-container text-xs font-semibold">
              {err}
            </div>
          )}
          <M3TextField
            label="Current Password"
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            required
          />
          <M3TextField
            label="New Password (min 8 chars)"
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            minLength={8}
            required
          />
          <M3Button type="submit" disabled={saving}>
            {saving ? 'Updating...' : 'Update Password'}
          </M3Button>
        </form>
      </M3Card>

      <M3Button variant="danger" fullWidth size="lg" onClick={logout}>
        <LogOut className="w-4 h-4" /> Sign Out
      </M3Button>
    </div>
  );
};
