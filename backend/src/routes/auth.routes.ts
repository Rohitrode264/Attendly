import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  authController,
  ChangePasswordSchema,
  ForgotPasswordInitSchema,
  ForgotPasswordVerifySchema,
  LoginSchema,
  RefreshSchema,
} from '../controllers/auth.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { validateBody } from '../middlewares/validate.middleware';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again later.' },
});

router.post('/login', authLimiter, validateBody(LoginSchema), (req, res) =>
  authController.login(req, res)
);
router.post('/refresh', authLimiter, validateBody(RefreshSchema), (req, res) =>
  authController.refresh(req, res)
);
router.post('/forgot-password-init', authLimiter, validateBody(ForgotPasswordInitSchema), (req, res) =>
  authController.forgotPasswordInit(req, res)
);
router.post('/forgot-password-verify', authLimiter, validateBody(ForgotPasswordVerifySchema), (req, res) =>
  authController.forgotPasswordVerify(req, res)
);

router.post('/logout', authenticate, (req, res) => authController.logout(req, res));
router.get('/me', authenticate, (req, res) => authController.me(req, res));
router.post('/change-password', authenticate, validateBody(ChangePasswordSchema), (req, res) =>
  authController.changePassword(req, res)
);

export default router;
