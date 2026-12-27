import { NextFunction, Request, Response } from 'express';
import { AttendanceSession } from '../models/Session.model';
import { AttendanceUser, AttendanceUserRole } from '../models/User.model';
import { AccessTokenPayload, authService } from '../services/auth.service';

export interface AuthRequest extends Request {
  user?: AccessTokenPayload;
}

export const authenticate = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Token missing' });
    return;
  }

  try {
    const decoded = authService.verifyAccessToken(token);
    const [session, user] = await Promise.all([
      AttendanceSession.findOne({ sessionId: decoded.sessionId, userId: decoded.userId }).lean(),
      AttendanceUser.findById(decoded.userId).select('isActive role cpId').lean(),
    ]);

    if (!session || !user || !user.isActive) {
      res.status(401).json({ error: 'SESSION_EXPIRED', message: 'Session is invalid or revoked' });
      return;
    }

    AttendanceSession.updateOne({ _id: session._id }, { lastSeen: new Date() }).catch(() => {});
    req.user = {
      userId: decoded.userId,
      cpId: user.cpId,
      role: user.role,
      sessionId: decoded.sessionId,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired access token' });
  }
};

export const requireRole = (roles: AttendanceUserRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: 'Forbidden: Insufficient permissions' });
      return;
    }
    next();
  };
};
