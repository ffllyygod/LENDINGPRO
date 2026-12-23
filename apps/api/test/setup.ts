import 'reflect-metadata';
import { TEST_DATABASE_URL } from './global-setup.ts';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.APP_ORIGIN = 'http://localhost:3000';
