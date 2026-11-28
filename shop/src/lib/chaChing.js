/* « Cha-ching » de caisse enregistreuse, généré par calcul (aucun fichier
   audio tiers, aucune licence) : un bref « tchk » de mécanisme (bruit filtré)
   puis deux tintements métalliques de cloche (partiels inharmoniques qui
   s'éteignent), comme le son de vente des boutiques en ligne.
   Fonction pure : sert à la fois dans le navigateur (AudioBuffer) et pour
   produire public/cha-ching.wav (son de notification à choisir dans Android). */

export function genererChaChing(sampleRate = 44100) {
  const duree = 1.25;
  const n = Math.floor(sampleRate * duree);
  const s = new Float32Array(n);
  // Bruit pseudo-aléatoire déterministe (même son à chaque fois).
  let graine = 12345;
  const bruit = () => { graine = (graine * 1103515245 + 12345) & 0x7fffffff; return graine / 0x3fffffff - 1; };

  // 1) « Tchk » : bruit passe-haut très court.
  let prec = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    if (t > 0.07) break;
    const b = bruit();
    const hp = b - prec; prec = b; // passe-haut grossier
    s[i] += hp * 0.35 * Math.exp(-t * 60);
  }

  // 2) Deux « ching » : cloche = partiels inharmoniques à décroissance rapide.
  const cloche = (debut, f, force) => {
    const partiels = [[1, 1], [2.76, 0.5], [5.4, 0.25], [8.93, 0.12]];
    for (let i = Math.floor(debut * sampleRate); i < n; i++) {
      const t = i / sampleRate - debut;
      const env = Math.min(1, t / 0.004) * Math.exp(-t * 4.2);
      let v = 0;
      for (const [r, a] of partiels) v += a * Math.sin(2 * Math.PI * f * r * t) * Math.exp(-t * r * 1.4);
      s[i] += v * env * force;
    }
  };
  cloche(0.07, 1568, 0.32); // sol
  cloche(0.19, 2093, 0.38); // do, plus aigu : « ching ! »

  // Normalisation douce.
  let max = 0;
  for (let i = 0; i < n; i++) max = Math.max(max, Math.abs(s[i]));
  if (max > 0) for (let i = 0; i < n; i++) s[i] = (s[i] / max) * 0.9;
  return s;
}

/** Fichier WAV (PCM 16 bits mono) — Uint8Array. */
export function chaChingWav(sampleRate = 44100) {
  const pcm = genererChaChing(sampleRate);
  const buf = new ArrayBuffer(44 + pcm.length * 2);
  const v = new DataView(buf);
  const ecrire = (o, txt) => { for (let i = 0; i < txt.length; i++) v.setUint8(o + i, txt.charCodeAt(i)); };
  ecrire(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); ecrire(8, 'WAVE');
  ecrire(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  ecrire(36, 'data'); v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
  return new Uint8Array(buf);
}
