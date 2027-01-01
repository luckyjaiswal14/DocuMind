import { expect, it, vi } from 'vitest';
import { request } from '../src/services/api';
import { supabase } from '../src/lib/supabase';

vi.mock('../src/lib/supabase', () => ({
  supabase: { auth: { getSession: vi.fn(), refreshSession: vi.fn() } },
}));

it('shares a refresh across concurrent authentication failures and retries only once', async () => {
  const auth = vi.mocked(supabase.auth, true);
  const session = { user: { id: 'one' }, access_token: 'old' };
  auth.getSession.mockResolvedValue({ data: { session }, error: null } as any);
  auth.refreshSession.mockResolvedValue({ data: { session: {...session, access_token:'new'} }, error: null } as any);
  const fetcher = vi.fn(async (_url, init) =>
    init.headers.get('Authorization') === 'Bearer new' ? Response.json({ok:true}) : new Response('',{status:401}));
  vi.stubGlobal('fetch', fetcher);
  try {
    expect(await Promise.all([request('/first'), request('/second')])).toEqual([{ok:true},{ok:true}]);
    expect(auth.refreshSession).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledTimes(4);
  } finally {
    vi.unstubAllGlobals();
  }
});
