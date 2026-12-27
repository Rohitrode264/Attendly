import mongoose from 'mongoose';
import { connectDB } from '../config/db';
import { env } from '../config/env';
import { AttendanceCounter } from '../models/Counter.model';
import { AttendanceUser } from '../models/User.model';
import { authService } from '../services/auth.service';

async function seedDefaultCoordinator() {
  await connectDB();

  const existing = await AttendanceUser.findOne({ role: 'COORDINATOR' });
  if (existing) {
    console.log(`ℹ️ Coordinator already exists: ${existing.cpId} (${existing.email})`);
    await mongoose.disconnect();
    return;
  }

  const counter = await AttendanceCounter.findByIdAndUpdate(
    'attendance_coordinator',
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  const cpId = `CPC${String(counter.seq).padStart(5, '0')}`;
  const passwordHash = await authService.hashPassword(env.DEFAULT_COORDINATOR_PASSWORD);

  const created = await AttendanceUser.create({
    cpId,
    email: env.DEFAULT_COORDINATOR_EMAIL.toLowerCase(),
    passwordHash,
    role: 'COORDINATOR',
    name: env.DEFAULT_COORDINATOR_NAME,
    phone: env.DEFAULT_COORDINATOR_PHONE,
    designation: 'Lead Coordinator',
    isReportRecipient: true,
    isActive: true,
  });

  console.log(`✅ Default coordinator seeded: ${created.cpId} / ${created.email}`);
  await mongoose.disconnect();
}

seedDefaultCoordinator().catch(async (err) => {
  console.error('❌ Seed coordinator failed:', err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
