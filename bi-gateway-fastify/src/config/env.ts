import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

// 优先加载 bi-gateway-fastify/.env，其次兼容根目录 .env
const candidateEnvPaths = [
  path.resolve(process.cwd(), 'bi-gateway-fastify', '.env'),
  path.resolve(process.cwd(), '.env'),
];

for (const envPath of candidateEnvPaths) {
  dotenv.config({ path: envPath, override: false });
}

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3001),
  HOST: z.string().default('0.0.0.0'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  CORS_ORIGINS: z.string().default('http://localhost:3000,http://localhost:5173'),

  // SAP HANA 连接参数（留空即进入内置预览镜像模式，填入后直连 SAP HANA）
  HANA_HOST: z.string().trim().default(''),
  HANA_PORT: z.string().trim().default(''),
  HANA_DATABASE: z.string().trim().default(''),
  HANA_ENCRYPT: z.string().default('true'),
  HANA_SSL_VALIDATE_CERT: z.string().default('false'),
  HANA_QUERY_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(15000),

  HANA_RO_USER: z.string().trim().default(''),
  HANA_RO_PASSWORD: z.string().default(''),
  HANA_RW_USER: z.string().trim().default(''),
  HANA_RW_PASSWORD: z.string().default(''),

  AUTH_MODE: z.enum(['preview', 'sso']).default('preview'),
  JWT_SECRET: z.string().default(''),
  INTERNAL_REFRESH_TOKEN: z.string().default(''),

  SLICE_DIR: z.string().default('/tmp/sm-ffi-bi-slices'),
  USE_NGINX_X_ACCEL: z.string().default('false'),
  ETL_POLL_INTERVAL_MS: z.coerce.number().int().min(5000).default(120000),
});

const parsed = envSchema.parse(process.env);

// 若未显式提供 JWT_SECRET，生成进程内随机 32 字节密钥（不写盘、不硬编码）
const runtimeJwtSecret =
  parsed.JWT_SECRET.length >= 16 ? parsed.JWT_SECRET : crypto.randomBytes(32).toString('hex');

export const env = {
  ...parsed,
  JWT_SECRET: runtimeJwtSecret,
  HANA_ENCRYPT_BOOL: parsed.HANA_ENCRYPT.toLowerCase() !== 'false',
  HANA_SSL_VALIDATE_CERT_BOOL: parsed.HANA_SSL_VALIDATE_CERT.toLowerCase() === 'true',
  USE_NGINX_X_ACCEL_BOOL: parsed.USE_NGINX_X_ACCEL.toLowerCase() === 'true',
  CORS_ORIGIN_LIST: parsed.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  IS_HANA_CONFIGURED: Boolean(
    parsed.HANA_HOST && parsed.HANA_PORT && parsed.HANA_RO_USER && parsed.HANA_RO_PASSWORD,
  ),
  IS_HANA_WRITE_CONFIGURED: Boolean(
    parsed.HANA_HOST && parsed.HANA_PORT && parsed.HANA_RW_USER && parsed.HANA_RW_PASSWORD,
  ),
};

export type AppEnv = typeof env;
