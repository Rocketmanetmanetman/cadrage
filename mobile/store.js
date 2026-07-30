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

  const DB_NOM = 'cadrage-mobile';
  const DB_VERSION = 1;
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

  // Ensemble des UUID déjà envoyés (pour calculer « en attente »).
  async function uuidsEnvoyes() {
    const envois = await listerEnvois();
    return new Set(envois.map((e) => e.uuid));
  }

  // Saisies + notes NON encore envoyées, triées par ordre d'insertion (seq).
  async function enAttente() {
    const [saisies, notes, envoyes] = await Promise.all([listerSaisies(), listerNotes(), uuidsEnvoyes()]);
    const tri = (a, b) => (a.seq || 0) - (b.seq || 0);
    return {
      saisies: saisies.filter((s) => !envoyes.has(s.uuid)).sort(tri),
      notes: notes.filter((n) => !envoyes.has(n.uuid)).sort(tri),
    };
  }

  // Tout l'historique (pour « Tout renvoyer » — auto-réparation §3-47b).
  async function tout() {
    const [saisies, notes] = await Promise.all([listerSaisies(), listerNotes()]);
    const tri = (a, b) => (a.seq || 0) - (b.seq || 0);
    return { saisies: saisies.sort(tri), notes: notes.sort(tri) };
  }

  // Marque une liste d'UUID comme envoyés dans le lot `lot` (append-only).
  async function marquerEnvoyes(uuids, lot, envoyeLe) {
    await tx('envois', 'readwrite', (t) => {
      const store = t.objectStore('envois');
      for (const u of uuids) store.put({ uuid: u, lot, envoye_le: envoyeLe });
    });
  }

  // --- Référentiel des cibles (mémorisé pour survivre à la fermeture) ---
  async function enregistrerReferentiel(cibles, genereLe) {
    await tx('meta', 'readwrite', (t) =>
      t.objectStore('meta').put({ cle: 'referentiel', cibles, genere_le: genereLe, charge_le: Core.horodatage() }));
  }
  function lireReferentiel() {
    return ouvrir().then((db) => new Promise((resolve) => {
      const req = db.transaction('meta', 'readonly').objectStore('meta').get('referentiel');
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    }));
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
    marquerEnvoyes,
    enregistrerReferentiel, lireReferentiel,
    prochaineSeq,
  };
})();
