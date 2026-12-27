import dns from 'dns';
import mongoose from 'mongoose';
import { env } from './env';

let isConnected = false;

/**
 * Connects to the shared Finance MongoDB database (FMS).
 * Includes Windows SRV DNS fallback matching the Finance backend.
 */
export async function connectDB(): Promise<typeof mongoose> {
  if (isConnected && mongoose.connection.readyState === 1) {
    return mongoose;
  }

  try {
    dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1']);
  } catch {
    // Non-fatal if OS blocks overriding DNS resolvers
  }

  const connection = await mongoose.connect(env.MONGODB_URI, {
    serverSelectionTimeoutMS: 10000,
  });

  isConnected = true;
  console.log(`✅ MongoDB connected (Shared FMS DB): ${connection.connection.host}/${connection.connection.name}`);

  if (mongoose.connection.listenerCount('disconnected') === 0) {
    mongoose.connection.on('disconnected', () => {
      isConnected = false;
      console.warn('⚠️ MongoDB disconnected');
    });
    mongoose.connection.on('error', (err) => {
      console.error('❌ MongoDB error:', err);
    });
  }

  return connection;
}
