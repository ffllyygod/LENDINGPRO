import 'reflect-metadata';
import { TEST_DATABASE_URL } from './global-setup.ts';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.APP_ORIGIN = 'http://localhost:3000';
process.env.ADMIN_PASSWORD = 'test-admin-password';
// Fake keys: these tests replace the AI providers, so no real request is ever sent.
process.env.NVIDIA_API_KEY_1 = 'test-key-nv';
process.env.NVIDIA_API_KEY_2 = '';
process.env.OPENROUTER_API_KEY_1 = 'test-key-or';
process.env.OPENROUTER_API_KEY_2 = '';
