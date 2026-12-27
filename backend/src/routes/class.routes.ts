import { Router } from 'express';
import { classController } from '../controllers/class.controller';
import { authenticate, requireRole } from '../middlewares/auth.middleware';

const router = Router();

router.use(authenticate, requireRole(['COORDINATOR', 'TEACHER']));

router.get('/', (req, res) => classController.getClasses(req, res));
router.get('/:classId/students', (req, res) => classController.getClassStudents(req, res));

export default router;
