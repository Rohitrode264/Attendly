import { Request, Response } from 'express';
import { z } from 'zod';
import { AttendanceCounter } from '../models/Counter.model';
import { AttendanceUser } from '../models/User.model';
import { logAudit } from '../services/audit.service';
import { authService } from '../services/auth.service';

export const SetupCoordinatorSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  phone: z.string().trim().min(7).max(20).optional(),
  designation: z.string().trim().max(100).optional(),
});

export class SetupController {
  async getStatus(_req: Request, res: Response): Promise<void> {
    try {
      const coordinatorCount = await AttendanceUser.countDocuments({ role: 'COORDINATOR' });
      res.json({ needsSetup: coordinatorCount === 0 });
    } catch (err) {
      console.error('Setup status error:', err);
      res.status(500).json({ error: 'Failed to check setup status' });
    }
  }

  async createFirstCoordinator(req: Request, res: Response): Promise<void> {
    try {
      const existingCount = await AttendanceUser.countDocuments({ role: 'COORDINATOR' });
      if (existingCount > 0) {
        res.status(403).json({ error: 'Default coordinator already exists. Setup route is locked.' });
        return;
      }

      const { name, email, password, phone, designation } = req.body as z.infer<typeof SetupCoordinatorSchema>;
      const normalizedEmail = email.toLowerCase();

      const emailTaken = await AttendanceUser.findOne({ email: normalizedEmail });
      if (emailTaken) {
        res.status(409).json({ error: 'Email already registered' });
        return;
      }

      const counter = await AttendanceCounter.findByIdAndUpdate(
        'attendance_coordinator',
        { $inc: { seq: 1 } },
        { new: true, upsert: true }
      );
      const cpId = `CPC${String(counter.seq).padStart(5, '0')}`;
      const passwordHash = await authService.hashPassword(password);

      const coordinator = await AttendanceUser.create({
        cpId,
        email: normalizedEmail,
        passwordHash,
        role: 'COORDINATOR',
        name,
        phone,
        designation: designation || 'Lead Coordinator',
        isReportRecipient: true,
        isActive: true,
      });

      await logAudit({
        actorCpId: coordinator.cpId,
        actorRole: coordinator.role,
        action: 'SETUP_DEFAULT_COORDINATOR',
        entityType: 'AttendanceUser',
        entityId: coordinator.cpId,
        ipAddress: req.ip,
      });

      res.status(201).json({
        message: 'Default coordinator created successfully',
        coordinator: {
          cpId: coordinator.cpId,
          name: coordinator.name,
          email: coordinator.email,
          role: coordinator.role,
          isReportRecipient: coordinator.isReportRecipient,
        },
      });
    } catch (err) {
      console.error('Setup coordinator error:', err);
      res.status(500).json({ error: 'Failed to create default coordinator' });
    }
  }
}

export const setupController = new SetupController();
