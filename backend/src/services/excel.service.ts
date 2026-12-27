import ExcelJS from 'exceljs';
import { IAttendanceRecord } from '../models/AttendanceRecord.model';

/**
 * Generates an Excel (.xlsx) attendance sheet for a single submitted record.
 */
export async function generateAttendanceExcel(record: IAttendanceRecord): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'NCP Attendance System';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Attendance');
  sheet.columns = [
    { header: 'Admission No (CP ID)', key: 'admissionNumber', width: 22 },
    { header: 'Student Name', key: 'studentName', width: 28 },
    { header: 'Status', key: 'status', width: 14 },
    { header: 'Phone', key: 'phone', width: 16 },
    { header: 'WhatsApp', key: 'whatsappNumber', width: 16 },
    { header: 'Father Name', key: 'fatherName', width: 24 },
    { header: 'Note', key: 'note', width: 24 },
  ];

  sheet.getRow(1).font = { bold: true };
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8EAF6' } };

  for (const entry of record.entries) {
    const row = sheet.addRow({
      admissionNumber: entry.admissionNumber,
      studentName: entry.studentName,
      status: entry.status,
      phone: entry.phone,
      whatsappNumber: entry.whatsappNumber || '',
      fatherName: entry.fatherName || '',
      note: entry.note || '',
    });

    if (entry.status === 'ABSENT') {
      row.getCell('status').font = { bold: true, color: { argb: 'FF991B1B' } };
    } else if (entry.status === 'PRESENT') {
      row.getCell('status').font = { color: { argb: 'FF065F46' } };
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
