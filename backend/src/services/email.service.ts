import nodemailer from 'nodemailer';
import { env } from '../config/env';
import { AttendanceRecord, IAttendanceRecord } from '../models/AttendanceRecord.model';
import { AttendanceUser } from '../models/User.model';
import { generateAbsenteePdf } from './pdf.service';

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export class EmailService {
  private getTransporter(): nodemailer.Transporter | null {
    const user = env.SMTP_USER.trim();
    const pass = env.SMTP_PASS.replace(/\s+/g, '');
    if (!user || !pass) {
      return null;
    }

    return nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: { user, pass },
    });
  }

  /**
   * Resolves ONLY active Coordinators explicitly configured with isReportRecipient=true.
   * Never sends to teachers or non-designated coordinators.
   */
  async resolveCoordinatorRecipients(): Promise<string[]> {
    const designated = await AttendanceUser.find({
      role: 'COORDINATOR',
      isActive: true,
      isReportRecipient: true,
    })
      .select('email')
      .lean();

    const emails = Array.from(
      new Set(designated.map((u) => u.email.trim().toLowerCase()).filter(Boolean))
    );

    if (emails.length > 0) {
      return emails;
    }

    if (env.REPORT_EMAIL_TO.trim()) {
      return env.REPORT_EMAIL_TO.split(',')
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean);
    }

    return [];
  }

  async sendAbsenteeReport(recordId: string): Promise<{ status: 'SENT' | 'FAILED' | 'SKIPPED'; recipients: string[]; error?: string }> {
    const record = await AttendanceRecord.findById(recordId);
    if (!record) {
      return { status: 'FAILED', recipients: [], error: 'Attendance record not found' };
    }

    const absentees = record.entries.filter((e) => e.status === 'ABSENT');
    if (absentees.length === 0) {
      const skipMsg = 'No students absent — email not sent';
      await AttendanceRecord.updateOne(
        { _id: record._id },
        {
          $set: {
            emailDelivery: {
              status: 'SKIPPED',
              recipients: [],
              lastAttemptAt: new Date(),
              error: skipMsg,
            },
          },
        }
      );
      return { status: 'SKIPPED', recipients: [], error: skipMsg };
    }

    const recipients = await this.resolveCoordinatorRecipients();
    if (recipients.length === 0) {
      await AttendanceRecord.updateOne(
        { _id: record._id },
        {
          $set: {
            emailDelivery: {
              status: 'SKIPPED',
              recipients: [],
              lastAttemptAt: new Date(),
              error: 'No designated coordinator recipient configured',
            },
          },
        }
      );
      return { status: 'SKIPPED', recipients: [], error: 'No designated coordinator recipient configured' };
    }

    const transporter = this.getTransporter();
    if (!transporter) {
      const errorMsg = 'SMTP credentials not configured in environment';
      await AttendanceRecord.updateOne(
        { _id: record._id },
        {
          $set: {
            emailDelivery: {
              status: 'SKIPPED',
              recipients,
              lastAttemptAt: new Date(),
              error: errorMsg,
            },
          },
        }
      );
      return { status: 'SKIPPED', recipients, error: errorMsg };
    }

    try {
      const pdfBuffer = await generateAbsenteePdf(record);
      const safeClassFile = record.className.replace(/[^a-zA-Z0-9_-]+/g, '_');
      const html = this.buildAbsenteeEmailHtml(record, absentees);

      await transporter.sendMail({
        from: env.SMTP_FROM || env.SMTP_USER,
        to: recipients.join(', '),
        subject: `[Attendly] ${record.className} — ${record.date} (${record.summary.absent} Absent)`,
        html,
        attachments: [
          {
            filename: `Absentee_Report_${safeClassFile}_${record.date}.pdf`,
            content: pdfBuffer,
            contentType: 'application/pdf',
          },
        ],
      });

      await AttendanceRecord.updateOne(
        { _id: record._id },
        {
          $set: {
            emailDelivery: {
              status: 'SENT',
              recipients,
              sentAt: new Date(),
              lastAttemptAt: new Date(),
              error: undefined,
            },
          },
        }
      );

      return { status: 'SENT', recipients };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to send email';
      console.error('[EmailService] Failed sending absentee report:', message);
      await AttendanceRecord.updateOne(
        { _id: record._id },
        {
          $set: {
            emailDelivery: {
              status: 'FAILED',
              recipients,
              lastAttemptAt: new Date(),
              error: message,
            },
          },
        }
      );
      return { status: 'FAILED', recipients, error: message };
    }
  }

  private buildAbsenteeEmailHtml(record: IAttendanceRecord, absentees: IAttendanceRecord['entries']): string {
    const rowsHtml =
      absentees.length === 0
        ? `<tr><td colspan="4" style="padding:16px;text-align:center;color:#065F46;background:#ECFDF5;font-weight:600;">100% Attendance — No students absent today.</td></tr>`
        : absentees
            .map(
              (s, idx) => `
          <tr style="background:${idx % 2 === 0 ? '#ffffff' : '#f9fafb'};">
            <td style="padding:10px;border-bottom:1px solid #e5e7eb;font-family:monospace;font-weight:700;color:#1e3a8a;">${escapeHtml(s.admissionNumber)}</td>
            <td style="padding:10px;border-bottom:1px solid #e5e7eb;font-weight:600;color:#111827;">
              ${escapeHtml(s.studentName)}
              ${s.note ? `<div style="font-size:11px;font-weight:500;color:#6b7280;margin-top:2px;">Note: ${escapeHtml(s.note)}</div>` : ''}
            </td>
            <td style="padding:10px;border-bottom:1px solid #e5e7eb;color:#4b5563;">${escapeHtml(s.fatherName || '-')}</td>
            <td style="padding:10px;border-bottom:1px solid #e5e7eb;color:#111827;">${escapeHtml(s.whatsappNumber || s.phone || '-')}</td>
          </tr>`
            )
            .join('');

    return `
    <div style="font-family:'Segoe UI',Roboto,Arial,sans-serif;max-width:640px;margin:0 auto;padding:16px;background:#f4f5f7;">
      <div style="background:#5B45E8;color:#ffffff;padding:20px 24px;border-radius:16px 16px 0 0;">
        <h2 style="margin:0;font-size:20px;">Attendly — Absentee Report</h2>
        <p style="margin:4px 0 0 0;font-size:11px;color:#e0e7ff;letter-spacing:0.3px;">By New Career Point</p>
        <p style="margin:8px 0 0 0;font-size:13px;color:#eef2ff;">
          ${escapeHtml(record.className)} &bull; ${escapeHtml(record.date)} &bull; ${escapeHtml(record.sessionLabel)}
        </p>
      </div>
      <div style="background:#ffffff;padding:20px 24px;border-radius:0 0 16px 16px;border:1px solid #e5e7eb;">
        <p style="margin:0 0 16px 0;font-size:13px;color:#4b5563;">
          Submitted by <strong>${escapeHtml(record.markedBy.name)}</strong> (${escapeHtml(record.markedBy.cpId)}).
        </p>
        <table style="width:100%;border-collapse:separate;border-spacing:8px 0;margin-bottom:18px;">
          <tr>
            <td style="background:#f3f4f6;padding:10px;border-radius:10px;text-align:center;">
              <div style="font-size:11px;color:#6b7280;font-weight:700;">TOTAL</div>
              <div style="font-size:18px;font-weight:800;color:#111827;">${record.summary.total}</div>
            </td>
            <td style="background:#ecfdf5;padding:10px;border-radius:10px;text-align:center;">
              <div style="font-size:11px;color:#065f46;font-weight:700;">PRESENT</div>
              <div style="font-size:18px;font-weight:800;color:#065f46;">${record.summary.present}</div>
            </td>
            <td style="background:#fef2f2;padding:10px;border-radius:10px;text-align:center;">
              <div style="font-size:11px;color:#991b1b;font-weight:700;">ABSENT</div>
              <div style="font-size:18px;font-weight:800;color:#991b1b;">${record.summary.absent}</div>
            </td>
            <td style="background:#eef2ff;padding:10px;border-radius:10px;text-align:center;">
              <div style="font-size:11px;color:#3730a3;font-weight:700;">RATE</div>
              <div style="font-size:18px;font-weight:800;color:#3730a3;">${record.summary.attendanceRate}%</div>
            </td>
          </tr>
        </table>
        <h3 style="margin:0 0 10px 0;font-size:15px;color:#991b1b;">Absent Students (${absentees.length})</h3>
        <table style="width:100%;border-collapse:collapse;font-size:13px;border:1px solid #e5e7eb;">
          <thead>
            <tr style="background:#f3f4f6;text-align:left;color:#374151;">
              <th style="padding:10px;border-bottom:1px solid #e5e7eb;">CP ID</th>
              <th style="padding:10px;border-bottom:1px solid #e5e7eb;">Student</th>
              <th style="padding:10px;border-bottom:1px solid #e5e7eb;">Father</th>
              <th style="padding:10px;border-bottom:1px solid #e5e7eb;">Contact</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <p style="margin:16px 0 0 0;font-size:12px;color:#6b7280;">
          The full PDF absentee document is attached to this email.
        </p>
      </div>
    </div>`;
  }

  async sendAccountCreationEmail(options: {
    email: string;
    name: string;
    cpId: string;
    role: string;
    passwordPlain: string;
  }): Promise<boolean> {
    const transporter = this.getTransporter();
    if (!transporter) return false;

    try {
      await transporter.sendMail({
        from: env.SMTP_FROM || env.SMTP_USER,
        to: options.email,
        subject: 'Attendly (By New Career Point) — Your Account Credentials',
        html: `
          <div style="font-family:'Segoe UI',Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;background:#f8fafc;border-radius:14px;">
            <h2 style="color:#1e293b;margin-top:0;">Welcome to Attendly, ${escapeHtml(options.name)}</h2>
            <p style="color:#475569;font-size:14px;">Your <strong>${escapeHtml(options.role)}</strong> account for Attendly (By New Career Point) is ready.</p>
            <div style="background:#ffffff;padding:16px;border-radius:10px;border:1px solid #e2e8f0;margin:16px 0;">
              <p style="margin:6px 0;"><strong>CP ID:</strong> <code>${escapeHtml(options.cpId)}</code></p>
              <p style="margin:6px 0;"><strong>Email:</strong> ${escapeHtml(options.email)}</p>
              <p style="margin:6px 0;"><strong>Temporary Password:</strong> <code>${escapeHtml(options.passwordPlain)}</code></p>
            </div>
            <p style="color:#64748b;font-size:12px;">Please change your password after signing in.</p>
          </div>`,
      });
      return true;
    } catch (err) {
      console.error('[EmailService] Welcome email error:', err);
      return false;
    }
  }

  async sendPasswordResetOtp(options: { email: string; name: string; otpCode: string }): Promise<boolean> {
    const transporter = this.getTransporter();
    if (!transporter) return false;

    try {
      await transporter.sendMail({
        from: env.SMTP_FROM || env.SMTP_USER,
        to: options.email,
        subject: 'Password Reset Code — Attendly (By New Career Point)',
        html: `
          <div style="font-family:'Segoe UI',Arial,sans-serif;max-width:520px;margin:0 auto;padding:20px;">
            <h3 style="color:#1e293b;">Attendly — Password Reset</h3>
            <p style="color:#475569;">Hi ${escapeHtml(options.name)}, use this verification code within 10 minutes:</p>
            <div style="font-size:28px;font-weight:800;letter-spacing:6px;color:#5B45E8;background:#EEF2FF;padding:14px 20px;border-radius:10px;display:inline-block;">
              ${escapeHtml(options.otpCode)}
            </div>
          </div>`,
      });
      return true;
    } catch (err) {
      console.error('[EmailService] Password reset OTP error:', err);
      return false;
    }
  }
}

export const emailService = new EmailService();
