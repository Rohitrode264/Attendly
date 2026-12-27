import { Request, Response } from 'express';
import { z } from 'zod';
import { AuthRequest } from '../middlewares/auth.middleware';
import { AttendanceSession } from '../models/Session.model';
import { AttendanceUser } from '../models/User.model';
import { logAudit } from '../services/audit.service';
import { authService } from '../services/auth.service';
import { emailService } from '../services/email.service';

export const LoginSchema = z.object({
  identifier: z.string().trim().min(3, 'Email or CP ID is required'),
  password: z.string().min(1, 'Password is required'),
});

export const RefreshSchema = z.object({
  refreshToken: z.string().min(1),
});

export const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(128),
});

export const ForgotPasswordInitSchema = z.object({
  identifier: z.string().trim().min(3),
});

export const ForgotPasswordVerifySchema = z.object({
  identifier: z.string().trim().min(3),
  otp: z.string().trim().length(6),
  newPassword: z.string().min(8).max(128),
});

function findUserByIdentifier(identifier: string) {
  if (identifier.includes('@')) {
    return AttendanceUser.findOne({ email: identifier.trim().toLowerCase() });
  }
  return AttendanceUser.findOne({ cpId: identifier.trim().toUpperCase() });
}

export class AuthController {
  async login(req: Request, res: Response): Promise<void> {
    try {
      const { identifier, password } = req.body as z.infer<typeof LoginSchema>;
      const user = await findUserByIdentifier(identifier).select('+passwordHash');

      if (!user || !(await authService.verifyPassword(password, user.passwordHash))) {
        res.status(401).json({ error: 'Invalid credentials' });
        return;
      }

      if (!user.isActive) {
        res.status(403).json({ error: 'Your account has been deactivated. Contact a Coordinator.' });
        return;
      }

      const sessionId = authService.generateSessionId();
      const userIdStr = user._id.toString();

      const accessToken = authService.generateAccessToken({
        userId: userIdStr,
        cpId: user.cpId,
        role: user.role,
        sessionId,
      });

      const refreshToken = authService.generateRefreshToken({
        userId: userIdStr,
        cpId: user.cpId,
        role: user.role,
        sessionId,
      });

      const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
      await AttendanceSession.create({
        userId: user._id,
        cpId: user.cpId,
        role: user.role,
        sessionId,
        refreshTokenHash: authService.hashToken(refreshToken),
        userAgent: req.headers['user-agent'],
        lastSeen: new Date(),
        expiresAt,
      });

      await logAudit({
        actorCpId: user.cpId,
        actorRole: user.role,
        action: 'USER_LOGIN',
        entityType: 'AttendanceUser',
        entityId: user.cpId,
        ipAddress: req.ip,
      });

      res.json({
        accessToken,
        refreshToken,
        user: {
          id: userIdStr,
          cpId: user.cpId,
          name: user.name,
          email: user.email,
          phone: user.phone,
          role: user.role,
          subject: user.subject,
          designation: user.designation,
          isReportRecipient: user.isReportRecipient,
        },
      });
    } catch (err) {
      console.error('Login error:', err);
      res.status(500).json({ error: 'Authentication failed' });
    }
  }

  async refresh(req: Request, res: Response): Promise<void> {
    try {
      const { refreshToken } = req.body as z.infer<typeof RefreshSchema>;
      let payload;
      try {
        payload = authService.verifyRefreshToken(refreshToken);
      } catch {
        res.status(401).json({ error: 'Invalid or expired refresh token' });
        return;
      }

      const incomingHash = authService.hashToken(refreshToken);
      const session = await AttendanceSession.findOne({
        sessionId: payload.sessionId,
        userId: payload.userId,
        refreshTokenHash: incomingHash,
      });

      if (!session) {
        res.status(401).json({ error: 'Session revoked or expired' });
        return;
      }

      const user = await AttendanceUser.findById(payload.userId);
      if (!user || !user.isActive) {
        await AttendanceSession.deleteOne({ _id: session._id });
        res.status(403).json({ error: 'Account inactive' });
        return;
      }

      const userIdStr = user._id.toString();
      const newAccessToken = authService.generateAccessToken({
        userId: userIdStr,
        cpId: user.cpId,
        role: user.role,
        sessionId: session.sessionId,
      });

      const newRefreshToken = authService.generateRefreshToken({
        userId: userIdStr,
        cpId: user.cpId,
        role: user.role,
        sessionId: session.sessionId,
      });

      session.refreshTokenHash = authService.hashToken(newRefreshToken);
      session.lastSeen = new Date();
      session.expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
      await session.save();

      res.json({ accessToken: newAccessToken, refreshToken: newRefreshToken });
    } catch (err) {
      console.error('Refresh error:', err);
      res.status(500).json({ error: 'Failed to refresh session' });
    }
  }

  async logout(req: AuthRequest, res: Response): Promise<void> {
    try {
      if (req.user) {
        await AttendanceSession.deleteOne({ sessionId: req.user.sessionId, userId: req.user.userId });
      }
      res.json({ message: 'Logged out successfully' });
    } catch (err) {
      console.error('Logout error:', err);
      res.status(500).json({ error: 'Logout failed' });
    }
  }

  async me(req: AuthRequest, res: Response): Promise<void> {
    try {
      const user = await AttendanceUser.findById(req.user!.userId);
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }
      res.json({ user });
    } catch (err) {
      console.error('Me error:', err);
      res.status(500).json({ error: 'Failed to load profile' });
    }
  }

  async changePassword(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { currentPassword, newPassword } = req.body as z.infer<typeof ChangePasswordSchema>;
      const user = await AttendanceUser.findById(req.user!.userId).select('+passwordHash');
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }

      if (!(await authService.verifyPassword(currentPassword, user.passwordHash))) {
        res.status(401).json({ error: 'Current password is incorrect' });
        return;
      }

      user.passwordHash = await authService.hashPassword(newPassword);
      await user.save();

      // Revoke other active sessions on password change
      await AttendanceSession.deleteMany({
        userId: user._id,
        sessionId: { $ne: req.user!.sessionId },
      });

      res.json({ message: 'Password updated successfully' });
    } catch (err) {
      console.error('Change password error:', err);
      res.status(500).json({ error: 'Failed to change password' });
    }
  }

  async forgotPasswordInit(req: Request, res: Response): Promise<void> {
    try {
      const { identifier } = req.body as z.infer<typeof ForgotPasswordInitSchema>;
      const user = await findUserByIdentifier(identifier).select(
        '+resetOtpSentAt +resetOtpResendCount'
      );

      if (!user || !user.isActive) {
        res.json({ message: 'If an account matches, a verification code has been sent.' });
        return;
      }

      const rateCheck = authService.checkOtpRateLimit(user.resetOtpSentAt, user.resetOtpResendCount || 0);
      if (!rateCheck.canSend) {
        res.status(429).json({ error: `Please wait ${rateCheck.waitLabel} before requesting another code.` });
        return;
      }

      const otpCode = authService.generateOtp();
      user.resetOtpHash = authService.hashToken(otpCode);
      user.resetOtpExpiresAt = new Date(Date.now() + 10 * 60_000);
      user.resetOtpSentAt = new Date();
      user.resetOtpResendCount = (user.resetOtpResendCount || 0) + 1;
      await user.save();

      await emailService.sendPasswordResetOtp({ email: user.email, name: user.name, otpCode });
      res.json({ message: 'If an account matches, a verification code has been sent.' });
    } catch (err) {
      console.error('Forgot password init error:', err);
      res.status(500).json({ error: 'Failed to initiate password reset' });
    }
  }

  async forgotPasswordVerify(req: Request, res: Response): Promise<void> {
    try {
      const { identifier, otp, newPassword } = req.body as z.infer<typeof ForgotPasswordVerifySchema>;
      const user = await findUserByIdentifier(identifier).select(
        '+resetOtpHash +resetOtpExpiresAt +passwordHash'
      );

      if (
        !user ||
        !user.resetOtpHash ||
        !user.resetOtpExpiresAt ||
        user.resetOtpExpiresAt < new Date() ||
        user.resetOtpHash !== authService.hashToken(otp)
      ) {
        res.status(400).json({ error: 'Invalid or expired verification code' });
        return;
      }

      user.passwordHash = await authService.hashPassword(newPassword);
      user.resetOtpHash = null;
      user.resetOtpExpiresAt = null;
      user.resetOtpResendCount = 0;
      await user.save();

      await AttendanceSession.deleteMany({ userId: user._id });

      res.json({ message: 'Password reset successful. Please log in with your new password.' });
    } catch (err) {
      console.error('Forgot password verify error:', err);
      res.status(500).json({ error: 'Failed to reset password' });
    }
  }
}

export const authController = new AuthController();
