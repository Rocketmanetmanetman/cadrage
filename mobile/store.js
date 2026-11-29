// Cadrage mobile (Phase 9b) — STOCKAGE LOCAL (IndexedDB).
//
// Invariant absolu de la 9b : AUCUNE saisie enregistrée ne peut être
// perdue. IndexedDB, en mode persistant, survit aux redémarrages du
// téléphone et aux mises à jour de la PWA (le stockage est indépendant
// du service worker). File APPEND-ONLY : une ligne enregistrée n'est
// jamais modifiée ni supprimée — seul un marqueur d'envoi est ajouté à
// part (magasin `envois`). On ne purge JAMAIS : la restauration
// auto-réparante du PC (§3-47b) suppose que le téléphone garde tout.
window.Store = (function () {
  'use strict';

  // ⚠️ LE NOM DE LA BASE NE CHANGE JAMAIS, même quand l'application est
  // renommée : le renommer effacerait toute la file locale (§3-67m — on
  // renomme ce qui s'affiche, jamais ce qui identifie).
  const DB_NOM = 'cadrage-mobile';
  const DB_VERSION = 2;
  let _db = null;

  // Ouverture + création des magasins (migration additive uniquement).
  function ouvrir() {
    if (_db) return Promise.resolve(_db);
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NOM, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        // saisies / notes : contenu écrit UNE SEULE FOIS, clé = UUID.
        if (!db.objectStoreNames.contains('saisies')) {
          db.createObjectStore('saisies', { keyPath: 'uuid' });
        }
        if (!db.objectStoreNames.contains('notes')) {
          db.createObjectStore('notes', { keyPath: 'uuid' });
        }
        // envois : marqueur append-only { uuid, lot, envoye_le }.
        // « En attente d'envoi » = uuid ABSENT de ce magasin.
        if (!db.objectStoreNames.contains('envois')) {
          db.createObjectStore('envois', { keyPath: 'uuid' });
        }
        // meta : référentiel des cibles + petits réglages (clé libre).
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'cle' });
        }
        // v2 — statuts : { uuid, statut:'remplacee'|'annulee', par, le }.
        //
        // ⚠️ CORRIGER N'EFFACE RIEN. Une saisie n'est jamais réécrite : la
        // version corrigée est une LIGNE NEUVE (nouvel UUID) et l'ancienne
        // reçoit ici un statut qui l'exclut de tous les envois — « Tout
        // renvoyer » compris, sinon une saisie corrigée reviendrait en
        // double après une restauration du PC (§3-47b).
        if (!db.objectStoreNames.contains('statuts')) {
          db.createObjectStore('statuts', { keyPath: 'uuid' });
        }
      };
      req.onsuccess = () => { _db = req.result; resolve(_db); };
      req.onerror = () => reject(req.error);
    });
  }

  // Transaction utilitaire → Promise sur la fin de transaction.
  function tx(magasins, mode, travail) {
    return ouvrir().then((db) => new Promise((resolve, reject) => {
      const t = db.transaction(magasins, mode);
      let resultat;
      t.oncomplete = () => resolve(resultat);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error('Transaction annulée'));
      resultat = travail(t);
    }));
  }

  const toArray = (store) => new Promise((resolve, reject) => {
    const out = [];
    const req = store.openCursor();
    req.onsuccess = () => {
      const cur = req.result;
      if (cur) { out.push(cur.value); cur.continue(); } else resolve(out);
    };
    req.onerror = () => reject(req.error);
  });

  // --- Demande de stockage PERSISTANT (à l'abri de tout nettoyage auto) ---
  // À appeler sur un geste utilisateur ; Chrome l'accorde presque toujours
  // à une PWA installée. Idempotent, sans effet si déjà persistant.
  async function demanderPersistance() {
    try {
      if (!navigator.storage || !navigator.storage.persist) return { supporte: false };
      const deja = await navigator.storage.persisted();
      if (deja) return { supporte: true, persistant: true };
      const ok = await navigator.storage.persist();
      return { supporte: true, persistant: ok };
    } catch { return { supporte: false }; }
  }

  // --- Écritures (append-only) ---
  // Ajoute une saisie. `add` échoue si l'UUID existe déjà → jamais d'écrasement.
  async function ajouterSaisie(saisie) {
    await tx('saisies', 'readwrite', (t) => t.objectStore('saisies').add(saisie));
    return saisie;
  }
  async function ajouterNote(note) {
    await tx('notes', 'readwrite', (t) => t.objectStore('notes').add(note));
    return note;
  }

  // --- Lectures ---
  const listerSaisies = () => ouvrir().then((db) =>
    toArray(db.transaction('saisies', 'readonly').objectStore('saisies')));
  const listerNotes = () => ouvrir().then((db) =>
    toArray(db.transaction('notes', 'readonly').objectStore('notes')));
  const listerEnvois = () => ouvrir().then((db) =>
    toArray(db.transaction('envois', 'readonly').objectStore('envois')));

  const listerStatuts = () => ouvrir().then((db) =>
    toArray(db.transaction('statuts', 'readonly').objectStore('statuts')));

  // Ensemble des UUID déjà envoyés (pour calculer « en attente »).
  async function uuidsEnvoyes() {
    const envois = await listerEnvois();
    return new Set(envois.map((e) => e.uuid));
  }

  // UUID remplacés ou annulés : ils ne partent PLUS JAMAIS, nulle part.
  async function uuidsMorts() {
    const statuts = await listerStatuts();
    return new Set(statuts.map((s) => s.uuid));
  }

  // Saisies + notes NON encore envoyées, triées par ordre d'insertion (seq).
  async function enAttente() {
    const [saisies, notes, envoyes, morts] = await Promise.all(
      [listerSaisies(), listerNotes(), uuidsEnvoyes(), uuidsMorts()]);
    const tri = (a, b) => (a.seq || 0) - (b.seq || 0);
    const vivant = (x) => !envoyes.has(x.uuid) && !morts.has(x.uuid);
    return { saisies: saisies.filter(vivant).sort(tri), notes: notes.filter(vivant).sort(tri) };
  }

  // Tout l'historique (pour « Tout renvoyer » — auto-réparation §3-47b).
  //
  // ⚠️ LES REMPLACÉES ET LES ANNULÉES EN SONT EXCLUES, elles aussi : ce
  // bouton sert à réparer un PC restauré, pas à ressusciter une saisie que
  // tu as corrigée. Les inclure remettrait le doublon que la correction
  // venait justement d'éviter.
  async function tout() {
    const [saisies, notes, morts] = await Promise.all([listerSaisies(), listerNotes(), uuidsMorts()]);
    const tri = (a, b) => (a.seq || 0) - (b.seq || 0);
    const vivant = (x) => !morts.has(x.uuid);
    return { saisies: saisies.filter(vivant).sort(tri), notes: notes.filter(vivant).sort(tri) };
  }

  // Tout l'historique en une lecture (29-11-26) : les lignes, ce qui est
  // parti, et ce qui est mort (annulé / remplacé).
  async function historique() {
    const [saisies, notes, envoyes, statuts] = await Promise.all(
      [listerSaisies(), listerNotes(), uuidsEnvoyes(), listerStatuts()]);
    const tri = (a, b) => (a.seq || 0) - (b.seq || 0);
    return { saisies: saisies.sort(tri), notes: notes.sort(tri), envoyes, statuts, morts: new Set(statuts.map((s) => s.uuid)) };
  }

  // Les RETRAITS à faire voyager jusqu'au PC (lot v3, 29-11-26) : une ligne
  // annulée ou remplacée ALORS QU'ELLE ÉTAIT DÉJÀ PARTIE. Celle corrigée
  // avant l'envoi n'est jamais partie : le PC n'a rien à oublier. Un retrait
  // envoyé est marqué au magasin `envois` sous la clé « retrait:<uuid> »
  // (append-only, comme le reste). « Tout renvoyer » les renvoie tous.
  async function retraitsAEnvoyer(source) {
    const [envoyes, statuts] = await Promise.all([uuidsEnvoyes(), listerStatuts()]);
    return statuts.filter((s) => envoyes.has(s.uuid)
      && (source === 'tout' || !envoyes.has('retrait:' + s.uuid)));
  }

  // Marque une ligne remplacée par une version corrigée (ou annulée, sans
  // remplaçante). Écriture APPEND-ONLY : la ligne d'origine reste intacte.
  async function marquerStatut(uuid, statut, par) {
    await tx('statuts', 'readwrite', (t) =>
      t.objectStore('statuts').put({ uuid, statut, par: par || null, le: Core.horodatage() }));
  }

  // Marque une liste d'UUID comme envoyés dans le lot `lot` (append-only).
  async function marquerEnvoyes(uuids, lot, envoyeLe) {
    await tx('envois', 'readwrite', (t) => {
      const store = t.objectStore('envois');
      for (const u of uuids) store.put({ uuid: u, lot, envoye_le: envoyeLe });
    });
  }

  // --- Référentiel des cibles (mémorisé pour survivre à la fermeture) ---
  // `integrees` / `rejetees` (29-11-26) : ce que le PC a déjà traité — null
  // si la liste vient d'un PC qui ne les publie pas encore.
  async function enregistrerReferentiel(cibles, genereLe, integrees, rejetees) {
    await tx('meta', 'readwrite', (t) =>
      t.objectStore('meta').put({
        cle: 'referentiel', cibles, genere_le: genereLe, charge_le: Core.horodatage(),
        integrees: Array.isArray(integrees) ? integrees : null,
        rejetees: Array.isArray(rejetees) ? rejetees : null,
      }));
  }
  function lireReferentiel() {
    return ouvrir().then((db) => new Promise((resolve) => {
      const req = db.transaction('meta', 'readonly').objectStore('meta').get('referentiel');
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    }));
  }

  // --- Petits réglages du magasin `meta` (29-11-2026) ---
  // « liaison » : { cle, url, secret, lie_le } — le code de liaison décodé.
  //   Gardé ICI seulement : jamais dans le code, jamais réaffiché.
  // « echange » : { cle, ok_le, echec_le, echec } — dernier échange réussi
  //   avec le relais, et dernier échec (effacé au succès suivant).
  // ⚠️ Ce ne sont PAS des données de suivi : « Oublier » efface la liaison.
  // Les saisies, notes, envois et statuts, eux, ne sont jamais effacés.
  function lireMeta(cle) {
    return ouvrir().then((db) => new Promise((resolve) => {
      const req = db.transaction('meta', 'readonly').objectStore('meta').get(cle);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    }));
  }
  async function ecrireMeta(obj) {
    await tx('meta', 'readwrite', (t) => t.objectStore('meta').put(obj));
  }
  async function effacerMeta(cle) {
    await tx('meta', 'readwrite', (t) => t.objectStore('meta').delete(cle));
  }

  // Compteur monotone d'insertion (ordre stable des lots), persisté.
  async function prochaineSeq() {
    const db = await ouvrir();
    return new Promise((resolve, reject) => {
      const t = db.transaction('meta', 'readwrite');
      const store = t.objectStore('meta');
      const req = store.get('seq');
      req.onsuccess = () => {
        const n = (req.result && req.result.valeur || 0) + 1;
        store.put({ cle: 'seq', valeur: n });
        t.oncomplete = () => resolve(n);
      };
      req.onerror = () => reject(req.error);
    });
  }

  return {
    ouvrir, demanderPersistance,
    ajouterSaisie, ajouterNote,
    listerSaisies, listerNotes, enAttente, tout,
    listerStatuts, marquerStatut, uuidsEnvoyes,
    marquerEnvoyes, historique, retraitsAEnvoyer,
    enregistrerReferentiel, lireReferentiel,
    lireMeta, ecrireMeta, effacerMeta,
    prochaineSeq,
  };
})();
