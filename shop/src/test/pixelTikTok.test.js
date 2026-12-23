import { describe, it, expect, vi, beforeEach } from 'vitest';
import { trackTikTok, ttclidTikTok, cookieTtpPourTikTok } from '../lib/pixel';

describe('pixel TikTok', () => {
  beforeEach(() => { localStorage.clear(); delete window.ttq; window.history.pushState({}, '', '/'); });

  it('garde le ttclid de la pub 7 jours et le joint aux évènements serveur', () => {
    window.history.pushState({}, '', '/produit/x?ttclid=CLIC123');
    expect(ttclidTikTok()).toBe('CLIC123');
    window.history.pushState({}, '', '/commander');
    expect(ttclidTikTok()).toBe('CLIC123');
    expect(cookieTtpPourTikTok()).toMatchObject({ ttclid: 'CLIC123' });
  });

  it('passe le même event_id que le relais serveur', () => {
    const track = vi.fn();
    window.ttq = { track };
    trackTikTok('ViewContent', { value: 250 }, 'viewcontent-abc');
    expect(track).toHaveBeenCalledWith('ViewContent', { value: 250 }, { event_id: 'viewcontent-abc' });
  });

  it("n'envoie rien avant le pixel mais ne plante pas (mis en attente)", () => {
    expect(() => trackTikTok('AddToCart', { value: 250 }, 'a-1')).not.toThrow();
  });
});

import { chargerTikTokPixel, chargerPixel } from '../lib/pixel';
describe('snippets officiels', () => {
  it('ttq.instance ne plante plus (appelé par events.js)', () => {
    document.head.appendChild(document.createElement('script'));
    chargerTikTokPixel('CVAG6PJC77U2KF3E3AV0');
    expect(() => window.ttq.instance('CVAG6PJC77U2KF3E3AV0')).not.toThrow();
    expect(typeof window.ttq.instance('CVAG6PJC77U2KF3E3AV0').track).toBe('function');
  });
  it('Meta : un seul init', async () => {
    chargerPixel('1080161523515714');
    await new Promise(r => setTimeout(r, 0));
    const inits = window.fbq.queue.filter(a => a[0] === 'init');
    expect(inits.length).toBe(1);
  });
});
