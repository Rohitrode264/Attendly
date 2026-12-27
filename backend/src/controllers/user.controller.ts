import { Response } from 'express';
import { z } from 'zod';
import { AuthRequest } from '../middlewares/auth.middleware';
import { AttendanceCounter } from '../models/Counter.model';
import { AttendanceSession } from '../models/Session.model';
import { AttendanceUser, AttendanceUserRole } from '../models/User.model';
import { logAudit } from '../services/audit.service';
import { authService } from '../services/auth.service';
import { emailService } from '../services/email.service';

export const CreateUserSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
  role: z.enum(['COORDINATOR', 'TEACHER']),
  phone: z.string().trim().max(20).optional(),
  subject: z.string().trim().max(80).optional(),
  designation: z.string().trim().max(100).optional(),
  isReportRecipient: z.boolean().optional(),
});

export const UpdateUserSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(20).optional(),
  subject: z.string().trim().max(80).optional(),
  designation: z.string().trim().max(100).optional(),
  isActive: z.boolean().optional(),
  isReportRecipient: z.boolean().optional(),
});

async function generateStaffCpId(role: AttendanceUserRole): Promise<string> {
  const key = role === 'COORDINATOR' ? 'attendance_coordinator' : 'attendance_teacher';
  const prefix = role === 'COORDINATOR' ? 'CPC' : 'CPT';
  const counter = await AttendanceCounter.findByIdAndUpdate(
    key,
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return `${prefix}${String(counter.seq).padStart(5, '0')}`;
}

export class UserController {
  async listUsers(_req: AuthRequest, res: Response): Promise<void> {
    try {
      const users = await AttendanceUser.find()
        .sort({ role: 1, createdAt: -1 })
        .lean();

      res.json({
        users: users.map((u) => ({
          id: u._id.toString(),
          cpId: u.cpId,
          name: u.name,
          email: u.email,
          phone: u.phone || '',
          role: u.role,
          subject: u.subject || '',
          designation: u.designation || '',
          isReportRecipient: u.role === 'COORDINATOR' ? Boolean(u.isReportRecipient) : false,
          isActive: u.isActive,
          createdAt: u.createdAt,
        })),
      });
    } catch (err) {
      console.error('List users error:', err);
      res.status(500).json({ error: 'Failed to fetch staff list' });
    }
  }

  async createUser(req: AuthRequest, res: Response): Promise<void> {
    try {
      const data = req.body as z.infer<typeof CreateUserSchema>;
      const email = data.email.toLowerCase();

      const existing = await AttendanceUser.findOne({ email });
      if (existing) {
        res.status(409).json({ error: 'Email already registered' });
        return;
      }

      const cpId = await generateStaffCpId(data.role);
      const passwordHash = await authService.hashPassword(data.password);

      // Only Coordinators can ever be report recipients
      const isReportRecipient = data.role === 'COORDINATOR' ? Boolean(data.isReportRecipient) : false;

      const user = await AttendanceUser.create({
        cpId,
        email,
        passwordHash,
        role: data.role,
        name: data.name,
        phone: data.phone,
        subject: data.subject,
        designation: data.designation,
        isReportRecipient,
        isActive: true,
      });

      const emailSent = await emailService.sendAccountCreationEmail({
        email: user.email,
        name: user.name,
        cpId: user.cpId,
        role: user.role,
        passwordPlain: data.password,
      });

      await logAudit({
        actorCpId: req.user!.cpId,
        actorRole: req.user!.role,
        action: 'STAFF_CREATED',
        entityType: 'AttendanceUser',
        entityId: user.cpId,
        metadata: { role: user.role, isReportRecipient },
        ipAddress: req.ip,
      });

      res.status(201).json({
        message: emailSent
          ? `${user.role} created and welcome email sent`
          : `${user.role} created successfully`,
        user: user.toJSON(),
        emailSent,
      });
    } catch (err) {
      console.error('Create user error:', err);
      res.status(500).json({ error: 'Failed to create staff member' });
    }
  }

  async updateUser(req: AuthRequest, res: Response): Promise<void> {
    try {
      const cpId = String(req.params.cpId).toUpperCase();
      const updates = req.body as z.infer<typeof UpdateUserSchema>;

      const target = await AttendanceUser.findOne({ cpId });
      if (!target) {
        res.status(404).json({ error: 'User not found' });
        return;
      }

      // Guard against deactivating the last active Coordinator
      if (target.role === 'COORDINATOR' && updates.isActive === false) {
        const activeCoordinators = await AttendanceUser.countDocuments({
          role: 'COORDINATOR',
          isActive: true,
        });
        if (activeCoordinators <= 1) {
          res.status(400).json({ error: 'Cannot deactivate the last active Coordinator' });
          return;
        }
      }

      if (updates.name !== undefined) target.name = updates.name;
      if (updates.phone !== undefined) target.phone = updates.phone;
      if (updates.subject !== undefined) target.subject = updates.subject;
      if (updates.designation !== undefined) target.designation = updates.designation;
      if (updates.isActive !== undefined) target.isActive = updates.isActive;

      // Enforce: only COORDINATOR can receive absentee emails
      if (updates.isReportRecipient !== undefined) {
        target.isReportRecipient = target.role === 'COORDINATOR' ? updates.isReportRecipient : false;
      }

      await target.save();

      if (target.isActive === false) {
        await AttendanceSession.deleteMany({ userId: target._id });
      }

      await logAudit({
        actorCpId: req.user!.cpId,
        actorRole: req.user!.role,
        action: 'STAFF_UPDATED',
        entityType: 'AttendanceUser',
        entityId: target.cpId,
        metadata: updates as Record<string, unknown>,
        ipAddress: req.ip,
      });

      res.json({ message: 'Staff member updated', user: target.toJSON() });
    } catch (err) {
      console.error('Update user error:', err);
      res.status(500).json({ error: 'Failed to update staff member' });
    }
  }
}

export const userController = new UserController();
