import { Router } from 'express';
import { CreateUserSchema, UpdateUserSchema, userController } from '../controllers/user.controller';
import { authenticate, requireRole } from '../middlewares/auth.middleware';
import { validateBody } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate, requireRole(['COORDINATOR']));

router.get('/', (req, res) => userController.listUsers(req, res));
router.post('/', validateBody(CreateUserSchema), (req, res) => userController.createUser(req, res));
router.patch('/:cpId', validateBody(UpdateUserSchema), (req, res) =>
  userController.updateUser(req, res)
);

export default router;
