import test from 'node:test';
import assert from 'node:assert/strict';
import { createReadOnlyGateway } from '../cloudflare-gateway.js';

test('anonymous TV reads retain query, headers, env and lifecycle context', async () => {
  const env = { TOKEN: 'test-private' }, ctx = { waitUntil() {} }, calls = [];
  const gateway = createReadOnlyGateway({ fetch(request, actualEnv, actualCtx) {
    calls.push(new URL(request.url)); assert.equal(actualEnv, env); assert.equal(actualCtx, ctx);
    assert.equal(request.headers.get('Origin'), 'null'); return Response.json({ success: true });
  } });
  for (const path of ['/api/v2/search/anime?keyword=test', '/api/v2/bangumi/3395', '/api/v2/comment/123?format=json&duration=true']) {
    const response = await gateway.fetch(new Request('https://example.invalid' + path, { headers: { Origin: 'null' } }), env, ctx);
    assert.equal(response.status, 200); assert.ok(calls.at(-1).pathname.startsWith('/test-private/api/v2/'));
    assert.equal(calls.at(-1).search, new URL('https://example.invalid' + path).search);
  }
});

test('anonymous administration, writes, unknown paths and wrong tokens never reach upstream', async () => {
  let calls = 0; const gateway = createReadOnlyGateway({ fetch() { calls++; } });
  for (const [path, method] of [['/', 'GET'], ['/api/config', 'GET'], ['/api/logs', 'GET'], ['/api/env/set', 'POST'], ['/api/v2/comment/1', 'POST'], ['/api/v2/local-danmu/upload', 'POST'], ['/wrong/api/v2/search/anime', 'GET'], ['/api/v2/bangumi/0', 'GET']]) {
    assert.equal((await gateway.fetch(new Request('https://example.invalid' + path, { method }), { TOKEN: 'test-private' }, {})).status, 401);
  }
  assert.equal(calls, 0);
});

test('owner and admin credentials retain upstream authorization', async () => {
  const paths = [], gateway = createReadOnlyGateway({ fetch(request) { paths.push(new URL(request.url).pathname); return new Response(null, { status: 403 }); } });
  const env = { TOKEN: 'test-private', ADMIN_TOKEN: 'test-admin' };
  for (const path of ['/test-private/api/config', '/test-admin/api/env/set']) {
    assert.equal((await gateway.fetch(new Request('https://example.invalid' + path), env, {})).status, 403);
  }
  assert.deepEqual(paths, ['/test-private/api/config', '/test-admin/api/env/set']);
});

test('CORS is read-only and missing credentials fail closed', async () => {
  const gateway = createReadOnlyGateway({ fetch() { assert.fail('must not forward'); } });
  const env = { TOKEN: 'test-private' }, response = await gateway.fetch(new Request('https://example.invalid/api/v2/search/anime', { method: 'OPTIONS' }), env, {});
  assert.equal(response.status, 204); assert.equal(response.headers.get('Access-Control-Allow-Methods'), 'GET, OPTIONS');
  assert.equal((await gateway.fetch(new Request('https://example.invalid/api/env/set', { method: 'OPTIONS' }), env, {})).status, 401);
  assert.equal((await gateway.fetch(new Request('https://example.invalid/api/v2/search/anime'), {}, {})).status, 503);
});

test('Wrangler deployment entry preserves the anonymous read-only gateway', async () => {
  const { readFile } = await import('node:fs/promises');
  const root = new URL('../../', import.meta.url);
  const config = await readFile(new URL('wrangler.toml', root), 'utf8');
  const main = /^main\s*=\s*"([^"]+)"/m.exec(config)?.[1];
  assert.ok(main, 'Wrangler must select a deployment entry');
  const { default: deployed } = await import(new URL(main, root).href);
  const response = await deployed.fetch(new Request('https://example.invalid/'), { TOKEN: 'test-private' }, {});
  assert.equal(response.status, 401, 'anonymous root must be blocked by the deployed gateway');
});
