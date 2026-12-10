import { describe, it, expect } from 'vitest';
import { analyserMessageClient, extraireTelephone, trouverVille, trouverTaille, trouverCouleur } from '../lib/messageClient';

const produits = [
  { name: 'Ensemble Sport Noir' }, { name: 'Ensemble Sport Marron' }, { name: 'Ensemble Sport Taupe' },
  { name: 'Ensemble Hijab Sport Noir' }, { name: 'Ensemble Sport kaki' },
];
const villes = ['Casablanca', 'Rabat', 'Marrakech', 'Tanger', 'Ksar El Kebir', 'Sidi Kacem', 'Tamellalt'];

describe('message WhatsApp → commande', () => {
  it('téléphone sous toutes ses formes', () => {
    expect(extraireTelephone('0612345678')).toBe('0612345678');
    expect(extraireTelephone('+212 6 12 34 56 78')).toBe('0612345678');
    expect(extraireTelephone('00212712345678')).toBe('0712345678');
    expect(extraireTelephone('٠٦١٢٣٤٥٦٧٨')).toBe('0612345678');
    expect(extraireTelephone('06.12.34.56.78')).toBe('0612345678');
    expect(extraireTelephone('prix 249 dh')).toBe(null);
  });

  it('message en darija (arabe), une seule ligne', () => {
    const r = analyserMessageClient('السلام، سميتي فاطمة الزهراء، 0612345678، الدار البيضاء حي السلام زنقة 5، بغيت الطقم الكحل XL', { villes, produits });
    expect(r.telephone).toBe('0612345678');
    expect(r.ville).toBe('Casablanca');
    expect(r.nom).toBe('فاطمة الزهراء');
    expect(r.adresse).toContain('حي السلام');
    expect(r.taille).toBe('XL');
    expect(r.couleur).toBe('Noir');
    expect(r.produit).toBe('Ensemble Sport Noir');
  });

  it('message sur plusieurs lignes (formulaire recopié)', () => {
    const r = analyserMessageClient('Hiba\n0625429330\nTamellalt\nIbissat 2 Tamellalt\nmarron taille L', { villes, produits });
    expect(r.nom).toBe('Hiba');
    expect(r.telephone).toBe('0625429330');
    expect(r.ville).toBe('Tamellalt');
    expect(r.taille).toBe('L');
    expect(r.produit).toBe('Ensemble Sport Marron');
  });

  it('darija en lettres latines, hijab', () => {
    const r = analyserMessageClient('slm smiti Salma, casa hay mohammadi derb 12, bghit hijab k7al 2XL, 0700112233', { villes, produits });
    expect(r.nom).toBe('Salma');
    expect(r.ville).toBe('Casablanca');
    expect(r.taille).toBe('2XL');
    expect(r.produit).toBe('Ensemble Hijab Sport Noir');
    expect(r.adresse).toContain('hay mohammadi');
  });

  it('villes composées et orthographe des livreurs', () => {
    expect(trouverVille('القصر الكبير حي المسيرة', villes)).toBe('Ksar El Kebir');
    expect(trouverVille('Qu jaouhara 1286 SIDI KACEM', villes)).toBe('Sidi Kacem');
    expect(trouverVille('rien ici', villes)).toBe(null);
  });

  it('ne prend pas n’importe quelle lettre pour une taille', () => {
    expect(trouverTaille('je veux le modèle')).toBe(null);
    expect(trouverTaille('مقاس m')).toBe('M');
    expect(trouverTaille('3xl')).toBe('3XL');
    expect(trouverCouleur('بغيت لون رمادي')).toBe('Gris');
  });
});

describe('nom et adresse plus souvent reconnus', () => {
  const villes2 = ['Tanger', 'Casablanca', 'Marrakech'];
  it('nom pas en tête, repère comme adresse', () => {
    const r = analyserMessageClient('3XL\nRomayssae\nTanger\n0773543011\nمسجد ثريا', { villes: villes2 });
    expect(r.nom).toBe('Romayssae');
    expect(r.ville).toBe('Tanger');
    expect(r.adresse).toBe('مسجد ثريا');
    expect(r.taille).toBe('3XL');
  });
  it('nom et quartier en arabe', () => {
    const r = analyserMessageClient('رميصاء الادريسي\nطنجة\n0773543011\nبني مكادة قرب المسجد', { villes: villes2 });
    expect(r.nom).toBe('رميصاء الادريسي');
    expect(r.ville).toBe('Tanger');
    expect(r.adresse).toContain('بني مكادة');
  });
  it('salutation ignorée, quartier sans mot-clé', () => {
    const r = analyserMessageClient('Salam\nFatima Zahra\nMarrakech\nSidi Youssef Ben Ali\n0612345678', { villes: villes2 });
    expect(r.nom).toBe('Fatima Zahra');
    expect(r.adresse).toBe('Sidi Youssef Ben Ali');
  });
});

describe('mots d’adresse dans un nom', () => {
  it('« hay » dans Souhayla n’est pas une adresse', () => {
    const r = analyserMessageClient('El ajaj souhayla\nAvenue Abdelmoumen Hassan\nRabat\n0601528284', { villes: ['Rabat'] });
    expect(r.nom).toBe('El ajaj souhayla');
    expect(r.adresse).toBe('Avenue Abdelmoumen Hassan');
    expect(r.ville).toBe('Rabat');
    expect(r.telephone).toBe('0601528284');
  });
  it('Charlotte / Bruel restent des noms', () => {
    expect(analyserMessageClient('Charlotte Bruel\nCasablanca\n0612345678', { villes: ['Casablanca'] }).nom).toBe('Charlotte Bruel');
  });
});
