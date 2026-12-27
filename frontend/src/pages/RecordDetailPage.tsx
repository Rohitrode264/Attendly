import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  Edit3,
  FileSpreadsheet,
  Mail,
  MessageCircle,
  Phone,
  RefreshCw,
} from 'lucide-react';
import { M3Button, M3Card } from '../components/m3/M3Components';
import { api } from '../lib/api';
import { buildParentWhatsAppUrl } from '../lib/whatsapp';

interface RecordEntry {
  studentId: string;
  admissionNumber: string;
  studentName: string;
  phone: string;
  whatsappNumber?: string;
  fatherName?: string;
  status: 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED';
  note?: string;
}

interface AttendanceDetail {
  _id: string;
  academicClassId: string;
  className: string;
  academicYear: string;
  date: string;
  sessionLabel: string;
  markedBy: { name: string; cpId: string };
  summary: { total: number; present: number; absent: number; late: number; attendanceRate: number };
  entries: RecordEntry[];
  emailDelivery: { status: string; recipients: string[]; sentAt?: string; error?: string };
}

export const RecordDetailPage: React.FC = () => {
  const { recordId } = useParams<{ recordId: string }>();
  const navigate = useNavigate();
  const [record, setRecord] = useState<AttendanceDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [resending, setResending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState('');

  const loadRecord = useCallback(async () => {
    if (!recordId) return;
    setLoading(true);
    try {
      const res = await api.get(`/attendance/${recordId}`);
      setRecord(res.data.record);
    } finally {
      setLoading(false);
    }
  }, [recordId]);

  useEffect(() => {
    loadRecord();
  }, [loadRecord]);

  const handleDownload = async (type: 'pdf' | 'excel') => {
    if (!record) return;
    const res = await api.get(`/attendance/${record._id}/${type}`, { responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download =
      type === 'pdf'
        ? `Absentee_Report_${record.date}.pdf`
        : `Attendance_${record.date}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleResend = async () => {
    if (!record) return;
    setResending(true);
    setMsg('');
    try {
      const res = await api.post(`/attendance/${record._id}/resend-email`);
      const status = res.data.emailDelivery?.status;
      setMsg(
        status === 'SENT'
          ? `Report mailed to ${res.data.emailDelivery.recipients.join(', ')}`
          : `Email status: ${status} (${res.data.emailDelivery?.error || ''})`
      );
      await loadRecord();
    } finally {
      setResending(false);
    }
  };

  if (loading) {
    return <div className="h-40 rounded-3xl bg-surface-container animate-pulse" />;
  }

  if (!record) {
    return (
      <M3Card className="p-6 text-center">
        <p className="text-sm font-semibold">Attendance record not found.</p>
      </M3Card>
    );
  }

  const absentees = record.entries.filter((e) => e.status === 'ABSENT');

  const handleCopyAbsentees = async () => {
    const header = `Absentee List — ${record.className} (${record.date}, ${record.sessionLabel})`;
    const body =
      absentees.length === 0
        ? '100% Attendance (0 Absent)'
        : absentees
            .map((s, idx) => `${idx + 1}. ${s.studentName} (${s.admissionNumber})${s.note ? ` - ${s.note}` : ''}`)
            .join('\n');
    try {
      await navigator.clipboard.writeText(`${header}\n${body}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="space-y-6 sm:space-y-7">
      <div className="flex items-center gap-3.5 sm:gap-4">
        <button
          type="button"
          onClick={() => navigate('/history')}
          aria-label="Back to history"
          className="w-11 h-11 rounded-full bg-surface-container hover:bg-surface-container-high flex items-center justify-center cursor-pointer transition-colors shrink-0"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight truncate">{record.className}</h1>
          <p className="text-xs sm:text-sm text-on-surface-variant mt-1 leading-relaxed">
            {record.date} • {record.sessionLabel} • By {record.markedBy.name}
          </p>
        </div>
        <M3Button
          variant="tonal"
          size="sm"
          onClick={() =>
            navigate(`/classes/${record.academicClassId}/take?date=${record.date}&session=${encodeURIComponent(record.sessionLabel)}`)
          }
        >
          <Edit3 className="w-3.5 h-3.5" /> Edit
        </M3Button>
      </div>

      {/* KPI Strip — 2x2 on mobile for generous breathing room */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <M3Card className="p-4 sm:p-5">
          <div className="text-xs font-medium text-on-surface-variant">Total Students</div>
          <div className="text-2xl font-bold mt-1.5 tabular-nums">{record.summary.total}</div>
        </M3Card>
        <M3Card className="p-4 sm:p-5 bg-primary-container text-on-primary-container">
          <div className="text-xs font-medium opacity-90">Present</div>
          <div className="text-2xl font-bold mt-1.5 tabular-nums">{record.summary.present}</div>
        </M3Card>
        <M3Card className="p-4 sm:p-5 bg-error-container text-on-error-container">
          <div className="text-xs font-medium opacity-90">Absent</div>
          <div className="text-2xl font-bold mt-1.5 tabular-nums">{record.summary.absent}</div>
        </M3Card>
        <M3Card className="p-4 sm:p-5">
          <div className="text-xs font-medium text-on-surface-variant">Rate</div>
          <div className="text-2xl font-bold mt-1.5 tabular-nums">{record.summary.attendanceRate}%</div>
        </M3Card>
      </div>

      {/* Actions & Email Status */}
      <M3Card variant="outlined" className="p-5 sm:p-6 space-y-5">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="text-xs sm:text-sm space-y-1">
            <div>
              <span className="font-semibold text-on-surface">Coordinator Email: </span>
              <span className="font-semibold text-primary">
                {record.summary.absent === 0 ? 'Skipped (No absentees)' : record.emailDelivery?.status}
              </span>
            </div>
            {record.emailDelivery?.recipients?.length > 0 && (
              <div className="text-xs text-on-surface-variant leading-relaxed">
                Recipients: {record.emailDelivery.recipients.join(', ')}
              </div>
            )}
          </div>
          {record.summary.absent > 0 && (
            <M3Button variant="tonal" size="sm" onClick={handleResend} disabled={resending}>
              <RefreshCw className={`w-3.5 h-3.5 ${resending ? 'animate-spin' : ''}`} />
              Resend Mail
            </M3Button>
          )}
        </div>

        {msg && <div className="text-xs sm:text-sm font-medium text-primary">{msg}</div>}

        <div className="flex gap-2.5 flex-wrap pt-1">
          <M3Button variant="outlined" size="sm" onClick={() => handleDownload('pdf')}>
            <Download className="w-4 h-4" /> PDF Report
          </M3Button>
          <M3Button variant="outlined" size="sm" onClick={() => handleDownload('excel')}>
            <FileSpreadsheet className="w-4 h-4" /> Excel Sheet
          </M3Button>
          <M3Button variant="outlined" size="sm" onClick={handleCopyAbsentees}>
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Copied!' : 'Copy Absent List'}
          </M3Button>
        </div>
      </M3Card>

      {/* Absent Students with One-Tap Phone & WhatsApp Follow-up */}
      <M3Card variant="elevated" className="p-5 sm:p-6 space-y-4">
        <h2 className="text-base font-bold text-error flex items-center gap-2.5">
          <Mail className="w-4.5 h-4.5" /> Absent Students ({absentees.length})
        </h2>
        {absentees.length === 0 ? (
          <p className="text-sm text-on-surface-variant py-2">No students were absent.</p>
        ) : (
          <div className="divide-y divide-outline-variant/35 -mx-5 sm:-mx-6">
            {absentees.map((s) => {
              const dial = s.whatsappNumber || s.phone;
              const waUrl = buildParentWhatsAppUrl({
                phone: dial,
                studentName: s.studentName,
                className: record.className,
                date: record.date,
              });
              return (
                <div
                  key={s.studentId}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 sm:px-6 py-4"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-sm sm:text-base font-semibold text-on-surface truncate">
                      {s.studentName}
                    </div>
                    <div className="text-xs text-on-surface-variant">
                      {s.admissionNumber} {s.fatherName ? `• Father: ${s.fatherName}` : ''}
                    </div>
                    {s.note && (
                      <div className="text-xs font-medium text-primary pt-0.5">
                        Note: {s.note}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-emerald-600 text-white text-xs font-semibold shrink-0 hover:brightness-110 transition-all"
                      >
                        <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                      </a>
                    )}
                    {dial && (
                      <a
                        href={`tel:${dial}`}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-surface text-primary text-xs font-semibold border border-outline-variant/75 shrink-0 hover:bg-surface-container transition-colors"
                      >
                        <Phone className="w-3.5 h-3.5" /> Call
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </M3Card>
    </div>
  );
};
