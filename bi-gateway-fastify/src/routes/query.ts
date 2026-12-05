import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { LRUCache } from 'lru-cache';
import { z } from 'zod';
import { authGuardHook } from '../plugins/authGuard';
import { HanaCircuitOpenError } from '../plugins/hanaPool';
import { biDataEngine } from '../services/biDataEngine';

const filterSpecSchema = z.object({
  company: z.enum(['ALL', 'SMI', 'FFI']).optional(),
  include: z.record(z.string(), z.array(z.string())).optional(),
  exclude: z.record(z.string(), z.array(z.string())).optional(),
  searchText: z.string().max(200).optional(),
});

const aggregateBodySchema = z.object({
  dimensions: z.array(z.string().min(1).max(40)).max(20),
  metrics: z.array(z.string().min(1).max(40)).min(1).max(15),
  filters: filterSpecSchema.default({}),
  shipAndOpen: z.boolean().optional().default(false),
  limit: z.number().int().min(1).max(10000).optional().default(500),
});

const associativeBodySchema = z.object({
  dimensions: z.array(z.string().min(1).max(40)).min(1).max(30),
  filters: filterSpecSchema.default({}),
});

export const queryLruCache = new LRUCache<string, Record<string, unknown>>({
  max: 600,
  ttl: 1000 * 60 * 30,
});

// 并发去重（Single-Flight）：多用户同时点选同一历史年份与维度组合时，仅向 HANA 发起 1 条 SQL，其余共享结果
const inFlightAggregateQueries = new Map<string, Promise<Record<string, unknown>>>();

export async function queryRoutes(app: FastifyInstance): Promise<void> {
  app.post(
    '/api/v1/bi/query/aggregate',
    { preHandler: authGuardHook },
    async (request, reply) => {
      const parsed = aggregateBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'Invalid aggregate query payload',
          details: parsed.error.flatten(),
        });
      }

      const user = request.biUser;
      const cacheKey = crypto
        .createHash('sha1')
        .update(
          JSON.stringify({
            batchId: biDataEngine.batchId,
            scope: user.scopeHash,
            cost: user.canViewCost,
            body: parsed.data,
          }),
        )
        .digest('hex');

      const cached = queryLruCache.get(cacheKey);
      if (cached) {
        return { ...cached, cacheHit: true };
      }

      try {
        let pending = inFlightAggregateQueries.get(cacheKey);
        const joinedInFlight = Boolean(pending);
        if (!pending) {
          pending = biDataEngine
            .runAggregateQuery(parsed.data, user)
            .then((result) => {
              const payload: Record<string, unknown> = {
                ...result,
                batchId: biDataEngine.batchId,
                cacheHit: false,
              };
              queryLruCache.set(cacheKey, payload);
              return payload;
            })
            .finally(() => {
              inFlightAggregateQueries.delete(cacheKey);
            });
          inFlightAggregateQueries.set(cacheKey, pending);
        }

        const payload = await pending;
        return joinedInFlight ? { ...payload, cacheHit: true } : payload;
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Query execution failed';
        const isValidationErr = msg.startsWith('Disallowed ');
        const statusCode =
          error instanceof HanaCircuitOpenError
            ? 503
            : isValidationErr
              ? 400
              : 503;
        return reply.code(statusCode).send({
          error: msg,
        });
      }
    },
  );

  app.post(
    '/api/v1/bi/query/associative',
    { preHandler: authGuardHook },
    async (request, reply) => {
      const parsed = associativeBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'Invalid associative query payload',
          details: parsed.error.flatten(),
        });
      }

      const states = biDataEngine.computeAssociativeStates(
        parsed.data.dimensions,
        parsed.data.filters,
        request.biUser,
      );

      return {
        batchId: biDataEngine.batchId,
        states,
      };
    },
  );
}
