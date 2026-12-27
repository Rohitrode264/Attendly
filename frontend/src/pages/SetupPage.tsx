import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BrandLogo } from '../components/BrandLogo';
import { M3Button, M3Card, M3TextField } from '../components/m3/M3Components';
import { api } from '../lib/api';

export const SetupPage: React.FC = () => {
  const navigate = useNavigate();
  const [checking, setChecking] = useState(true);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [createdCpId, setCreatedCpId] = useState('');

  useEffect(() => {
    api
      .get('/setup/status')
      .then((res) => {
        if (!res.data.needsSetup) {
          navigate('/login', { replace: true });
        }
      })
      .catch(() => {})
      .finally(() => setChecking(false));
  }, [navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api.post('/setup/coordinator', {
        name,
        email,
        phone: phone || undefined,
        password,
      });
      setCreatedCpId(res.data.coordinator.cpId);
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        'Setup failed. Check your inputs.';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface">
        <div className="text-sm text-on-surface-variant font-medium">Checking setup status...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface flex items-center justify-center p-4">
      <M3Card variant="elevated" className="w-full max-w-[420px] p-7 sm:p-8 space-y-6 border border-outline-variant/50">
        <BrandLogo layout="horizontal" size="md" />

        <div className="space-y-1">
          <h1 className="text-lg sm:text-xl font-bold tracking-tight">Default Coordinator Setup</h1>
          <p className="text-xs text-on-surface-variant">
            Initialize the primary Coordinator for Attendly
          </p>
        </div>

        {createdCpId ? (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-primary-container/60 text-on-primary-container text-sm space-y-1">
              <div className="font-bold">Default Coordinator Created!</div>
              <div>
                CP ID: <span className="font-mono font-bold">{createdCpId}</span>
              </div>
              <div className="text-xs opacity-90">
                This coordinator is automatically configured to receive daily absentee reports.
              </div>
            </div>
            <M3Button fullWidth size="lg" onClick={() => navigate('/login', { replace: true })}>
              Continue to Sign In
            </M3Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="p-3 rounded-2xl bg-error-container text-on-error-container text-xs font-semibold">
                {error}
              </div>
            )}
            <M3TextField
              label="Coordinator Name"
              placeholder="e.g. Rajesh Deshmukh"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <M3TextField
              label="Coordinator Email (receives absentee reports)"
              type="email"
              placeholder="coordinator@newcareerpoint.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <M3TextField
              label="Phone (optional)"
              type="tel"
              placeholder="9876543210"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
            <M3TextField
              label="Password (min 8 chars)"
              type="password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              required
            />
            <M3Button type="submit" fullWidth size="lg" disabled={submitting}>
              {submitting ? 'Creating Coordinator...' : 'Create Default Coordinator'}
            </M3Button>
          </form>
        )}
      </M3Card>
    </div>
  );
};
