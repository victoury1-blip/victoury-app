import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getUser } from '../../api/_auth.js';

const req = { headers: { authorization: 'Bearer ' + 'x'.repeat(40) } };
function mockFetch(livreurRows) {
  globalThis.fetch = vi.fn(async (url) => {
    if (String(url).includes('/auth/v1/user')) return { ok: true, json: async () => ({ id: 'u1', email: 'Younes@Gmail.com' }) };
    if (String(url).includes('comptes_livreurs')) return livreurRows === null ? { ok: false } : { ok: true, json: async () => livreurRows };
    throw new Error('url inattendue ' + url);
  });
}

describe('endpoints serveur : comptes livreurs refusés', () => {
  beforeEach(() => { process.env.VITE_SUPABASE_URL = 'https://x.supabase.co'; process.env.VITE_SUPABASE_ANON_KEY = 'anon'; });
  it('refuse un livreur actif', async () => { mockFetch([{ actif: true }]); expect(await getUser(req)).toBeNull(); });
  it('accepte un compte normal', async () => { mockFetch([]); expect((await getUser(req))?.id).toBe('u1'); });
  it('accepte un livreur désactivé', async () => { mockFetch([{ actif: false }]); expect((await getUser(req))?.id).toBe('u1'); });
  it('table absente : compte normal', async () => { mockFetch(null); expect((await getUser(req))?.id).toBe('u1'); });
  it('cherche l’email en minuscules', async () => {
    mockFetch([]); await getUser(req);
    expect(globalThis.fetch.mock.calls.some(([u]) => String(u).includes('email=eq.younes%40gmail.com'))).toBe(true);
  });
});
