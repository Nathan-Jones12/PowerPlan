import 'dotenv/config';

// Point the app at the test database before any app module loads env.ts.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.JWT_SECRET ??= 'test-secret-that-is-at-least-32-characters-long';
