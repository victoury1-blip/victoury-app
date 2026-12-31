import { describe, it, expect } from 'vitest';
import { voeuxActifs } from '../components/VoeuxNouvelAn';
describe('voeux nouvel an', () => {
  it('1er au 7 janvier', () => { expect(voeuxActifs(new Date(2027, 0, 1, 0, 0))).toBe(true); expect(voeuxActifs(new Date(2027, 0, 7, 23))).toBe(true); });
  it('pas avant ni après', () => { expect(voeuxActifs(new Date(2026, 11, 31, 23, 59))).toBe(false); expect(voeuxActifs(new Date(2027, 0, 8))).toBe(false); });
});
