import { execFileSync } from 'node:child_process';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from '../src/app.module.ts';
import { configureApp } from '../src/configure-app.ts';
import { PrismaService } from '../src/prisma/prisma.service.ts';

export async function createApp(): Promise<{ app: NestExpressApplication; prisma: PrismaService }> {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = module.createNestApplication<NestExpressApplication>({ logger: false, bodyParser: false });
  configureApp(app);
  await app.init();
  return { app, prisma: app.get(PrismaService) };
}

/** Runs the real seed script, exactly as the deploy job does. */
export function seed(): void {
  execFileSync('node', ['prisma/seed.ts'], { env: process.env, stdio: 'pipe' });
}
