import { env } from './config/env';
import { createBiGatewayApp } from './app';
import { hanaPool } from './plugins/hanaPool';

async function start(): Promise<void> {
  const app = await createBiGatewayApp();

  const shutdown = async () => {
    await app.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await app.listen({ port: env.PORT, host: env.HOST });
  const status = hanaPool.getStatus();
  console.log(
    `[bi-gateway-fastify] Listening on http://${env.HOST}:${env.PORT} | mode=${status.mode} (${status.message})`,
  );
}

void start();
