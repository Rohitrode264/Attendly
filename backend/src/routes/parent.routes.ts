import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { parentController, VerifyParentLookupSchema } from '../controllers/parent.controller';
import { validateBody } from '../middlewares/validate.middleware';

const router = Router();

// Dedicated rate limit for public parent read endpoints
router.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Please wait a few minutes and try again.' },
  })
);

// Stricter rate limit for Student ID + Parent Mobile verification
const verifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many verification attempts. Please wait 15 minutes and try again.' },
});

router.post('/verify', verifyLimiter, validateBody(VerifyParentLookupSchema), (req, res) =>
  parentController.verifyParentLookup(req, res)
);

router.get('/students/:token', (req, res) => parentController.getPublicStudentView(req, res));
router.get('/students/:token/absent-pdf', (req, res) =>
  parentController.downloadPublicAbsentA5Pdf(req, res)
);

export default router;
