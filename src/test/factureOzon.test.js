import { describe, it, expect } from 'vitest';
import { lireLignesOzon, lireTotauxOzon, rapprocher, statutOzon } from '../lib/factureOzon';

// Page factice à la manière de pdf.js : y grand = haut de page.
const X = { n: 10, code: 40, ram: 110, liv: 190, st: 270, ville: 310, crbt: 440, frais: 480, total: 520 };
const entete = [
  ['N°', X.n], ["Code denvoi", X.code], ['Date de ramassage', X.ram], ['Date de livraison', X.liv],
  ['Status', X.st], ['Ville', X.ville], ['Crbt', X.crbt], ['Frais', X.frais], ['Total', X.total],
].map(([str, x]) => ({ str, x, y: 800 }));
function ligne(y, n, code, tel, st, ville, crbt, frais, total) {
  return [
    { str: String(n), x: X.n, y }, { str: code, x: X.code, y }, { str: tel, x: X.code, y: y - 9 },
    { str: '2026-12-28', x: X.ram, y }, { str: '2026-12-30', x: X.liv, y },
    { str: st, x: X.st, y }, { str: ville, x: X.ville, y },
    { str: `${crbt} DH`, x: X.crbt, y }, { str: `${frais} DH`, x: X.frais, y }, { str: `${total} DH`, x: X.total, y },
  ];
}
const page = [
  ...entete,
  ...ligne(780, 1, 'VI01882', '0644450146', 'Livré', 'Marrakech', 450, 35, 415),
  ...ligne(755, 2, 'VI01907', '0621007477', 'Livré', 'Casablanca – Moulay Rachid', 250, 20, 230),
  ...ligne(730, 3, 'VI01958', '0679654637', 'Refusé', 'Mohammedia', 0, 35, -35),
  { str: 'Total', x: X.n, y: 700 }, { str: '90 DH', x: X.frais, y: 700 }, { str: '610 DH', x: X.total, y: 700 },
];
const recap = [
  { str: 'Total Colis', x: 10, y: 500 }, { str: '4590 DH', x: 300, y: 500 },
  { str: 'Total Frais Colis', x: 10, y: 480 }, { str: '690 DH', x: 300, y: 480 },
  { str: 'Total Net', x: 10, y: 460 }, { str: '4590.00 DH', x: 300, y: 460 },
];

describe('lecture facture Ozon', () => {
  it('lit chaque ligne du tableau', () => {
    const l = lireLignesOzon([page]);
    expect(l).toHaveLength(3);
    expect(l[0]).toMatchObject({ code: 'VI01882', telephone: '0644450146', statut: 'livre', ville: 'Marrakech', crbt: 450, frais: 35, total: 415, dateLivraison: '2026-12-30' });
    expect(l[1].ville).toBe('Casablanca – Moulay Rachid');
    expect(l[2]).toMatchObject({ statut: 'refuse', crbt: 0, total: -35 });
  });
  it('lit les totaux du récapitulatif', () => {
    expect(lireTotauxOzon([page, recap])).toEqual({ totalColis: 4590, totalFrais: 690, totalNet: 4590 });
  });
  it('statuts', () => {
    expect(statutOzon('Livré')).toBe('livre');
    expect(statutOzon('Retourné')).toBe('refuse');
    expect(statutOzon('Annulé')).toBe('annule');
  });
});

describe('rapprochement', () => {
  const lignes = lireLignesOzon([page]);
  it('par code VI puis par téléphone', () => {
    const cmd = [
      { id: 'a', trackingNumber: 'VI01882', price: 450, recipient: { phone: '0600000000' } },
      { id: 'b', trackingNumber: 'VI09999', price: 250, recipient: { phone: '+212 621-007477', delivery: 'Ozon Express' } },
    ];
    const r = rapprocher(lignes, cmd);
    expect(r[0]).toMatchObject({ par: 'code', ecartPrix: 0 });
    expect(r[0].commande.id).toBe('a');
    expect(r[1].par).toBe('telephone');
    expect(r[1].commande.id).toBe('b');
    expect(r[2].commande).toBeNull();
  });
  it('signale un écart de prix', () => {
    const r = rapprocher(lignes, [{ id: 'a', trackingNumber: 'VI01882', price: 449 }]);
    expect(r[0].ecartPrix).toBe(1);
  });
  it('plusieurs commandes au même numéro : prend celle au même prix, signalée douteuse', () => {
    const cmd = [
      { id: 'x', price: 450, recipient: { phone: '0621007477' } },
      { id: 'y', price: 250, recipient: { phone: '0621007477' } },
    ];
    const r = rapprocher(lignes, cmd);
    expect(r[1].commande.id).toBe('y');
    expect(r[1].douteux).toBe(false);
  });
});
