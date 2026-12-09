import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { once } from 'node:events';
import { test } from 'node:test';
import { createServerlessHandler, type ServerlessApplication } from '../routes/vercel-handler.ts';

const secret = 'orbit-test-cron-secret';

async function serve(handler: ReturnType<typeof createServerlessHandler>) {
  const server = createServer((request, response) => { void handler(request, response); });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return { server, url: `http://127.0.0.1:${address.port}` };
}

async function close(server: Server) {
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}

test('cron rejects unauthenticated and non-GET requests before initializing the database', async () => {
  let initializations = 0;
  const { server, url } = await serve(createServerlessHandler(async () => {
    initializations++;
    throw new Error('Must not initialize.');
  }, { CRON_SECRET: secret, VERCEL_ENV: 'production' }));
  try {
    for (const authorization of ['', 'Bearer wrong', `Bearer ${secret.slice(0, -1)}x`]) {
      const response = await fetch(`${url}/api/cron/notifications`, { headers: { authorization } });
      assert.equal(response.status, 401);
      assert.equal(response.headers.get('cache-control'), 'no-store');
    }
    const response = await fetch(`${url}/api/cron/notifications`, { method: 'POST' });
    assert.equal(response.status, 405);
    assert.equal(response.headers.get('allow'), 'GET');
    assert.equal(initializations, 0);
  } finally {
    await close(server);
  }
});

test('cron fails closed without a sufficiently long secret and in preview', async () => {
  for (const environment of [
    { VERCEL_ENV: 'production' },
    { CRON_SECRET: 'short', VERCEL_ENV: 'production' },
    { CRON_SECRET: secret, VERCEL_ENV: 'preview' },
  ]) {
    const { server, url } = await serve(createServerlessHandler(async () => {
      throw new Error('Must not initialize.');
    }, environment));
    try {
      const response = await fetch(`${url}/api/cron/notifications`, {
        headers: { authorization: `Bearer ${secret}` },
      });
      assert.equal(response.status, environment.VERCEL_ENV === 'preview' ? 403 : 401);
    } finally {
      await close(server);
    }
  }
});

test('requests share initialization, preserve route URLs and await notification completion', async () => {
  let initializations = 0;
  let jobs = 0;
  const application: ServerlessApplication = {
    handle(request, response) {
      response.end(JSON.stringify({ path: request.url }));
    },
    async runNotifications() {
      jobs++;
      await new Promise(resolve => setTimeout(resolve, 10));
      return jobs === 1;
    },
  };
  const { server, url } = await serve(createServerlessHandler(async () => {
    initializations++;
    await new Promise(resolve => setTimeout(resolve, 10));
    return application;
  }, { CRON_SECRET: secret, VERCEL_ENV: 'production' }));
  try {
    const responses = await Promise.all(['/health', '/api/workspace?tab=teams'].map(async path => {
      const response = await fetch(`${url}${path}`);
      return response.json();
    }));
    assert.deepEqual(responses, [{ path: '/health' }, { path: '/api/workspace?tab=teams' }]);
    assert.equal(initializations, 1);
    for (const status of ['completed', 'already-running']) {
      const response = await fetch(`${url}/api/cron/notifications`, {
        headers: { authorization: `Bearer ${secret}` },
      });
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { status });
    }
  } finally {
    await close(server);
  }
});

test('initialization errors return 503 and a subsequent invocation retries', async () => {
  let attempts = 0;
  const { server, url } = await serve(createServerlessHandler(async () => {
    if (++attempts === 1) throw new Error('Expected test initialization failure.');
    return {
      handle(_request, response) { response.end('ready'); },
      async runNotifications() { return true; },
    };
  }));
  try {
    const first = await fetch(`${url}/health`);
    assert.equal(first.status, 503);
    assert.deepEqual(await first.json(), { error: 'Orbit is temporarily unavailable.' });
    const second = await fetch(`${url}/health`);
    assert.equal(second.status, 200);
    assert.equal(await second.text(), 'ready');
    assert.equal(attempts, 2);
  } finally {
    await close(server);
  }
});
