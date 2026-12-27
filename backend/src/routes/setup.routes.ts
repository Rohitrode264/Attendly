import { Router } from 'express';
import { SetupCoordinatorSchema, setupController } from '../controllers/setup.controller';
import { validateBody } from '../middlewares/validate.middleware';

const router = Router();

router.get('/status', (req, res) => setupController.getStatus(req, res));
router.post('/coordinator', validateBody(SetupCoordinatorSchema), (req, res) =>
  setupController.createFirstCoordinator(req, res)
);

export default router;
