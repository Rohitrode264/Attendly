import { Router } from 'express';
import {
  attendanceController,
  BulkClassReasonSchema,
  ClearClassReasonSchema,
  SetHolidaySchema,
  SubmitAttendanceSchema,
} from '../controllers/attendance.controller';
import { parentController, UpdateParentAccessSchema } from '../controllers/parent.controller';
import { authenticate, requireRole } from '../middlewares/auth.middleware';
import { validateBody } from '../middlewares/validate.middleware';

const router = Router();

router.use(authenticate, requireRole(['COORDINATOR', 'TEACHER']));

router.get('/check', (req, res) => attendanceController.checkExisting(req, res));
router.post('/submit', validateBody(SubmitAttendanceSchema), (req, res) =>
  attendanceController.submitAttendance(req, res)
);
router.get('/history', (req, res) => attendanceController.getHistory(req, res));
router.get('/analytics/summary', (req, res) => attendanceController.getAnalyticsSummary(req, res));
router.get('/calendar', (req, res) => attendanceController.getCalendarMonth(req, res));
router.get('/calendar/day', (req, res) => attendanceController.getCalendarDay(req, res));
router.post('/class-reasons/bulk', validateBody(BulkClassReasonSchema), (req, res) =>
  attendanceController.assignBulkClassReasons(req, res)
);
router.post('/class-reasons/clear', validateBody(ClearClassReasonSchema), (req, res) =>
  attendanceController.clearClassReasons(req, res)
);
router.get('/holidays', (req, res) => attendanceController.getHolidays(req, res));
router.post('/holidays', requireRole(['COORDINATOR']), validateBody(SetHolidaySchema), (req, res) =>
  attendanceController.setHoliday(req, res)
);
router.delete('/holidays/:date', requireRole(['COORDINATOR']), (req, res) =>
  attendanceController.deleteHoliday(req, res)
);
router.get('/classes/:classId/month-summary', (req, res) =>
  attendanceController.getClassMonthSummary(req, res)
);

router.get('/students/search', requireRole(['COORDINATOR']), (req, res) =>
  attendanceController.searchStudents(req, res)
);
router.get('/students/:studentId/absent-pdf', requireRole(['COORDINATOR']), (req, res) =>
  attendanceController.downloadStudentAbsentA5Pdf(req, res)
);
router.get('/students/:studentId/parent-link', requireRole(['COORDINATOR']), (req, res) =>
  parentController.getStudentParentLink(req, res)
);
router.patch(
  '/students/:studentId/parent-link',
  requireRole(['COORDINATOR']),
  validateBody(UpdateParentAccessSchema),
  (req, res) => parentController.updateStudentParentLink(req, res)
);
router.get('/students/:studentId/history', (req, res) =>
  attendanceController.getStudentHistory(req, res)
);

router.get('/:recordId', (req, res) => attendanceController.getRecordById(req, res));
router.post('/:recordId/resend-email', (req, res) => attendanceController.resendEmail(req, res));
router.get('/:recordId/pdf', (req, res) => attendanceController.downloadPdf(req, res));
router.get('/:recordId/excel', (req, res) => attendanceController.downloadExcel(req, res));

export default router;
