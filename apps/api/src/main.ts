import 'dotenv/config';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.ts';
import { APP_CONFIG, type AppConfig } from './config.ts';
import { configureApp } from './configure-app.ts';

const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });
configureApp(app);
await app.listen(app.get<AppConfig>(APP_CONFIG).PORT, '0.0.0.0');
