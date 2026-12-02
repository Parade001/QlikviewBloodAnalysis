import crypto from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { env } from '../config/env';

export type BiTabId =
  | 'how-to'
  | 'selections'
  | 'sales'
  | 'fiscal-sales'
  | 'open-orders'
  | 'invoice-search'
  | 'my-reports'
  | 'master-data';

export type AuthScopeType = 'ALL' | 'COMPANY' | 'MANAGER' | 'REP';

export interface BiUserContext {
  username: string;
  displayName: string;
  roleTitle: string;
  scopeType: AuthScopeType;
  scopeValue: string;
  scopeHash: string;
  allowedCompanies: Array<'SMI' | 'FFI'>;
  allowedSalesReps: string[] | null; // null = ALL
  canViewCost: boolean;
  canExportRaw: boolean;
  canEditMasterData: boolean;
  tabs: BiTabId[];
}

export interface PersonaDefinition extends Omit<BiUserContext, 'scopeHash'> {
  description: string;
}

export const DEMO_PERSONAS: Record<string, PersonaDefinition> = {
  'exec.finance': {
    username: 'exec.finance',
    displayName: 'Sarah Chen (VP Finance)',
    roleTitle: '高管 / 财务总监',
    scopeType: 'ALL',
    scopeValue: 'ALL',
    allowedCompanies: ['SMI', 'FFI'],
    allowedSalesReps: null,
    canViewCost: true,
    canExportRaw: true,
    canEditMasterData: true,
    tabs: [
      'how-to',
      'selections',
      'sales',
      'fiscal-sales',
      'open-orders',
      'invoice-search',
      'my-reports',
      'master-data',
    ],
    description: '全公司 SMI+FFI 权限，可见 Cost/Gross Margin，可维护主数据',
  },
  'mgr.al': {
    username: 'mgr.al',
    displayName: 'Al Matthews (Regional Director)',
    roleTitle: '区域销售总监 (RSM)',
    scopeType: 'MANAGER',
    scopeValue: 'Al Matthews',
    allowedCompanies: ['SMI', 'FFI'],
    allowedSalesReps: ['Baker Harrington', 'Brad Pyne', 'David Reynolds', 'Hank Butler'],
    canViewCost: false,
    canExportRaw: true,
    canEditMasterData: false,
    tabs: [
      'how-to',
      'selections',
      'sales',
      'fiscal-sales',
      'open-orders',
      'invoice-search',
      'my-reports',
    ],
    description: '所辖 4 名业务员数据隔离，物理剔除 Cost/Margin 列，无主数据写权限',
  },
  'rep.baker': {
    username: 'rep.baker',
    displayName: 'Baker Harrington (Sales Rep)',
    roleTitle: '一线业务员 (Rep #367)',
    scopeType: 'REP',
    scopeValue: 'Baker Harrington',
    allowedCompanies: ['SMI', 'FFI'],
    allowedSalesReps: ['Baker Harrington'],
    canViewCost: false,
    canExportRaw: true,
    canEditMasterData: false,
    tabs: [
      'how-to',
      'selections',
      'sales',
      'fiscal-sales',
      'open-orders',
      'invoice-search',
    ],
    description: '仅限个人负责客户，隐藏 My Reports 与 Master Data，物理零成本字段',
  },
};

export function computeScopeHash(scopeType: AuthScopeType, scopeValue: string): string {
  if (scopeType === 'ALL') return 'ALL';
  return crypto
    .createHash('sha256')
    .update(`${scopeType}:${scopeValue}`)
    .digest('hex')
    .slice(0, 16);
}

function base64UrlEncode(input: string): string {
  return Buffer.from(input, 'utf8').toString('base64url');
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

export function signSessionToken(username: string): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: username,
      iat: nowSec,
      exp: nowSec + 60 * 60 * 12,
    }),
  );
  const sig = crypto
    .createHmac('sha256', env.JWT_SECRET)
    .update(`${header}.${payload}`)
    .digest('base64url');
  return `${header}.${payload}.${sig}`;
}

export function verifySessionToken(token: string): { sub: string } | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, signature] = parts;
  const expectedSig = crypto
    .createHmac('sha256', env.JWT_SECRET)
    .update(`${header}.${payload}`)
    .digest('base64url');

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(base64UrlDecode(payload)) as { sub?: string; exp?: number };
    if (!parsed.sub || typeof parsed.exp !== 'number') return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return { sub: parsed.sub };
  } catch {
    return null;
  }
}

export function resolveUserContext(username: string): BiUserContext | null {
  const persona = DEMO_PERSONAS[username];
  if (!persona) return null;
  return {
    ...persona,
    scopeHash: computeScopeHash(persona.scopeType, persona.scopeValue),
  };
}

declare module 'fastify' {
  interface FastifyRequest {
    biUser: BiUserContext;
  }
}

export async function authGuardHook(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const authHeader = request.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const verified = verifySessionToken(token);
    if (!verified) {
      return reply.code(401).send({ error: 'Invalid or expired Bearer token' });
    }
    const user = resolveUserContext(verified.sub);
    if (!user) {
      return reply.code(403).send({ error: 'User has no BI role policy assigned' });
    }
    request.biUser = user;
    return;
  }

  // 在 AUTH_MODE=sso 生产模式下严格拒绝无有效 Bearer Token 的访问
  if (env.AUTH_MODE === 'sso') {
    return reply.code(401).send({ error: 'Missing Authorization Bearer token' });
  }

  // 预览模式下允许以默认只读演示视角初始化首屏，随后前端自动换取服务端签发 Bearer Token
  const fallback = resolveUserContext('exec.finance')!;
  request.biUser = fallback;
}
