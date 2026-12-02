import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { createBiGatewayApp } from './bi-gateway-fastify/src/app';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const expressApp = express();
  const isProd = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT ?? 3000);

  // Boot the real Fastify 5 BI Gateway instance (handles auth, HANA dual pools, LRU cache, streaming Excel)
  const fastifyApp = await createBiGatewayApp();
  await fastifyApp.ready();

  // Parse raw body for API forwarding so JSON & binary payloads pass cleanly to Fastify inject
  expressApp.use(
    ['/api/v1/bi', '/internal'],
    express.raw({ type: '*/*', limit: '10mb' }),
    async (req, res) => {
      try {
        const headers: Record<string, string | string[] | undefined> = { ...req.headers };
        delete headers['content-length'];
        delete headers['transfer-encoding'];

        const method = req.method.toUpperCase() as
          | 'GET'
          | 'POST'
          | 'PUT'
          | 'DELETE'
          | 'PATCH'
          | 'OPTIONS'
          | 'HEAD';

        const injected = await fastifyApp.inject({
          method,
          url: req.originalUrl,
          headers,
          payload:
            Buffer.isBuffer(req.body) && req.body.length > 0 ? req.body : undefined,
        });

        res.status(injected.statusCode);
        for (const [key, val] of Object.entries(injected.headers)) {
          if (val === undefined) continue;
          const lower = key.toLowerCase();
          if (lower === 'transfer-encoding' || lower === 'connection') continue;
          res.setHeader(key, val as string | string[]);
        }
        res.send(injected.rawPayload);
      } catch (err) {
        console.error('[server] Fastify bridge error:', err);
        res.status(500).json({ error: 'BI Gateway proxy failure' });
      }
    },
  );

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    expressApp.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    expressApp.use(express.static(distDir));
    expressApp.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpServer = expressApp.listen(port, '0.0.0.0', () => {
    console.log(`[SMI/FFI Web BI] Full-stack server running at http://0.0.0.0:${port}`);
  });

  const shutdown = async () => {
    httpServer.close();
    await fastifyApp.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

void startServer();
