import type { AddressInfo } from 'net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const fakeDb = {
  from: () => ({ select: () => ({ order: async () => ({ data: [], error: null }) }) }),
};
vi.mock('../server/supabase', () => ({
  authenticate: vi.fn(async (req: any) => {
    if (req.headers.authorization !== 'Bearer good') {
      const { HttpError } = await import('../server/errors');
      throw new HttpError(401, 'Authentication required');
    }
    return { user: { id: 'user-1' }, token: 'good', db: fakeDb };
  }),
}));

import { createApp } from '../server/app';

let server: ReturnType<ReturnType<typeof createApp>['listen']>;
let base = '';

beforeAll(async () => {
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise((r) => server.close(r)));

const call = (path: string, init: RequestInit = {}, token = 'good') =>
  fetch(base + path, { ...init, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init.headers as any) } });

describe('API', () => {
  it('health is public and never leaks secrets', async () => {
    process.env.GEMINI_API_KEY = 'super-secret';
    const res = await call('/api/health', {}, '');
    const text = await res.text();
    expect(res.status).toBe(200);
    expect(JSON.parse(text).geminiConfigured).toBe(true);
    expect(text).not.toContain('super-secret');
  });

  it.each([
    ['GET', '/api/workspaces'],
    ['GET', '/api/documents'],
    ['POST', '/api/chat'],
    ['POST', '/api/documents/upload-url'],
    ['GET', '/api/dashboard'],
    ['POST', '/api/diagnostics'],
    ['POST', '/api/summarize'],
    ['GET','/api/controls/id'],
    ['POST','/api/controls/id/members'],
    ['POST','/api/controls/id/runs'],
    ['GET','/api/controls/id/evaluate'],
    ['POST','/api/documents/id/lifecycle'],
    ['POST','/api/messages/id/submit'],
    ['GET','/api/runs/id'],
    ['POST','/api/runs/id/reviews'],
    ['GET','/api/runs/id/export'],
  ])('%s %s requires authentication', async (method, path) => {
    const res = await call(path, { method, body: method === 'POST' ? '{}' : undefined }, '');
    expect(res.status).toBe(401);
  });

  it('rejects a bad token', async () => {
    expect((await call('/api/workspaces', {}, 'forged')).status).toBe(401);
  });

  it('validates input before touching the database', async () => {
    const noName = await call('/api/workspaces', { method: 'POST', body: JSON.stringify({ name: '   ' }) });
    expect(noName.status).toBe(400);

    const badType = await call('/api/documents/upload-url', {
      method: 'POST',
      body: JSON.stringify({ workspaceId: '11111111-1111-4111-8111-111111111111', filename: 'virus.exe', size: 10 }),
    });
    expect(badType.status).toBe(400);
    expect((await badType.json()).error).toMatch(/Unsupported format/);

    const tooBig = await call('/api/documents/upload-url', {
      method: 'POST',
      body: JSON.stringify({ workspaceId: '11111111-1111-4111-8111-111111111111', filename: 'a.pdf', size: 999 * 1024 * 1024 }),
    });
    expect(tooBig.status).toBe(400);
    expect((await tooBig.json()).error).toMatch(/too large/);

    const badId = await call('/api/documents/not-a-uuid/process', { method: 'POST', body: '{}' });
    expect(badId.status).toBe(400);

    const noQuery = await call('/api/chat', { method: 'POST', body: JSON.stringify({ workspaceId: '11111111-1111-4111-8111-111111111111' }) });
    expect(noQuery.status).toBe(400);
  });

  it('returns JSON 404 for unknown API routes', async () => {
    const res = await call('/api/nope');
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBeTruthy();
  });
});
