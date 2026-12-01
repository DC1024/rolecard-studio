import { readFileSync } from 'node:fs';
import { Hono } from 'hono';
import type { AppEnv } from '../middleware/auth.js';

const { version } = JSON.parse(
  readFileSync(new URL('../../../../package.json', import.meta.url), 'utf8'),
) as { version: string };

export const healthRoutes = new Hono<AppEnv>();

healthRoutes.get('/health', (c) => {
  const ctx = c.get('ctx');
  const policy = c.get('policy');
  const actor = c.get('actor');

  return c.json({
    status: 'ok',
    version,
    deploymentMode: ctx.deploymentMode,
    siteAccessMode: policy.siteAccessMode,
    apiAccessMode: policy.apiAccessMode,
    authenticated: actor !== null,
  });
});
