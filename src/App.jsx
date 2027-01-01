import React, { useState, useEffect, useRef, useMemo, Suspense } from 'react';
import { recordHistory } from './lib/orderHistory';
import { Routes, Route, Navigate, useNavigate, useParams, useLocation } from 'react-router-dom';
import Sidebar from './components/Sidebar';
import LoginPage from './components/LoginPage';
import ScrollToTop from './components/ScrollToTop';
import OfflineBanner from './components/OfflineBanner';
import PWAUpdateBanner from './components/PWAUpdateBanner';

const Dashboard = React.lazy(() => import('./components/Dashboard'));
const OrdersPage = React.lazy(() => import('./components/OrdersPage'));
const SettingsPage = React.lazy(() => import('./components/SettingsPage'));
const EtatsPage = React.lazy(() => import('./components/EtatsPage'));
const LivraisonPage = React.lazy(() => import('./components/LivraisonPage'));
const ListeColisPage = React.lazy(() => import('./components/ListeColisPage'));
const GoogleSheetsPage = React.lazy(() => import('./components/GoogleSheetsPage'));
const StockPage = React.lazy(() => import('./components/StockPage'));
const FournisseurPage = React.lazy(() => import('./components/FournisseurPage'));
const ColisRetoursPage = React.lazy(() => import('./components/ColisRetoursPage'));
const ColisDangerPage = React.lazy(() => import('./components/ColisDangerPage'));
const MaMarchandisePage = React.lazy(() => import('./components/MaMarchandisePage'));
const VoiturePage = React.lazy(() => import('./components/VoiturePage'));
const ChicAffiliatePage = React.lazy(() => import('./components/ChicAffiliatePage'));
const FacturesPage = React.lazy(() => import('./components/FacturesPage'));
const LivreurRamassagePage = React.lazy(() => import('./components/LivreurRamassagePage'));
const ProfitPage = React.lazy(() => import('./components/ProfitPage'));
const RamassagePage = React.lazy(() => import('./components/RamassagePage'));
const AutoEntrepreneurPage = React.lazy(() => import('./components/AutoEntrepreneurPage'));
const AnalyticsPage = React.lazy(() => import('./components/AnalyticsPage'));
const RetourPage = React.lazy(() => import('./components/RetourPage'));
const ModeratorsPage = React.lazy(() => import('./components/ModeratorsPage'));
import { supabase } from './lib/supabase';
const _offlineStore = () => import('./lib/offlineStore');
const saveOrdersOffline = async (...a) => (await _offlineStore()).saveOrdersOffline(...a);
const loadOrdersOffline = async (...a) => (await _offlineStore()).loadOrdersOffline(...a);
const queueSync = async (...a) => (await _offlineStore()).queueSync(...a);
const getPendingSync = async (...a) => (await _offlineStore()).getPendingSync(...a);
const deleteSyncItem = async (...a) => (await _offlineStore()).deleteSyncItem(...a);
const deleteOrderOffline = async (...a) => (await _offlineStore()).deleteOrderOffline(...a);
const replaceOrdersOffline = async (...a) => (await _offlineStore()).replaceOrdersOffline(...a);
import { fetchFingerprints, fetchAllOrders, fetchOrdersByIds, staleIds } from './lib/ordersSync';
import { cloudGet, cloudSet } from './lib/cloudSettings';
import { AFFILIATE_LIST, matchAffiliateProduct, st } from './lib/affiliatePlatforms';
import { loadProducts } from './data/products';
import { tabFromParam, tabPath } from './data/orderTabs';
import { logAlert } from './lib/errorLog';
import useAutoSync from './hooks/useAutoSync';
import useMetaCapi from './hooks/useMetaCapi';
import useNotifications from './hooks/useNotifications';
import useOrderNotifications from './hooks/useOrderNotifications';
import ErrorBoundary from './components/ErrorBoundary';
import IOSInstallPrompt from './components/IOSInstallPrompt';
import { PermissionsProvider, usePermissions } from './lib/permissions';
import { commandesDuLivreur } from './lib/espaceLivreur';
import { ToastProvider } from './components/Toast';
import { generateVictId, isVictCode, formatVictId, setNextNumber } from './lib/victId';
import { statutOzonColis } from './lib/ozonStatut';
import { now, fmtDate } from './lib/dateUtils';
import { estErreurReseau } from './lib/erreurReseau';

/** Attribue un code VICTxxxx aux commandes fraîchement importées, pour qu'une
 *  nouvelle commande porte son numéro dès son entrée dans À Confirmer. L'id interne
 *  reste WC-xxxx (déduplication) ; l'affichage utilise `trackingNumber || id`.
 *  SÉCURITÉ : on ne numérote pas tant que la liste complète n'est pas chargée,
 *  sinon le compteur serait calculé sur une liste vide (risque de doublons). */
/** Parse une date applicative « JJ/MM/AAAA HH:mm(:ss) » -> timestamp (0 si invalide). */
function parseAppDate(str) {
  const m = String(str || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ ,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)).getTime();
  // Une valeur qui n'est pas au format "JJ/MM/AAAA" (ex. un created_at ISO
  // venu d'ailleurs) ne veut pas dire "pas de date" : renvoyer 0 la faisait
  // trier comme la plus ancienne, et — pire — désarmait le garde-fou
  // anti-obsolescence de la file de synchro (0 n'est jamais "plus récent").
  const iso = Date.parse(str);
  return Number.isNaN(iso) ? 0 : iso;
}

/* La base remplace un code VI déjà pris par un autre (sql/unique_vi_tracking.sql).
   L'écho de NOTRE propre écriture est ignoré par ailleurs (< 15 s) : sans
   ceci, l'appareil qui a calculé le doublon le garderait affiché — et
   l'imprimerait — jusqu'au prochain rechargement. */
/* Commandes de la file renumérotées à leur envoi (numéro déjà pris) :
   ancien → nouveau numéro, gardé quelques jours pour que les modifications
   encore en file suivent la bonne commande, même après un rechargement. */
const CLE_IDS_RENOMMES = 'victoury_ids_renommes';
const DUREE_IDS_RENOMMES = 7 * 24 * 3600 * 1000;
function lireIdsRenommes() {
  try {
    const brut = JSON.parse(localStorage.getItem(CLE_IDS_RENOMMES) || '{}') || {};
    const m = {};
    for (const [k, v] of Object.entries(brut)) {
      if (v && typeof v === 'object' && Date.now() - (v.t || 0) < DUREE_IDS_RENOMMES) m[k] = v;
    }
    return m;
  } catch { return {}; }
}
function noterIdRenomme(oldId, newId) {
  if (!oldId || !newId || oldId === newId) return;
  const m = lireIdsRenommes();
  m[oldId] = { n: newId, t: Date.now() };
  try { localStorage.setItem(CLE_IDS_RENOMMES, JSON.stringify(m)); } catch { /* quota */ }
}
/** Numéro actuel d'un élément de file mis en file à l'instant `depuis`.
    Seuls les éléments ANTÉRIEURS à la renumérotation la suivent : ils
    concernent forcément notre commande (elle portait ce numéro sur
    l'appareil à ce moment-là). Après, l'ancien numéro désigne la commande
    de l'autre appareil — jamais de redirection vers la nôtre. */
function idActuel(id, depuis) {
  const m = lireIdsRenommes();
  let cur = id;
  for (let i = 0; i < 5 && m[cur] && Number(depuis || 0) < m[cur].t; i++) cur = m[cur].n;
  return cur;
}

function adopterCodeVictServeur(prev, row) {
  const code = row?.tracking_number;
  if (!isVictCode(code)) return prev;
  const local = prev.find(x => x.id === row.id);
  if (!local || local.trackingNumber === code || !isVictCode(local.trackingNumber || local.id)) return prev;
  return prev.map(x => x.id === row.id ? { ...x, trackingNumber: code } : x);
}

function assignVictTracking(freshOrders, allOrders) {
  if (!allOrders || !allOrders.length) return freshOrders;
  freshOrders.forEach((o) => {
    // Présence d'un code, pas sa forme : même règle que partout ailleurs, pour
    // qu'un code du transporteur (WC-…, MIMA…) ne soit jamais recouvert.
    if (String(o.trackingNumber || '').trim() || isVictCode(o.id)) return;
    o.trackingNumber = generateVictId(allOrders);
  });
  return freshOrders;
}

function OrdersRoute({ orders, setOrdersWithSync, isLoading, onDeleteOrder, currentUser, unreserveDeletedIds }) {
  const { tab } = useParams();
  const activeTab = tabFromParam(tab);
  const navigate = useNavigate();
  return (
    <OrdersPage
      activeTab={activeTab}
      setActiveTab={(t) => navigate(tabPath(t))}
      externalOrders={orders}
      setExternalOrders={setOrdersWithSync}
      isLoading={isLoading}
      onDeleteOrder={onDeleteOrder}
      currentUser={currentUser}
      unreserveDeletedIds={unreserveDeletedIds}
    />
  );
}

/* Compte livreur : ses pages à lui seulement, avec SES commandes. */
function EspaceLivreur({ orders, setOrdersWithSync, isLoading, children }) {
  const { livreurLie, livreurCharge } = usePermissions();
  const siennes = useMemo(() => (livreurLie ? commandesDuLivreur(orders, livreurLie) : orders), [orders, livreurLie]);
  // Premier chargement sur cet appareil : attendre de savoir si c'est un livreur.
  if (!livreurLie) return livreurCharge ? children : null;
  return (
    <Routes>
      <Route path="/livreur/ramassage" element={<LivreurRamassagePage orders={siennes} setOrders={setOrdersWithSync} isLoading={isLoading} />} />
      <Route path="/liste-colis" element={<ListeColisPage orders={siennes} setOrders={setOrdersWithSync} isLoading={isLoading} onDeleteOrder={() => {}} />} />
      <Route path="/factures" element={<FacturesPage orders={siennes} livreurLie={livreurLie} />} />
      <Route path="*" element={<Navigate to="/livreur/ramassage" replace />} />
    </Routes>
  );
}

function PermGate({ perm, children }) {
  const { hasPermission } = usePermissions();
  if (!hasPermission(perm)) return <div className="flex items-center justify-center h-full text-gray-400"><p>Accès non autorisé</p></div>;
  return children;
}

function UnderConstruction() {
  return (
    <div className="flex items-center justify-center h-full text-gray-400 text-lg">
      <div className="text-center">
        <div className="text-5xl mb-4">🚧</div>
        <p>Cette page est en cours de développement</p>
      </div>
    </div>
  );
}

function mapRow(o) {
  return {
    id: o.id,
    recipient: o.recipient || {},
    product: o.product || {},
    products: o.products || null,
    price: o.price,
    status: o.status,
    note: o.note,
    dateAdded: o.date_added,
    dateUpdated: o.date_updated,
    validated: o.validated,
    echange: o.echange || false,
    reportDate: o.report_date || null,
    noteLivraison: o.note_livraison || '',
    trackingNumber: o.tracking_number || null,
    ozoneTracking: o.ozone_tracking || null,
    ozoneLastStatus: o.ozone_last_status || null,
    manuallyModified: o.manually_modified || false,
    recu: o.recu || false,
    createdAt: o.created_at || null,
  };
}

export default function App() {
  /* Session lue tout de suite dans la mémoire de l'appareil : quand le
     téléphone a fermé l'application en arrière-plan, l'écran revient
     immédiatement (commandes en cache) au lieu d'attendre la réponse de
     Supabase — qui rafraîchit le jeton en arrière-plan si besoin. */
  const [session, setSession] = useState(() => {
    try {
      const ref = new URL(import.meta.env.VITE_SUPABASE_URL).hostname.split('.')[0];
      const v = JSON.parse(localStorage.getItem(`sb-${ref}-auth-token`) || 'null');
      const s = v?.currentSession || v;
      return s?.access_token && s?.user ? s : undefined;
    } catch { return undefined; }
  });
  const [orders, setOrders] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [dbError, setDbError] = useState(null);
  const [offline, setOffline] = useState(!navigator.onLine);
  const modifiedIdsRef = useRef(new Set());
  // Initialisée dès le premier rendu depuis le localStorage : sinon un import
  // WooCommerce déclenché avant la fin du chargement ressuscite des commandes
  // supprimées.
  const deletedIdsRef = useRef(new Set((() => {
    try { return JSON.parse(localStorage.getItem('deleted_order_ids') || '[]'); } catch { return []; }
  })()));
  const initialLoadDoneRef = useRef(false);
  // Version « état » du drapeau : un ref ne déclenche pas de re-rendu, donc
  // l'effet de sondage ne repartirait jamais une fois le chargement terminé.
  const [initialLoadDone, setInitialLoadDone] = useState(false);
  // id -> timestamp du dernier changement LOCAL. Pendant une courte fenêtre, une
  // re-synchro (focus) ou un événement Realtime ne doit PAS écraser une commande
  // modifiée localement mais pas encore confirmée en base (sinon l'édition « revient »).
  const recentEditsRef = useRef(new Map());
  // Commandes créées pendant une coupure, en file d'attente, pas encore en base.
  const pendingIdsRef = useRef(new Set());
  const saveNewRef = useRef(null);
  const syncNowRef = useRef(null);
  const [enAttente, setEnAttente] = useState(0);
  const notifConfigRef = useRef(null);
  const scrollContainerRef = useRef(null);
  const ordersRef = useRef(orders);
  ordersRef.current = orders;
  const navigate = useNavigate();
  const location = useLocation();

  useAutoSync(session);
  /* Renvoie à Meta l'issue RÉELLE des commandes (livrée, annulée) : depuis le
     site, la publicité n'apprend que la commande passée, alors qu'en paiement à
     la livraison une bonne part n'aboutit jamais. */
  useMetaCapi(orders);
  const { notifyNewOrder } = useOrderNotifications();

  const [notifPerm, setNotifPerm] = useState(typeof Notification !== 'undefined' ? Notification.permission : 'denied');

  // Android Chrome ignore Notification.requestPermission() appelé au chargement :
  // il exige un geste utilisateur. On demande donc l'autorisation au premier
  // tap sur l'écran. Sans autorisation « granted », setAppBadge() échoue en
  // silence et le « 1 » n'apparaît jamais sur l'icône de l'app.
  useEffect(() => {
    if (typeof Notification === 'undefined') return;
    if (Notification.permission !== 'default') { setNotifPerm(Notification.permission); return; }
    const ask = () => {
      try {
        Notification.requestPermission().then(p => setNotifPerm(p)).catch(() => {});
      } catch {}
      window.removeEventListener('pointerdown', ask);
      window.removeEventListener('keydown', ask);
    };
    window.addEventListener('pointerdown', ask, { once: true });
    window.addEventListener('keydown', ask, { once: true });
    return () => {
      window.removeEventListener('pointerdown', ask);
      window.removeEventListener('keydown', ask);
    };
  }, []);

  // Le compteur sur l'icône (Badging API + notification silencieuse de secours
  // pour Android/Samsung) est géré par useNotifications, qui se ré-applique dès
  // que l'autorisation passe à « granted ».
  useNotifications(orders, notifPerm);

  useEffect(() => {
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);

  /* ── Process sync queue when back online ── */
  useEffect(() => {
    let passageActif = null;
    let aRelancer = false; // demande arrivée pendant un passage : un de plus juste après
    let debutPassage = 0;
    let premierPassage = true;
    const erreursSignalees = new Set();
    async function processSyncQueue() {
      // Une requête restée pendue (téléphone « connecté » sans données) ne
      // doit pas bloquer la file pour toute la session : après 60 s, un
      // nouveau passage est autorisé. Chaque passage a son jeton : seul le
      // passage en cours libère la garde (un ancien passage qui finit enfin
      // ne la libère pas pendant qu'un autre tourne). Un chevauchement reste
      // sans danger : une création déjà en base est reconnue comme telle
      // (voir saveOrdersToSupabase), jamais renumérotée en double.
      if (passageActif && Date.now() - debutPassage < 60_000) { aRelancer = true; return; }
      const jeton = {};
      passageActif = jeton;
      debutPassage = Date.now();
      try {
        const pending = await getPendingSync();
        // Commandes créées sans réseau lors d'une session précédente : elles
        // doivent rester visibles dans la liste tant qu'elles ne sont pas en base.
        if (premierPassage) {
          premierPassage = false;
          const creees = pending.filter(i => i.action === 'create' && i.data?.id).map(i => i.data);
          creees.forEach(o => pendingIdsRef.current.add(o.id));
          if (creees.length) setOrders(prev => {
            const ids = new Set(prev.map(o => o.id));
            const manquantes = creees.filter(o => !ids.has(o.id) && !deletedIdsRef.current.has(o.id));
            return manquantes.length ? [...manquantes, ...prev] : prev;
          });
        }
        setEnAttente(pending.length);
        if (!pending.length || !navigator.onLine) return;
        // Purge des éléments trop anciens (> 24 h) : ils ne représentent plus l'état
        // voulu et ne feraient que ressusciter d'anciennes valeurs. JAMAIS une
        // commande créée : elle n'existe nulle part ailleurs, la jeter = la perdre.
        const DAY = 24 * 60 * 60 * 1000;
        const fresh = [];
        for (const item of pending) {
          const t = Number(item.timestamp || 0);
          if (item.action !== 'create' && t && Date.now() - t > DAY) { try { await deleteSyncItem(item.id); } catch {} }
          else fresh.push(item);
        }
        for (const item of fresh) {
          try {
            let error = null;
            if (item.action === 'create') {
              // Même chemin qu'une création en ligne (collision de numéro VIxxxxx
              // comprise) ; une nouvelle coupure lève une erreur → l'élément reste.
              const o = item.data;
              // Au démarrage, tant que la liste des commandes n'est pas chargée,
              // la détection de doublon ci-dessous n'a pas de quoi comparer :
              // on attend le passage suivant.
              if (!initialLoadDoneRef.current) continue;
              const renommer = (oldId, newId) => {
                if (!newId || newId === oldId) return;
                noterIdRenomme(oldId, newId);
                setOrders(cur => (cur.some(x => x.id === newId)
                  ? cur.filter(x => x.id !== oldId)
                  : cur.map(x => (x.id === oldId ? { ...x, id: newId } : x))));
              };
              // Avec une connexion faible, un envoi précédent a pu arriver en base
              // sans que la réponse revienne — éventuellement SOUS UN AUTRE NUMÉRO
              // (renumérotée après une collision). On la reconnaît à sa date de
              // création + téléphone, pas à son numéro : déjà là = c'est fait,
              // surtout pas un doublon.
              // Une ligne trouvée compte comme « elle-même » si c'est son numéro
              // (ou celui qu'on lui a déjà donné), ou un numéro qu'AUCUNE autre
              // commande de l'appareil ne porte (sa copie renumérotée dont la
              // réponse s'est perdue). Une commande sœur saisie à la même seconde
              // pour le même client (champ « quantité ») porte son propre numéro
              // localement : elle n'est jamais prise pour un doublon.
              const tel = o.recipient?.phone;
              let q = supabase.from('orders').select('id').eq('date_added', o.dateAdded);
              q = tel ? q.eq('recipient->>phone', tel) : q.eq('id', o.id);
              const { data: dejas, error: errLecture } = await q.limit(20);
              if (errLecture) throw errLecture;
              const idsLocaux = new Set((ordersRef.current || []).map(x => x.id));
              const deja = (dejas || []).find(d =>
                d.id === o.id || d.id === idActuel(o.id, item.timestamp) || !idsLocaux.has(d.id));
              if (deja) {
                renommer(o.id, deja.id);
                pendingIdsRef.current.delete(o.id);
                await deleteSyncItem(item.id);
                continue;
              }
              let renumerotees;
              try {
                renumerotees = await saveNewRef.current([o], { depuisFile: true });
              } catch (e) {
                // Refus de la base (droits, session expirée…) : ce n'est pas le
                // réseau, le renvoyer en boucle ne changera rien — le dire une fois.
                if (!estErreurReseau(e) && !erreursSignalees.has(o.id)) {
                  erreursSignalees.add(o.id);
                  setDbError(`Commande ${o.id} toujours pas enregistrée — ${e.message}`);
                }
                throw e;
              }
              for (const r of renumerotees || []) renommer(r.oldId, r.newId);
              pendingIdsRef.current.delete(o.id);
            } else if (item.action === 'update') {
              // Sa création n'est pas encore passée : la modification attend son tour
              // (sinon elle créerait la ligne, et la création deviendrait un doublon).
              if (pendingIdsRef.current.has(item.data?.id)) continue;
              // Commande renumérotée à son envoi (numéro déjà pris par un autre
              // appareil) : la modification suit le NOUVEAU numéro — sur l'ancien,
              // elle écraserait la commande de l'autre appareil.
              const o = item.data ? { ...item.data, id: idActuel(item.data.id, item.timestamp) } : item.data;
              // GARDE-FOU : ne pas rejouer un instantané PÉRIMÉ. Si la ligne en base a
              // été modifiée après cet élément de file, le rejouer écraserait la valeur
              // récente par une ancienne (c'est ainsi que d'anciens codes de suivi
              // « revenaient » après chaque rechargement).
              const { data: cur } = await supabase.from('orders')
                .select('date_updated').eq('id', o.id).maybeSingle();
              // Date de l'instantané : celle de la commande, ou à défaut l'heure de
              // mise en file (sinon un format de date inattendu vaut 0 et l'élément
              // serait rejeté — ou pire, rejoué — à tort).
              const snapTs = parseAppDate(o.dateUpdated) || item.timestamp || 0;
              const curTs = cur?.date_updated ? parseAppDate(cur.date_updated) : 0;
              if (curTs && snapTs && curTs > snapTs) {
                await deleteSyncItem(item.id);
                continue;
              }
              const r = await supabase.from('orders').upsert({
                id: o.id, status: o.status, note: o.note, validated: o.validated,
                recipient: o.recipient || {}, product: o.product || {}, products: o.products || null,
                price: o.price, date_added: o.dateAdded,
                // On rejoue l'instantané AVEC SA DATE : l'horodater à « maintenant »
                // ferait passer un contenu ancien pour le plus récent, et la
                // prochaine re-synchro le préférerait à la valeur réelle.
                date_updated: o.dateUpdated || now(),
                echange: o.echange || false, report_date: o.reportDate || null,
                note_livraison: o.noteLivraison || '', tracking_number: o.trackingNumber || null,
                manually_modified: o.manuallyModified || false,
                ...(o.ozoneTracking ? { ozone_tracking: o.ozoneTracking } : {}),
                ...(o.ozoneLastStatus ? { ozone_last_status: o.ozoneLastStatus } : {}),
              }, { onConflict: 'id' });
              error = r.error;
            } else if (item.action === 'delete') {
              // Suppression d'une commande créée sur cet appareil avant son envoi :
              // attend sa création, puis ne touche la ligne QUE si c'est bien
              // elle (même date de création et même téléphone).
              if (pendingIdsRef.current.has(item.data?.id)) continue;
              const cible = idActuel(item.data.id, item.timestamp);
              if (item.data.dateAdded) {
                const { data: row, error: e1 } = await supabase.from('orders')
                  .select('id, date_added, recipient').eq('id', cible).maybeSingle();
                if (e1) throw e1;
                const nous = row && row.date_added === item.data.dateAdded
                  && (row.recipient?.phone || '') === (item.data.phone || '');
                if (!nous) { await deleteSyncItem(item.id); continue; }
              }
              const r = await supabase.from('orders').update({ is_deleted: true }).eq('id', cible);
              error = r.error;
            }
            // Ne supprimer de la file QUE les items réellement réappliqués : ceux qui
            // échouent (réseau, RLS…) sont conservés et rejoués au prochain passage.
            if (!error) await deleteSyncItem(item.id);
            else console.error('Sync queue item failed:', error);
          } catch (e) {
            console.error('Sync queue item failed:', e);
          }
        }
        try { setEnAttente((await getPendingSync()).length); } catch {}
      } catch (e) {
        console.error('Failed to process sync queue:', e);
      } finally {
        if (passageActif === jeton) {
          passageActif = null;
          if (aRelancer) { aRelancer = false; setTimeout(processSyncQueue, 0); }
        }
      }
    }
    syncNowRef.current = processSyncQueue;
    const handler = () => processSyncQueue();
    const onVisible = () => { if (document.visibilityState === 'visible') processSyncQueue(); };
    window.addEventListener('online', handler);
    document.addEventListener('visibilitychange', onVisible);
    // Une connexion faible ne déclenche jamais l'évènement « online » (le
    // téléphone se croit connecté) : on retente donc aussi régulièrement.
    const intervalle = setInterval(processSyncQueue, 30_000);
    // rejouer aussi au démarrage si des mutations sont restées en attente d'une session précédente
    processSyncQueue();
    return () => {
      window.removeEventListener('online', handler);
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(intervalle);
    };
  }, []);

  /* ── Auth ── */
  useEffect(() => {
    // Réseau lent : n'éjecte pas vers la connexion si une session est déjà en place.
    const timeout = setTimeout(() => setSession(prev => (prev === undefined ? null : prev)), 2500);
    // Même utilisateur → on garde l'objet déjà en place : un simple
    // rafraîchissement du jeton ne relance pas tout le chargement de l'appli
    // (les appels Supabase utilisent toujours le jeton à jour du client).
    const garder = (s) => setSession(prev => (prev && s && prev.user?.id === s.user?.id ? prev : (s ?? null)));
    supabase.auth.getSession().then(({ data }) => { clearTimeout(timeout); garder(data.session); });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, s) => garder(s));
    return () => subscription.unsubscribe();
  }, []);

  /* ── Preload critical settings from Supabase (parallel) ── */
  useEffect(() => {
    if (!session) return;
    const PRELOAD_KEYS = [
      'victoury_app_config', 'victoury_shop_config', 'victoury_profile',
      'auzone_config', 'livreurs', 'victoury_statuses',
      'phone_colors', 'notification_sound', 'system_timezone',
      'victoury_manual_facture',
    ];
    // NB: 'victoury_sent_livreur' et 'victoury_recu_ids' sont volontairement EXCLUS.
    // Ce sont des ensembles alimentés côté client (colis « info envoyée » / « reçu »).
    // Les précharger ici écraserait (setItem direct) les ajouts locaux récents pas
    // encore synchronisés -> l'état « Envoyé » disparaissait après un refresh.
    // ListeColisPage les charge lui-même avec une FUSION (merge) qui préserve le local.
    const userId = session?.user?.id;
    const promises = [];
    // Load user-scoped settings
    if (userId) {
      promises.push(
        supabase.from('settings').select('key, value').in('key', PRELOAD_KEYS).eq('user_id', userId)
      );
    }
    // Also load null-user settings as fallback
    promises.push(
      supabase.from('settings').select('key, value').in('key', PRELOAD_KEYS).is('user_id', null)
    );
    Promise.all(promises).then(results => {
      const found = new Set();
      for (const { data } of results) {
        if (!data) continue;
        for (const row of data) {
          if (row.value != null && !found.has(row.key)) {
            found.add(row.key);
            localStorage.setItem(row.key, JSON.stringify(row.value));
          }
        }
      }
    });
  }, [session]);

  /* ── Chargement des commandes : cache local d'abord, puis delta ──
   *
   * L'application relisait TOUTES les commandes (des milliers de lignes avec
   * leurs objets `recipient` / `products`) à l'ouverture ET à chaque retour au
   * premier plan. C'est ce qui épuisait le quota de bande passante de la base.
   *
   * Le même effet couvre maintenant le premier chargement ET le rattrapage au
   * retour au premier plan : les deux passent par la comparaison d'empreintes,
   * il n'y a donc plus qu'un seul chemin à maintenir. */
  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    let syncing = false;
    let lastSync = 0;

    /* Les versions précédentes du cache omettaient certaines colonnes (`recu`,
       `created_at`). On l'ignore tant qu'il n'a pas été réécrit au format
       courant, sinon ces champs reviendraient vides. */
    const CACHE_VERSION = '2';

    /* Applique l'état du serveur en ne remplaçant que ce qui a bougé.
       `fpRows` = empreintes de TOUTES les lignes ; `fetched` = lignes
       complètes rapatriées ; `cachedById` = ce qu'on avait déjà. */
    function apply(fpRows, fetched, cachedById) {
      const fullById = new Map(fetched.map(r => [r.id, mapRow(reclasserCommandeSite(r))]));
      /* Liste noire : elle se déduit de la MÊME requête que les empreintes —
         l'ancienne requête séparée sur les commandes supprimées disparaît.
         Une ligne redevenue active fait foi : une commande restaurée via la
         Corbeille sort de la liste noire, même si un autre appareil garde
         encore son id en localStorage (sinon la restauration ne « tient » pas). */
      const activeIds = new Set(fpRows.filter(r => !r.is_deleted).map(r => r.id));
      let localBlacklist = [];
      try { localBlacklist = JSON.parse(localStorage.getItem('deleted_order_ids') || '[]'); } catch { /* cache vide */ }
      const deletedIds = [...new Set([
        ...fpRows.filter(r => r.is_deleted).map(r => r.id),
        ...localBlacklist,
      ])].filter(id => !activeIds.has(id));
      deletedIdsRef.current = new Set(deletedIds);
      try { localStorage.setItem('deleted_order_ids', JSON.stringify(deletedIds)); } catch { /* quota */ }

      const rows = fpRows
        .filter(r => !r.is_deleted && !deletedIdsRef.current.has(r.id))
        .map(r => fullById.get(r.id) || cachedById.get(r.id))
        .filter(Boolean);

      /* FUSION (et non remplacement) : on garde la version LOCALE des commandes
         éditées il y a moins de 15 s — mutation encore en vol, pas confirmée en
         base — sinon la synchro ferait « revenir » l'édition à l'ancienne valeur. */
      const GRACE = 15000;
      const nowTs = Date.now();
      let committed = rows;
      setOrders(prev => {
        const prevMap = new Map(prev.map(o => [o.id, o]));
        const fetchedIds = new Set(rows.map(o => o.id));
        const merged = rows.map(o => {
          const editedAt = recentEditsRef.current.get(o.id);
          return editedAt && nowTs - editedAt < GRACE && prevMap.has(o.id) ? prevMap.get(o.id) : o;
        });
        // Conserver en tête les commandes locales récentes absentes du serveur
        // (créées localement, pas encore en base) pour ne pas les perdre.
        const localOnly = prev.filter(o => {
          if (fetchedIds.has(o.id) || deletedIdsRef.current.has(o.id)) return false;
          // Créée pendant une coupure, encore en file : à garder, quel que soit son âge.
          if (pendingIdsRef.current.has(o.id)) return true;
          const editedAt = recentEditsRef.current.get(o.id);
          return editedAt && nowTs - editedAt < GRACE;
        });
        const seen = new Set();
        committed = [...localOnly, ...merged].filter(o => (seen.has(o.id) ? false : seen.add(o.id)));
        return committed;
      });
      // Le cache est REMPLACÉ : sans cela les commandes supprimées y restaient
      // et ressortaient au démarrage suivant.
      replaceOrdersOffline(committed)
        .then(() => { try { localStorage.setItem('orders_cache_version', CACHE_VERSION); } catch { /* quota */ } })
        .catch(e => console.error('Failed to cache orders offline:', e));
    }

    /* Synchro par empreintes : 7 petites colonnes pour toutes les lignes, puis
       rapatriement complet des SEULES commandes qui ont changé. Quand rien n'a
       bougé — le cas courant — le transfert s'arrête à l'empreinte. */
    async function delta(cachedById) {
      const fp = await fetchFingerprints(supabase);
      if (fp.error) return false;
      const ids = staleIds(fp.rows.filter(r => !r.is_deleted), cachedById);
      let fetched = [];
      if (ids.length) {
        const res = await fetchOrdersByIds(supabase, ids);
        if (res.error) return false;
        fetched = res.rows;
      }
      if (cancelled) return true;
      apply(fp.rows, fetched, cachedById);
      return true;
    }

    /* Cache absent ou périmé : une seule lecture complète, puis on repasse en
       mode delta pour toutes les ouvertures suivantes. */
    async function full(attempt = 0) {
      const res = await fetchAllOrders(supabase);
      if (res.error) {
        if (attempt < 3 && !cancelled) {
          await new Promise(r => setTimeout(r, (attempt + 1) * 2000));
          return full(attempt + 1);
        }
        return false;
      }
      if (cancelled) return true;
      apply(res.rows.map(r => ({ ...r, is_deleted: false })), res.rows, new Map());
      return true;
    }

    async function sync(force = false) {
      if (syncing || (!force && Date.now() - lastSync < 60000)) return;
      syncing = true;
      try {
        const cached = localStorage.getItem('orders_cache_version') === CACHE_VERSION
          ? await loadOrdersOffline().catch(() => [])
          : [];
        const ok = cached.length
          ? await delta(new Map(cached.map(o => [o.id, o])))
          : await full();
        if (ok) {
          lastSync = Date.now();
          /* Le sondage WooCommerce N'EST autorisé qu'après une lecture réussie :
             lancé sur une liste incomplète, il prend chaque commande pour une
             nouvelle et lui réattribue un code de suivi. */
          initialLoadDoneRef.current = true;
          setInitialLoadDone(true);
        } else if (!initialLoadDoneRef.current) {
          setDbError('⚠️ Erreur Supabase : impossible de charger les commandes');
          if (cached.length) {
            setOrders(cached);
            setDbError(prev => prev + ' — données hors-ligne chargées');
          }
        }
      } catch (e) {
        console.error('[sync] échec de la synchronisation des commandes:', e);
      } finally {
        syncing = false;
        setIsLoading(false);
      }
    }

    // Affichage IMMÉDIAT depuis le cache : l'application est utilisable avant
    // même la première réponse du serveur.
    (async () => {
      try {
        if (localStorage.getItem('orders_cache_version') !== CACHE_VERSION) return;
        const cached = await loadOrdersOffline();
        if (!cancelled && cached.length) { setOrders(cached); setIsLoading(false); }
      } catch (e) {
        console.error('Failed to load offline orders:', e);
      } finally {
        if (!cancelled) sync(true);
      }
    })();

    /* Rattrapage au retour au premier plan : le Realtime ne fonctionne que tant
       que l'onglet est actif ; en arrière-plan sur mobile la connexion se coupe
       et les changements faits ailleurs sont MANQUÉS. */
    const onVis = () => { if (document.visibilityState === 'visible') sync(); };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('focus', onVis);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('focus', onVis);
    };
  }, [session]);

  /* Une commande du site (id VS-…) sur un produit importé d'une plateforme
     d'affiliation (Bouait, Chic…) ne doit pas atterrir dans « À Confirmer » —
     elle appartient à l'onglet « Nouvelle » de SA plateforme, comme une
     commande Chic classée à la main. Reclassée dès son arrivée, avant même le
     premier rendu, elle n'y transite jamais visiblement. */
  function reclasserCommandeSite(o) {
    if (!o.id?.startsWith('VS-') || o.status !== 'nouveau') return o;
    const match = matchAffiliateProduct(mapRow(o), loadProducts());
    if (!match) return o;
    const status = st(match.plat, 'nouveau');
    supabase.from('orders').update({ status }).eq('id', o.id).then(() => {});
    return { ...o, status };
  }

  /* ── Realtime: sync order changes from other devices ── */
  useEffect(() => {
    if (!session) return;
    const channel = supabase
      .channel('orders-realtime')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'orders' }, ({ new: raw }) => {
        const o = reclasserCommandeSite(raw);
        if (o.is_deleted || deletedIdsRef.current.has(o.id)) return;
        setOrders(prev => {
          if (prev.some(x => x.id === o.id)) return adopterCodeVictServeur(prev, o);
          if (initialLoadDoneRef.current) notifyNewOrder(mapRow(o));
          return [mapRow(o), ...prev];
        });
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders' }, ({ new: o }) => {
        if (o.is_deleted) {
          deletedIdsRef.current.add(o.id);
          setOrders(prev => prev.filter(x => x.id !== o.id));
          return;
        }
        // NE PAS ressusciter une commande supprimée sur un update anodin
        // (changement de statut, synchro Ozon, écho d'un ré-enregistrement…).
        // La restauration se fait uniquement via la Corbeille (restoreOrder),
        // qui met déjà l'état local à jour et retire l'id de la liste noire.
        if (deletedIdsRef.current.has(o.id)) return;
        // Ignorer l'écho d'une édition LOCALE récente (< 15 s) : le payload distant
        // peut être plus ancien que notre état local et « écraserait » l'édition en
        // cours (y compris des champs que l'autre appareil n'a pas touchés).
        const editedAt = recentEditsRef.current.get(o.id);
        if (editedAt && Date.now() - editedAt < 15000) {
          setOrders(prev => adopterCodeVictServeur(prev, o));
          return;
        }
        setOrders(prev => prev.some(x => x.id === o.id)
          ? prev.map(x => x.id === o.id ? { ...x, ...mapRow(o) } : x)
          : [mapRow(o), ...prev]);
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'orders' }, ({ old }) => {
        setOrders(prev => prev.filter(x => x.id !== old.id));
      })
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [session]);

  /* ── Rattrapage : une commande « À Confirmer » SANS AUCUN code en reçoit un ──
     Le test porte sur l'ABSENCE de code, pas sur sa forme : après un alignement
     sur Ozon, beaucoup de commandes portent un code du transporteur (WC-1959,
     MIMA2125…) qui n'a pas la forme VICTxxxx. Les considérer comme « sans code »
     leur réattribuait un VICTOURY à chaque chargement — les codes importés
     d'Ozon semblaient donc revenir en arrière après chaque rafraîchissement.
     Aucune commande déjà numérotée n'est touchée. Une seule passe par chargement. */
  const victFillRef = useRef(false);
  useEffect(() => {
    if (!session || !orders.length || victFillRef.current) return;
    const missing = orders
      .filter(o => o.status === 'nouveau' && !String(o.trackingNumber || '').trim() && !isVictCode(o.id))
      .sort((a, b) => parseAppDate(a.dateAdded) - parseAppDate(b.dateAdded));
    if (!missing.length) return;
    victFillRef.current = true;
    (async () => {
      try {
        const assign = new Map();
        for (const o of missing) assign.set(o.id, generateVictId(orders));
        const entries = [...assign.entries()];
        const BATCH = 20;
        for (let i = 0; i < entries.length; i += BATCH) {
          await Promise.all(entries.slice(i, i + BATCH).map(([id, vict]) =>
            supabase.from('orders').update({ tracking_number: vict }).eq('id', id)
              .then(({ error }) => { if (error) logError('vict_fill', `${id} : ${error.message}`); })
              .catch(() => {})
          ));
        }
        setOrders(prev => prev.map(o => assign.has(o.id) ? { ...o, trackingNumber: assign.get(o.id) } : o));
      } catch { /* on NE réarme PAS : un nouvel essai risquerait d'attribuer des
                   codes en double. Le rattrapage se refera au prochain démarrage. */ }
    })();
  }, [session, orders.length]);

  /* ── Reload settings from Supabase when app regains focus (cross-device sync) ── */
  useEffect(() => {
    if (!session) return;
    const SYNC_KEYS = [
      'livreurs', 'victoury_products', 'victoury_statuses',
      'auzone_config', 'victoury_app_config', 'victoury_shop_config',
      'phone_colors', 'notification_sound',
    ];
    const userId = session?.user?.id;
    async function reloadSettings() {
      try {
        const promises = [];
        if (userId) promises.push(supabase.from('settings').select('key, value').in('key', SYNC_KEYS).eq('user_id', userId));
        promises.push(supabase.from('settings').select('key, value').in('key', SYNC_KEYS).is('user_id', null));
        const results = await Promise.all(promises);
        const seen = new Set();
        for (const { data } of results) {
          if (!data) continue;
          for (const row of data) {
            if (row.value != null && !seen.has(row.key)) {
              seen.add(row.key);
              localStorage.setItem(row.key, JSON.stringify(row.value));
            }
          }
        }
      } catch {}
    }
    const onVisibility = () => { if (document.visibilityState === 'visible') reloadSettings(); };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [session]);

  /* ── Error logger → Supabase error_logs table ── */
  function logError(source, message, details = {}) {
    // Centre d'alertes local (visible immédiatement)
    logAlert(source, message);
    supabase.from('error_logs').insert({ source, message, details }).then(({ error }) => {
      if (error) console.error('[logError] failed to write to error_logs:', error.message);
    });
  }

  /* ── Ozone background sync (colis Expédié, chaque minute) ── */
  useEffect(() => {
    if (!session) return;
    let ozoneEnCours = false;
    /* Uniquement les colis « Expédié » dans l'application (une trentaine) :
       chacun est lu chez Ozon exactement comme le fait la fenêtre du camion,
       et l'étiquette prend le statut d'Ozon tel quel. */
    async function syncOzoneStatuses() {
      // Une passe à la fois : la suivante (minuteur, retour au premier plan)
      // attend la fin de celle-ci au lieu de doubler les appels.
      if (ozoneEnCours || document.hidden) return;
      ozoneEnCours = true;
      try {
        const file = ordersRef.current.filter(o =>
          o.status === 'expedier' && (o.trackingNumber || o.ozoneTracking) && /ozon/i.test(o.recipient?.delivery || ''));
        await Promise.all(Array.from({ length: 5 }, async () => {
          while (file.length) {
            const o = file.shift();
            const status = await statutOzonColis(o);
            // « Programmé » lu ici et « Programmé 2026-10-31 » posé par le
            // webhook Ozon désignent la même étape : ne pas effacer la date.
            if (!status || status === o.ozoneLastStatus || String(o.ozoneLastStatus || '').startsWith(status + ' ')) continue;
            setOrders(prev => prev.map(x => x.id === o.id ? { ...x, ozoneLastStatus: status } : x));
            supabase.from('orders').update({ ozone_last_status: status }).eq('id', o.id)
              .then(({ error }) => { if (error) console.warn('[ozon] statut non enregistré:', o.id, error.message); });
          }
        }));
      } catch {} finally { ozoneEnCours = false; }
    }
    const timer = setTimeout(syncOzoneStatuses, 5000);
    /* Chaque minute : une trentaine de colis, deux appels chacun — une passe
       dure quelques secondes. Plus court chargerait l'API d'Ozon sans rien
       apporter (une passe en cours n'est jamais doublée). */
    const interval = setInterval(syncOzoneStatuses, 60000);
    // Aussi au retour au premier plan (plus réactif que d'attendre 5 min).
    const onVis = () => { if (document.visibilityState === 'visible') syncOzoneStatuses(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearTimeout(timer); clearInterval(interval); document.removeEventListener('visibilitychange', onVis); };
    // Ne dépend que de la session : on lit les commandes via ordersRef pour éviter de
    // relancer une synchro complète à chaque changement du nombre de commandes.
  }, [session]);

  /* Synchro des plateformes d'affiliation (Chic…) : MANUELLE uniquement,
     depuis leur page. La synchro automatique (toutes les 5 min) échouait dès
     que la session de la plateforme expirait et remplissait le centre
     d'alertes de « Failed to fetch » / « Session expirée ». */

  /* ── Show loading / login ── */
  if (session === undefined) return <div className="min-h-screen flex items-center justify-center"><div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" /></div>;
  if (session === null) return <LoginPage />;

  /* ── Supabase helpers ── */
  /* Commandes créées pendant une coupure : gardées sur l'appareil et dans la
     liste, renvoyées automatiquement (voir processSyncQueue) — jamais perdues. */
  async function mettreEnFile(commandes) {
    await saveOrdersOffline(commandes);
    for (const o of commandes) {
      await queueSync('create', o);
      pendingIdsRef.current.add(o.id);
    }
    setEnAttente(n => n + commandes.length);
  }

  async function saveOrdersToSupabase(newOrders, { depuisFile = false } = {}) {
    // Les commandes supprimées (liste noire) restent supprimées : un ré-import ne doit PAS
    // les recréer. La restauration se fait uniquement via la Corbeille (restoreOrder).
    newOrders = newOrders.filter(o => !deletedIdsRef.current.has(o.id));
    if (!newOrders.length) return;
    const toRow = (o) => ({
      id: o.id,
      recipient: o.recipient,
      product: o.product,
      products: o.products || null,
      price: o.price,
      status: o.status,
      note: o.note,
      date_added: o.dateAdded,
      date_updated: o.dateUpdated,
      validated: o.validated,
      echange: o.echange || false,
      report_date: o.reportDate || null,
      note_livraison: o.noteLivraison || '',
      tracking_number: o.trackingNumber || null,
      is_deleted: false,
    });
    // Hors ligne : mettre les nouvelles commandes en file d'attente (rejouées au retour du réseau)
    if (!navigator.onLine) {
      if (depuisFile) throw new Error('Hors ligne');
      await mettreEnFile(newOrders);
      return null;
    }
    // ignoreDuplicates protège une éventuelle commande active existante (statuts, etc.) —
    // mais silencieusement : si l'id généré (VIxxxxx) entre en collision avec une
    // commande déjà en base (ailleurs, pas encore visible dans `orders` local), la
    // ligne est purement et simplement ignorée, sans erreur. La commande semblait
    // enregistrée (le toast de succès part avant même que cette requête ne parte),
    // puis disparaissait au rechargement suivant, sans aucune trace. `select('id')`
    // dit quelles lignes ont RÉELLEMENT été insérées ou mises à jour : celles qui
    // manquent à l'appel sont celles qu'ignoreDuplicates a passées sous silence.
    // Connexion coupée ou trop faible alors que le téléphone se croit en ligne :
    // l'ancienne version levait l'erreur, et la commande était RETIRÉE de la
    // liste — elle disparaissait pour de bon. Elle part maintenant en file.
    let data, error;
    try {
      ({ data, error } = await supabase.from('orders')
        .upsert(newOrders.map(toRow), { onConflict: 'id', ignoreDuplicates: true }).select('id'));
    } catch (e) { error = e; }
    if (error) {
      // null = partie en file (pas encore en base) : l'appelant le distingue
      // d'un enregistrement réussi ([]).
      if (!depuisFile && estErreurReseau(error)) { await mettreEnFile(newOrders); return null; }
      throw new Error(error.message);
    }
    const revenues = new Set((data || []).map(r => r.id));
    let ignorees = newOrders.filter(o => !revenues.has(o.id));
    let retrouvees = [];
    if (!ignorees.length) return [];
    // Numéro « déjà pris »… peut-être par CETTE commande elle-même : un envoi
    // précédent arrivé en base sans que sa réponse revienne, ou un passage de
    // la file qui a chevauché celui-ci. Même date de création et même
    // téléphone = c'est elle, déjà enregistrée — surtout pas un doublon.
    // Elle peut aussi déjà être en base SOUS UN AUTRE NUMÉRO (renumérotée par
    // un passage de file qui a chevauché celui-ci) : une ligne de même date
    // et même téléphone, au numéro inconnu de l'appareil, c'est elle.
    {
      // + les commandes de ce même envoi : elles ne sont pas encore dans
      // ordersRef (rendu pas encore fait) — sans elles, une commande sœur du
      // même lot (champ « quantité ») passait pour la copie de celle-ci.
      const idsLocaux = new Set([...(ordersRef.current || []).map(x => x.id), ...newOrders.map(x => x.id)]);
      const garder = [];
      retrouvees = [];
      for (const o of ignorees) {
        const tel = o.recipient?.phone || '';
        let q = supabase.from('orders').select('id, recipient').eq('date_added', o.dateAdded);
        if (tel) q = q.eq('recipient->>phone', tel);
        const { data: memes } = await q.limit(20);
        const elle = (memes || []).find(r => (r.recipient?.phone || '') === tel
          && (r.id === o.id || !idsLocaux.has(r.id)));
        if (!elle) garder.push(o);
        else if (elle.id !== o.id) {
          noterIdRenomme(o.id, elle.id);
          retrouvees.push({ oldId: o.id, newId: elle.id }); // l'appelant renomme la copie locale
        }
      }
      ignorees = garder;
      if (!ignorees.length) return retrouvees;
    }
    // Collision détectée : plutôt que de perdre la commande, on lui attribue un
    // nouveau numéro VIxxxxx à partir de l'état RÉEL de la base (pas la copie
    // locale, potentiellement en retard) et on retente une seule fois. `renumerotees`
    // dit à setOrdersWithSync comment remplacer l'id local par le nouveau.
    const { data: existants } = await supabase.from('orders').select('id').ilike('id', 'VI%');
    let maxVu = 0;
    for (const r of existants || []) {
      const m = /^VI(\d+)$/i.exec(r.id || '');
      if (m) maxVu = Math.max(maxVu, parseInt(m[1], 10));
    }
    const renumerotees = [];
    const retryRows = ignorees.map(o => {
      maxVu += 1;
      const newId = formatVictId(maxVu);
      renumerotees.push({ oldId: o.id, newId });
      return { ...toRow(o), id: newId };
    });
    const { data: dataRetry, error: errorRetry } = await supabase.from('orders')
      .upsert(retryRows, { onConflict: 'id', ignoreDuplicates: true }).select('id');
    if (errorRetry) throw new Error(errorRetry.message);
    const revenuesRetry = new Set((dataRetry || []).map(r => r.id));
    const toujoursEchouees = renumerotees.filter(r => !revenuesRetry.has(r.newId));
    if (toujoursEchouees.length) {
      const err = new Error(
        `Numéro(s) déjà utilisé(s) en base, commande(s) NON enregistrée(s) : ${toujoursEchouees.map(r => r.oldId).join(', ')}`
      );
      err.failedIds = toujoursEchouees.map(r => r.oldId);
      throw err;
    }
    setNextNumber(maxVu + 1);
    // Mémorisé : une modification encore en file (ou faite pendant cet envoi)
    // doit suivre le nouveau numéro, jamais écrire sur l'ancien.
    renumerotees.forEach(r => noterIdRenomme(r.oldId, r.newId));
    return [...retrouvees, ...renumerotees];
  }
  saveNewRef.current = saveOrdersToSupabase;

  async function deleteOrderFromSupabase(orderId) {
    // Commande pas encore en base (créée pendant une coupure, ou envoi en
    // cours) : on retire juste ce qui l'attend dans la file. Rien n'est écrit
    // en base — sous ce numéro se trouve peut-être la commande d'un autre appareil.
    if (pendingIdsRef.current.has(orderId)) {
      const commande = ordersRef.current.find(o => o.id === orderId);
      deletedIdsRef.current.add(orderId);
      try { localStorage.setItem('deleted_order_ids', JSON.stringify([...deletedIdsRef.current])); } catch {}
      try {
        // Ses modifications en attente ne servent plus.
        for (const item of await getPendingSync()) {
          if (item.action === 'update' && item.data?.id === orderId) await deleteSyncItem(item.id);
        }
        // Son envoi est peut-être déjà parti (en ligne, ou passage de file en
        // cours) : une suppression attend la fin de la création puis ne
        // supprime que si la ligne trouvée est bien cette commande.
        await queueSync('delete', { id: orderId, dateAdded: commande?.dateAdded, phone: commande?.recipient?.phone || '' });
        await deleteOrderOffline(orderId);
        setEnAttente((await getPendingSync()).length);
      } catch { /* file indisponible */ }
      return;
    }
    deletedIdsRef.current.add(orderId);
    // Persiste immédiatement la liste noire : indispensable pour les commandes WC-xxxx
    // qui n'ont pas de ligne Supabase — sinon le polling WooCommerce les ré-ajoute.
    try { localStorage.setItem('deleted_order_ids', JSON.stringify([...deletedIdsRef.current])); } catch {}
    if (!navigator.onLine) {
      await queueSync('delete', { id: orderId });
      await deleteOrderOffline(orderId);
      return;
    }
    /* Soft delete — mark the row instead of removing it so it survives cache resets */
    const { error } = await supabase.from('orders').update({ is_deleted: true }).eq('id', orderId);
    if (error) { try { await queueSync('delete', { id: orderId }); } catch {} }
  }

  /* Corbeille : récupère les commandes soft-deleted (les plus récentes d'abord) */
  async function fetchDeletedOrders() {
    const { data, error } = await supabase
      .from('orders')
      .select('*')
      .eq('is_deleted', true)
      .order('date_updated', { ascending: false })
      .limit(100);
    if (error) { logError('Corbeille', error.message); return []; }
    return (data || []).map(mapRow);
  }

  /* Libère un ou plusieurs numéros VIxxxxx de la liste noire : generateVictId()
     réutilise délibérément le numéro d'une commande supprimée (voir son
     commentaire dans NewOrderModal), mais la liste noire — conçue pour
     empêcher un RÉ-IMPORT externe (WooCommerce, Ozon…) de faire réapparaître
     une commande supprimée — ne faisait pas la différence : une commande
     TOUTE NEUVE qui réutilisait ce numéro par coïncidence se faisait
     silencieusement rejeter par `setOrdersWithSync` juste après sa création,
     sans erreur ni trace (elle n'atteignait même jamais Supabase). Appelé
     AVANT setOrdersWithSync, au moment même où ces numéros sont attribués à
     une commande neuve, pour que ce rejet ne se produise plus. */
  function unreserveDeletedIds(ids) {
    let changed = false;
    for (const id of ids) {
      if (deletedIdsRef.current.delete(id)) changed = true;
    }
    if (changed) {
      try { localStorage.setItem('deleted_order_ids', JSON.stringify([...deletedIdsRef.current])); } catch {}
    }
  }

  /* Restaure une commande supprimée : is_deleted=false + retrait de la liste noire */
  async function restoreOrder(orderId) {
    deletedIdsRef.current.delete(orderId);
    try { localStorage.setItem('deleted_order_ids', JSON.stringify([...deletedIdsRef.current])); } catch {}
    const { data, error } = await supabase
      .from('orders')
      .update({ is_deleted: false })
      .eq('id', orderId)
      .select()
      .single();
    if (error) { logError('Restauration', error.message); return false; }
    if (data) setOrders(prev => prev.some(o => o.id === orderId) ? prev : [mapRow(data), ...prev]);
    return true;
  }

  /* Suppression DÉFINITIVE depuis la Corbeille : retire la ligne de Supabase et de la
     liste noire (irréversible). Utilisé pour purger des commandes non désirées. */
  async function purgeOrder(orderId) {
    const { error } = await supabase.from('orders').delete().eq('id', orderId);
    if (error) { logError('Suppression définitive', error.message); return false; }
    deletedIdsRef.current.delete(orderId);
    try { localStorage.setItem('deleted_order_ids', JSON.stringify([...deletedIdsRef.current])); } catch {}
    setOrders(prev => prev.filter(o => o.id !== orderId));
    return true;
  }

  async function updateOrderInSupabase(order) {
    // Commande créée pendant une coupure, pas encore en base : la modification
    // passe par la file, APRÈS sa création — écrite directement, elle créerait
    // la ligne sous un numéro que la création risque ensuite de devoir changer.
    if (pendingIdsRef.current.has(order.id)) {
      await queueSync('update', order);
      await saveOrdersOffline([order]);
      return;
    }
    if (!navigator.onLine) {
      await queueSync('update', order);
      await saveOrdersOffline([order]);
      return;
    }
    const { error } = await supabase.from('orders').upsert({
      id: order.id,
      status: order.status,
      note: order.note,
      validated: order.validated,
      recipient: order.recipient,
      product: order.product,
      products: order.products || null,
      price: order.price,
      date_added: order.dateAdded,
      // Utiliser la date de màj DÉJÀ posée localement (par le changement de statut)
      // pour que la valeur en base == la valeur locale : la signature de re-synchro
      // reste stable et on évite un remplacement inutile au prochain focus.
      date_updated: order.dateUpdated || now(),
      echange: order.echange || false,
      report_date: order.reportDate || null,
      note_livraison: order.noteLivraison || '',
      tracking_number: order.trackingNumber || null,
      recu: order.recu ?? false,
      manually_modified: order.manuallyModified || false,
      ...(order.ozoneTracking ? { ozone_tracking: order.ozoneTracking } : {}),
      ...(order.ozoneLastStatus ? { ozone_last_status: order.ozoneLastStatus } : {}),
    }, { onConflict: 'id' });
    // Écriture en ligne échouée (RLS, réseau transitoire…) : on met la mutation en file
    // pour rejouer, sinon le changement local ne rejoindrait jamais la base.
    if (error) {
      // L'échec ne doit plus être invisible : sans cela, une modification semble
      // enregistrée puis « revient » au rechargement (rien n'a été écrit en base).
      logError('Enregistrement commande', `${order.id} : ${error.message}`);
      try { await queueSync('update', order); } catch {}
    }
  }

  /* Point d'écriture PRINCIPAL de l'application.
     L'updater fonctionnel est OBLIGATOIRE ici : lui seul reçoit l'état le plus
     récent de React. Repartir d'une copie mémorisée (ordersRef) réécrasait les
     valeurs arrivées entre-temps par Realtime ou re-synchro — c'est ainsi que
     des corrections manuelles « revenaient » à leur ancienne valeur. */
  const setOrdersWithSync = (updater) => {
    setOrders((prev) => {
      let next = typeof updater === 'function' ? updater(prev) : updater;
      const prevIds = new Set(prev.map(o => o.id));
      // Ne jamais réintroduire une commande supprimée (liste noire) via un ré-import :
      // on ne garde une commande absente de `prev` que si elle n'est pas en liste noire.
      next = next.filter(o => prevIds.has(o.id) || !deletedIdsRef.current.has(o.id));
      // Dédoublonnage par id : une même commande ne doit JAMAIS figurer deux fois
      // dans l'état (sinon elle s'affiche/compte en double et paraît « en doublon »).
      { const seen = new Set(); next = next.filter(o => (seen.has(o.id) ? false : seen.add(o.id))); }
      const prevMap = new Map(prev.map(o => [o.id, o]));
      // Tout changement de statut fait sur cet appareil (scan Ramassage → Expédié,
      // sélection multiple, modal…) date la commande : elle remonte ainsi en tête
      // de la Liste des colis, comme au scan Retour. Si l'appelant a déjà posé
      // son propre dateUpdated, on le garde.
      next = next.map((o) => {
        const old = prevMap.get(o.id);
        return old && o.status !== old.status && o.dateUpdated === old.dateUpdated
          ? { ...o, dateUpdated: now() } : o;
      });
      const brandNew = next.filter(o => !prevMap.has(o.id));
      const changed = next.filter((o) => {
        const old = prevMap.get(o.id);
        if (!old) return false;
        return o.status !== old.status || o.note !== old.note || o.validated !== old.validated
          || o.price !== old.price || o.trackingNumber !== old.trackingNumber
          || o.ozoneTracking !== old.ozoneTracking || o.recipient !== old.recipient
          || o.product !== old.product || o.products !== old.products || o.echange !== old.echange
          || o.reportDate !== old.reportDate || o.noteLivraison !== old.noteLivraison
          || o.recu !== old.recu || o.ozoneLastStatus !== old.ozoneLastStatus;
      });
      // Historique : TOUT changement de statut fait sur cet appareil (Commandes,
      // Liste des colis, Ramassage, Retour, scan, sélection multiple…) est
      // journalisé ici, au même endroit, avec qui l'a fait — avant, seule la
      // page Commandes l'enregistrait. Les changements venus d'un autre
      // appareil (Realtime) n'y passent pas : cet appareil-là les a journalisés.
      const auteur = session?.user?.email || 'inconnu';
      // (Création notée pour les commandes saisies une à une, pas pour un import en masse.)
      if (brandNew.length <= 20) for (const o of brandNew) if (o.recipient?.importe !== 'sheet') recordHistory(o.id, o.status, auteur, null, null, 'creation');
      for (const o of changed) {
        const old = prevMap.get(o.id);
        if (old && o.status !== old.status) recordHistory(o.id, o.status, auteur, old.status);
      }
      // Pendant l'envoi, ces commandes sont « en attente » : une modification
      // faite entre-temps passe par la file (updateOrderInSupabase) et suivra
      // leur numéro définitif, au lieu d'écrire sur un numéro peut-être changé.
      brandNew.forEach(o => pendingIdsRef.current.add(o.id));
      if (brandNew.length) saveOrdersToSupabase(brandNew).then(renumerotees => {
        if (renumerotees === null) return; // partie en file : reste en attente
        brandNew.forEach(o => pendingIdsRef.current.delete(o.id));
        // Collision auto-corrigée côté serveur (nouveau numéro attribué) : la
        // commande n'a pas été perdue, mais l'id local doit suivre le nouvel id
        // réellement enregistré, sinon les deux se désynchronisent.
        if (renumerotees && renumerotees.length) {
          const map = new Map(renumerotees.map(r => [r.oldId, r.newId]));
          // Sans doublon : si le nouveau numéro est déjà dans la liste (arrivé
          // par Realtime), on retire simplement l'ancienne entrée.
          setOrders(cur => {
            const presents = new Set(cur.map(o => o.id));
            return cur
              .filter(o => !(map.has(o.id) && presents.has(map.get(o.id))))
              .map(o => (map.has(o.id) ? { ...o, id: map.get(o.id) } : o));
          });
        }
        // Modifications faites pendant l'envoi : envoyées tout de suite.
        syncNowRef.current?.();
      }).catch(e => {
        brandNew.forEach(o => pendingIdsRef.current.delete(o.id));
        // Commandes refusées et retirées : leurs modifications en file ne
        // doivent jamais partir (un upsert recréerait la ligne). Seulement
        // celles réellement refusées (failedIds), pas leurs sœurs du même lot
        // qui, elles, sont bien en base.
        const refusees = new Set(e.failedIds && e.failedIds.length ? e.failedIds : brandNew.map(o => o.id));
        getPendingSync().then(async items => {
          for (const it of items) if (it.action === 'update' && refusees.has(it.data?.id)) await deleteSyncItem(it.id);
        }).catch(() => {});
        // Visible, pas juste dans la console : un échec silencieux ici (ex. collision
        // de numéro VIxxxxx avec une commande déjà en base) faisait paraître une
        // commande enregistrée — un toast de succès était déjà parti — alors qu'elle
        // n'existait nulle part et disparaissait au rechargement suivant, sans que
        // personne ne le sache. Réutilise la même bannière rouge que les autres
        // erreurs base de données de l'appli, ET retire la commande fantôme de la
        // liste locale tout de suite plutôt que d'attendre qu'un rechargement le
        // fasse à sa place.
        console.error('save new orders:', e);
        setDbError(`Échec de l'enregistrement — ${e.message}`);
        // `failedIds` ne couvre que les commandes réellement ignorées par
        // Supabase (collision d'id) — un échec réseau/générique n'a pas cette
        // liste : dans ce cas on retire tout le lot par sécurité, faute de
        // savoir laquelle a échoué. Mais sur une collision partielle (lot créé
        // via le champ "quantité" du formulaire), ne retirer QUE les id en
        // échec évite d'effacer localement des commandes qui, elles, ont bien
        // été enregistrées.
        const idsToRemove = new Set(e.failedIds && e.failedIds.length ? e.failedIds : brandNew.map(o => o.id));
        setOrders(cur => cur.filter(o => !idsToRemove.has(o.id)));
      });
      const editTs = Date.now();
      brandNew.forEach(o => recentEditsRef.current.set(o.id, editTs));
      changed.forEach((o) => {
        modifiedIdsRef.current.add(o.id);
        recentEditsRef.current.set(o.id, editTs); // protège l'édition d'un écrasement par un refetch/Realtime
        updateOrderInSupabase({ ...o, manuallyModified: true });
      });
      // Cache updated orders to IndexedDB
      saveOrdersOffline(next).catch(e => console.error('Failed to cache orders offline:', e));
      return next;
    });
  };

  return (
    <ToastProvider>
    <PermissionsProvider session={session}>
    {/* pt-safe : avec viewport-fit=cover (iOS), la page passe SOUS la barre
        d'état — bandeaux et bouton menu se retrouvaient par-dessus l'heure et
        la batterie. La hauteur reste celle de l'écran (box-border). */}
    <div className="flex h-screen bg-gray-100 overflow-hidden pt-[env(safe-area-inset-top)]">
      <Sidebar orders={orders} session={session} />
      <main className="flex-1 min-w-0 overflow-auto flex flex-col">
        {offline && (
          <div className="bg-yellow-50 border-b border-yellow-200 px-4 py-2 flex items-center gap-2 text-xs text-yellow-800 shrink-0">
            <span>📡 وضع بدون إنترنت — التغييرات غادي تتزامن ملي ترجع الشبكة</span>
          </div>
        )}
        {enAttente > 0 && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 flex items-center gap-2 text-xs text-amber-800 shrink-0">
            <span>⏳ {enAttente} تبديل/كوموند مازال ما تصيفطوش — محفوظين فالتيليفون وغادي يتصيفطو بوحدهم ملي ترجع الكونيكسيون</span>
            <button onClick={() => syncNowRef.current?.()} className="ml-auto px-2 py-0.5 bg-amber-600 text-white rounded text-xs font-semibold hover:bg-amber-700 shrink-0">صيفط دابا</button>
          </div>
        )}
        {dbError && (
          <div className="bg-red-50 border-b border-red-200 px-4 py-2 flex items-center justify-between text-xs text-red-700 shrink-0">
            <span>🔴 {dbError}</span>
            <button onClick={() => { setDbError(null); setIsLoading(true); window.location.reload(); }} className="ml-2 px-2 py-0.5 bg-red-600 text-white rounded text-xs font-semibold hover:bg-red-700">Réessayer</button>
            <button onClick={() => setDbError(null)} className="ml-2 text-red-400 hover:text-red-600 font-bold">✕</button>
          </div>
        )}
        <div className="flex-1 min-w-0 overflow-auto" ref={scrollContainerRef}>
        <ScrollToTop scrollRef={scrollContainerRef} />
        <ErrorBoundary>
        <Suspense fallback={<div className="flex items-center justify-center h-full"><div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" /></div>}>
        <div className="page-enter h-full">
        <EspaceLivreur orders={orders} setOrdersWithSync={setOrdersWithSync} isLoading={isLoading}>
        <Routes location={location} key={location.pathname}>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<Dashboard orders={orders} isLoading={isLoading} />} />
          <Route path="/analytics" element={<AnalyticsPage orders={orders} />} />
          <Route path="/commandes" element={<Navigate to="/commandes/a-confirmer" replace />} />
          <Route path="/commandes/:tab" element={<OrdersRoute orders={orders} setOrdersWithSync={setOrdersWithSync} isLoading={isLoading} onDeleteOrder={(id) => { setOrders(prev => prev.filter(o => o.id !== id)); deleteOrderFromSupabase(id); }} currentUser={session?.user?.email || 'inconnu'} unreserveDeletedIds={unreserveDeletedIds} />} />
          <Route path="/liste-colis" element={<ListeColisPage orders={orders} setOrders={setOrdersWithSync} isLoading={isLoading} onDeleteOrder={(id) => { setOrders(prev => prev.filter(o => o.id !== id)); deleteOrderFromSupabase(id); }} fetchDeletedOrders={fetchDeletedOrders} restoreOrder={restoreOrder} purgeOrder={purgeOrder} />} />
          <Route path="/import-sheets" element={<GoogleSheetsPage orders={orders} setOrders={setOrdersWithSync} />} />
          <Route path="/stock" element={<PermGate perm="stock"><StockPage /></PermGate>} />
          <Route path="/colis-retours" element={<PermGate perm="liste_colis"><ColisRetoursPage orders={orders} setOrders={setOrdersWithSync} /></PermGate>} />
          <Route path="/colis-danger" element={<PermGate perm="liste_colis"><ColisDangerPage orders={orders} setOrders={setOrdersWithSync} /></PermGate>} />
          <Route path="/ma-marchandise" element={<PermGate perm="stock"><MaMarchandisePage orders={orders} /></PermGate>} />
          <Route path="/fournisseur" element={<PermGate perm="stock"><FournisseurPage /></PermGate>} />
          <Route path="/voiture" element={<PermGate perm="voiture"><VoiturePage /></PermGate>} />
          {/* Une route par plateforme d'affiliation : la page est la même, seule
              la plateforme change. Les déclarer à la main revenait à en oublier
              une à chaque ajout. */}
          {AFFILIATE_LIST.map(p => (
            <Route
              key={p.key}
              path={p.path}
              element={<ChicAffiliatePage platform={p.key} orders={orders} setOrders={setOrdersWithSync} onDeleteOrder={(id) => { setOrders(prev => prev.filter(o => o.id !== id)); deleteOrderFromSupabase(id); }} currentUser={session?.user?.email || 'inconnu'} />}
            />
          ))}
          <Route path="/ramassage" element={<Navigate to="/ramassage/scanner" replace />} />
          <Route path="/ramassage/scanner" element={<PermGate perm="ramassage"><RamassagePage orders={orders} setOrders={setOrdersWithSync} /></PermGate>} />
          <Route path="/ramassage/bons" element={<PermGate perm="ramassage"><RamassagePage orders={orders} setOrders={setOrdersWithSync} /></PermGate>} />
          <Route path="/ramassage/bon/:bonId" element={<PermGate perm="ramassage"><RamassagePage orders={orders} setOrders={setOrdersWithSync} /></PermGate>} />
          <Route path="/retour" element={<Navigate to="/retour/scanner" replace />} />
          <Route path="/retour/scanner" element={<PermGate perm="retour"><RetourPage orders={orders} setOrders={setOrdersWithSync} /></PermGate>} />
          <Route path="/retour/bons" element={<PermGate perm="retour"><RetourPage orders={orders} setOrders={setOrdersWithSync} /></PermGate>} />
          <Route path="/retour/bon/:bonId" element={<PermGate perm="retour"><RetourPage orders={orders} setOrders={setOrdersWithSync} /></PermGate>} />
          <Route path="/factures" element={<PermGate perm="factures"><FacturesPage orders={orders} setOrders={setOrdersWithSync} /></PermGate>} />
          <Route path="/profit" element={<PermGate perm="profit"><ProfitPage orders={orders} setOrders={setOrdersWithSync} /></PermGate>} />
          <Route path="/auto-entrepreneur" element={<PermGate perm="profit"><AutoEntrepreneurPage orders={orders} /></PermGate>} />
          <Route path="/etats" element={<PermGate perm="etats"><EtatsPage /></PermGate>} />
          <Route path="/livraison" element={<PermGate perm="livraison"><LivraisonPage /></PermGate>} />
          <Route path="/moderateurs" element={<ModeratorsPage />} />
          <Route path="/reglage" element={<PermGate perm="reglages"><SettingsPage orders={orders} setOrders={setOrdersWithSync} /></PermGate>} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
        </EspaceLivreur>
        </div>
        </Suspense>
        </ErrorBoundary>
        </div>
      </main>
      <IOSInstallPrompt />
      <OfflineBanner />
      <PWAUpdateBanner />
    </div>
    </PermissionsProvider>
    </ToastProvider>
  );
}
