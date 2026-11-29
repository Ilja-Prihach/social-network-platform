import { createApp } from './app/create-app';
import { readConfig } from './config/env';

async function bootstrap() {
  const config = readConfig();
  const app = await createApp(config);
  app.enableShutdownHooks();
  await app.listen(config.port, config.host);
}

bootstrap().catch(() => {
  console.error('Backend startup failed. Check configuration and port availability.');
  process.exitCode = 1;
});
