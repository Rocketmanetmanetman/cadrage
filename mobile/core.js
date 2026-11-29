// Cadrage mobile (Phase 9b) — LOGIQUE PURE, sans état, sans IndexedDB.
//
// Ces fonctions produisent des fichiers de lots STRICTEMENT conformes au
// contrat figé en 9a (CLAUDE.md §3-47 ; côté PC : src-tauri/src/sync.rs
// est_nom_de_lot / db/mod.rs LotJson) : le PC lit `lot *.json` ET
  // `budget lot *.json` — il a appris les deux formes AVANT ce changement,
// exige format:"cadrage-lot" et version:1, montants en CENTIMES, dates
// ISO AAAA-MM-JJ, clé de cible technique (env:<id> | provisions |
// proj:<id>). Isolées ici pour être testables sans navigateur complet.
window.Core = (function () {
  'use strict';

  // --- Dates (heure LOCALE du téléphone) ---
  const pad2 = (n) => String(n).padStart(2, '0');
  // AAAA-MM-JJ d'un objet Date (défaut : aujourd'hui).
  function dateISO(d) {
    const x = d || new Date();
    return `${x.getFullYear()}-${pad2(x.getMonth() + 1)}-${pad2(x.getDate())}`;
  }
  // Horodatage lisible « instant réel » (champ cree_le / genere_le).
  function horodatage(d) {
    const x = d || new Date();
    return `${dateISO(x)} ${pad2(x.getHours())}:${pad2(x.getMinutes())}:${pad2(x.getSeconds())}`;
  }
  // « JJ/MM/AAAA » pour l'affichage.
  function dateFr(iso) {
    const p = String(iso || '').split('-');
    return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : String(iso || '');
  }
  // Validité d'une date ISO AAAA-MM-JJ (mêmes bornes que le backend PC).
  function dateValide(iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return false;
    const [a, m, j] = iso.split('-').map(Number);
    if (m < 1 || m > 12 || j < 1 || j > 31) return false;
    const dim = [31, (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return j <= dim[m - 1];
  }

  // --- Montants (saisie fr → centimes entiers) ---
  // « 12,50 » ou « 12.5 » → 1250. Jamais de flottant conservé.
  function parseCents(saisie) {
    const s = String(saisie == null ? '' : saisie).replace(/\s| /g, '').replace(',', '.');
    if (s === '' || s === '.') return 0;
    const n = Math.round(parseFloat(s) * 100);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }
  // Centimes → « 12,50 € » (fr-FR : virgule décimale, espace insécable U+00A0 avant le €, signe moins U+2212 si négatif).
  function euros(cents, decimals) {
    const dec = decimals == null ? 2 : decimals;
    const neg = cents < 0;
    const v = Math.abs(cents) / 100;
    const s = v.toLocaleString('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    return `${neg ? '−' : ''}${s} €`;
  }

  // --- UUID (identifiant unique d'une saisie / note / lot) ---
  // crypto.randomUUID() est disponible en contexte sécurisé (HTTPS),
  // ce qui est le cas d'une PWA installée. Repli très improbable au cas où.
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  }

  // --- Fichier de lot (contrat 9a) ---
  // Nom : `budget lot AAAA-MM-JJ HHhMMmSS <6 hex>.json` (ordre alphabétique =
  // chronologique ; le PC ne reconnaît QUE ce motif). Le suffixe hex vient
  // de l'UUID du lot → collision impossible même deux envois la même seconde.
  function lotFilename(lotUuid, d) {
    const x = d || new Date();
    const hex = String(lotUuid || '').replace(/[^0-9a-f]/gi, '').slice(0, 6).toLowerCase().padEnd(6, '0');
    const horo = `${x.getFullYear()}-${pad2(x.getMonth() + 1)}-${pad2(x.getDate())} ${pad2(x.getHours())}h${pad2(x.getMinutes())}m${pad2(x.getSeconds())}`;
    return `budget lot ${horo} ${hex}.json`;
  }

  // Construit l'OBJET lot conforme au contrat à partir de saisies + notes.
  // `saisies` : [{uuid, type, montant_cents, date, libelle, cible, cible_nom, cree_le}]
  // `notes`   : [{uuid, date, texte, cree_le}]
  // Les champs sont recopiés tels quels (les enregistrements sont déjà au
  // bon format côté stockage) ; on garantit juste la présence de l'en-tête.
  function buildLot(saisies, notes, lotUuid, genereLe, retraits) {
    const r = (retraits || []).map((x) => ({ uuid: x.uuid, statut: x.statut === 'remplacee' ? 'remplacee' : 'annulee', par: x.par || null, le: x.le || null }));
    const lot = {
      format: 'cadrage-lot',
      // Version 2 (§3-57e) : ajoute le champ `especes` par saisie. Le PC
      // 0.5.0+ lit les v1 ET v2 ; un vieux PC signale une v2 « fichier
      // illisible » au lieu d'intégrer la saisie SANS son marqueur liquide
      // et de fausser les comptes en silence — c'est le but de la version.
      // Version 3 (29-11-26) : le lot porte des RETRAITS — des lignes déjà
      // parties, annulées ou corrigées sur le téléphone. Un PC qui ne les
      // comprendrait pas compterait la dépense deux fois : il doit refuser
      // le lot. La v3 n'est écrite QUE si le lot porte des retraits ; sinon
      // il reste en v2, lisible par tout PC à jour depuis juillet.
      version: r.length ? 3 : 2,
      lot: lotUuid || uuid(),
      genere_le: genereLe || horodatage(),
      saisies: (saisies || []).map((s) => ({
        uuid: s.uuid,
        type: s.type,               // "depense" | "avance"
        montant_cents: s.montant_cents,
        date: s.date,               // AAAA-MM-JJ (comptable)
        libelle: s.libelle || null,
        cible: s.cible,             // env:<id> | provisions | proj:<id>
        cible_nom: s.cible_nom || null,
        especes: s.especes === true, // « Payé en espèces » (§3-54/§3-57)
        cree_le: s.cree_le || null, // instant réel de la saisie
      })),
      notes: (notes || []).map((n) => ({
        uuid: n.uuid,
        date: n.date,
        texte: n.texte,
        cree_le: n.cree_le || null,
      })),
    };
    if (r.length) lot.retraits = r;
    return lot;
  }

  // JSON indenté (lisible au Bloc-notes, comme le référentiel du PC).
  function lotJson(lot) {
    return JSON.stringify(lot, null, 2);
  }

  // --- Référentiel des cibles (cibles.json produit par le PC) ---
  // Validé exactement comme le PC valide un lot : format + version.
  // Retourne { ok, cibles, genere_le, erreur }.
  function parseReferentiel(texte) {
    let doc;
    try { doc = JSON.parse(texte); }
    catch { return { ok: false, erreur: 'Fichier illisible (pas un JSON valide).' }; }
    if (!doc || doc.format !== 'cadrage-cibles') {
      return { ok: false, erreur: 'Ce fichier n’est pas une liste de cibles Budget.' };
    }
    if (doc.version !== 1) {
      // Version inconnue : signalé, jamais bloquant pour consulter la file
      // (tolérance §3-47f, symétrique du PC).
      return { ok: false, erreur: `Version de liste inconnue (v${doc.version}). Mets l’application à jour.`, versionInconnue: true };
    }
    const cibles = Array.isArray(doc.cibles) ? doc.cibles.filter((c) => c && c.cle && c.nom) : [];
    // 29-11-26 — champs ADDITIFS d'un PC 0.16.0+ : ce qu'il a intégré et
    // rejeté. Absents (vieux PC) = null : le téléphone n'affiche alors
    // aucun montant, plutôt que d'en inventer un.
    const liste = (x) => (Array.isArray(x) ? x.filter((u) => typeof u === 'string') : null);
    return { ok: true, cibles, genere_le: doc.genere_le || null, integrees: liste(doc.integrees), rejetees: liste(doc.rejetees) };
  }

  // Filtre les cibles selon le type sélectionné — le téléphone OBÉIT aux
  // drapeaux du référentiel sans connaître les règles métier (§3-47a).
  function ciblesPourType(cibles, type) {
    const drapeau = type === 'avance' ? 'pour_avance' : 'pour_depense';
    const gardees = (cibles || []).filter((c) => c[drapeau] === true);
    // v22 — LA CIBLE PAR DÉFAUT PASSE EN TÊTE. C'est le PC qui la désigne
    // (drapeau `defaut` du référentiel) : le téléphone n'a aucune règle à
    // connaître, et une liste ancienne (sans le drapeau) garde exactement
    // l'ordre d'avant. Jamais un projet : il doit rester après le
    // séparateur qui le sépare des enveloppes.
    const i = gardees.findIndex((c) => c.defaut === true && c.genre !== 'projet');
    if (i > 0) gardees.unshift(gardees.splice(i, 1)[0]);
    return gardees;
  }

  // La cible que le téléphone coche d'office, ou null. Même règle que
  // ci-dessus : elle doit être permise pour le type courant.
  function cibleDefaut(cibles, type) {
    return ciblesPourType(cibles, type).find((c) => c.defaut === true && c.genre !== 'projet') || null;
  }

  // « Payé en espèces » possible sur cette cible ? (§3-57e) Le téléphone
  // obéit au drapeau `pour_especes` du référentiel — une liste ANCIENNE
  // (sans le drapeau) = case masquée partout, aucun risque.
  function especesPossible(cible) {
    return !!(cible && cible.pour_especes === true);
  }

  // --- Code de liaison avec le relais (29-11-2026) ---
  // Fabriqué par codeDeLiaison() dans le script Google (relais/relais.gs) :
  // « RELAIS-BUDGET-1: » + base64 « web-safe » de {"url":…,"cle":…}.
  // Collé UNE fois sur le téléphone. Les espaces et retours à la ligne
  // qu'une appli de notes aurait pu glisser dedans sont ignorés.
  // Retourne { ok, url, secret } ou { ok:false, erreur }.
  const PREFIXE_LIAISON = 'RELAIS-BUDGET-1:';
  function parseCodeLiaison(texte) {
    const brut = String(texte == null ? '' : texte).replace(/\s+/g, '');
    if (!brut.startsWith(PREFIXE_LIAISON)) {
      return { ok: false, erreur: 'Ce n’est pas un code de liaison Budget (il commence par RELAIS-BUDGET-1:).' };
    }
    const abime = { ok: false, erreur: 'Code de liaison abîmé — recopie-le en entier.' };
    let o;
    try {
      let b = brut.slice(PREFIXE_LIAISON.length).replace(/-/g, '+').replace(/_/g, '/');
      while (b.length % 4) b += '=';
      const octets = Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
      o = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(octets));
    } catch { return abime; }
    // L'adresse ne peut être QUE celle d'une application Web Google : un
    // code trafiqué ne peut pas envoyer tes saisies ailleurs.
    if (!o || typeof o.url !== 'string' || !/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(o.url)) return abime;
    if (typeof o.cle !== 'string' || !/^[0-9a-f]{64}$/.test(o.cle)) return abime;
    return { ok: true, url: o.url, secret: o.cle };
  }

  // La liste reçue du PC remplace-t-elle celle du téléphone ? Oui si le
  // téléphone n'en a pas, ou si elle est DIFFÉRENTE.
  // ⚠️ « Différente », pas « plus récente » (29-11-26) : le PC ne réécrit sa
  // liste que quand elle change, et le relais rend toujours la dernière.
  // Comparer les heures ferait refuser, une heure durant, toute liste
  // écrite juste après le passage à l'heure d'hiver (02:59 puis 02:00).
  function listeAPrendre(genereLeLocal, genereLeRecu) {
    if (!genereLeRecu) return false;
    if (!genereLeLocal) return true;
    return String(genereLeRecu) !== String(genereLeLocal);
  }

  // La liste reçue doit-elle remplacer celle qu'on garde ? Oui si elle est
  // différente (ci-dessus) — ET AUSSI si c'est la même, mais qu'une version
  // plus ancienne de l'appli l'a rangée en laissant tomber une partie.
  // ⚠️ Défaut vu sur le vrai téléphone le 29-11-26 : la v7 avait reçu la
  // liste du PC (avec les montants) sans savoir garder les listes
  // « intégrées / rejetées » ; la v8, voyant la même heure, ne la relisait
  // pas — et n'affichait donc aucun montant.
  function listeARemplacer(actuelle, recue) {
    if (!recue) return false;
    if (!actuelle) return true;
    if (listeAPrendre(actuelle.genere_le, recue.genere_le)) return true;
    return !Array.isArray(actuelle.integrees) && Array.isArray(recue.integrees);
  }

  // --- Ce qu'il reste dans chaque enveloppe (D2, 29-11-26) ---
  // Montant du PC (`restant_cents`, le chiffre de la carte du Tableau de
  // bord) MOINS les saisies du téléphone qui visent cette enveloppe et que
  // le PC n'a ni intégrées ni rejetées — parties ou pas encore. Dépenses et
  // avances comptent ; `saisies` ne doit contenir QUE les lignes vivantes
  // (ni annulées, ni remplacées).
  // ⚠️ AUCUNE RÈGLE MÉTIER : une soustraction, rien d'autre. Liste sans
  // montant ou sans listes d'identifiants (vieux PC) → null partout : on
  // n'affiche rien plutôt que d'inventer.
  // Rend { montants: { cle: cents|null }, nonValidees: n }.
  function restantsAffiches(ref, saisies) {
    const montants = {};
    const listes = ref && Array.isArray(ref.integrees) && Array.isArray(ref.rejetees);
    const connues = listes ? new Set([...ref.integrees, ...ref.rejetees]) : null;
    const attente = (saisies || []).filter((s) => connues && !connues.has(s.uuid));
    for (const c of (ref && ref.cibles) || []) {
      if (!listes || typeof c.restant_cents !== 'number') { montants[c.cle] = null; continue; }
      montants[c.cle] = attente.filter((s) => s.cible === c.cle)
        .reduce((t, s) => t - (s.montant_cents || 0), c.restant_cents);
    }
    return { montants, nonValidees: listes ? attente.length : 0 };
  }

  // État d'une ligne du téléphone, pour l'afficher et savoir si elle se
  // corrige encore ici : 'attente' (pas partie), 'partie' (partie, pas
  // encore validée), 'validee' / 'rejetee' (le PC l'a traitée), ou
  // 'inconnu' (partie, mais le PC ne publie pas encore ses listes).
  function etatLigne(uuid, envoyes, ref) {
    if (!envoyes || !envoyes.has(uuid)) return 'attente';
    if (!ref || !Array.isArray(ref.integrees) || !Array.isArray(ref.rejetees)) return 'inconnu';
    if (ref.integrees.includes(uuid)) return 'validee';
    if (ref.rejetees.includes(uuid)) return 'rejetee';
    return 'partie';
  }
  // Règle du 29-11-26 (choix 1-A) : modifiable tant que le PC ne
  // l'a ni intégrée ni rejetée. Sans ses listes, seulement avant l'envoi.
  const modifiable = (etat) => etat === 'attente' || etat === 'partie';

  // --- Libellés habituels (D3, 29-11-26) ---
  // Jusqu'à `max` libellés déjà utilisés pour cette cible : les plus
  // fréquents d'abord, puis les plus récents. Sans tenir compte des
  // majuscules (on montre la graphie la plus récente). `saisies` = lignes
  // vivantes seulement (ni annulées, ni remplacées).
  function libellesHabituels(saisies, cible, max) {
    const n = max == null ? 6 : max;
    const groupes = new Map();
    for (const s of saisies || []) {
      if (s.cible !== cible || !s.libelle || !String(s.libelle).trim()) continue;
      const texte = String(s.libelle).trim();
      const cle = texte.toLocaleLowerCase('fr-FR');
      const rang = Number(s.seq) || 0;
      const g = groupes.get(cle) || { texte, fois: 0, rang: -1 };
      g.fois += 1;
      if (rang >= g.rang) { g.rang = rang; g.texte = texte; }
      groupes.set(cle, g);
    }
    return [...groupes.values()]
      .sort((a, b) => b.fois - a.fois || b.rang - a.rang)
      .slice(0, n)
      .map((g) => g.texte);
  }

  return {
    dateISO, horodatage, dateFr, dateValide,
    parseCents, euros, uuid,
    lotFilename, buildLot, lotJson,
    parseReferentiel, ciblesPourType, cibleDefaut, especesPossible,
    parseCodeLiaison, listeAPrendre, listeARemplacer,
    restantsAffiches, etatLigne, modifiable, libellesHabituels,
  };
})();
