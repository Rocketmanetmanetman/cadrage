// Cadrage mobile (Phase 9b) — interface. Écran unique de saisie rapide,
// bloc-notes, indicateur d'état. Le téléphone IGNORE le temps de l'app
// (pas de solde, pas de mois clôturé) : le PC arbitre tout à la revue.
// Modales maison uniquement (§3-37). Fonctionne 100 % hors-ligne.
(function () {
  'use strict';

  // Icônes SVG minimalistes (stroke), viewBox 24. Cohérentes avec l'app PC.
  const P = {
    cart: '<circle cx="9" cy="20" r="1.4"/><circle cx="17" cy="20" r="1.4"/><path d="M3 4h2l2.2 11h10l2-8H6"/>',
    wallet: '<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M16 12h3"/><path d="M3 8h14a2 2 0 0 1 2 2"/>',
    jar: '<path d="M7 3h10M8 3v2.5C8 6.5 6.5 7 6.5 9v9a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2V9c0-2-1.5-2.5-1.5-3.5V3"/><path d="M6.5 12h11"/>',
    envelope: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M4 7l8 6 8-6"/>',
    flag: '<path d="M6 21V4"/><path d="M6 4h11l-2 3.5L17 11H6"/>',
    cloudoff: '<path d="M3 3l18 18"/><path d="M7.5 8A5 5 0 0 1 17 9.5a3.5 3.5 0 0 1 1 6.8"/><path d="M6.5 19h9"/>',
    check: '<path d="M4 12l5 5L20 6"/>',
    send: '<path d="M4 12l16-7-7 16-2.5-6.5L4 12z"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M3.5 9h17M8 3v4M16 3v4"/>',
    note: '<path d="M6 3h9l4 4v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M14 3v5h5M8 13h8M8 17h5"/>',
  };
  const svg = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${P[k] || ''}</svg>`;
  // Icône d'une cible du référentiel (icone null = projet → drapeau).
  const svgCible = (c) => svg(c.icone && P[c.icone] ? c.icone : (c.genre === 'projet' ? 'flag' : 'envelope'));

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[x]));
  const auj = () => Core.dateISO();

  // État de l'écran.
  const S = {
    ref: null,            // { cibles, genere_le, charge_le } ou null
    mode: 'saisie',       // 'saisie' | 'note'
    type: 'depense',      // 'depense' | 'avance'
    montant: '',          // saisie brute (string)
    cible: null,          // clé technique sélectionnée
    especes: false,       // « Payé en espèces » (§3-57e) — remis à faux après chaque saisie
    date: auj(),
    libelle: '',
    note: '',
    noteDate: auj(),
    enAttente: 0,
    toutEnvoye: true,
    // Correction d'une saisie pas encore envoyée : UUID de la ligne que la
    // prochaine validation viendra REMPLACER (elle ne sera jamais réécrite).
    remplace: null,
    // Contenu de l'écran « En attente d'envoi » (chargé à son ouverture).
    // Historique local (29-11-26) : lignes, envois, statuts — d'où se
    // calculent les montants, les libellés habituels et l'état de chaque
    // ligne (écran « Mes saisies »).
    hist: null,
    attenteDetail: null,  // { lignes, retraits } en attente d'envoi
    cal: null,            // { annee, mois, pour: 'saisie'|'note' } si calendrier ouvert
    confirm: null,        // données de l'overlay de confirmation
    // Liaison avec le PC par le relais Google (29-11-2026).
    liaison: null,        // { url, secret, lie_le } ou null (= comme avant)
    echange: null,        // { ok_le, echec_le, echec, refus } — dernier échange
    refEnAttente: null,   // liste reçue, posée au prochain redessin
    envoiManuel: false,   // « Envoyer maintenant » en cours
    codeSaisi: '',        // le code collé, avant le test
  };

  const root = () => document.getElementById('app');

  // Cible sélectionnée (objet) dans le référentiel filtré.
  function cibleObj() {
    if (!S.ref || !S.cible) return null;
    return S.ref.cibles.find((c) => c.cle === S.cible) || null;
  }
  function ciblesVisibles() {
    return S.ref ? Core.ciblesPourType(S.ref.cibles, S.type) : [];
  }

  // v22 — LA CIBLE PAR DÉFAUT EST COCHÉE D'OFFICE : à l'ouverture, après
  // chaque enregistrement, et au changement de type. C'est le PC qui la
  // désigne ; sans elle (liste ancienne, ou aucun choix côté PC), rien
  // n'est coché — le comportement d'avant, à l'identique.
  function poserCibleDefaut() {
    if (S.cible || !S.ref) return;
    const d = Core.cibleDefaut(S.ref.cibles, S.type);
    if (d) S.cible = d.cle;
  }

  // Une liste reçue du PC n'est posée qu'au redessin : changer les cibles
  // sous les doigts (récap ouvert, frappe en cours) ferait perdre la saisie.
  function appliquerListeEnAttente() {
    if (!S.refEnAttente) return;
    S.ref = S.refEnAttente;
    S.refEnAttente = null;
    if (S.cible && !S.ref.cibles.find((c) => c.cle === S.cible)) S.cible = null;
    poserCibleDefaut();
  }

  // --- Rendu ---
  function render() {
    appliquerListeEnAttente();
    const scroll = document.querySelector('.chips');
    const sx = scroll ? scroll.scrollLeft : 0;
    root().innerHTML = S.mode === 'attente' ? ecranAttente()
      : S.mode === 'liaison' ? ecranLiaison()
      : S.mode === 'note' ? ecranNote() : ecranSaisie();
    bind();
    const nc = document.querySelector('.chips');
    if (nc) nc.scrollLeft = sx;
    if (S.confirm) montrerConfirm();
    if (S.cal) montrerCal();
  }

  function barreEtat() {
    const att = S.enAttente > 0
      ? `<span class="pill att">${svg('cloudoff')} ${S.enAttente} en attente d’envoi</span>`
      : `<span class="pill ok">${svg('check')} Tout est envoyé</span>`;
    // « À jour du PC le … » quand la liste porte les montants (PC 0.16.0+),
    // l'ancienne mention sinon.
    const g = S.ref && S.ref.genere_le;
    const cibles = !g ? 'Aucune liste de cibles'
      : Array.isArray(S.ref.integrees) ? `À jour du PC le ${quand(g)}`
      : `Cibles à jour du ${Core.dateFr(g.slice(0, 10))}`;
    return `<div class="etat">${att}<span class="pill date">${cibles}</span></div>`;
  }

  // --- Montants et libellés (D2, D3 — 29-11-26) -------------------------
  // Les saisies VIVANTES du téléphone : ni annulées, ni remplacées.
  function vivantes() {
    return S.hist ? S.hist.saisies.filter((s) => !S.hist.morts.has(s.uuid)) : [];
  }
  function restants() { return Core.restantsAffiches(S.ref, vivantes()); }

  // « dont N dépense(s) pas encore validée(s) au PC » — posé sur la ligne
  // « Cible », qui existe déjà : aucune hauteur ajoutée à l'écran.
  function nonValideesInfo() {
    const n = restants().nonValidees;
    return n > 0 ? ` <span class="info">· dont ${n} ${n > 1 ? 'dépenses pas encore validées' : 'dépense pas encore validée'} au PC</span>` : '';
  }

  // Jusqu'à six libellés déjà utilisés pour la cible choisie : un appui
  // remplit le champ, qui reste modifiable.
  function suggestionsHtml() {
    if (!S.cible) return '';
    const l = Core.libellesHabituels(vivantes(), S.cible, 6);
    if (!l.length) return '';
    return `<div class="sugg">${l.map((t) => `<button class="sugg-b ${t === S.libelle.trim() ? 'on' : ''}" data-sugg="${esc(t)}">${esc(t)}</button>`).join('')}</div>`;
  }

  function enTete() {
    const titre = S.mode === 'note' ? 'Nouvelle note'
      : S.remplace ? 'Corriger la saisie'
      : 'Nouvelle dépense';
    return `<div class="head">
      <h1>${titre}</h1>
      <div class="tabs">
        <button data-mode="saisie" class="${S.mode !== 'note' ? 'on' : ''}">Dépense</button>
        <button data-mode="note" class="${S.mode === 'note' ? 'on' : ''}">Note</button>
      </div>
    </div>`;
  }

  // --- Écran « Mes saisies » : l'état de chaque ligne, et corriger -------
  //
  // ⚠️ RÈGLE DU 29-11-26 (choix 1-A) : une ligne se corrige ou
  // s'annule ici TANT QUE LE PC NE L'A NI INTÉGRÉE NI REJETÉE — partie ou
  // pas. Après, elle appartient au PC : c'est là qu'elle se corrige. Le
  // téléphone le sait par les deux listes que le PC publie. Sans elles (PC
  // pas à jour), on revient à l'ancienne règle : seulement avant l'envoi.
  const ETATS = {
    attente: 'pas encore partie',
    partie: 'partie · pas encore validée',
    inconnu: 'partie',
    validee: 'validée au PC',
    rejetee: 'rejetée au PC',
  };
  function lignesMesSaisies() {
    const h = S.hist || { saisies: [], notes: [], envoyes: new Set(), morts: new Set() };
    const tout = [
      ...h.saisies.map((x) => ({ x, note: false })),
      ...h.notes.map((x) => ({ x, note: true })),
    ].filter((l) => !h.morts.has(l.x.uuid))
      .map((l) => Object.assign(l, { etat: Core.etatLigne(l.x.uuid, h.envoyes, S.ref) }))
      .sort((a, b) => (b.x.seq || 0) - (a.x.seq || 0));
    return {
      ouvertes: tout.filter((l) => !['validee', 'rejetee'].includes(l.etat)),
      traitees: tout.filter((l) => ['validee', 'rejetee'].includes(l.etat)).slice(0, 10),
    };
  }
  function ecranAttente() {
    const { ouvertes, traitees } = lignesMesSaisies();
    const ligne = ({ x, note, etat }) => {
      const c = note ? null : (S.ref && S.ref.cibles.find((k) => k.cle === x.cible)) || null;
      const co = coul(c);
      const peut = Core.modifiable(etat);
      return `<div class="att-ligne">
        <div class="att-haut">
          <span class="att-pastille" style="${note ? '' : `background:${co.bg};color:${co.main}`}">${note ? 'note' : x.type === 'avance' ? 'avance' : 'dépense'}</span>
          <span class="att-cible">${note ? esc(x.texte).slice(0, 60) : esc(x.cible_nom || (c && c.nom) || 'cible inconnue')}</span>
          ${note ? '' : `<span class="att-montant">${Core.euros(x.montant_cents)}</span>`}
        </div>
        <div class="att-bas">
          <span>${Core.dateFr(x.date)}${!note && x.libelle ? ` · ${esc(x.libelle)}` : ''}</span>
          <span class="att-etat e-${etat}">${ETATS[etat]}</span>
        </div>
        ${peut ? `<div class="att-actions">
          ${note ? '' : `<button class="lien" data-corriger="${esc(x.uuid)}">Modifier</button>`}
          <button class="lien danger" ${note ? `data-annuler-note="${esc(x.uuid)}"` : `data-annuler="${esc(x.uuid)}"`}>Annuler</button>
        </div>` : ''}
      </div>`;
    };
    return `<div class="head">
        <h1>Mes saisies</h1>
        <div class="tabs"><button data-mode="saisie" class="on">Retour</button></div>
      </div>
      ${ouvertes.length === 0 ? `<div class="vide-box">
        <div class="ic">${svg('check')}</div>
        <h2>Tout est validé au PC</h2>
        <p>Rien n’attend sur ce téléphone. Une saisie validée se corrige sur le PC.</p>
      </div>` : `
      <p class="att-intro">Tu peux corriger ou annuler ce que ton PC n’a pas encore validé, même si c’est déjà parti. Une correction crée une nouvelle version — rien n’est effacé.</p>
      ${ouvertes.map(ligne).join('')}`}
      ${traitees.length ? `<div class="cible-cap" style="margin-top:18px">Déjà traitées par le PC</div>
      <p class="att-intro">Elles se corrigent sur le PC.</p>
      ${traitees.map(ligne).join('')}` : ''}
      <div class="spacer"></div>`;
  }

  // ⚠️ LA CASE « PAYÉ EN ESPÈCES » A DISPARU de cet écran (chantier « Le
  // compte global ») : il n'y a plus de moyen de paiement à choisir. Le
  // champ especes reste dans le contrat v2, toujours à false — le retirer
  // casserait un vieux PC qui l'attend.
  function ecranSaisie() {
    // Blocage F-3-A : aucune liste de cibles chargée → on ne peut pas
    // saisir (la cible est obligatoire et doit correspondre au PC). Le
    // bloc-notes, lui, reste accessible par la bascule d'en-tête.
    if (!S.ref) {
      const lie = !!S.liaison;
      return enTete() + barreEtat() + `
        <div class="vide-box">
          <span class="ic">${svg('list')}</span>
          <h2>${lie ? 'Ta liste de cibles arrive' : 'Charge d’abord ta liste de cibles'}</h2>
          <p>${lie
            ? 'Ce téléphone est lié à ton PC : la liste de tes enveloppes et projets arrive toute seule, dès qu’il y a du réseau et que ton PC l’a déposée.'
            : 'Le téléphone a besoin de la liste de tes enveloppes et projets (le fichier <b>cibles.json</b> déposé par ton PC dans ton dossier Google Drive) avant de pouvoir enregistrer une dépense.'}</p>
          <button class="btn2 envoi" data-act="charger">${svg('list')} ${lie ? 'Réessayer maintenant' : 'Charger la liste des cibles'}</button>
          <button class="btn2" data-act="liaison">${lie ? 'Liaison avec le PC' : 'Lier ce téléphone au PC'}</button>
          <p style="margin-top:14px;margin-bottom:0">Tu peux quand même écrire une note (bascule « Note » en haut).</p>
        </div>
        <input id="fichier-ref" type="file" accept=".json,application/json" style="display:none">`;
    }

    const cents = Core.parseCents(S.montant);
    const sel = cibleObj();
    const arme = cents > 0 && !!sel;
    const aide = !cents
      ? ['a0', 'Saisis un montant']
      : !sel ? ['a1', 'Choisis une cible']
      : ['a2', `${sel.nom} · prêt à enregistrer`];
    const caretCol = sel ? coul(sel).main : 'var(--ink)';
    const label = S.type === 'avance' ? 'l’avance' : 'la dépense';

    return enTete() + barreEtat() + `
      <div class="type-seg">
        <button data-type="depense" data-t="depense" class="${S.type === 'depense' ? 'on' : ''}">Dépense</button>
        <button data-type="avance" data-t="avance" class="${S.type === 'avance' ? 'on' : ''}">Avance</button>
      </div>

      <div class="montant-cap">Montant</div>
      <div class="montant">
        <span class="val ${cents ? '' : 'vide'}">${cents ? montantAffiche() : '0'}</span>
        <span class="caret" style="background:${caretCol}"></span>
        <span class="eur">€</span>
      </div>
      <div class="aide ${aide[0]}">${esc(aide[1])}</div>

      <div class="cible-cap">Cible${nonValideesInfo()}</div>
      <div class="grille">${grilleHtml()}</div>

      <div class="champ">
        <div class="date-row" data-act="date-saisie">
          <span class="ic-cal">${svg('calendar')}</span>
          <span class="lbl">${S.date === auj() ? 'Aujourd’hui' : 'Le'} · ${Core.dateFr(S.date)}</span>
          <span class="chg">Changer</span>
        </div>
      </div>
      <div class="champ">
        <input class="txt" id="libelle" placeholder="Libellé (un mot) — ex. Boulangerie" value="${esc(S.libelle)}" maxlength="60" autocomplete="off">
        ${suggestionsHtml()}
      </div>

      <div class="spacer"></div>

      <div class="pave">
        ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => `<button data-d="${d}">${d}</button>`).join('')}
        <button data-d="," class="soft">,</button>
        <button data-d="0">0</button>
        <button data-d="del" class="soft">⌫</button>
      </div>

      <button class="go ${arme ? 'arme' : ''}" data-t="${S.type}" data-act="enregistrer" ${arme ? '' : 'disabled'}>
        ${arme ? svg('check') : ''} Enregistrer ${arme ? label : ''}
      </button>

      ${blocEnvoi(true)}
      <input id="fichier-ref" type="file" accept=".json,application/json" style="display:none">`;
  }

  function ecranNote() {
    const arme = S.note.trim() !== '';
    return enTete() + barreEtat() + `
      <div class="champ">
        <div class="date-row" data-act="date-note">
          <span class="ic-cal">${svg('calendar')}</span>
          <span class="lbl">${S.noteDate === auj() ? 'Aujourd’hui' : 'Le'} · ${Core.dateFr(S.noteDate)}</span>
          <span class="chg">Changer</span>
        </div>
      </div>
      <div class="champ">
        <textarea class="txt" id="note-txt" placeholder="Écris ta note… (elle ne touche aucun solde)">${esc(S.note)}</textarea>
      </div>
      <button class="go ${arme ? 'arme' : ''}" data-act="ajouter-note" ${arme ? '' : 'disabled'}>${arme ? svg('check') : ''} Ajouter la note</button>
      ${blocEnvoi(false)}
      <div class="spacer"></div>`;
  }

  // Couleurs d'une cible (clé de palette ou repli projet).
  function coul(c) {
    const cle = c && c.couleur;
    const map = {
      sarcelle: ['--sarcelle', '--sarcelle-bg'], bleu: ['--bleu', '--bleu-bg'], prune: ['--prune', '--prune-bg'],
      vert: ['--vert', '--vert-bg'], ambre: ['--ambre', '--ambre-bg'], olive: ['--olive', '--olive-bg'],
    };
    const v = map[cle] || (c && c.genre === 'projet' ? ['--ambre', '--ambre-bg'] : ['--sarcelle', '--sarcelle-bg']);
    return { main: `var(${v[0]})`, bg: `var(${v[1]})` };
  }

  // D4 (29-11-26) — TOUTES LES CIBLES VISIBLES D'UN COUP, en grille, au lieu
  // de la rangée qui défilait. Tuiles compactes (icône + nom, puis ce qu'il
  // reste) : l'accès au bouton Enregistrer ne doit pas se dégrader. La cible
  // par défaut reste en tête et cochée d'office (`ciblesPourType`), les
  // projets après leur séparateur. Un montant négatif s'affiche tel quel,
  // sans alerte.
  function grilleHtml() {
    const cibles = ciblesVisibles();
    if (!cibles.length) return `<div style="grid-column:1/-1;color:var(--muted);font:500 13px/1.4 var(--font);padding:8px 2px">Aucune cible pour ce type.</div>`;
    const { montants } = restants();
    let out = '';
    let sepPose = false;
    for (const c of cibles) {
      // Séparateur avant le premier projet (§5.11 : projets à part).
      if (!sepPose && c.genre === 'projet') { out += '<div class="sep-grille"></div>'; sepPose = true; }
      const on = S.cible === c.cle;
      const co = coul(c);
      const m = montants[c.cle];
      const bas = m != null ? `<span class="mt">${esc(Core.euros(m))}</span>`
        : c.genre === 'projet' ? '<span class="sous">projet</span>' : '';
      out += `<button class="tuile ${c.genre === 'projet' ? 'proj' : ''} ${on ? 'on' : ''}" data-cible="${esc(c.cle)}"
        style="--cmain:${co.main};--cbg:${co.bg}">
        <span class="haut"><span class="ic">${svgCible(c)}</span><span class="nom">${esc(c.nom)}</span></span>
        ${bas}
      </button>`;
    }
    return out;
  }

  // Affichage du montant tapé (regroupe milliers, garde la virgule tapée).
  function montantAffiche() {
    let s = S.montant;
    if (s === '') return '0';
    const virgule = s.includes(',');
    const [ent, dec] = s.split(',');
    const entNum = (ent || '0').replace(/^0+(?=\d)/, '') || '0';
    const entFmt = Number(entNum).toLocaleString('fr-FR');
    return virgule ? `${entFmt},${dec || ''}` : entFmt;
  }

  // --- Frappe du montant (mêmes règles que la maquette) ---
  function tapDigit(d) {
    if (d === 'del') { S.montant = S.montant.slice(0, -1); render(); return; }
    if (d === ',') {
      if (S.montant.includes(',')) return;
      S.montant = (S.montant === '' ? '0' : S.montant) + ',';
      render(); return;
    }
    const [ent, dec] = S.montant.split(',');
    if (S.montant.includes(',')) { if ((dec || '').length >= 2) return; }
    else { if ((ent || '').replace(/^0+/, '').length >= 7) return; }
    if (S.montant === '0') S.montant = '';
    S.montant += d;
    render();
  }

  // --- Enregistrement d'une saisie ---
  // Récap avant validation (17-07-26, demandé par l'utilisateur : « je veux un récap
  // avant de valider, je veux pouvoir modifier ou annuler »).
  // ⚠️ RIEN n'est écrit tant que « Confirmer » n'est pas cliqué : « Modifier »
  // ferme le récap en laissant la saisie EXACTEMENT comme elle était (aucun
  // champ n'est remis à zéro — la remise à zéro n'a lieu qu'après écriture),
  // « Annuler » l'abandonne. Même principe que l'assistant de clôture du PC :
  // « rien n'est écrit tant que le bouton final n'est pas cliqué » (§3-42).
  function recapAvantValidation() {
    const cents = Core.parseCents(S.montant);
    const sel = cibleObj();
    if (cents <= 0 || !sel) return;
    if (!Core.dateValide(S.date)) return;
    const c = coul(sel);
    const ligne = (k, v) => `<div class="recap-l"><span class="k">${k}</span><span class="v">${v}</span></div>`;
    const o = document.createElement('div');
    o.className = 'overlay';
    o.innerHTML = `<div class="modal">
      <h3>Vérifie avant d’enregistrer</h3>
      <div class="recap">
        <div class="recap-montant" style="color:${c.main}">${esc(Core.euros(cents))}</div>
        ${ligne('Type', S.type === 'avance' ? 'Avance — à me faire rembourser' : 'Dépense')}
        ${ligne('Cible', esc(sel.nom))}
        ${ligne('Date', S.date === auj() ? 'Aujourd’hui · ' + Core.dateFr(S.date) : Core.dateFr(S.date))}
        ${ligne('Libellé', S.libelle.trim() ? esc(S.libelle.trim()) : '<i>aucun</i>')}
      </div>
      <div class="foot recap-foot">
        <button class="sec" data-annuler>Annuler</button>
        <button class="sec" data-modifier>Modifier</button>
        <button class="prim" data-confirmer>${svg('check')} Confirmer</button>
      </div>
    </div>`;
    o.addEventListener('click', (e) => {
      // Cliquer le fond ou « Modifier » = retour à la saisie, tout est gardé.
      if (e.target === o || e.target.closest('[data-modifier]')) { o.remove(); return; }
      if (e.target.closest('[data-annuler]')) { o.remove(); annulerSaisie(); return; }
      if (e.target.closest('[data-confirmer]')) { o.remove(); enregistrer(); }
    });
    root().appendChild(o);
  }

  // « Annuler » : la saisie est abandonnée, l'écran repart propre. Rien n'a
  // jamais été écrit (le récap précède l'enregistrement).
  function annulerSaisie() {
    S.montant = ''; S.cible = null; S.especes = false; S.libelle = ''; S.date = auj();
    render();
  }

  async function enregistrer() {
    const cents = Core.parseCents(S.montant);
    const sel = cibleObj();
    if (cents <= 0 || !sel) return;
    if (!Core.dateValide(S.date)) return;
    const saisie = {
      uuid: Core.uuid(),
      type: S.type,
      montant_cents: cents,
      date: S.date,
      libelle: S.libelle.trim() || null,
      cible: sel.cle,
      cible_nom: sel.nom,
      // « Payé en espèces » (§3-57e) : seulement si la cible l'autorise —
      // le téléphone obéit au drapeau du référentiel.
      especes: false, // le contrat le garde, le modèle ne l'utilise plus
      cree_le: Core.horodatage(),
      seq: await Store.prochaineSeq(),
    };
    // ⚠️ CORRIGER = UNE LIGNE NEUVE, JAMAIS UNE RÉÉCRITURE. L'ancienne reçoit
    // le statut « remplacée » ; si elle était déjà partie, ce statut voyage
    // jusqu'au PC (lot v3) pour qu'il ne la propose plus. On revérifie ici
    // que le PC ne l'a pas validée entre-temps : si oui, on n'écrit RIEN —
    // elle se corrige sur le PC, et on le dit au lieu de mentir.
    if (S.remplace) {
      const etat = Core.etatLigne(S.remplace, await Store.uuidsEnvoyes(), S.ref);
      if (!Core.modifiable(etat)) {
        S.remplace = null;
        annulerSaisie();
        modale('Déjà traitée par ton PC',
          'Cette saisie vient d’être validée (ou rejetée) sur ton PC : elle se corrige maintenant sur le PC. Rien n’a été modifié ici.', 'D’accord');
        return;
      }
      await Store.marquerStatut(S.remplace, 'remplacee', saisie.uuid);
    }
    await Store.ajouterSaisie(saisie);
    S.confirm = { type: S.type, cents, nom: sel.nom, coul: coul(sel) };
    // Remise à zéro : on garde le type, la date repart à aujourd'hui.
    S.montant = ''; S.cible = null; S.especes = false; S.libelle = ''; S.date = auj();
    S.remplace = null;
    poserCibleDefaut();
    await majEnAttente();
    render();
    envoiSilencieux();          // tentative d'envoi auto (voir plus bas)
    clearTimeout(enregistrer._t);
    enregistrer._t = setTimeout(() => { S.confirm = null; render(); }, 1900);
  }

  async function ajouterNote() {
    const texte = S.note.trim();
    if (!texte) return;
    if (!Core.dateValide(S.noteDate)) return;
    const note = { uuid: Core.uuid(), date: S.noteDate, texte, cree_le: Core.horodatage(), seq: await Store.prochaineSeq() };
    await Store.ajouterNote(note);
    S.confirm = { note: true, texte };
    S.note = ''; S.noteDate = auj();
    await majEnAttente();
    render();
    envoiSilencieux();
    clearTimeout(ajouterNote._t);
    ajouterNote._t = setTimeout(() => { S.confirm = null; render(); }, 1500);
  }

  function montrerConfirm() {
    const c = S.confirm;
    const o = document.createElement('div');
    o.className = 'confirm';
    const suite = S.liaison
      ? `<div class="empilee">${svg('send')} Part vers ton PC</div>`
      : `<div class="empilee">${svg('cloudoff')} Empilée localement · synchro plus tard</div>`;
    o.innerHTML = c.note
      ? `<div class="rond">${svg('check')}</div><div class="titre">Note ajoutée</div>${suite}`
      : `<div class="rond">${svg('check')}</div>
         <div class="titre">${c.type === 'avance' ? 'Avance enregistrée' : 'Dépense enregistrée'}</div>
         <div class="det num">${Core.euros(c.cents)}</div>
         <div class="chip-c">${esc(c.nom)}</div>
         ${suite}`;
    root().appendChild(o);
  }

  // --- Envoi (transitoire : téléchargement d'un lot → à déposer dans Drive) ---
  // Web Share bloque le .json sur Chrome : on télécharge le fichier de lot,
  // à charge pour l'utilisateur de le déposer dans son dossier Drive via
  // l'appli Google Drive. La 9c rendra cet envoi silencieux automatique.
  // 29-11-26 : le lot porte aussi les RETRAITS (lignes déjà parties puis
  // annulées ou corrigées ici) — il passe alors en version 3. Un retrait
  // parti est marqué « retrait:<uuid> » au magasin `envois`.
  async function fabriquerLot(source) {
    const [{ saisies, notes }, retraits] = await Promise.all([
      source === 'tout' ? Store.tout() : Store.enAttente(),
      Store.retraitsAEnvoyer(source),
    ]);
    if (!saisies.length && !notes.length && !retraits.length) return null;
    const lotUuid = Core.uuid();
    const lot = Core.buildLot(saisies, notes, lotUuid, undefined, retraits);
    const nom = Core.lotFilename(lotUuid);
    const uuids = [...saisies.map((s) => s.uuid), ...notes.map((n) => n.uuid), ...retraits.map((r) => 'retrait:' + r.uuid)];
    return { lot, nom, uuids, lotUuid };
  }

  // Bloc « Envoi vers le PC » (17-07-26) — une seule définition, partagée par
  // l'écran de saisie et l'écran de note : « Envoyer » ne doit JAMAIS
  // redevenir un bouton collé sous « Enregistrer » (l'erreur de l'utilisateur).
  // `avecLiens` : les liens secondaires n'ont de sens que sur la saisie.
  //
  // Avec la liaison (29-11-2026), le bloc garde sa forme et ses boutons ; il
  // dit en plus la date du dernier échange réussi avec le PC, et le dernier
  // échec s'il y en a un — rien ne peut rester en retard sans que ça se voie.
  function blocEnvoi(avecLiens) {
    const n = S.enAttente;
    const l = S.liaison;
    const e = S.echange || {};
    // Une annulation d'une ligne déjà partie attend elle aussi son envoi :
    // elle est comptée, et nommée pour ce qu'elle est.
    const d = S.attenteDetail || { lignes: n, retraits: 0 };
    let etat = n > 0
      ? [
        d.lignes ? `<b>${d.lignes}</b> ${d.lignes > 1 ? 'saisies' : 'saisie'}` : null,
        d.retraits ? `<b>${d.retraits}</b> ${d.retraits > 1 ? 'annulations' : 'annulation'}` : null,
      ].filter(Boolean).join(' et ') + ' en attente d’envoi'
      : 'Tout est envoyé.';
    if (l) {
      if (n > 0) {
        etat += S.envoiManuel ? ' — envoi en cours…'
          : e.refus ? ' — en attente d’une nouvelle liaison.'
          : (n > 1 ? ' — elles partiront toutes seules.' : ' — elle partira toute seule.');
      }
      etat += `<br>${e.ok_le ? `Dernier échange avec le PC : ${quand(e.ok_le)}.` : 'Aucun échange avec le PC pour l’instant.'}`;
      if (e.echec) etat += `<br><span class="alerte">${e.refus ? '' : 'Dernier essai raté : '}${esc(e.echec)}</span>`;
    }
    const libEnvoi = l ? 'Envoyer maintenant' : 'Envoyer';
    return `<div class="envoi-bloc">
      <div class="titre">Envoi vers le PC</div>
      <div class="etat">${etat}</div>
      <button class="btn2 envoi" data-act="envoyer" ${S.envoiManuel ? 'disabled' : ''}>${svg('send')} ${n > 0 ? `${libEnvoi} (${n})` : libEnvoi}</button>
      <button class="lien" data-act="voir-attente">Mes saisies : leur état, et corriger</button>
      ${avecLiens ? `<button class="lien" data-act="charger">Mettre à jour la liste des cibles</button>
      <button class="lien" data-act="renvoyer">Tout renvoyer (après une restauration du PC)</button>
      <button class="lien" data-act="liaison">${l ? 'Liaison avec le PC : active' : 'Lier ce téléphone au PC'}</button>` : ''}
    </div>`;
  }

  // « 29/11 à 19:40 » depuis un horodatage « AAAA-MM-JJ HH:MM:SS ».
  function quand(h) {
    const s = String(h || '');
    return `${Core.dateFr(s.slice(0, 10)).slice(0, 5)} à ${s.slice(11, 16)}`;
  }

  function telecharger(nom, contenu) {
    const blob = new Blob([contenu], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = nom;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  // Envoi MANUEL (bouton) : prépare le lot des lignes en attente et le
  // télécharge, puis les marque envoyées.
  async function envoyer(source) {
    const prep = await fabriquerLot(source || 'attente');
    if (!prep) {
      modale('Rien à envoyer', 'Toutes tes saisies sont déjà envoyées.', 'D’accord');
      return;
    }
    telecharger(prep.nom, Core.lotJson(prep.lot));
    await Store.marquerEnvoyes(prep.uuids, prep.lotUuid, Core.horodatage());
    await majEnAttente();
    render();
    modale('Fichier prêt', `Le fichier <b>${esc(prep.nom)}</b> a été téléchargé. Ouvre l’appli <b>Google Drive</b>, entre dans ton dossier <b>synchronisation</b> et importe-le (bouton +). Ton PC le récupérera tout seul.`, 'C’est noté', true);
  }

  // --- Liaison avec le PC par le relais Google (29-11-2026) ---------------
  //
  // ⚠️ SANS LIAISON, OU QUAND ELLE EST EN PANNE, L'APPLI SE COMPORTE EXACTEMENT
  // COMME AVANT : fichier téléchargé, liste choisie à la main. Ces deux
  // chemins restent toujours proposés quand le relais ne répond pas.
  //
  // Le relais (relais/relais.gs, dans le compte Google) ne sait faire que
  // deux choses : déposer un lot dans le dossier d'échange, rendre la liste
  // des cibles. Renvoyer n'est jamais un risque : le relais (par le nom du
  // lot) ET le PC (par l'UUID de chaque ligne) dédoublonnent.

  class ErreurRelais extends Error {
    constructor(message, refus) { super(message); this.refus = !!refus; }
  }

  async function appelRelais(corps, liaison) {
    const l = liaison || S.liaison;
    if (!l) throw new ErreurRelais('Ce téléphone n’est pas lié au PC.');
    const ctl = new AbortController();
    const minuterie = setTimeout(() => ctl.abort(), 30000);
    let rep;
    try {
      // text/plain : pas de pré-requête CORS (que Google refuse). Le service
      // worker laisse passer : il n'intercepte que les GET de même origine.
      const r = await fetch(l.url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(Object.assign({}, corps, { cle: l.secret })),
        redirect: 'follow', cache: 'no-store', signal: ctl.signal,
      });
      if (!r.ok) throw new ErreurRelais(`Le relais a répondu ${r.status}.`);
      rep = await r.json();
    } catch (e) {
      if (e instanceof ErreurRelais) throw e;
      throw new ErreurRelais('Pas de réseau, ou relais injoignable.');
    } finally { clearTimeout(minuterie); }
    if (!rep || rep.ok !== true) {
      const refus = !!(rep && rep.erreur === 'refusé');
      throw new ErreurRelais(refus
        ? 'Le relais refuse le code de liaison : refais la liaison.'
        : `Le relais a répondu : ${(rep && rep.erreur) || 'réponse inattendue'}.`, refus);
    }
    return rep;
  }

  // Dernier échange réussi / dernier échec — gardé sur le téléphone pour
  // que l'état se voie encore après une fermeture de l'appli.
  async function noterEchange(erreur) {
    const e = Object.assign({}, S.echange || {}, { cle: 'echange' });
    if (erreur) { e.echec_le = Core.horodatage(); e.echec = erreur.message; e.refus = !!erreur.refus; }
    else { e.ok_le = Core.horodatage(); e.echec_le = null; e.echec = null; e.refus = false; }
    S.echange = e;
    try { await Store.ecrireMeta(e); } catch (x) { console.error('echange :', x); }
  }

  // UN SEUL ÉCHANGE À LA FOIS avec le relais : chaque demande attend la
  // précédente. Un échec ne bloque pas la suivante.
  let fileRelais = Promise.resolve();
  function enSerie(travail) {
    const p = fileRelais.then(travail, travail);
    fileRelais = p.catch(() => {});
    return p;
  }

  // Dépose les lignes de `source` ('attente' ou 'tout') par le relais.
  // ⚠️ Une ligne n'est marquée « partie » qu'APRÈS le « ok » du relais : en
  // cas d'échec elle reste en attente, visible, et repartira toute seule.
  // Rend le nombre de lignes parties (0 = rien à envoyer, aucun appel).
  async function deposerParRelais(source) {
    const prep = await fabriquerLot(source);
    if (!prep) return 0;
    await appelRelais({ action: 'deposer', nom: prep.nom, contenu: Core.lotJson(prep.lot) });
    await Store.marquerEnvoyes(prep.uuids, prep.lotUuid, Core.horodatage());
    return prep.uuids.length;
  }

  // Envoi AUTOMATIQUE : après chaque saisie ou note confirmée, à
  // l'ouverture, au retour au premier plan, au retour du réseau, et toutes
  // les deux minutes à l'écran. Ne bloque jamais l'écran, ne montre aucune
  // fenêtre : l'état se lit dans le bloc « Envoi vers le PC ».
  let autoPrevu = null;
  function envoiSilencieux() {
    if (!S.liaison) return Promise.resolve();
    if (autoPrevu) return autoPrevu; // déjà prévu : il prendra tout ce qui attend
    const p = enSerie(async () => {
      autoPrevu = null; // une saisie faite PENDANT l'envoi en prévoira un autre
      if (!S.liaison) return;
      let n = 0;
      try { n = await deposerParRelais('attente'); }
      catch (e) { await noterEchange(e); await majEnAttente(); rafraichir(); return; }
      if (n > 0) {
        await noterEchange(null);
        await majEnAttente();
        rafraichir();
        rafraichirListe(); // le PC a peut-être changé depuis
      }
    });
    autoPrevu = p;
    return p;
  }

  // Prend la liste rendue par le relais si elle est plus récente.
  // Rend 'nouvelle' | 'inchangee' | 'pas-prete'.
  async function prendreListe(rep) {
    if (rep.pret !== true) return 'pas-prete';
    const r = Core.parseReferentiel(rep.contenu || '');
    if (!r.ok) throw new ErreurRelais(r.erreur);
    const actuelle = S.refEnAttente || S.ref;
    if (!Core.listeAPrendre(actuelle && actuelle.genere_le, r.genere_le)) return 'inchangee';
    await Store.enregistrerReferentiel(r.cibles, r.genere_le, r.integrees, r.rejetees);
    S.refEnAttente = { cibles: r.cibles, genere_le: r.genere_le, integrees: r.integrees, rejetees: r.rejetees };
    return 'nouvelle';
  }

  async function lireListe() {
    const rep = await appelRelais({ action: 'liste' });
    await noterEchange(null);
    const res = await prendreListe(rep);
    rafraichir();
    return res;
  }

  // Lecture AUTOMATIQUE de la liste (mêmes moments que l'envoi).
  let listePrevue = null;
  function rafraichirListe() {
    if (!S.liaison) return Promise.resolve(null);
    if (listePrevue) return listePrevue;
    const p = enSerie(async () => {
      listePrevue = null;
      if (!S.liaison) return null;
      try { return await lireListe(); }
      catch (e) { await noterEchange(e); rafraichir(); return null; }
    });
    listePrevue = p;
    return p;
  }

  // Mise à jour de l'écran SANS déranger. Jamais de redessin complet pendant
  // une frappe ou quand une fenêtre est ouverte : il effacerait le récap ou
  // fermerait le clavier. Seuls l'état et le bloc d'envoi sont alors mis à
  // jour ; le reste suit au prochain geste.
  function ecranOccupe() {
    const r = root();
    const a = document.activeElement;
    return !!(S.cal || r.querySelector('.overlay')
      || (a && r.contains(a) && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA')));
  }
  async function rafraichir() {
    if (!ecranOccupe()) {
      if (S.mode === 'attente') await majEnAttente();
      render();
      return;
    }
    const r = root();
    const barre = r.querySelector(':scope > .etat');
    if (barre) barre.outerHTML = barreEtat();
    const bloc = r.querySelector('.envoi-bloc');
    if (bloc) {
      bloc.outerHTML = blocEnvoi(S.mode === 'saisie');
      bindActes(r.querySelector('.envoi-bloc'));
    }
  }

  // « Envoyer maintenant » / « Tout renvoyer » quand la liaison est faite.
  // En cas d'échec, l'ancien chemin (le fichier) est PROPOSÉ, jamais imposé.
  async function envoyerMaintenant(source) {
    S.envoiManuel = true;
    rafraichir();
    let n = 0;
    let erreur = null;
    try { n = await enSerie(() => deposerParRelais(source)); } catch (e) { erreur = e; }
    S.envoiManuel = false;
    if (erreur) await noterEchange(erreur);
    else if (n > 0) await noterEchange(null);
    await majEnAttente();
    await rafraichir();
    if (erreur) {
      choix('Envoi impossible',
        `${esc(erreur.message)}<br><br>Rien n’est perdu : ${source === 'tout' || erreur.refus ? 'tes saisies restent sur ce téléphone' : 'tes saisies restent en attente et repartiront toutes seules'}. Tu peux aussi envoyer par fichier, comme avant.`,
        'Plus tard', 'Envoyer par fichier', () => envoyer(source));
      return;
    }
    if (n === 0) { modale('Rien à envoyer', 'Toutes tes saisies sont déjà envoyées.', 'D’accord'); return; }
    rafraichirListe();
    modale(source === 'tout' ? 'Tout est renvoyé' : 'Envoyé',
      `${n} ${n > 1 ? 'lignes sont parties' : 'ligne est partie'} vers ton PC. Tu les retrouveras à la revue (bouton « Synchroniser »).`, 'Parfait');
  }

  // « Mettre à jour la liste des cibles » quand la liaison est faite.
  async function mettreAJourListe() {
    let res = null;
    let erreur = null;
    try { res = await enSerie(() => lireListe()); } catch (e) { erreur = e; }
    if (erreur) {
      await noterEchange(erreur);
      await rafraichir();
      choix('Liste non reçue',
        `${esc(erreur.message)}<br><br>Tu peux choisir le fichier <b>budget cibles.json</b> à la main, comme avant.`,
        'Plus tard', 'Choisir le fichier', ouvrirFichierRef);
      return;
    }
    render();
    if (res === 'pas-prete') {
      modale('Liste pas encore prête', 'Ton PC n’a pas encore déposé sa liste. Ouvre l’appli Budget sur le PC, puis réessaie.', 'D’accord');
      return;
    }
    const ref = S.ref;
    modale(res === 'nouvelle' ? 'Liste mise à jour' : 'Liste déjà à jour',
      `${ref.cibles.length} cible(s) à jour du ${Core.dateFr((ref.genere_le || '').slice(0, 10))}.`, 'Parfait');
  }

  // --- Écran « Liaison avec le PC » ---------------------------------------
  //
  // Un seul champ, collé UNE fois. Le code n'est enregistré qu'après un
  // test réussi, et n'est plus jamais réaffiché.
  function ecranLiaison() {
    const head = `<div class="head">
        <h1>Liaison avec le PC</h1>
        <div class="tabs"><button data-mode="saisie" class="on">Retour</button></div>
      </div>`;
    const l = S.liaison;
    if (!l) {
      const arme = S.codeSaisi.trim() !== '';
      return head + `
        <p class="att-intro">Colle ici, <b>une seule fois</b>, ton code de liaison. Il commence par <b>RELAIS-BUDGET-1:</b><br>
        Ensuite, tes dépenses partent toutes seules vers ton PC, et ta liste de cibles se met à jour toute seule.</p>
        <div class="champ">
          <textarea class="txt code" id="code-liaison" placeholder="RELAIS-BUDGET-1:…" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">${esc(S.codeSaisi)}</textarea>
        </div>
        <button class="go ${arme ? 'arme' : ''}" data-act="tester-liaison" ${arme ? '' : 'disabled'}>${arme ? svg('check') : ''} Tester</button>
        <p class="att-intro" style="margin-top:14px">Sans liaison, rien ne change : tu envoies par fichier et tu charges la liste à la main, comme avant.</p>
        <div class="spacer"></div>`;
    }
    const e = S.echange || {};
    return head + `
      <div class="liaison-ok">
        <div class="ic">${svg('check')}</div>
        <h2>Liaison active</h2>
        <p>Faite le ${esc(quand(l.lie_le))}.<br>${e.ok_le ? `Dernier échange réussi : ${esc(quand(e.ok_le))}.` : 'Aucun échange pour l’instant.'}</p>
        ${e.echec ? `<p class="alerte" style="margin-top:8px">${esc(e.echec)}</p>` : ''}
      </div>
      <button class="btn2 envoi" data-act="tester-liaison">${svg('check')} Tester</button>
      <button class="btn2" data-act="oublier-liaison">Oublier la liaison</button>
      <p class="att-intro" style="margin-top:14px">Le code n’est plus affiché : il reste gardé sur ce téléphone seulement.</p>
      <div class="spacer"></div>`;
  }

  async function testerLiaison() {
    const b = root().querySelector('[data-act="tester-liaison"]');
    if (b) { b.disabled = true; b.textContent = 'Test en cours…'; }
    // Liaison déjà faite : on vérifie qu'elle répond, et on en profite pour
    // envoyer ce qui attend.
    if (S.liaison) {
      let res = null;
      let erreur = null;
      try { res = await enSerie(() => lireListe()); } catch (e) { erreur = e; await noterEchange(e); }
      render();
      if (erreur) {
        modale('La liaison ne répond pas', erreur.refus ? erreur.message : `${erreur.message} Réessaie quand tu auras du réseau.`, 'D’accord');
        return;
      }
      envoiSilencieux();
      modale('La liaison marche', res === 'pas-prete'
        ? 'Le relais répond. Ton PC n’a pas encore déposé sa liste de cibles.'
        : 'Le relais répond, et ta liste de cibles est à jour.', 'Parfait');
      return;
    }
    // Première liaison : rien n'est enregistré tant que le relais n'a pas
    // répondu « ok » avec ce code.
    const p = Core.parseCodeLiaison(S.codeSaisi);
    if (!p.ok) { render(); modale('Code non reconnu', p.erreur, 'D’accord'); return; }
    const essai = { url: p.url, secret: p.secret };
    let rep = null;
    try { rep = await enSerie(() => appelRelais({ action: 'liste' }, essai)); } catch (e) {
      render();
      modale('La liaison n’est pas faite', `${e.message} Rien n’a été enregistré.`, 'D’accord');
      return;
    }
    S.liaison = { cle: 'liaison', url: p.url, secret: p.secret, lie_le: Core.horodatage() };
    await Store.ecrireMeta(S.liaison);
    S.codeSaisi = '';
    await noterEchange(null);
    let res = null;
    try { res = await prendreListe(rep); } catch (e) { await noterEchange(e); }
    render();
    envoiSilencieux(); // ce qui attendait part tout de suite
    modale('Liaison faite', res === 'pas-prete'
      ? 'Le relais répond. Ta liste de cibles arrivera dès que ton PC l’aura déposée. Tes dépenses partiront désormais toutes seules.'
      : 'Le relais répond et ta liste de cibles est à jour. Tes dépenses partiront désormais toutes seules.', 'Parfait');
  }

  function oublierLiaison() {
    choix('Oublier la liaison ?',
      'Tes dépenses ne partiront plus toutes seules : tu reviendras à l’envoi par fichier. Rien n’est effacé de tes saisies. Pour la refaire, il faudra recoller le code.',
      'Garder', 'Oublier', async () => {
        await Store.effacerMeta('liaison');
        await Store.effacerMeta('echange');
        S.liaison = null;
        S.echange = null;
        render();
      });
  }

  // Le bouton « Tester » s'arme sans redessin (le clavier reste ouvert).
  function majBoutonLiaison() {
    const go = root().querySelector('[data-act="tester-liaison"]');
    if (!go || S.liaison) return;
    const arme = S.codeSaisi.trim() !== '';
    go.classList.toggle('arme', arme);
    go.toggleAttribute('disabled', !arme);
  }

  // Compteurs d'envoi + historique (montants, libellés, états) : relus
  // après chaque geste qui écrit sur le téléphone.
  async function majEnAttente() {
    const [{ saisies, notes }, retraits, hist] = await Promise.all([
      Store.enAttente(), Store.retraitsAEnvoyer('attente'), Store.historique(),
    ]);
    S.attenteDetail = { lignes: saisies.length + notes.length, retraits: retraits.length };
    S.enAttente = saisies.length + notes.length + retraits.length;
    S.toutEnvoye = S.enAttente === 0;
    S.hist = hist;
  }

  // --- Chargement du référentiel (sélecteur de fichier) ---
  function ouvrirFichierRef() {
    const inp = document.getElementById('fichier-ref');
    if (inp) inp.click();
  }
  async function lireFichierRef(file) {
    if (!file) return;
    let texte = '';
    try { texte = await file.text(); }
    catch { modale('Lecture impossible', 'Le fichier n’a pas pu être lu. Réessaie.', 'D’accord'); return; }
    const r = Core.parseReferentiel(texte);
    if (!r.ok) { modale('Liste non chargée', esc(r.erreur), 'D’accord'); return; }
    await Store.enregistrerReferentiel(r.cibles, r.genere_le, r.integrees, r.rejetees);
    S.ref = { cibles: r.cibles, genere_le: r.genere_le, integrees: r.integrees, rejetees: r.rejetees };
    // Si la cible sélectionnée n'existe plus, on la désélectionne.
    if (S.cible && !r.cibles.find((c) => c.cle === S.cible)) S.cible = null;
    poserCibleDefaut();
    render();
    modale('Liste chargée', `${r.cibles.length} cible(s) à jour du ${Core.dateFr((r.genere_le || '').slice(0, 10))}.`, 'Parfait');
  }

  // --- Mini-calendrier maison (jamais le sélecteur système, §3-37) ---
  function ouvrirCal(pour) {
    const base = pour === 'note' ? S.noteDate : S.date;
    const [a, m] = base.split('-').map(Number);
    S.cal = { annee: a, mois: m, pour };
    render();
  }
  function montrerCal() {
    const { annee, mois, pour } = S.cal;
    const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
    const premierJour = (new Date(annee, mois - 1, 1).getDay() + 6) % 7; // lundi=0
    const nbJours = new Date(annee, mois, 0).getDate();
    const courant = pour === 'note' ? S.noteDate : S.date;
    const cases = [];
    for (let i = 0; i < premierJour; i++) cases.push('<button class="vide" disabled></button>');
    for (let j = 1; j <= nbJours; j++) {
      const iso = `${annee}-${String(mois).padStart(2, '0')}-${String(j).padStart(2, '0')}`;
      const cls = iso === courant ? 'sel' : (iso === auj() ? 'auj' : '');
      cases.push(`<button data-cal-jour="${iso}" class="${cls}">${j}</button>`);
    }
    const dows = ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d) => `<span class="dow">${d}</span>`).join('');
    const o = document.createElement('div');
    o.className = 'overlay';
    o.innerHTML = `<div class="modal">
      <h3>Choisir la date</h3>
      <div class="cal">
        <div class="cal-head">
          <button data-cal-nav="-1">‹</button>
          <span class="mois">${MOIS[mois - 1]} ${annee}</span>
          <button data-cal-nav="1">›</button>
        </div>
        <div class="cal-grid">${dows}${cases.join('')}</div>
      </div>
      <div class="foot" style="margin-top:16px">
        <button class="sec" data-cal-jour="${auj()}">Aujourd’hui</button>
        <button class="prim" data-cal-fermer>Fermer</button>
      </div>
    </div>`;
    o.addEventListener('click', (e) => {
      if (e.target === o || e.target.closest('[data-cal-fermer]')) { S.cal = null; render(); return; }
      const nav = e.target.closest('[data-cal-nav]');
      if (nav) {
        let m = S.cal.mois + Number(nav.dataset.calNav), a = S.cal.annee;
        if (m < 1) { m = 12; a--; } if (m > 12) { m = 1; a++; }
        S.cal.mois = m; S.cal.annee = a; render(); return;
      }
      const jour = e.target.closest('[data-cal-jour]');
      if (jour) {
        const iso = jour.dataset.calJour;
        if (pour === 'note') S.noteDate = iso; else S.date = iso;
        S.cal = null; render();
      }
    });
    root().appendChild(o);
  }

  // --- Modale maison générique (info) ---
  function modale(titre, message, bouton, html) {
    const o = document.createElement('div');
    o.className = 'overlay';
    o.innerHTML = `<div class="modal">
      <h3>${esc(titre)}</h3>
      <p>${html ? message : esc(message)}</p>
      <div class="foot"><button class="prim" data-fermer>${esc(bouton || 'OK')}</button></div>
    </div>`;
    o.addEventListener('click', (e) => { if (e.target === o || e.target.closest('[data-fermer]')) o.remove(); });
    root().appendChild(o);
  }

  // --- Modale maison à deux boutons (message HTML de confiance) ---
  function choix(titre, messageHtml, libelleNon, libelleOui, siOui) {
    const o = document.createElement('div');
    o.className = 'overlay';
    o.innerHTML = `<div class="modal">
      <h3>${esc(titre)}</h3>
      <p>${messageHtml}</p>
      <div class="foot">
        <button class="sec" data-non>${esc(libelleNon)}</button>
        <button class="prim" data-oui>${esc(libelleOui)}</button>
      </div>
    </div>`;
    o.addEventListener('click', (e) => {
      if (e.target === o || e.target.closest('[data-non]')) { o.remove(); return; }
      if (e.target.closest('[data-oui]')) { o.remove(); siOui(); }
    });
    root().appendChild(o);
  }

  // --- Corriger / annuler ce qui n'est pas encore parti ----------------

  async function ouvrirAttente() {
    await majEnAttente();
    S.mode = 'attente';
    render();
  }

  // La ligne `uuid` se corrige-t-elle encore ici ? (règle 1-A, 29-11-26)
  async function encoreModifiable(uuid) {
    return Core.modifiable(Core.etatLigne(uuid, await Store.uuidsEnvoyes(), S.ref));
  }
  const DEJA_TRAITEE = 'Ton PC l’a déjà validée (ou rejetée) : elle se corrige maintenant sur le PC.';

  // Modifier = recharger la saisie dans l'écran de saisie et retenir
  // l'UUID à remplacer. Rien n'est écrit tant que tu ne valides pas.
  async function corriger(uuid) {
    await majEnAttente();
    const x = vivantes().find((y) => y.uuid === uuid);
    if (!x || !(await encoreModifiable(uuid))) { // traitée entre-temps
      modale('Déjà traitée par ton PC', DEJA_TRAITEE, 'D’accord');
      await ouvrirAttente();
      return;
    }
    S.mode = 'saisie';
    S.remplace = x.uuid;
    S.type = x.type;
    S.montant = String(x.montant_cents / 100).replace('.', ',');
    S.cible = x.cible;
    S.date = x.date;
    S.libelle = x.libelle || '';
    render();
  }

  async function confirmerAnnulation(uuid, estNote) {
    const partie = (await Store.uuidsEnvoyes()).has(uuid);
    const o = document.createElement('div');
    o.className = 'overlay';
    o.innerHTML = `<div class="modal">
      <h3>Annuler cette ${estNote ? 'note' : 'saisie'} ?</h3>
      <p>${partie
        ? 'Elle est déjà partie : l’annulation la suit, et ton PC ne te la proposera plus à la revue.'
        : 'Elle ne partira jamais vers le PC.'} Elle reste inscrite dans l’historique de ce téléphone — rien n’est effacé.</p>
      <div class="foot">
        <button class="sec" data-non>Garder</button>
        <button class="prim" data-oui>Annuler la ${estNote ? 'note' : 'saisie'}</button>
      </div>
    </div>`;
    o.addEventListener('click', async (e) => {
      if (e.target === o || e.target.closest('[data-non]')) { o.remove(); return; }
      if (e.target.closest('[data-oui]')) {
        o.remove();
        // Revérifié au dernier moment : le PC a pu la valider entre-temps.
        if (!(await encoreModifiable(uuid))) {
          modale('Déjà traitée par ton PC', DEJA_TRAITEE + ' Rien n’a été annulé ici.', 'D’accord');
          await ouvrirAttente();
          return;
        }
        await Store.marquerStatut(uuid, 'annulee', null);
        await majEnAttente();
        await ouvrirAttente();
        envoiSilencieux(); // si elle était partie, l'annulation part à son tour
      }
    });
    root().appendChild(o);
  }

  // --- Liaison des événements ---
  function bind() {
    const r = root();
    r.querySelectorAll('[data-mode]').forEach((b) => b.onclick = () => { S.mode = b.dataset.mode; render(); });
    r.querySelectorAll('[data-type]').forEach((b) => b.onclick = () => {
      S.type = b.dataset.type;
      // Si la cible choisie n'est plus permise pour ce type, on la retire.
      if (S.cible && !ciblesVisibles().find((c) => c.cle === S.cible)) S.cible = null;
      poserCibleDefaut();
      render();
    });
    r.querySelectorAll('[data-cible]').forEach((b) => b.onclick = () => {
      S.cible = b.dataset.cible;
      // Cible qui n'autorise pas le liquide (§3-57e) : la case retombe.
      const c = cibleObj();
      S.especes = false;
      render();
    });
    r.querySelectorAll('[data-d]').forEach((b) => b.onclick = () => tapDigit(b.dataset.d));
    // Libellé habituel : un appui remplit le champ (qui reste modifiable).
    r.querySelectorAll('[data-sugg]').forEach((b) => b.onclick = () => { S.libelle = b.dataset.sugg; render(); });
    const lib = r.querySelector('#libelle');
    if (lib) lib.oninput = () => { S.libelle = lib.value; };
    const nt = r.querySelector('#note-txt');
    if (nt) nt.oninput = () => { S.note = nt.value; majBoutonNote(); };
    const fic = r.querySelector('#fichier-ref');
    if (fic) fic.onchange = () => { const f = fic.files && fic.files[0]; lireFichierRef(f); };
    const cl = r.querySelector('#code-liaison');
    if (cl) cl.oninput = () => { S.codeSaisi = cl.value; majBoutonLiaison(); };
    bindActes(r);
    r.querySelectorAll('[data-corriger]').forEach((b) => b.onclick = () => corriger(b.dataset.corriger));
    r.querySelectorAll('[data-annuler]').forEach((b) => b.onclick = () => confirmerAnnulation(b.dataset.annuler, false));
    r.querySelectorAll('[data-annuler-note]').forEach((b) => b.onclick = () => confirmerAnnulation(b.dataset.annulerNote, true));
  }
  // Les boutons d'action d'un morceau d'écran (tout l'écran, ou le seul bloc
  // d'envoi quand il est redessiné sans déranger la saisie).
  function bindActes(el) {
    el.querySelectorAll('[data-act]').forEach((b) => b.onclick = () => {
      switch (b.dataset.act) {
        // Le bouton n'écrit plus directement : il ouvre le récap (§3-61d).
        case 'enregistrer': recapAvantValidation(); break;
        case 'ajouter-note': ajouterNote(); break;
        case 'envoyer': confirmerEnvoi(); break;
        case 'renvoyer': confirmerRenvoi(); break;
        // Liaison faite : la liste vient du relais (le fichier reste proposé
        // si le relais ne répond pas). Sans liaison : comme avant.
        case 'charger': if (S.liaison) mettreAJourListe(); else ouvrirFichierRef(); break;
        case 'date-saisie': ouvrirCal('saisie'); break;
        case 'date-note': ouvrirCal('note'); break;
        case 'voir-attente': ouvrirAttente(); break;
        case 'liaison': S.mode = 'liaison'; render(); break;
        case 'tester-liaison': testerLiaison(); break;
        case 'oublier-liaison': oublierLiaison(); break;
      }
    });
  }

  // Le bouton « Ajouter la note » s'arme sans re-render complet (frappe fluide).
  function majBoutonNote() {
    const go = root().querySelector('[data-act="ajouter-note"]');
    if (!go) return;
    const arme = S.note.trim() !== '';
    go.classList.toggle('arme', arme);
    go.toggleAttribute('disabled', !arme);
  }

  // Confirmation avant envoi (17-07-26, demandée par l'utilisateur : « je veux une
  // confirmation pour envoyer au cas où je me trompe de bouton »). Elle dit
  // ce qui part ET rassure sur l'erreur qu'il a faite : envoyer deux fois ne
  // crée aucun doublon (le PC dédoublonne par UUID — contrat 9a).
  async function confirmerEnvoi() {
    const [{ saisies, notes }, retraits] = await Promise.all([Store.enAttente(), Store.retraitsAEnvoyer('attente')]);
    const n = saisies.length + notes.length + retraits.length;
    if (n === 0) { // rien à envoyer : message direct, pas de confirmation
      modale('Rien à envoyer', 'Toutes tes saisies sont déjà envoyées.', 'D’accord');
      return;
    }
    const detail = [
      retraits.length ? `<b>${retraits.length}</b> ${retraits.length > 1 ? 'annulations' : 'annulation'}` : null,
      saisies.length ? `<b>${saisies.length}</b> ${saisies.length > 1 ? 'saisies' : 'saisie'}` : null,
      notes.length ? `<b>${notes.length}</b> ${notes.length > 1 ? 'notes' : 'note'}` : null,
    ].filter(Boolean).join(' et ');
    const o = document.createElement('div');
    o.className = 'overlay';
    o.innerHTML = `<div class="modal">
      <h3>Envoyer ${detail} ?</h3>
      <p>${S.liaison
        ? 'Elles partent tout de suite vers ton PC, par la liaison.'
        : 'Un fichier va être téléchargé — tu devras le déposer dans ton dossier <b>synchronisation</b> depuis l’appli Google Drive.'}</p>
      <p style="margin-top:10px">Si tu t’es trompé de bouton, ce n’est pas grave : <b>envoyer deux fois ne crée aucun doublon</b> sur ton PC.</p>
      <div class="foot">
        <button class="sec" data-non>Annuler</button>
        <button class="prim" data-oui>Envoyer</button>
      </div>
    </div>`;
    o.addEventListener('click', (e) => {
      if (e.target === o || e.target.closest('[data-non]')) { o.remove(); return; }
      if (e.target.closest('[data-oui]')) {
        o.remove();
        if (S.liaison) envoyerMaintenant('attente'); else envoyer('attente');
      }
    });
    root().appendChild(o);
  }

  function confirmerRenvoi() {
    const o = document.createElement('div');
    o.className = 'overlay';
    o.innerHTML = `<div class="modal">
      <h3>Tout renvoyer ?</h3>
      <p>${S.liaison ? 'Renvoie vers ton PC' : 'Prépare un fichier contenant'} <b>toutes</b> tes saisies et notes, même celles déjà envoyées. Utile seulement après une restauration de sauvegarde sur le PC. Ton PC ignore automatiquement ce qu’il a déjà (aucun doublon).</p>
      <div class="foot">
        <button class="sec" data-non>Annuler</button>
        <button class="prim" data-oui>Tout renvoyer</button>
      </div>
    </div>`;
    o.addEventListener('click', (e) => {
      if (e.target === o || e.target.closest('[data-non]')) { o.remove(); return; }
      if (e.target.closest('[data-oui]')) {
        o.remove();
        if (S.liaison) envoyerMaintenant('tout'); else envoyer('tout');
      }
    });
    root().appendChild(o);
  }

  // --- Démarrage ---
  async function init() {
    // Stockage persistant demandé au premier geste (Chrome l'accorde à une
    // PWA installée) — met les saisies à l'abri de tout nettoyage auto.
    const un = () => { Store.demanderPersistance(); document.removeEventListener('pointerdown', un); };
    document.addEventListener('pointerdown', un);
    try {
      const ref = await Store.lireReferentiel();
      if (ref && ref.cibles) {
        S.ref = { cibles: ref.cibles, genere_le: ref.genere_le, integrees: ref.integrees || null, rejetees: ref.rejetees || null };
      }
      poserCibleDefaut();
      await majEnAttente();
      const l = await Store.lireMeta('liaison');
      if (l && typeof l.url === 'string' && typeof l.secret === 'string') S.liaison = l;
      S.echange = await Store.lireMeta('echange');
    } catch (e) { console.error('Init stockage :', e); }
    render();
    // Enregistrement du service worker (hors-ligne) — sans bloquer l'UI.
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
    // Liaison faite : envoyer ce qui attend et relire la liste du PC — à
    // l'ouverture, au retour au premier plan, au retour du réseau, et
    // toutes les deux minutes tant que l'appli est à l'écran. Sans liaison,
    // ces appels ne font rien.
    const synchro = () => { if (!S.liaison) return; envoiSilencieux(); rafraichirListe(); };
    synchro();
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') synchro(); });
    window.addEventListener('online', synchro);
    setInterval(() => { if (document.visibilityState === 'visible') synchro(); }, 120000);
  }

  document.addEventListener('DOMContentLoaded', init);
  window.CadrageMobile = { S, render }; // exposé pour la page de tests
})();
