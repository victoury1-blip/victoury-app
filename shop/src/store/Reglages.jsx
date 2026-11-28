import React, { useEffect, useState } from 'react';
import { AVIS_DEFAUT } from '../lib/avisCommande';
import { supabase } from '../lib/supabase';
import { enregistrerReglages } from '../lib/admin';
import { REGLAGES_DEFAUT } from '../lib/catalog';
import { jouerSonCommande } from '../lib/sonCommande';
import { activerPushCommande, pushDisponible, abonnementDejaActif } from '../lib/pushNotif';

const champ = 'w-full border border-gray-200 px-3 py-2.5 text-sm bg-white';
const label = 'block text-xs font-medium text-gray-500 mb-1.5';

export default function Reglages() {
  const [r, setR] = useState(REGLAGES_DEFAUT);
  const [enregistrement, setEnregistrement] = useState(false);
  const [ok, setOk] = useState(false);
  // Chrome refuse d'afficher la demande d'autorisation "Notifications" si
  // elle part d'un chargement de page — seul un clic explicite fonctionne à
  // coup sûr. D'où ce bouton, plutôt que de compter uniquement sur le
  // premier contact avec l'admin (qui peut lui-même être passé inaperçu).
  const [permissionNotif, setPermissionNotif] = useState(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );
  const [activationPush, setActivationPush] = useState(null); // { ok, raison } | null
  const [test, setTest] = useState(null); // null | 'envoi' | { ok, message }

  /* Envoie une vraie notification push à CE téléphone, en passant par le
     serveur comme une vraie commande : si elle n'arrive pas, le message dit
     pourquoi (clé manquante sur Vercel, abonnement absent, refus du service
     push…) au lieu de laisser deviner. */
  async function envoyerTest() {
    setTest('envoi');
    try {
      const act = await activerPushCommande(); // (ré)enregistre l'abonnement de cet appareil
      if (!act.ok) { setTest({ ok: false, message: `Abonnement impossible sur ce téléphone : ${act.raison}` }); return; }
      const reg = await navigator.serviceWorker.getRegistration('/store/');
      const sub = await reg?.pushManager.getSubscription();
      const { data: { session } } = await supabase.auth.getSession();
      const rep = await fetch('/api/push-notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
        body: JSON.stringify({ test: true, endpoint: sub?.endpoint }),
      });
      const j = await rep.json().catch(() => ({}));
      if (j.manque?.length) setTest({ ok: false, message: `Configuration manquante sur Vercel (projet du site) : ${j.manque.join(', ')}` });
      else if (j.ok) setTest({ ok: true, message: 'Notification envoyée — elle doit apparaître dans quelques secondes. Si rien n\'arrive : réglages Android de Chrome / batterie.' });
      else if (j.erreurs?.length) setTest({ ok: false, message: `Refusée par le service push : ${j.erreurs[0]}` });
      else if (j.abonnes === 0) setTest({ ok: false, message: 'Aucun abonnement trouvé pour ce téléphone en base.' });
      else setTest({ ok: false, message: j.error || `Échec (HTTP ${rep.status})` });
    } catch (e) {
      setTest({ ok: false, message: e.message });
    }
  }

  // Comme un simple Notification.requestPermission(), MAIS enregistre en plus
  // un abonnement Push : c'est lui qui permet à la notification d'arriver
  // téléphone verrouillé ou onglet fermé, pas seulement pendant qu'on est
  // dans l'administration.
  async function activer() {
    if (pushDisponible()) {
      const r = await activerPushCommande();
      setActivationPush(r);
      setPermissionNotif(typeof Notification !== 'undefined' ? Notification.permission : 'unsupported');
    } else {
      const p = await Notification.requestPermission();
      setPermissionNotif(p);
    }
  }

  useEffect(() => {
    supabase.from('shop_settings').select('value').eq('key', 'boutique').maybeSingle()
      .then(({ data }) => { if (data?.value) setR({ ...REGLAGES_DEFAUT, ...data.value }); });
  }, []);

  // Vérifie l'abonnement déjà en place SANS rien redemander — sinon revenir
  // sur cette page semblait "désactivé" à chaque fois (l'état local repart à
  // zéro au remontage), alors que l'appareil restait bel et bien abonné.
  useEffect(() => {
    abonnementDejaActif().then(actif => { if (actif) setActivationPush({ ok: true }); });
  }, []);

  const u = (k, v) => setR(x => ({ ...x, [k]: v }));
  const avis = { ...AVIS_DEFAUT, ...(r.avisCommande || {}) };
  const ua = (k, v) => setR(x => ({ ...x, avisCommande: { ...AVIS_DEFAUT, ...(x.avisCommande || {}), [k]: v } }));

  async function enregistrer() {
    setEnregistrement(true);
    // `paliers` n'est plus réglé ici : il se déduit désormais des remises
    // actives de /store/remises, et ne doit pas être réécrit depuis cette page.
    const { paliers, ...sansPaliers } = r;
    const propre = {
      ...sansPaliers,
      livraison: parseFloat(r.livraison) || 0,
      seuilGratuit: r.seuilGratuit ? parseFloat(r.seuilGratuit) : null,
    };
    await enregistrerReglages(propre);
    setEnregistrement(false);
    setOk(true);
    setTimeout(() => setOk(false), 2000);
  }

  return (
    <div className="max-w-2xl">
      <h1 className="text-lg font-medium">Réglages</h1>

      {/* Le logo, le favicon et le bandeau d'annonce ont leur propre page
          (/store/theme), les remises par quantité aussi (/store/remises) —
          avec, pour les deux, un aperçu en temps réel. */}
      <div className="mt-5 space-y-6">
        {/* Absence : message à la caisse et après la commande, entre deux dates. */}
        <section className="bg-white border border-gray-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xs tracking-widest uppercase text-gray-500">Message d'absence (caisse)</h2>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={!!avis.actif} onChange={e => ua('actif', e.target.checked)} /> Activé
            </label>
          </div>
          <p className="mt-1 text-[11px] text-gray-400">Affiché au-dessus du bouton de commande et sur la page de remerciement, seulement entre ces dates (incluses).</p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <label className={label}>Du</label>
              <input type="date" value={avis.debut || ''} onChange={e => ua('debut', e.target.value)} className={champ} />
            </div>
            <div>
              <label className={label}>Au</label>
              <input type="date" value={avis.fin || ''} onChange={e => ua('fin', e.target.value)} className={champ} />
            </div>
            <div className="col-span-2">
              <label className={label}>Texte arabe</label>
              <textarea dir="rtl" rows={2} value={avis.texteAr || ''} onChange={e => ua('texteAr', e.target.value)} className={champ} />
            </div>
            <div className="col-span-2">
              <label className={label}>Texte français</label>
              <textarea rows={2} value={avis.texteFr || ''} onChange={e => ua('texteFr', e.target.value)} className={champ} />
            </div>
          </div>
        </section>

        <section className="bg-white border border-gray-200 rounded-xl p-5">
          <h2 className="text-xs tracking-widest uppercase text-gray-500 mb-3">Livraison & contact</h2>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label}>Frais de livraison (DH)</label>
              <input value={r.livraison} onChange={e => u('livraison', e.target.value)} type="number" min="0" className={champ} />
              <p className="mt-1 text-[11px] text-gray-400">0 = toujours gratuite</p>
            </div>
            <div>
              {/* Le seuil se compare au montant après remises, pas au sous-total
                  affiché : un code promo peut donc faire réapparaître des frais. */}
              <label className={label}>Livraison gratuite dès (DH)</label>
              <input value={r.seuilGratuit ?? ''} onChange={e => u('seuilGratuit', e.target.value)} type="number" min="0"
                placeholder="Laisser vide = jamais offerte" className={champ} />
            </div>
            <div>
              <label className={label}>Téléphone</label>
              <input value={r.telephone} onChange={e => u('telephone', e.target.value)} className={champ} />
            </div>
          </div>
        </section>

        <section className="bg-white border border-gray-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-xs tracking-widest uppercase text-gray-500">Localisation GPS</h2>
              <p className="mt-1 text-[11px] text-gray-400 leading-relaxed max-w-md">
                À l'arrivée sur la page de commande, demande au client sa position GPS (avec sa permission,
                jamais bloquant) pour une ville plus précise que la simple IP dans la liste des commandes.
                Désactivez si la demande d'autorisation du navigateur gêne des clients — la localisation
                par IP (approximative) reste alors utilisée pour tout le monde.
              </p>
            </div>
            <button type="button" onClick={() => u('geoGPSActif', !r.geoGPSActif)}
              className={`w-11 h-6 rounded-full transition-colors relative shrink-0 ${r.geoGPSActif ? 'bg-blue-600' : 'bg-gray-200'}`}>
              <span className={`absolute top-0.5 w-5 h-5 bg-white rounded-full transition-transform ${r.geoGPSActif ? 'translate-x-5' : 'translate-x-0.5'}`} />
            </button>
          </div>
        </section>

        <section className="bg-white border border-gray-200 rounded-xl p-5">
          <h2 className="text-xs tracking-widest uppercase text-gray-500 mb-3">Sauvegarde Google Sheets</h2>
          <p className="text-xs text-gray-400 mb-3">
            Chaque commande est aussi envoyée vers une feuille Google Sheets dès qu'elle est enregistrée —
            un filet de secours consultable même si l'application ou Supabase a un souci.
          </p>
          <label className={label}>URL du Web App (Google Apps Script)</label>
          <input value={r.sheetWebhookUrl} onChange={e => u('sheetWebhookUrl', e.target.value)}
            placeholder="https://script.google.com/macros/s/…/exec" className={champ} />
          <p className="mt-2 text-[11px] text-gray-400 leading-relaxed">
            Dans votre feuille Google Sheets : Extensions → Apps Script, collez le script fourni par
            l'équipe, Déployer → Nouveau déploiement → Application Web (accès : Tout le monde), puis
            collez l'URL obtenue ici. Laissez vide pour désactiver.
          </p>
        </section>

        <section className="bg-white border border-gray-200 rounded-xl p-5">
          <h2 className="text-xs tracking-widest uppercase text-gray-500 mb-3">Notifications de commande</h2>
          <p className="text-xs text-gray-400 mb-3">
            Un son et une notification à chaque nouvelle commande du site pendant qu'on est dans
            l'administration — et, si le navigateur le permet, une vraie notification qui arrive même
            l'onglet fermé ou le téléphone verrouillé.
          </p>
          <div className="flex items-center gap-3 mb-1">
            {permissionNotif === 'granted' && <span className="text-xs text-green-600 font-medium">✓ Notifications autorisées</span>}
            {permissionNotif === 'denied' && (
              <span className="text-xs text-red-500">
                Bloquées par le navigateur — à réautoriser dans les réglages du site (icône 🔒 à côté de l'adresse).
              </span>
            )}
            {permissionNotif === 'default' && (
              <button type="button" onClick={activer}
                className="text-xs text-white bg-ink px-3 py-2">Activer les notifications</button>
            )}
            {permissionNotif === 'unsupported' && <span className="text-xs text-gray-400">Non supporté par ce navigateur</span>}
          </div>
          {/* Cet appareil peut être autorisé (permissionNotif granted) sans que
              l'abonnement push ait pu s'enregistrer (clé VAPID absente, ou pas
              encore configurée) — le distinguer évite de croire à tort que le
              push "écran verrouillé" est actif. */}
          {permissionNotif === 'granted' && pushDisponible() && (
            <p className="text-[11px] text-gray-400 mb-4">
              {activationPush === null
                ? <button type="button" onClick={activer} className="underline">Activer aussi hors de l'administration (écran verrouillé)</button>
                : activationPush.ok
                  ? '✓ Reçoit aussi les notifications écran verrouillé / onglet fermé, sur cet appareil.'
                  : `Notification "en direct" seulement (push indisponible : ${activationPush.raison}).`}
            </p>
          )}
          {permissionNotif === 'granted' && pushDisponible() && (
            <div className="mb-4">
              <button type="button" onClick={envoyerTest} disabled={test === 'envoi'}
                className="text-xs border border-gray-300 px-3 py-2 hover:border-ink disabled:opacity-50">
                {test === 'envoi' ? 'Envoi…' : '🔔 Envoyer une notification de test'}
              </button>
              {test && test !== 'envoi' && (
                <p className={`text-[11px] mt-2 ${test.ok ? 'text-green-600' : 'text-red-600'}`}>{test.message}</p>
              )}
            </div>
          )}
          {permissionNotif === 'granted' && !pushDisponible() && (
            <p className="text-[11px] text-gray-400 mb-4">
              Notification "en direct" seulement — le push écran verrouillé n'est pas encore configuré sur ce site.
            </p>
          )}
          <p className="text-xs text-gray-500 mb-3">
            Par défaut, un « cha-ching » de caisse — déposez votre propre fichier pour le remplacer. Pour le même son dans la barre de notifications du téléphone : <a href="/cha-ching.wav" download className="underline">télécharger cha-ching.wav</a>, puis le choisir comme son des notifications « Victoury Shop » dans les réglages Android.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 px-3 py-2 border border-gray-200 text-xs tracking-wide uppercase cursor-pointer">
              Choisir un fichier
              <input type="file" accept="audio/*" hidden onChange={e => {
                const f = e.target.files?.[0];
                if (!f) return;
                const lecteur = new FileReader();
                lecteur.onload = ev => u('sonCommandeUrl', ev.target.result);
                lecteur.readAsDataURL(f);
              }} />
            </label>
            {r.sonCommandeUrl && (
              <>
                <button type="button" onClick={() => jouerSonCommande(r.sonCommandeUrl)}
                  className="text-xs text-gray-600 border border-gray-200 px-3 py-2 hover:border-gray-400">Tester</button>
                <button type="button" onClick={() => u('sonCommandeUrl', '')}
                  className="text-xs text-red-500 hover:underline">Retirer</button>
              </>
            )}
          </div>
        </section>

      </div>
      {/* Le Meta Pixel a sa propre page : /store/meta-pixel — il y a plus qu'un
          identifiant à régler, et le jeton d'accès n'a rien à faire ici. */}

      <div className="mt-5 flex items-center gap-3">
        <button onClick={enregistrer} disabled={enregistrement} className="bg-ink text-white px-6 py-3 text-xs tracking-widest uppercase disabled:opacity-60">
          {enregistrement ? 'Enregistrement…' : 'Enregistrer'}
        </button>
        {ok && <span className="text-xs text-green-600">Enregistré</span>}
      </div>
    </div>
  );
}
