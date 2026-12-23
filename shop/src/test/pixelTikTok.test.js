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
