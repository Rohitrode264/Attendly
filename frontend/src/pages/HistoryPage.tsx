import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, MailCheck, MailWarning } from 'lucide-react';
import { M3Card } from '../components/m3/M3Components';
import { M3DatePicker } from '../components/m3/M3DatePicker';
import { api } from '../lib/api';

interface HistoryItem {
  _id: string;
  className: string;
  academicYear: string;
  date: string;
  sessionLabel: string;
  markedBy: { name: string; cpId: string; role: string };
  summary: { total: number; present: number; absent: number; late: number; attendanceRate: number };
  emailDelivery?: { status: string; recipients?: string[] };
}

export const HistoryPage: React.FC = () => {
  const navigate = useNavigate();
  const [dateFilter, setDateFilter] = useState('');
  const [records, setRecords] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/attendance/history', {
        params: { date: dateFilter || undefined, limit: 40 },
      });
      setRecords(res.data.records || []);
    } catch {
      setRecords([]);
    } finally {
      setLoading(false);
    }
  }, [dateFilter]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Attendance History</h1>
          <p className="text-xs sm:text-sm text-on-surface-variant mt-1">
            Submitted registers & coordinator email delivery status
          </p>
        </div>

        <M3DatePicker
          value={dateFilter}
          onChange={setDateFilter}
          allowClear
          placeholder="Filter by date"
          compact
        />
      </div>

      {loading ? (
        <div className="space-y-3.5">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-28 rounded-[28px] bg-surface-container animate-pulse" />
          ))}
        </div>
      ) : records.length === 0 ? (
        <M3Card className="p-10 text-center">
          <p className="text-sm font-semibold">No attendance records found</p>
        </M3Card>
      ) : (
        <div className="space-y-3 sm:space-y-3.5">
          {records.map((rec) => {
            const emailOk = rec.emailDelivery?.status === 'SENT';
            return (
              <button
                key={rec._id}
                type="button"
                onClick={() => navigate(`/history/${rec._id}`)}
                className="w-full text-left cursor-pointer active:scale-[0.99] transition-transform block"
              >
                <M3Card variant="elevated" className="p-5 sm:p-6 flex items-center justify-between gap-4 hover:bg-surface-container transition-colors">
                  <div className="min-w-0 space-y-2">
                    <div className="text-base sm:text-lg font-bold tracking-tight truncate">{rec.className}</div>
                    <div className="text-xs sm:text-[13px] text-on-surface-variant">
                      {rec.date} • {rec.sessionLabel} • By {rec.markedBy.name}
                    </div>
                    <div className="flex items-center gap-2 flex-wrap pt-1">
                      <span className="text-xs font-semibold px-3 py-1 rounded-full bg-primary-container text-on-primary-container">
                        {rec.summary.present + rec.summary.late}/{rec.summary.total} Present ({rec.summary.attendanceRate}%)
                      </span>
                      <span className="text-xs font-semibold px-3 py-1 rounded-full bg-error-container text-on-error-container">
                        {rec.summary.absent} Absent
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1 rounded-full ${
                          emailOk
                            ? 'bg-secondary-container text-on-secondary-container'
                            : 'bg-tertiary-container text-on-tertiary-container'
                        }`}
                      >
                        {emailOk ? <MailCheck className="w-3.5 h-3.5" /> : <MailWarning className="w-3.5 h-3.5" />}
                        Mail: {rec.emailDelivery?.status || 'PENDING'}
                      </span>
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-on-surface-variant shrink-0" />
                </M3Card>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
