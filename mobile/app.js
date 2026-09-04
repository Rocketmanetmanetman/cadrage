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
    attente: { saisies: [], notes: [] },
    cal: null,            // { annee, mois, pour: 'saisie'|'note' } si calendrier ouvert
    confirm: null,        // données de l'overlay de confirmation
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

  // --- Rendu ---
  function render() {
    const scroll = document.querySelector('.chips');
    const sx = scroll ? scroll.scrollLeft : 0;
    root().innerHTML = S.mode === 'attente' ? ecranAttente()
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
    const cibles = S.ref && S.ref.genere_le
      ? `<span class="pill date">Cibles à jour du ${Core.dateFr((S.ref.genere_le || '').slice(0, 10))}</span>`
      : `<span class="pill date">Aucune liste de cibles</span>`;
    return `<div class="etat">${att}${cibles}</div>`;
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

  // --- Écran « En attente d'envoi » : corriger avant que ça parte -------
  //
  // ⚠️ ON NE CORRIGE QUE CE QUI N'EST PAS ENCORE PARTI. Une fois envoyée,
  // une saisie appartient au PC : c'est là qu'elle s'arbitre, à la revue.
  function ecranAttente() {
    const { saisies, notes } = S.attente;
    const n = saisies.length + notes.length;
    const ligneSaisie = (x) => {
      const c = (S.ref && S.ref.cibles.find((k) => k.cle === x.cible)) || null;
      const co = coul(c);
      return `<div class="att-ligne">
        <div class="att-haut">
          <span class="att-pastille" style="background:${co.bg};color:${co.main}">${x.type === 'avance' ? 'avance' : 'dépense'}</span>
          <span class="att-cible">${esc(x.cible_nom || (c && c.nom) || 'cible inconnue')}</span>
          <span class="att-montant">${Core.euros(x.montant_cents)}</span>
        </div>
        <div class="att-bas">
          <span>${Core.dateFr(x.date)}${x.libelle ? ` · ${esc(x.libelle)}` : ''}</span>
        </div>
        <div class="att-actions">
          <button class="lien" data-corriger="${esc(x.uuid)}">Modifier</button>
          <button class="lien danger" data-annuler="${esc(x.uuid)}">Annuler</button>
        </div>
      </div>`;
    };
    const ligneNote = (x) => `<div class="att-ligne">
        <div class="att-haut"><span class="att-pastille">note</span><span class="att-cible">${esc(x.texte).slice(0, 60)}</span></div>
        <div class="att-bas"><span>${Core.dateFr(x.date)}</span></div>
        <div class="att-actions"><button class="lien danger" data-annuler-note="${esc(x.uuid)}">Annuler</button></div>
      </div>`;
    return `<div class="head">
        <h1>En attente d’envoi</h1>
        <div class="tabs"><button data-mode="saisie" class="on">Retour</button></div>
      </div>
      ${n === 0 ? `<div class="vide-box">
        <div class="ic">${svg('check')}</div>
        <h2>Tout est envoyé</h2>
        <p>Rien n’attend sur ce téléphone. Une saisie déjà partie se corrige sur le PC, au moment de la revue.</p>
      </div>` : `
      <p class="att-intro">Tu peux corriger ou annuler ce qui n’est pas encore parti. Une correction crée une nouvelle version — rien n’est effacé.</p>
      ${saisies.map(ligneSaisie).join('')}
      ${notes.map(ligneNote).join('')}`}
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
      return enTete() + barreEtat() + `
        <div class="vide-box">
          <span class="ic">${svg('list')}</span>
          <h2>Charge d’abord ta liste de cibles</h2>
          <p>Le téléphone a besoin de la liste de tes enveloppes et projets (le fichier <b>cibles.json</b> déposé par ton PC dans ton dossier Google Drive) avant de pouvoir enregistrer une dépense.</p>
          <button class="btn2 envoi" data-act="charger">${svg('list')} Charger la liste des cibles</button>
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

      <div class="cible-cap">Cible</div>
      <div class="chips">${chipsHtml()}</div>


      <div class="champ">
        <div class="date-row" data-act="date-saisie">
          <span class="ic-cal">${svg('calendar')}</span>
          <span class="lbl">${S.date === auj() ? 'Aujourd’hui' : 'Le'} · ${Core.dateFr(S.date)}</span>
          <span class="chg">Changer</span>
        </div>
      </div>
      <div class="champ">
        <input class="txt" id="libelle" placeholder="Libellé (un mot) — ex. Boulangerie" value="${esc(S.libelle)}" maxlength="60" autocomplete="off">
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

  function chipsHtml() {
    const cibles = ciblesVisibles();
    if (!cibles.length) return `<div style="color:var(--muted);font:500 13px/1.4 var(--font);padding:8px 2px">Aucune cible pour ce type.</div>`;
    let out = '';
    let sepPose = false;
    for (const c of cibles) {
      // Séparateur avant le premier projet (§5.11 : projets à part).
      if (!sepPose && c.genre === 'projet') { out += '<div class="sep"></div>'; sepPose = true; }
      const on = S.cible === c.cle;
      const co = coul(c);
      const sous = c.genre === 'projet' ? 'projet' : (c.genre === 'pot' ? 'pot' : '');
      out += `<button class="chip ${c.genre === 'projet' ? 'proj' : ''} ${on ? 'on' : ''}" data-cible="${esc(c.cle)}"
        style="--cmain:${co.main};--cbg:${co.bg}">
        <span class="ic">${svgCible(c)}</span>
        <span class="nom">${esc(c.nom)}</span>
        ${sous ? `<span class="sous">${sous}</span>` : ''}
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
    // ⚠️ CORRIGER = UNE LIGNE NEUVE, JAMAIS UNE RÉÉCRITURE. On revérifie
    // ici que l'ancienne n'est pas partie entre-temps : si elle l'est, on
    // ne la marque pas remplacée — le PC a les deux, il les arbitre à la
    // revue, et on le dit au lieu de mentir.
    let partieEntreTemps = false;
    if (S.remplace) {
      const envoyes = await Store.uuidsEnvoyes();
      if (envoyes.has(S.remplace)) partieEntreTemps = true;
      else await Store.marquerStatut(S.remplace, 'remplacee', saisie.uuid);
    }
    await Store.ajouterSaisie(saisie);
    S.confirm = { type: S.type, cents, nom: sel.nom, coul: coul(sel) };
    // Remise à zéro : on garde le type, la date repart à aujourd'hui.
    S.montant = ''; S.cible = null; S.especes = false; S.libelle = ''; S.date = auj();
    S.remplace = null;
    poserCibleDefaut();
    await majEnAttente();
    if (partieEntreTemps) {
      S.confirm = null;
      modale('Corrigée, mais l’ancienne est déjà partie',
        'Ta correction est enregistrée. L’ancienne version avait été envoyée juste avant : ton PC te montrera les deux à la revue — garde celle qui est juste.', 'D’accord');
    }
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
    o.innerHTML = c.note
      ? `<div class="rond">${svg('check')}</div><div class="titre">Note ajoutée</div>
         <div class="empilee">${svg('cloudoff')} Empilée localement · synchro plus tard</div>`
      : `<div class="rond">${svg('check')}</div>
         <div class="titre">${c.type === 'avance' ? 'Avance enregistrée' : 'Dépense enregistrée'}</div>
         <div class="det num">${Core.euros(c.cents)}</div>
         <div class="chip-c">${esc(c.nom)}</div>
         <div class="empilee">${svg('cloudoff')} Empilée localement · synchro plus tard</div>`;
    root().appendChild(o);
  }

  // --- Envoi (transitoire : téléchargement d'un lot → à déposer dans Drive) ---
  // Web Share bloque le .json sur Chrome : on télécharge le fichier de lot,
  // à charge pour l'utilisateur de le déposer dans son dossier Drive via
  // l'appli Google Drive. La 9c rendra cet envoi silencieux automatique.
  async function fabriquerLot(source) {
    const { saisies, notes } = source === 'tout' ? await Store.tout() : await Store.enAttente();
    if (!saisies.length && !notes.length) return null;
    const lotUuid = Core.uuid();
    const lot = Core.buildLot(saisies, notes, lotUuid);
    const nom = Core.lotFilename(lotUuid);
    const uuids = [...saisies.map((s) => s.uuid), ...notes.map((n) => n.uuid)];
    return { lot, nom, uuids, lotUuid };
  }

  // Bloc « Envoi vers le PC » (17-07-26) — une seule définition, partagée par
  // l'écran de saisie et l'écran de note : « Envoyer » ne doit JAMAIS
  // redevenir un bouton collé sous « Enregistrer » (l'erreur de l'utilisateur).
  // `avecLiens` : les liens secondaires n'ont de sens que sur la saisie.
  function blocEnvoi(avecLiens) {
    const n = S.enAttente;
    return `<div class="envoi-bloc">
      <div class="titre">Envoi vers le PC</div>
      <div class="etat">${n > 0
        ? `<b>${n}</b> ${n > 1 ? 'saisies en attente d’envoi' : 'saisie en attente d’envoi'}`
        : 'Tout est envoyé.'}</div>
      <button class="btn2 envoi" data-act="envoyer">${svg('send')} ${n > 0 ? `Envoyer (${n})` : 'Envoyer'}</button>
      ${n > 0 ? `<button class="lien" data-act="voir-attente">Voir et corriger ce qui n’est pas parti</button>` : ''}
      ${avecLiens ? `<button class="lien" data-act="charger">Mettre à jour la liste des cibles</button>
      <button class="lien" data-act="renvoyer">Tout renvoyer (après une restauration du PC)</button>` : ''}
    </div>`;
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

  // Envoi « silencieux » après une saisie : en 9b, on ne peut pas déposer
  // seul le fichier dans Drive (pas d'API). On n'AUTO-télécharge donc pas à
  // chaque saisie (ce serait envahissant) — l'indicateur « X en attente »
  // invite à envoyer par lot quand l'utilisateur le décide. La 9c
  // remplacera ceci par un vrai envoi silencieux automatique.
  function envoiSilencieux() { /* volontairement inactif en 9b — voir 9c */ }

  async function majEnAttente() {
    const { saisies, notes } = await Store.enAttente();
    S.enAttente = saisies.length + notes.length;
    S.toutEnvoye = S.enAttente === 0;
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
    await Store.enregistrerReferentiel(r.cibles, r.genere_le);
    S.ref = { cibles: r.cibles, genere_le: r.genere_le };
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

  // --- Corriger / annuler ce qui n'est pas encore parti ----------------

  async function ouvrirAttente() {
    S.attente = await Store.enAttente();
    S.mode = 'attente';
    render();
  }

  // Modifier = recharger la saisie dans l'écran de saisie et retenir
  // l'UUID à remplacer. Rien n'est écrit tant que tu ne valides pas.
  async function corriger(uuid) {
    const { saisies } = await Store.enAttente();
    const x = saisies.find((y) => y.uuid === uuid);
    if (!x) { // partie entre-temps : on ne la corrige plus
      modale('Déjà envoyée', 'Cette saisie vient de partir vers le PC. Corrige-la sur le PC, au moment de la revue.', 'D’accord');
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

  function confirmerAnnulation(uuid, estNote) {
    const o = document.createElement('div');
    o.className = 'overlay';
    o.innerHTML = `<div class="modal">
      <h3>Annuler cette ${estNote ? 'note' : 'saisie'} ?</h3>
      <p>Elle ne partira jamais vers le PC. Elle reste inscrite dans l’historique de ce téléphone — rien n’est effacé — mais elle est écartée de tous les envois.</p>
      <div class="foot">
        <button class="sec" data-non>Garder</button>
        <button class="prim" data-oui>Annuler la ${estNote ? 'note' : 'saisie'}</button>
      </div>
    </div>`;
    o.addEventListener('click', async (e) => {
      if (e.target === o || e.target.closest('[data-non]')) { o.remove(); return; }
      if (e.target.closest('[data-oui]')) {
        o.remove();
        await Store.marquerStatut(uuid, 'annulee', null);
        await majEnAttente();
        await ouvrirAttente();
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
    const lib = r.querySelector('#libelle');
    if (lib) lib.oninput = () => { S.libelle = lib.value; };
    const nt = r.querySelector('#note-txt');
    if (nt) nt.oninput = () => { S.note = nt.value; majBoutonNote(); };
    const fic = r.querySelector('#fichier-ref');
    if (fic) fic.onchange = () => { const f = fic.files && fic.files[0]; lireFichierRef(f); };
    r.querySelectorAll('[data-act]').forEach((b) => b.onclick = () => {
      switch (b.dataset.act) {
        // Le bouton n'écrit plus directement : il ouvre le récap (§3-61d).
        case 'enregistrer': recapAvantValidation(); break;
        case 'ajouter-note': ajouterNote(); break;
        case 'envoyer': confirmerEnvoi(); break;
        case 'renvoyer': confirmerRenvoi(); break;
        case 'charger': ouvrirFichierRef(); break;
        case 'date-saisie': ouvrirCal('saisie'); break;
        case 'date-note': ouvrirCal('note'); break;
        case 'voir-attente': ouvrirAttente(); break;
      }
    });
    r.querySelectorAll('[data-corriger]').forEach((b) => b.onclick = () => corriger(b.dataset.corriger));
    r.querySelectorAll('[data-annuler]').forEach((b) => b.onclick = () => confirmerAnnulation(b.dataset.annuler, false));
    r.querySelectorAll('[data-annuler-note]').forEach((b) => b.onclick = () => confirmerAnnulation(b.dataset.annulerNote, true));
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
    const { saisies, notes } = await Store.enAttente();
    const n = saisies.length + notes.length;
    if (n === 0) { // rien à envoyer : message direct, pas de confirmation
      modale('Rien à envoyer', 'Toutes tes saisies sont déjà envoyées.', 'D’accord');
      return;
    }
    const detail = [
      saisies.length ? `<b>${saisies.length}</b> ${saisies.length > 1 ? 'saisies' : 'saisie'}` : null,
      notes.length ? `<b>${notes.length}</b> ${notes.length > 1 ? 'notes' : 'note'}` : null,
    ].filter(Boolean).join(' et ');
    const o = document.createElement('div');
    o.className = 'overlay';
    o.innerHTML = `<div class="modal">
      <h3>Envoyer ${detail} ?</h3>
      <p>Un fichier va être téléchargé — tu devras le déposer dans ton dossier <b>synchronisation</b> depuis l’appli Google Drive.</p>
      <p style="margin-top:10px">Si tu t’es trompé de bouton, ce n’est pas grave : <b>envoyer deux fois ne crée aucun doublon</b> sur ton PC.</p>
      <div class="foot">
        <button class="sec" data-non>Annuler</button>
        <button class="prim" data-oui>Envoyer</button>
      </div>
    </div>`;
    o.addEventListener('click', (e) => {
      if (e.target === o || e.target.closest('[data-non]')) { o.remove(); return; }
      if (e.target.closest('[data-oui]')) { o.remove(); envoyer('attente'); }
    });
    root().appendChild(o);
  }

  function confirmerRenvoi() {
    const o = document.createElement('div');
    o.className = 'overlay';
    o.innerHTML = `<div class="modal">
      <h3>Tout renvoyer ?</h3>
      <p>Prépare un fichier contenant <b>toutes</b> tes saisies et notes, même celles déjà envoyées. Utile seulement après une restauration de sauvegarde sur le PC. Ton PC ignore automatiquement ce qu’il a déjà (aucun doublon).</p>
      <div class="foot">
        <button class="sec" data-non>Annuler</button>
        <button class="prim" data-oui>Tout renvoyer</button>
      </div>
    </div>`;
    o.addEventListener('click', (e) => {
      if (e.target === o || e.target.closest('[data-non]')) { o.remove(); return; }
      if (e.target.closest('[data-oui]')) { o.remove(); envoyer('tout'); }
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
      if (ref && ref.cibles) S.ref = { cibles: ref.cibles, genere_le: ref.genere_le };
      poserCibleDefaut();
      await majEnAttente();
    } catch (e) { console.error('Init stockage :', e); }
    render();
    // Enregistrement du service worker (hors-ligne) — sans bloquer l'UI.
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  document.addEventListener('DOMContentLoaded', init);
  window.CadrageMobile = { S, render }; // exposé pour la page de tests
})();
