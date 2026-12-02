import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { env } from '../config/env';
import {
  DEMO_PERSONAS,
  resolveUserContext,
  signSessionToken,
} from '../plugins/authGuard';

const sessionBodySchema = z.object({
  username: z.string().min(1).max(64),
});

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/v1/bi/auth/personas', async () => {
    if (env.AUTH_MODE === 'sso') {
      return { authMode: 'sso', personas: [] };
    }
    return {
      authMode: 'preview',
      personas: Object.values(DEMO_PERSONAS).map((p) => ({
        username: p.username,
        displayName: p.displayName,
        roleTitle: p.roleTitle,
        scopeType: p.scopeType,
        canViewCost: p.canViewCost,
        canEditMasterData: p.canEditMasterData,
        description: p.description,
      })),
    };
  });

  app.post('/api/v1/bi/auth/session', async (request, reply) => {
    if (env.AUTH_MODE === 'sso') {
      return reply.code(403).send({
        error: 'SSO mode is active; session tokens must be issued by enterprise IdP',
      });
    }

    const parsed = sessionBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid session request payload' });
    }

    const user = resolveUserContext(parsed.data.username);
    if (!user) {
      return reply.code(404).send({ error: 'Unknown BI persona' });
    }

    const token = signSessionToken(user.username);
    return {
      token,
      tokenType: 'Bearer',
      user,
    };
  });
}
