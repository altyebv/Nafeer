// Everything the harness and the app under test may talk to. Local only: no
// real keys are passed on, and .app/ contains no .env files.
export const PORT = 3100;
export const BASE = `http://localhost:${PORT}`;
export const MONGO_URI = 'mongodb://127.0.0.1:27017';
export const DB_NAME = 'nafeer_stress_dev';
export const PASSWORD = 'stress-test-pass-1';

export const APP_ENV = {
  MONGODB_URI: MONGO_URI,
  MONGODB_DB: DB_NAME, // ends in _dev: email is printed, publishing refused
  JWT_SECRET: 'stress-only-secret-not-used-anywhere-else',
  CRON_SECRET: 'stress-cron',
  ADMIN_USERNAME: 'admin',
  ADMIN_PASSWORD: PASSWORD,
  ADMIN_EMAIL: 'owner@example.com', // a @nafeer.local owner is never emailed
  NEXT_PUBLIC_APP_URL: BASE,
  NEXT_TELEMETRY_DISABLED: '1',
  RESEND_API_KEY: '',
  SUPABASE_SERVICE_ROLE_KEY: '',
  NEXT_PUBLIC_SUPABASE_URL: '',
  FIREBASE_PROJECT_ID: '',
  FIREBASE_CLIENT_EMAIL: '',
  FIREBASE_PRIVATE_KEY: '',
};

export function appEnv() {
  if (!DB_NAME.endsWith('_dev') || !MONGO_URI.includes('127.0.0.1')) {
    throw new Error('The harness only runs against a local _dev database');
  }
  return { ...process.env, ...APP_ENV };
}
