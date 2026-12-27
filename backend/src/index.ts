import { createApp } from './app';
import { connectDB } from './config/db';
import { env } from './config/env';

async function bootstrap() {
  await connectDB();
  const app = createApp();

  app.listen(env.PORT, () => {
    console.log(`🚀 NCP Attendance Backend listening on port ${env.PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('❌ Failed to start Attendance backend:', err);
  process.exit(1);
});
