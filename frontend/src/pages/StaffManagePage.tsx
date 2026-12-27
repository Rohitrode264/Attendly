import React, { useCallback, useEffect, useState } from 'react';
import { Mail, Plus, Shield, UserCheck, UserCog } from 'lucide-react';
import {
  M3BottomSheet,
  M3Button,
  M3Card,
  M3Chip,
  M3TextField,
} from '../components/m3/M3Components';
import { api } from '../lib/api';

interface StaffMember {
  id: string;
  cpId: string;
  name: string;
  email: string;
  phone: string;
  role: 'COORDINATOR' | 'TEACHER';
  subject: string;
  designation: string;
  isReportRecipient: boolean;
  isActive: boolean;
}

export const StaffManagePage: React.FC = () => {
  const [users, setUsers] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [addOpen, setAddOpen] = useState(false);

  const [role, setRole] = useState<'TEACHER' | 'COORDINATOR'>('TEACHER');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [subject, setSubject] = useState('');
  const [password, setPassword] = useState('');
  const [isReportRecipient, setIsReportRecipient] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const loadStaff = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/users');
      setUsers(res.data.users || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStaff();
  }, [loadStaff]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await api.post('/users', {
        name,
        email,
        phone: phone || undefined,
        subject: role === 'TEACHER' ? subject || undefined : undefined,
        password,
        role,
        isReportRecipient: role === 'COORDINATOR' ? isReportRecipient : false,
      });
      setAddOpen(false);
      setName('');
      setEmail('');
      setPhone('');
      setSubject('');
      setPassword('');
      setIsReportRecipient(false);
      await loadStaff();
    } catch (err: unknown) {
      setError(
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
          'Failed to create staff member'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const toggleReportRecipient = async (u: StaffMember) => {
    await api.patch(`/users/${u.cpId}`, { isReportRecipient: !u.isReportRecipient });
    await loadStaff();
  };

  const toggleActive = async (u: StaffMember) => {
    try {
      await api.patch(`/users/${u.cpId}`, { isActive: !u.isActive });
      await loadStaff();
    } catch (err: unknown) {
      alert(
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
          'Update failed'
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Staff &amp; Mail Recipients
          </h1>
          <p className="text-xs sm:text-sm text-on-surface-variant mt-1 leading-relaxed">
            Only Coordinators marked as Absentee Mail Recipients receive attendance emails
          </p>
        </div>
        <M3Button size="sm" onClick={() => setAddOpen(true)} className="self-start sm:self-auto sm:min-h-[44px] sm:px-5 sm:text-sm">
          <Plus className="w-4 h-4" /> Add Staff
        </M3Button>
      </div>

      {loading ? (
        <div className="space-y-3.5">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-28 rounded-[28px] bg-surface-container animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
          {users.map((u) => (
            <M3Card key={u.cpId} variant="elevated" className="p-5 sm:p-6 space-y-4 border border-outline-variant/30">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0 flex-1">
                  <div
                    className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                      u.role === 'COORDINATOR'
                        ? 'bg-primary-container text-on-primary-container'
                        : 'bg-secondary-container text-on-secondary-container'
                    }`}
                  >
                    {u.role === 'COORDINATOR' ? (
                      <Shield className="w-5 h-5" />
                    ) : (
                      <UserCheck className="w-5 h-5" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="text-sm sm:text-base font-bold truncate">{u.name}</div>
                    <div className="text-xs text-on-surface-variant truncate">
                      <span className="font-mono font-semibold">{u.cpId}</span> • {u.email}
                    </div>
                  </div>
                </div>

                <span
                  className={`text-[11px] font-semibold px-3 py-1 rounded-full shrink-0 ${
                    u.isActive
                      ? 'bg-primary-container text-on-primary-container'
                      : 'bg-error-container text-on-error-container'
                  }`}
                >
                  {u.isActive ? u.role : 'INACTIVE'}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3 pt-3.5 border-t border-outline-variant/35">
                {u.role === 'COORDINATOR' ? (
                  <button
                    type="button"
                    onClick={() => toggleReportRecipient(u)}
                    className={`inline-flex items-center gap-2 text-xs font-semibold px-3.5 py-2 rounded-full cursor-pointer transition-colors whitespace-nowrap ${
                      u.isReportRecipient
                        ? 'bg-primary text-on-primary'
                        : 'bg-surface-container text-on-surface-variant'
                    }`}
                  >
                    <Mail className="w-3.5 h-3.5 shrink-0" />
                    {u.isReportRecipient
                      ? 'Absentee Mail: ON'
                      : 'Absentee Mail: OFF'}
                  </button>
                ) : (
                  <span className="text-xs text-on-surface-variant inline-flex items-center gap-1.5 truncate">
                    <UserCog className="w-4 h-4 shrink-0" /> {u.subject || 'Faculty'}
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => toggleActive(u)}
                  className="text-xs font-semibold text-on-surface-variant hover:text-error px-3 py-1.5 rounded-full hover:bg-error/10 cursor-pointer shrink-0 transition-colors"
                >
                  {u.isActive ? 'Deactivate' : 'Activate'}
                </button>
              </div>
            </M3Card>
          ))}
        </div>
      )}

      <M3BottomSheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add Staff Account"
        subtitle="Credentials are emailed automatically via Nodemailer"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {error && (
            <div className="p-3 rounded-2xl bg-error-container text-on-error-container text-xs font-semibold">
              {error}
            </div>
          )}

          <div className="flex gap-2">
            <M3Chip selected={role === 'TEACHER'} onClick={() => setRole('TEACHER')}>
              Teacher
            </M3Chip>
            <M3Chip selected={role === 'COORDINATOR'} onClick={() => setRole('COORDINATOR')}>
              Coordinator
            </M3Chip>
          </div>

          <M3TextField label="Full Name" value={name} onChange={(e) => setName(e.target.value)} required />
          <M3TextField label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <M3TextField label="Phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          {role === 'TEACHER' && (
            <M3TextField
              label="Subject / Batch Focus (optional)"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />
          )}
          <M3TextField
            label="Initial Password (min 8 chars)"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={8}
            required
          />

          {role === 'COORDINATOR' && (
            <label className="flex items-center gap-2.5 p-3 rounded-2xl bg-surface-container cursor-pointer">
              <input
                type="checkbox"
                checked={isReportRecipient}
                onChange={(e) => setIsReportRecipient(e.target.checked)}
                className="w-4 h-4 accent-primary"
              />
              <span className="text-xs font-semibold">
                Send daily absentee PDF emails to this Coordinator
              </span>
            </label>
          )}

          <M3Button type="submit" fullWidth size="lg" disabled={submitting}>
            {submitting ? 'Creating Account...' : `Create ${role === 'COORDINATOR' ? 'Coordinator' : 'Teacher'}`}
          </M3Button>
        </form>
      </M3BottomSheet>
    </div>
  );
};
