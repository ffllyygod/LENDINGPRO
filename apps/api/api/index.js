// Vercel's way in. It runs the same compiled app as main.ts, without a port of its own.
import { attachDatabasePool } from '@vercel/functions';
import { createApp } from '../dist/create-app.js';
import { PrismaService } from '../dist/prisma/prisma.service.js';

const app = await createApp();
await app.init();
// Vercel pauses an idle function. This closes its database connections first, so
// that the next request never picks up a dead one.
attachDatabasePool(app.get(PrismaService).pool);

export default app.getHttpServer();
