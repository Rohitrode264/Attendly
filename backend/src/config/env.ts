import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const EnvSchema = z.object({
  PORT: z.coerce.number().int().positive().default(5005),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  JWT_REFRESH_SECRET: z.string().min(16, 'JWT_REFRESH_SECRET must be at least 16 characters'),
  JWT_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('30d'),
  PARENT_LINK_SECRET: z.string().min(16).optional().or(z.literal('')).default(''),
  CORS_ORIGIN: z.string().default('http://localhost:5175,http://localhost:5173'),
  TEACHER_EDIT_WINDOW_HOURS: z.coerce.number().min(0).default(24),
  SMTP_HOST: z.string().default('smtp.gmail.com'),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  SMTP_FROM: z.string().optional().default('New Career Point Attendance <no-reply@newcareerpoint.com>'),
  REPORT_EMAIL_TO: z.string().optional().default(''),
  DEFAULT_COORDINATOR_NAME: z.string().optional().default('Head Coordinator'),
  DEFAULT_COORDINATOR_EMAIL: z.string().optional().default('coordinator@newcareerpoint.com'),
  DEFAULT_COORDINATOR_PASSWORD: z.string().optional().default('ChangeMe@123'),
  DEFAULT_COORDINATOR_PHONE: z.string().optional().default('9999999999'),
});

const parsed = EnvSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('❌ Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  if (process.env.NODE_ENV !== 'test') {
    process.exit(1);
  }
}

export const env = parsed.success
  ? parsed.data
  : ({
      PORT: 5005,
      NODE_ENV: 'test',
      MONGODB_URI: process.env.MONGODB_URI || 'mongodb://localhost:27017/FMS_TEST',
      JWT_SECRET: process.env.JWT_SECRET || 'test-access-secret-key-min-32-chars',
      JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET || 'test-refresh-secret-key-min-32-chars',
      JWT_EXPIRES_IN: '15m',
      JWT_REFRESH_EXPIRES_IN: '30d',
      PARENT_LINK_SECRET: '',
      CORS_ORIGIN: '*',
      TEACHER_EDIT_WINDOW_HOURS: 24,
      SMTP_HOST: 'smtp.gmail.com',
      SMTP_PORT: 587,
      SMTP_USER: '',
      SMTP_PASS: '',
      SMTP_FROM: 'Test <no-reply@test.local>',
      REPORT_EMAIL_TO: '',
      DEFAULT_COORDINATOR_NAME: 'Head Coordinator',
      DEFAULT_COORDINATOR_EMAIL: 'coordinator@test.local',
      DEFAULT_COORDINATOR_PASSWORD: 'ChangeMe@123',
      DEFAULT_COORDINATOR_PHONE: '9999999999',
    } as z.infer<typeof EnvSchema>);
