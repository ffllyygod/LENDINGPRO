import { APP_CONFIG, type AppConfig } from './config.ts';
import { createApp } from './create-app.ts';

const app = await createApp();
await app.listen(app.get<AppConfig>(APP_CONFIG).PORT, '0.0.0.0');
