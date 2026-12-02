import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { authGuardHook } from '../plugins/authGuard';
import { hanaPool } from '../plugins/hanaPool';
import { biDataEngine } from '../services/biDataEngine';

const createBookmarkSchema = z.object({
  name: z.string().trim().min(1).max(120),
  isShared: z.boolean().optional().default(false),
  stateJson: z.record(z.string(), z.unknown()),
});

const saveLayoutSchema = z.object({
  sheetId: z.string().trim().min(1).max(50),
  layoutJson: z.record(z.string(), z.unknown()),
});

export async function workspaceRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/v1/bi/bookmarks', { preHandler: authGuardHook }, async (request) => {
    const user = request.biUser;
    return {
      bookmarks: biDataEngine.bookmarks.filter(
        (b) => b.isShared || b.username === user.username,
      ),
    };
  });

  app.post('/api/v1/bi/bookmarks', { preHandler: authGuardHook }, async (request, reply) => {
    const parsed = createBookmarkSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid bookmark payload' });
    }

    const user = request.biUser;
    const now = new Date().toISOString();
    const bookmark = {
      bookmarkId: `bm-${crypto.randomUUID().slice(0, 8)}`,
      username: user.username,
      name: parsed.data.name,
      isShared: parsed.data.isShared && user.canEditMasterData,
      stateJson: parsed.data.stateJson,
      createdAt: now,
      updatedAt: now,
    };

    if (hanaPool.isLiveWriteReady()) {
      await hanaPool.executeWrite(
        `UPSERT "WEB_BI"."USER_BOOKMARK"
         ("BOOKMARK_ID", "FINE_USERNAME", "BOOKMARK_NAME", "IS_SHARED", "STATE_JSON", "CREATED_AT", "UPDATED_AT")
         VALUES (?, ?, ?, ?, ?, CURRENT_UTCTIMESTAMP, CURRENT_UTCTIMESTAMP) WITH PRIMARY KEY`,
        [
          bookmark.bookmarkId,
          bookmark.username,
          bookmark.name,
          bookmark.isShared ? 1 : 0,
          JSON.stringify(bookmark.stateJson),
        ],
      );
    }

    biDataEngine.bookmarks.unshift(bookmark);
    return reply.code(201).send({ bookmark });
  });

  app.delete<{ Params: { bookmarkId: string } }>(
    '/api/v1/bi/bookmarks/:bookmarkId',
    { preHandler: authGuardHook },
    async (request, reply) => {
      const idx = biDataEngine.bookmarks.findIndex(
        (b) => b.bookmarkId === request.params.bookmarkId,
      );
      if (idx === -1) {
        return reply.code(404).send({ error: 'Bookmark not found' });
      }
      const target = biDataEngine.bookmarks[idx];
      if (target.username !== request.biUser.username && !request.biUser.canEditMasterData) {
        return reply.code(403).send({ error: 'Cannot delete another user bookmark' });
      }

      if (hanaPool.isLiveWriteReady()) {
        await hanaPool.executeWrite(
          `DELETE FROM "WEB_BI"."USER_BOOKMARK" WHERE "BOOKMARK_ID" = ?`,
          [request.params.bookmarkId],
        );
      }

      biDataEngine.bookmarks.splice(idx, 1);
      return { deleted: true, bookmarkId: request.params.bookmarkId };
    },
  );

  app.get('/api/v1/bi/layouts', { preHandler: authGuardHook }, async (request) => {
    const prefix = `${request.biUser.username}:`;
    const layouts: Record<string, unknown> = {};
    for (const [key, value] of biDataEngine.layouts.entries()) {
      if (key.startsWith(prefix)) {
        layouts[key.slice(prefix.length)] = value;
      }
    }
    return { layouts };
  });

  app.post('/api/v1/bi/layouts', { preHandler: authGuardHook }, async (request, reply) => {
    const parsed = saveLayoutSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid layout payload' });
    }

    const user = request.biUser;
    const key = `${user.username}:${parsed.data.sheetId}`;

    if (hanaPool.isLiveWriteReady()) {
      await hanaPool.executeWrite(
        `UPSERT "WEB_BI"."USER_LAYOUT" ("FINE_USERNAME", "SHEET_ID", "LAYOUT_JSON", "UPDATED_AT")
         VALUES (?, ?, ?, CURRENT_UTCTIMESTAMP) WITH PRIMARY KEY`,
        [user.username, parsed.data.sheetId, JSON.stringify(parsed.data.layoutJson)],
      );
    }

    biDataEngine.layouts.set(key, parsed.data.layoutJson);
    return { saved: true, sheetId: parsed.data.sheetId };
  });
}
