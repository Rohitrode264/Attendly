import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Eye, EyeOff, Loader2, Moon, ShieldCheck, Sun } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { M3BottomSheet, M3Button, M3TextField } from '../components/m3/M3Components';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { api } from '../lib/api';

interface FloatingFieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: string;
  trailingAction?: React.ReactNode;
}

const M3OutlinedFloatingField: React.FC<FloatingFieldProps> = ({
  id,
  label,
  trailingAction,
  className = '',
  ...props
}) => {
  return (
    <div className="relative">
      <input
        id={id}
        placeholder=" "
        className={`peer w-full h-[54px] px-4 ${
          trailingAction ? 'pr-12' : 'pr-4'
        } rounded-xl bg-transparent border border-outline text-sm text-on-surface focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/25 transition-all ${className}`}
        {...props}
      />
      <label
        htmlFor={id}
        className="pointer-events-none absolute left-3 top-0 -translate-y-1/2 px-1.5 text-[11px] font-semibold text-on-surface-variant bg-surface-container-lowest transition-all duration-150 peer-placeholder-shown:top-1/2 peer-placeholder-shown:text-sm peer-placeholder-shown:font-normal peer-focus:top-0 peer-focus:text-[11px] peer-focus:font-semibold peer-focus:text-primary peer-[:-webkit-autofill]:top-0 peer-[:-webkit-autofill]:text-[11px] peer-[:-webkit-autofill]:font-semibold"
      >
        {label}
      </label>
      {trailingAction && (
        <div className="absolute right-2 top-1/2 -translate-y-1/2">{trailingAction}</div>
      )}
    </div>
  );
};

export const LoginPage: React.FC = () => {
  const { user, login } = useAuth();
  const { isDark, toggleDark } = useTheme();
  const navigate = useNavigate();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Forgot password sheet
  const [resetOpen, setResetOpen] = useState(false);
  const [resetStep, setResetStep] = useState<'INIT' | 'VERIFY'>('INIT');
  const [resetId, setResetId] = useState('');
  const [resetOtp, setResetOtp] = useState('');
  const [resetNewPass, setResetNewPass] = useState('');
  const [resetSubmitting, setResetSubmitting] = useState(false);
  const [resetMsg, setResetMsg] = useState('');
  const [resetErr, setResetErr] = useState('');

  useEffect(() => {
    if (user) {
      navigate('/', { replace: true });
      return;
    }
    api
      .get('/setup/status')
      .then((res) => {
        if (res.data.needsSetup) {
          navigate('/setup', { replace: true });
        }
      })
      .catch(() => {});
  }, [user, navigate]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(identifier, password);
      navigate('/', { replace: true });
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        'Sign in failed. Please verify your credentials.';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetInit = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetErr('');
    setResetMsg('');
    setResetSubmitting(true);
    try {
      const res = await api.post('/auth/forgot-password-init', { identifier: resetId });
      setResetMsg(res.data.message);
      setResetStep('VERIFY');
    } catch (err: unknown) {
      setResetErr(
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
          'Failed to send OTP'
      );
    } finally {
      setResetSubmitting(false);
    }
  };

  const handleResetVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetErr('');
    setResetSubmitting(true);
    try {
      const res = await api.post('/auth/forgot-password-verify', {
        identifier: resetId,
        otp: resetOtp,
        newPassword: resetNewPass,
      });
      setResetMsg(res.data.message);
      setTimeout(() => {
        setResetOpen(false);
        setResetStep('INIT');
        setResetOtp('');
        setResetNewPass('');
      }, 1500);
    } catch (err: unknown) {
      setResetErr(
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
          'Invalid OTP or password'
      );
    } finally {
      setResetSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface-container-lowest md:bg-surface-container text-on-surface flex flex-col justify-between md:items-center md:justify-center p-0 md:p-6">
      <div className="w-full md:max-w-[860px] flex-1 md:flex-initial flex flex-col justify-between md:justify-center">
        {/* Signature Modern Google Two-Column Unified Sign-In Card */}
        <div className="w-full flex-1 md:flex-initial bg-surface-container-lowest md:rounded-[28px] md:border md:border-outline-variant/45 md:shadow-sm px-6 py-8 sm:px-10 sm:py-10 flex flex-col justify-between md:block">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 md:gap-10 items-start">
            {/* Left Column: Brand Lockup & Headline */}
            <div className="md:col-span-5 flex flex-col justify-between space-y-6 md:min-h-[270px]">
              <div className="space-y-6">
                <div className="flex items-center justify-between gap-2">
                  <BrandLogo layout="horizontal" size="md" />
                  <button
                    type="button"
                    onClick={toggleDark}
                    aria-label="Toggle theme"
                    className="md:hidden w-10 h-10 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container transition-colors cursor-pointer"
                  >
                    {isDark ? <Sun className="w-4.5 h-4.5" /> : <Moon className="w-4.5 h-4.5" />}
                  </button>
                </div>

                <div className="space-y-2">
                  <h1 className="text-[28px] sm:text-[32px] font-semibold tracking-tight leading-tight text-on-surface">
                    Sign in
                  </h1>
                  <p className="text-sm text-on-surface-variant leading-relaxed">
                    Use your Coordinator or Faculty account to continue to Attendly.
                  </p>
                </div>
              </div>

              <div className="hidden md:inline-flex items-center gap-2 self-start px-3 py-1.5 rounded-full bg-surface-container-low border border-outline-variant/40 text-[11px] font-medium text-on-surface-variant">
                <ShieldCheck className="w-3.5 h-3.5 text-primary shrink-0" />
                <span>Synced with Finance Directory</span>
              </div>
            </div>

            {/* Right Column: M3 Floating Outlined Form */}
            <div className="md:col-span-7 md:pt-1">
              <form onSubmit={handleLogin} className="space-y-5">
                {error && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-error-container text-on-error-container text-xs font-semibold"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <M3OutlinedFloatingField
                      id="login-identifier"
                      label="Email or CP ID"
                      type="text"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      autoComplete="username"
                      required
                    />
                    <p className="text-[11px] text-on-surface-variant px-1">
                      Example: <span className="font-mono">CPC00001</span> or registered email
                    </p>
                  </div>

                  <M3OutlinedFloatingField
                    id="login-password"
                    label="Enter your password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    required
                    trailingAction={
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="w-9 h-9 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container cursor-pointer transition-colors"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    }
                  />
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => {
                      setResetId(identifier);
                      setResetOpen(true);
                      setResetStep('INIT');
                      setResetErr('');
                      setResetMsg('');
                    }}
                    className="text-xs font-semibold text-primary hover:bg-primary/8 px-2 py-1 -ml-2 rounded-lg transition-colors cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>

                <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 pt-4">
                  <Link
                    to="/parent"
                    className="inline-flex items-center justify-center sm:justify-start gap-1.5 text-xs font-semibold text-primary bg-primary-container/45 hover:bg-primary-container px-4 py-2.5 rounded-full transition-colors whitespace-nowrap"
                  >
                    Parents: Check child&apos;s attendance →
                  </Link>
                  <M3Button
                    type="submit"
                    size="md"
                    disabled={submitting}
                    className="w-full sm:w-auto sm:min-w-[120px] min-h-[44px]"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Signing in...
                      </>
                    ) : (
                      'Sign in'
                    )}
                  </M3Button>
                </div>
              </form>
            </div>
          </div>

          {/* Mobile Footer Strip */}
          <div className="md:hidden pt-8 flex items-center justify-center gap-1.5 text-[11px] text-on-surface-variant">
            <ShieldCheck className="w-3.5 h-3.5 text-primary" />
            <span>Attendly • By New Career Point</span>
          </div>
        </div>

        {/* Desktop Subtle Utility Bar Below Card */}
        <div className="hidden md:flex items-center justify-between px-3 pt-4 text-xs text-on-surface-variant">
          <span>Attendly • By New Career Point</span>
          <button
            type="button"
            onClick={toggleDark}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full hover:bg-surface-container-high text-xs font-medium text-on-surface-variant hover:text-on-surface transition-colors cursor-pointer"
          >
            {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{isDark ? 'Light theme' : 'Dark theme'}</span>
          </button>
        </div>
      </div>

      <M3BottomSheet
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Reset Password"
        subtitle="Receive a 6-digit verification code on your registered email"
      >
        {resetErr && (
          <div className="mb-3 flex items-start gap-2 p-3 rounded-2xl bg-error-container text-on-error-container text-xs font-semibold">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{resetErr}</span>
          </div>
        )}
        {resetMsg && (
          <div className="mb-3 flex items-start gap-2 p-3 rounded-2xl bg-primary-container text-on-primary-container text-xs font-semibold">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{resetMsg}</span>
          </div>
        )}

        {resetStep === 'INIT' ? (
          <form onSubmit={handleResetInit} className="space-y-4">
            <M3TextField
              label="Email or CP ID"
              placeholder="CPC00001 or email"
              value={resetId}
              onChange={(e) => setResetId(e.target.value)}
              required
            />
            <M3Button type="submit" fullWidth size="lg" disabled={resetSubmitting}>
              {resetSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Sending Code...
                </>
              ) : (
                'Send Verification Code'
              )}
            </M3Button>
          </form>
        ) : (
          <form onSubmit={handleResetVerify} className="space-y-4">
            <M3TextField
              label="6-Digit Code"
              value={resetOtp}
              onChange={(e) => setResetOtp(e.target.value)}
              maxLength={6}
              required
            />
            <M3TextField
              label="New Password (min 8 chars)"
              type="password"
              value={resetNewPass}
              onChange={(e) => setResetNewPass(e.target.value)}
              minLength={8}
              required
            />
            <M3Button type="submit" fullWidth size="lg" disabled={resetSubmitting}>
              {resetSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Updating...
                </>
              ) : (
                'Verify & Update Password'
              )}
            </M3Button>
          </form>
        )}
      </M3BottomSheet>
    </div>
  );
};
