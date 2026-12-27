import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Archive,
  ArrowRight,
  ChevronRight,
  Loader2,
  Moon,
  PauseCircle,
  Phone,
  ShieldCheck,
  Smartphone,
  Sun,
  X,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { M3Button, M3Card, M3TextField } from '../components/m3/M3Components';
import { useTheme } from '../context/ThemeContext';
import { publicApi } from '../lib/api';
import {
  clearAllSavedParentChildren,
  getSavedParentChildren,
  removeSavedParentChild,
  SavedParentChild,
  saveParentChildrenBatch,
} from '../lib/parentLinks';

interface LookupStudent {
  token: string | null;
  accessPaused: boolean;
  admissionNumber: string;
  name: string;
  classes: string[];
  activeClasses: string[];
  expiredClasses: string[];
  academicYear: string;
  academicStatus: 'ACTIVE' | 'EXPIRED' | 'DROPPED';
  academicLabel: string;
  isExpired: boolean;
  matchedVia: Array<'FATHER' | 'MOTHER'>;
  stats: {
    total: number;
    present: number;
    absent: number;
    attendanceRate: number;
  };
}

interface LookupResponse {
  totalMatched: number;
  activeCount: number;
  expiredCount: number;
  students: LookupStudent[];
}

interface DisplayStudentRow {
  token: string | null;
  accessPaused?: boolean;
  admissionNumber: string;
  name: string;
  classes: string[];
  attendanceRate?: number;
  totalSessions?: number;
  isExpired: boolean;
  academicLabel?: string;
  academicStatus?: 'ACTIVE' | 'EXPIRED' | 'DROPPED';
}

export const ParentHomePage: React.FC = () => {
  const navigate = useNavigate();
  const { isDark, toggleDark } = useTheme();
  const [savedChildren, setSavedChildren] = useState<SavedParentChild[]>(() =>
    getSavedParentChildren()
  );
  const [freshResults, setFreshResults] = useState<LookupStudent[] | null>(null);

  const [mobile, setMobile] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await publicApi.post<LookupResponse>('/parent/verify', {
        mobile: mobile.trim(),
      });
      const students = res.data.students || [];
      setFreshResults(students);

      // Save all accessible linked children on this phone for 1-tap return visits
      const saveable = students
        .filter((s): s is LookupStudent & { token: string } => Boolean(s.token))
        .map((s) => ({
          token: s.token,
          name: s.name,
          admissionNumber: s.admissionNumber,
          classes: s.classes,
          attendanceRate: s.stats.total > 0 ? s.stats.attendanceRate : undefined,
          isExpired: s.isExpired,
          academicLabel: s.academicLabel,
          academicStatus: s.academicStatus,
        }));
      if (saveable.length > 0) {
        saveParentChildrenBatch(saveable);
        setSavedChildren(getSavedParentChildren());
      }
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        'Could not check students right now. Please verify the mobile number and try again.';
      setError(msg);
      setFreshResults(null);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoveSaved = (token: string, e: React.MouseEvent) => {
    e.stopPropagation();
    removeSavedParentChild(token);
    setSavedChildren(getSavedParentChildren());
  };

  const handleSwitchNumber = () => {
    clearAllSavedParentChildren();
    setSavedChildren([]);
    setFreshResults(null);
    setMobile('');
    setError('');
  };

  // Prefer fresh lookup results (includes paused rows & live stats), otherwise show saved phone list
  const rows: DisplayStudentRow[] = useMemo(() => {
    if (freshResults !== null) {
      return freshResults.map((s) => ({
        token: s.token,
        accessPaused: s.accessPaused,
        admissionNumber: s.admissionNumber,
        name: s.name,
        classes: s.classes,
        attendanceRate: s.stats.total > 0 ? s.stats.attendanceRate : undefined,
        totalSessions: s.stats.total,
        isExpired: s.isExpired,
        academicLabel: s.academicLabel,
        academicStatus: s.academicStatus,
      }));
    }
    return savedChildren.map((c) => ({
      token: c.token,
      accessPaused: false,
      admissionNumber: c.admissionNumber,
      name: c.name,
      classes: c.classes,
      attendanceRate: c.attendanceRate,
      isExpired: Boolean(c.isExpired),
      academicLabel: c.academicLabel,
      academicStatus: c.academicStatus,
    }));
  }, [freshResults, savedChildren]);

  const activeRows = useMemo(() => rows.filter((r) => !r.isExpired), [rows]);
  const expiredRows = useMemo(() => rows.filter((r) => r.isExpired), [rows]);
  const hasAnyList = rows.length > 0;

  const renderStudentRow = (stu: DisplayStudentRow, muted: boolean) => {
    const canOpen = Boolean(stu.token && !stu.accessPaused);
    return (
      <div
        key={`${stu.admissionNumber}-${stu.token || 'paused'}`}
        role={canOpen ? 'button' : undefined}
        tabIndex={canOpen ? 0 : undefined}
        onClick={() => {
          if (canOpen && stu.token) navigate(`/p/${stu.token}`);
        }}
        onKeyDown={(e) => {
          if (canOpen && stu.token && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            navigate(`/p/${stu.token}`);
          }
        }}
        className={`px-5 py-4 flex items-center justify-between gap-3.5 transition-colors ${
          canOpen ? 'hover:bg-surface-container/70 cursor-pointer' : 'opacity-75'
        } ${muted ? 'bg-surface-container-low/40' : ''}`}
      >
        <div className="flex items-center gap-3.5 min-w-0 flex-1">
          <div
            className={`w-11 h-11 rounded-full flex items-center justify-center font-bold text-sm shrink-0 ${
              stu.accessPaused
                ? 'bg-surface-container-highest text-on-surface-variant'
                : muted
                ? 'bg-secondary-container/75 text-on-secondary-container'
                : 'bg-primary-container text-on-primary-container'
            }`}
          >
            {stu.accessPaused ? (
              <PauseCircle className="w-5 h-5" />
            ) : muted ? (
              <Archive className="w-5 h-5" />
            ) : (
              stu.name.slice(0, 1).toUpperCase()
            )}
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="text-sm sm:text-base font-semibold leading-snug break-words">
              {stu.name}
            </div>
            <div className="text-xs text-on-surface-variant flex items-center gap-1.5 flex-wrap">
              <span className="font-mono">{stu.admissionNumber}</span>
              {stu.classes.length > 0 && <span>• {stu.classes[0]}</span>}
            </div>
            {(stu.academicLabel || stu.accessPaused) && (
              <div className="pt-1 flex items-center gap-2 flex-wrap">
                {stu.accessPaused ? (
                  <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-error-container text-on-error-container">
                    Access Paused by Institute
                  </span>
                ) : muted ? (
                  <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-surface-container-highest text-on-surface-variant">
                    {stu.academicLabel || 'Academic Year Ended'} • Read-only Archive
                  </span>
                ) : (
                  <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-primary-container/60 text-on-primary-container">
                    {stu.academicLabel}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {typeof stu.attendanceRate === 'number' && !stu.accessPaused && (
            <span
              className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
                muted
                  ? 'bg-surface-container-highest text-on-surface-variant'
                  : stu.attendanceRate >= 75
                  ? 'bg-primary-container text-on-primary-container'
                  : 'bg-error-container text-on-error-container'
              }`}
            >
              {stu.attendanceRate}%
            </span>
          )}
          {freshResults === null && stu.token && (
            <button
              type="button"
              onClick={(e) => handleRemoveSaved(stu.token as string, e)}
              aria-label={`Remove ${stu.name} from this phone`}
              title="Remove from this phone"
              className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-highest hover:text-error cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          {canOpen && <ChevronRight className="w-4.5 h-4.5 text-on-surface-variant" />}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-dvh bg-surface text-on-surface flex flex-col justify-between">
      <header className="sticky top-0 z-20 bg-surface/95 backdrop-blur-md border-b border-outline-variant/30">
        <div className="max-w-2xl mx-auto px-5 py-3.5 flex items-center justify-between gap-3">
          <BrandLogo size="sm" />
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleDark}
              aria-label="Toggle theme"
              className="w-10 h-10 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container transition-colors cursor-pointer"
            >
              {isDark ? <Sun className="w-4.5 h-4.5" /> : <Moon className="w-4.5 h-4.5" />}
            </button>
            <Link
              to="/login"
              className="text-xs font-semibold text-primary bg-primary-container/55 hover:bg-primary-container px-4 py-2 rounded-full transition-colors whitespace-nowrap"
            >
              Staff sign in
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-2xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
        <div className="space-y-2 px-1">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary bg-primary-container/60 px-3 py-1 rounded-full">
            <ShieldCheck className="w-3.5 h-3.5" />
            Parent Portal
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight pt-1">
            {hasAnyList ? 'Students Linked to Your Number' : "Check Your Child's Attendance"}
          </h1>
          <p className="text-sm text-on-surface-variant leading-relaxed">
            {hasAnyList
              ? 'Tap any student below to view attendance history and download the A5 absences PDF.'
              : "Enter father's or mother's registered mobile number — no password or OTP needed."}
          </p>
        </div>

        {/* Active Academic Year Students */}
        {activeRows.length > 0 && (
          <section className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-primary">
                Current Academic Year ({activeRows.length})
              </h2>
              {hasAnyList && (
                <button
                  type="button"
                  onClick={handleSwitchNumber}
                  className="text-xs font-semibold text-on-surface-variant hover:text-primary cursor-pointer"
                >
                  Clear saved list
                </button>
              )}
            </div>
            <M3Card
              variant="outlined"
              className="overflow-hidden divide-y divide-outline-variant/30 bg-surface-container-low/75 border-outline-variant/35"
            >
              {activeRows.map((stu) => renderStudentRow(stu, false))}
            </M3Card>
          </section>
        )}

        {/* Expired / Completed Academic Year Students */}
        {expiredRows.length > 0 && (
          <section className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant inline-flex items-center gap-1.5">
                <Archive className="w-3.5 h-3.5" />
                Completed / Expired Academic Years ({expiredRows.length})
              </h2>
              {activeRows.length === 0 && (
                <button
                  type="button"
                  onClick={handleSwitchNumber}
                  className="text-xs font-semibold text-on-surface-variant hover:text-primary cursor-pointer"
                >
                  Clear saved list
                </button>
              )}
            </div>
            <M3Card
              variant="outlined"
              className="overflow-hidden divide-y divide-outline-variant/30 bg-surface-container-low/50 border-outline-variant/30"
            >
              {expiredRows.map((stu) => renderStudentRow(stu, true))}
            </M3Card>
            <p className="text-xs text-on-surface-variant px-1 leading-relaxed">
              Academic years that have ended are kept here in read-only archive mode so you can
              still check past records and download absences PDFs.
            </p>
          </section>
        )}

        {/* Phone Number Only Lookup Form */}
        <M3Card variant="elevated" className="p-5 sm:p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-secondary-container text-on-secondary-container flex items-center justify-center shrink-0">
              <Phone className="w-5 h-5" />
            </div>
            <div className="space-y-0.5">
              <h2 className="text-base font-bold">
                {hasAnyList ? 'Look up another phone number' : 'Enter parent mobile number'}
              </h2>
              <p className="text-xs sm:text-sm text-on-surface-variant leading-relaxed">
                Both father&apos;s and mother&apos;s numbers registered at admission work. All linked
                children will be shown automatically.
              </p>
            </div>
          </div>

          <form onSubmit={handleVerify} className="space-y-4">
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-error-container text-on-error-container text-xs font-semibold"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <M3TextField
              label="Father's or Mother's Mobile Number"
              placeholder="10-digit mobile number"
              type="tel"
              inputMode="numeric"
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              maxLength={14}
              required
            />

            <M3Button type="submit" fullWidth size="lg" disabled={submitting}>
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Finding Students...
                </>
              ) : (
                <>
                  Find My Children
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </M3Button>
          </form>
        </M3Card>

        <div className="flex items-start gap-3 px-4 py-3.5 rounded-2xl bg-surface-container-low border border-outline-variant/30 text-xs text-on-surface-variant leading-relaxed">
          <Smartphone className="w-4 h-4 text-primary shrink-0 mt-0.5" />
          <span>
            Supports primary, WhatsApp, mother&apos;s, and alternate mobile numbers from admission.
            Your children stay saved on this phone for 1-tap access next time.
          </span>
        </div>

        <div className="flex items-center justify-center pt-1">
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-on-surface-variant hover:text-primary px-4 py-2 rounded-full hover:bg-surface-container transition-colors"
          >
            Coordinator or Teacher? <span className="text-primary">Access Staff Portal →</span>
          </Link>
        </div>
      </main>

      <footer className="py-6 text-center text-xs text-on-surface-variant">
        Attendly • By New Career Point
      </footer>
    </div>
  );
};
