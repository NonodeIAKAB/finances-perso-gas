/**
 * ============================================================================
 *  OCR.gs — Lecture des tickets
 *  1) Groq Vision (palier gratuit, API compatible OpenAI) → JSON strict
 *  2) Repli : OCR natif Google Drive + extraction heuristique (si Groq échoue / quota)
 * ============================================================================
 */

/* ------------------------------------------------------------ CONFIG GROQ */

const GROQ = {
  ENDPOINT: 'https://api.groq.com/openai/v1/chat/completions',
  MODELS_ENDPOINT: 'https://api.groq.com/openai/v1/models',

  // ⇩⇩ MODÈLE VISION — c'est la SEULE ligne à changer si Groq met à jour son catalogue.
  //    Liste à jour : https://console.groq.com/docs/vision
  //    (décembre 2026 : "qwen/qwen3.8-27b" = vision, disponible pour tous ;
  //     "meta-models/muse-spark-open" = vision, en préversion limitée)
  MODEL: 'qwen/qwen3.8-27b',

  // Qwen3.x est un modèle "à réflexion" : on la coupe pour obtenir un JSON rapide et économe en jetons.
  // Si un futur modèle refuse ce paramètre, le script réessaie automatiquement sans. Mettre null pour le retirer.
  REASONING_EFFORT: 'none',

  TEMPERATURE: 0.1,
  MAX_TOKENS: 800,
  CONFIDENCE_THRESHOLD: 0.7,            // en dessous → "A vérifier"
  MAX_RAW_IMAGE_BYTES: 3.5 * 1024 * 1024, // au-delà, on envoie l'aperçu Drive redimensionné
  THUMBNAIL_SIZE: 1600,                  // px, côté le plus long de l'aperçu Drive
};

const SUPPORTED_MIME = /^(image\/(jpeg|png|webp|heic|heif|gif)|application\/pdf)$/;

/* ======================================================================
 *  DÉCLENCHEUR : traitement du dossier Tickets_A_Traiter
 * ====================================================================== */

function processPendingTickets() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) {
    console.log('Traitement déjà en cours, on passe.');
    return;
  }
  const start = Date.now();
  let processed = 0;
  try {
    const inbox = getFolder_('INBOX_FOLDER_ID');
    const files = inbox.getFiles();
    const rows = readExpenses_();      // lu une fois, complété au fil du lot (doublons intra-lot)
    const budgets = getBudgets_();

    while (files.hasNext() && processed < CONFIG.MAX_FILES_PER_RUN && Date.now() - start < CONFIG.MAX_RUN_MS) {
      const file = files.next();
      const name = file.getName();
      if (/^ERREUR_/.test(name)) continue;             // déjà en échec : intervention manuelle requise

      if (!SUPPORTED_MIME.test(file.getMimeType())) {
        log_('WARN', 'scan', 'Format ignoré (' + file.getMimeType() + ')', name);
        file.setName('ERREUR_FORMAT_' + name);
        continue;
      }

      processed++;
      try {
        processOneFile_(file, rows, budgets);
      } catch (err) {
        log_('ERROR', 'traitement', err.message, name);
        try { file.setName('ERREUR_' + name); } catch (e) { /* ignore */ }
      }
    }
    if (processed) log_('INFO', 'scan', processed + ' fichier(s) traité(s) en ' + Math.round((Date.now() - start) / 1000) + ' s');
  } finally {
    lock.releaseLock();
  }
}

function processOneFile_(file, rows, budgets) {
  const originalName = file.getName();
  const x = analyzeReceiptFile_(file, budgets);

  // Doublon : on archive le fichier préfixé DOUBLON_ sans créer de ligne
  const dup = findDuplicate_(x.date, x.montant, x.commercant, null, rows);
  if (dup) {
    archiveFile_(file, x.date, x.commercant, x.montant, 'DOUBLON_');
    log_('WARN', 'doublon', 'Ticket ignoré : identique à ' + dup.ID, originalName);
    return;
  }

  archiveFile_(file, x.date, x.commercant, x.montant);

  const e = {
    date: x.date,
    commercant: x.commercant || 'Inconnu',
    categorie: x.categorie,
    sousCategorie: x.sousCategorie,
    montant: x.montant,
    modePaiement: x.modePaiement,
    type: typeForCategory_(x.categorie, budgets),
    source: 'Photo Drive',
    lien: file.getUrl(),
    statut: x.aVerifier ? 'A vérifier' : 'OK',
    notes: buildNotes_(x, originalName),
  };
  const id = appendExpense_(e);
  rows.push({ ID: id, Date: parseIsoDate_(x.date), Montant_TTC: x.montant, Commercant: e.commercant });

  log_('INFO', 'ticket',
    id + ' — ' + e.commercant + ' ' + (x.montant || '?') + ' € [' + x.moteur + ', confiance ' + x.confiance + ']' +
    (x.aVerifier ? ' → A vérifier (' + x.raisons.join(', ') + ')' : ''),
    file.getName());
}

function buildNotes_(x, originalName) {
  const parts = [];
  if (x.raisons.length) parts.push('⚠ ' + x.raisons.join(', '));
  if (x.montantOrigine) parts.push('Montant d\'origine : ' + x.montantOrigine);
  if (x.remarques) parts.push(x.remarques);
  parts.push('Lu par ' + x.moteur + ' (confiance ' + x.confiance + ')');
  parts.push('Fichier : ' + originalName);
  return parts.join(' | ');
}

/* ------------------------------------------------------- ARCHIVAGE */

/** Renomme en AAAA-MM-JJ_Commercant_Montant.ext et déplace dans Tickets_Traites */
function archiveFile_(file, dateIso, commercant, montant, prefix) {
  const current = file.getName();
  const extMatch = current.match(/\.([a-z0-9]{2,5})$/i);
  const ext = extMatch ? extMatch[1].toLowerCase() : extFromMime_(file.getMimeType());
  const slug = String(commercant || 'Inconnu')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'Inconnu';
  const amount = (montant === '' || montant == null) ? '0.00' : Number(montant).toFixed(2);
  file.setName((prefix || '') + (dateIso || 'SANS-DATE') + '_' + slug + '_' + amount + '.' + ext);

  const done = getFolder_('DONE_FOLDER_ID');
  const parents = file.getParents();
  const alreadyDone = parents.hasNext() && parents.next().getId() === done.getId();
  if (!alreadyDone) file.moveTo(done);
  return file;
}

/* ======================================================================
 *  ANALYSE D'UN FICHIER : Groq d'abord, OCR Drive en secours
 * ====================================================================== */

function analyzeReceiptFile_(file, budgets) {
  budgets = budgets || getBudgets_();
  const categoryNames = budgets.map(b => b.categorie);
  let raw = null;
  let moteur = 'groq';
  let groqFailed = false;

  try {
    const visionBlob = getVisionBlob_(file);
    if (!visionBlob) throw new Error('Aperçu image indisponible pour ce fichier');
    raw = callGroqVision_(visionBlob, categoryNames);
  } catch (err) {
    groqFailed = true;
    log_('WARN', 'groq', 'Échec Groq → repli OCR Drive : ' + err.message, file.getName());
    try {
      moteur = 'ocr-drive';
      const text = driveOcrText_(file.getBlob());
      raw = parseReceiptText_(text, categoryNames);
    } catch (err2) {
      moteur = 'aucun';
      raw = {};
      log_('ERROR', 'ocr-drive', err2.message, file.getName());
    }
  }

  const x = normalizeExtraction_(raw, categoryNames, moteur);
  if (groqFailed) x.raisons.unshift('Groq indisponible');
  x.aVerifier = x.raisons.length > 0;
  return x;
}

/**
 * Prépare l'image envoyée à Groq :
 *  - JPG/PNG/WEBP raisonnables → envoyés tels quels
 *  - grosses photos, HEIC, PDF → aperçu redimensionné généré par Drive (1re page pour un PDF)
 */
function getVisionBlob_(file) {
  const mime = file.getMimeType();
  if (/^image\/(jpeg|png|webp)$/.test(mime) && file.getSize() <= GROQ.MAX_RAW_IMAGE_BYTES) {
    return file.getBlob();
  }
  return getDriveThumbnail_(file.getId());
}

/** Aperçu Drive en haute résolution (nécessite le service avancé Drive API) */
function getDriveThumbnail_(fileId) {
  if (typeof Drive === 'undefined') return null;
  for (let attempt = 0; attempt < 4; attempt++) {
    const meta = Drive.Files.get(fileId, { fields: 'thumbnailLink' });
    if (meta && meta.thumbnailLink) {
      const url = meta.thumbnailLink.replace(/=s\d+$/, '=s' + GROQ.THUMBNAIL_SIZE);
      const resp = UrlFetchApp.fetch(url, {
        headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
        muteHttpExceptions: true,
      });
      if (resp.getResponseCode() === 200) {
        const blob = resp.getBlob();
        if (!/^image\//.test(blob.getContentType() || '')) blob.setContentType('image/jpeg');
        return blob.setName('apercu.jpg');
      }
    }
    Utilities.sleep(2500); // Drive génère parfois l'aperçu quelques secondes après l'upload
  }
  return null;
}

/* ------------------------------------------------------------ APPEL GROQ */

function callGroqVision_(blob, categoryNames) {
  const key = prop_('GROQ_API_KEY');
  if (!key) throw new Error('GROQ_API_KEY absente des propriétés du script');

  const mime = blob.getContentType() || 'image/jpeg';
  const dataUrl = 'data:' + mime + ';base64,' + Utilities.base64Encode(blob.getBytes());

  // Toutes les consignes sont dans le message utilisateur : certains modèles vision
  // refusent un message "system" combiné à une image.
  const payload = {
    model: GROQ.MODEL,
    temperature: GROQ.TEMPERATURE,
    max_completion_tokens: GROQ.MAX_TOKENS,
    response_format: { type: 'json_object' },
    messages: [{
      role: 'user',
      content: [
        { type: 'text', text: buildPrompt_(categoryNames) },
        { type: 'image_url', image_url: { url: dataUrl } },
      ],
    }],
  };
  if (GROQ.REASONING_EFFORT) payload.reasoning_effort = GROQ.REASONING_EFFORT;

  let resp = groqFetch_(key, payload);

  // Paramètre de réflexion refusé par le modèle → on réessaie sans
  if (resp.code === 400 && payload.reasoning_effort && /reasoning/i.test(resp.body)) {
    delete payload.reasoning_effort;
    resp = groqFetch_(key, payload);
  }
  // Le mode JSON strict a échoué côté Groq → on réessaie en texte libre et on extrait le JSON nous-mêmes
  if (resp.code === 400 && /json_validate_failed/i.test(resp.body)) {
    delete payload.response_format;
    resp = groqFetch_(key, payload);
  }

  if (resp.code === 429) throw new Error('Quota Groq atteint (HTTP 429)');
  if (resp.code === 401) throw new Error('Clé Groq invalide (HTTP 401)');
  if (resp.code !== 200) throw new Error('Groq HTTP ' + resp.code + ' : ' + resp.body.slice(0, 300));

  const content = JSON.parse(resp.body).choices[0].message.content;
  return parseJsonLoose_(content);
}

function groqFetch_(key, payload) {
  const r = UrlFetchApp.fetch(GROQ.ENDPOINT, {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + key },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  });
  return { code: r.getResponseCode(), body: r.getContentText() };
}

function buildPrompt_(categoryNames) {
  return [
    "Tu es un moteur d'extraction de tickets de caisse et de factures (principalement français).",
    "Analyse l'image et réponds UNIQUEMENT avec un objet JSON valide, sans aucun texte autour, exactement de cette forme :",
    '{"date":"AAAA-MM-JJ ou null","commercant":"texte ou null","montant_ttc":nombre ou null,"devise":"code ISO 4217",' +
      '"categorie":"texte","sous_categorie":"texte ou null","mode_paiement":"texte ou null","confiance":nombre,"remarques":"texte"}',
    'Règles :',
    "- montant_ttc = TOTAL TTC réellement payé (TOTAL, NET À PAYER, MONTANT CB). Jamais un sous-total, la TVA ou la monnaie rendue. Nombre avec un point décimal, sans symbole.",
    "- devise = devise du ticket (EUR si €, ou si rien n'est indiqué sur un ticket français).",
    "- date = date de l'achat, au format AAAA-MM-JJ. Sur un ticket français, 03/04/26 signifie 3 avril 2026.",
    "- commercant = nom de l'enseigne (ex. \"Carrefour Market\"), pas l'adresse ni le SIRET.",
    '- categorie = EXACTEMENT une valeur de cette liste : ' + JSON.stringify(categoryNames),
    "- sous_categorie = précision courte facultative (ex. \"Courses\", \"Carburant\", \"Pharmacie\").",
    '- mode_paiement = une valeur de cette liste ou null : ' + JSON.stringify(CONFIG.PAYMENT_MODES),
    '- confiance = nombre entre 0 et 1 sur la justesse de date + montant + commerçant ; moins de 0.6 si image floue, coupée ou ambiguë.',
    "- remarques = phrase courte si quelque chose est douteux, sinon chaîne vide.",
    "- Si un champ est illisible, mets null. N'invente jamais une valeur.",
  ].join('\n');
}

/** Extrait le JSON même si le modèle ajoute du texte, des balises <think> ou des ``` */
function parseJsonLoose_(content) {
  let s = String(content || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```(?:json)?/gi, '')
    .trim();
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('Réponse Groq sans JSON : ' + s.slice(0, 200));
  return JSON.parse(s.slice(a, b + 1));
}

/* ----------------------------------------------- NORMALISATION / CONTRÔLES */

function isNullish_(v) {
  return v === null || v === undefined || /^(null|none|n\/a|)$/i.test(String(v).trim());
}

function normalizeExtraction_(raw, categoryNames, moteur) {
  raw = raw || {};
  const raisons = [];

  const date = sanitizeIsoDate_(raw.date);
  if (!date) raisons.push('date illisible');
  if (date && Date.now() - parseIsoDate_(date).getTime() > 60 * 86400000) raisons.push('date ancienne (' + date + '), à confirmer');

  let montant = isNullish_(raw.montant_ttc) ? null : toNumber_(raw.montant_ttc);
  if (!(montant > 0) || montant > 100000) { montant = null; raisons.push('montant illisible'); }

  let devise = String(isNullish_(raw.devise) ? 'EUR' : raw.devise).trim().toUpperCase();
  devise = ({ '€': 'EUR', '$': 'USD', '£': 'GBP', 'CHF.': 'CHF' })[devise] || devise.slice(0, 3);
  if (!/^[A-Z]{3}$/.test(devise)) devise = 'EUR';

  let montantOrigine = '';
  if (montant && devise !== 'EUR') {
    const converted = convertToEur_(montant, devise, date);
    if (converted) {
      montantOrigine = montant + ' ' + devise;
      montant = converted;
    } else {
      raisons.push('conversion ' + devise + '→EUR impossible');
    }
  }

  let confiance = toNumber_(raw.confiance);
  if (confiance === null) confiance = moteur === 'groq' ? 0.5 : 0.3;
  if (confiance > 1 && confiance <= 100) confiance = confiance / 100;
  confiance = Math.max(0, Math.min(1, confiance));
  if (confiance < GROQ.CONFIDENCE_THRESHOLD) raisons.push('confiance faible (' + confiance.toFixed(2) + ')');
  if (moteur !== 'groq') raisons.push('lu par OCR de secours');

  return {
    date: date || '',
    commercant: isNullish_(raw.commercant) ? '' : String(raw.commercant).replace(/\s+/g, ' ').trim().slice(0, 60),
    montant: montant === null ? '' : round2_(montant),
    montantOrigine: montantOrigine,
    devise: devise,
    categorie: matchFromList_(raw.categorie, categoryNames) ||
      (categoryNames.indexOf(CONFIG.DEFAULT_CATEGORY) >= 0 ? CONFIG.DEFAULT_CATEGORY : (categoryNames[0] || CONFIG.DEFAULT_CATEGORY)),
    sousCategorie: isNullish_(raw.sous_categorie) ? '' : String(raw.sous_categorie).trim().slice(0, 60),
    modePaiement: matchFromList_(raw.mode_paiement, CONFIG.PAYMENT_MODES) || '',
    confiance: round2_(confiance),
    moteur: moteur,
    remarques: isNullish_(raw.remarques) ? '' : String(raw.remarques).trim().slice(0, 200),
    raisons: raisons,
    aVerifier: raisons.length > 0,
  };
}

/** Accepte AAAA-MM-JJ ou JJ/MM/AA(AA) ; refuse les dates absurdes (futur, avant 2000) */
function sanitizeIsoDate_(v) {
  if (isNullish_(v)) return '';
  const s = String(v).trim();
  let y, m, d, r;
  if ((r = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) { y = +r[1]; m = +r[2]; d = +r[3]; }
  else if ((r = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/))) {
    d = +r[1]; m = +r[2]; y = +r[3]; if (y < 100) y += 2000;
  } else return '';
  const date = new Date(y, m - 1, d, 12);
  if (isNaN(date) || date.getMonth() !== m - 1 || date.getDate() !== d) return '';
  const now = new Date();
  if (y < 2000 || date.getTime() > now.getTime() + 2 * 86400000) return '';
  return y + '-' + ('0' + m).slice(-2) + '-' + ('0' + d).slice(-2);
}

/** Correspondance souple d'une valeur dans une liste (accents/casse ignorés) */
function matchFromList_(value, list) {
  if (isNullish_(value)) return '';
  const k = normalizeKey_(value);
  return list.find(x => normalizeKey_(x) === k) ||
         list.find(x => { const n = normalizeKey_(x); return n && (n.indexOf(k) >= 0 || k.indexOf(n) >= 0); }) || '';
}

/** Conversion devise → EUR via l'API publique et gratuite Frankfurter (taux BCE, sans clé) */
function convertToEur_(amount, devise, dateIso) {
  try {
    const url = 'https://api.frankfurter.dev/v1/' + (dateIso || 'latest') +
      '?base=' + encodeURIComponent(devise) + '&symbols=EUR&amount=' + amount;
    const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) return null;
    const eur = JSON.parse(r.getContentText()).rates.EUR;
    return eur ? round2_(eur) : null;
  } catch (e) {
    return null;
  }
}

/* ======================================================================
 *  REPLI : OCR natif Google Drive + heuristiques
 * ====================================================================== */

/** Convertit l'image/PDF en Google Doc avec OCR, récupère le texte, puis supprime le Doc */
function driveOcrText_(blob) {
  if (typeof Drive === 'undefined') throw new Error('Service avancé "Drive API" non activé');
  const created = Drive.Files.create(
    { name: 'OCR_TMP_' + Date.now(), mimeType: MimeType.GOOGLE_DOCS, parents: [prop_('ROOT_FOLDER_ID')] },
    blob,
    { ocrLanguage: 'fr', fields: 'id' }
  );
  try {
    return DocumentApp.openById(created.id).getBody().getText();
  } finally {
    try { DriveApp.getFileById(created.id).setTrashed(true); } catch (e) { /* ignore */ }
  }
}

/** Devine date / total / enseigne / paiement à partir du texte brut de l'OCR */
function parseReceiptText_(text, categoryNames) {
  const lines = String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const upper = lines.map(l => l.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase());
  const full = upper.join('\n');

  const amountRe = /(\d{1,5}(?:[ .]\d{3})*[.,]\d{2})(?!\d)/g;
  const toNum = s => parseFloat(s.replace(/[ .](?=\d{3}(?:[.,]|$))/g, '').replace(',', '.'));
  const amountsIn = l => (l.match(amountRe) || []).map(toNum).filter(n => n > 0 && n < 100000);

  // Montant : lignes TOTAL / NET A PAYER / MONTANT (hors sous-total, TVA, HT)
  let candidates = [];
  upper.forEach((l, i) => {
    if (/(TOTAL|NET\s*A\s*PAYER|A\s*PAYER|MONTANT|TTC)/.test(l) && !/(SOUS.?TOTAL|TVA|\bHT\b|RENDU)/.test(l)) {
      candidates = candidates.concat(amountsIn(l), amountsIn(upper[i + 1] || ''));
    }
  });
  if (!candidates.length) candidates = upper.reduce((acc, l) => acc.concat(amountsIn(l)), []);
  const montant = candidates.length ? Math.max.apply(null, candidates) : null;

  // Date
  const dm = full.match(/\b(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})\b/) || full.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  const date = dm ? sanitizeIsoDate_(dm[0]) : '';

  // Enseigne : 1re ligne "textuelle" plausible
  const skip = /(TICKET|BIENVENUE|FACTURE|CAISSE|\d{2}[\/.]\d{2}|TEL|SIRET|WWW\.)/;
  const commercant = (lines.find((l, i) => /[A-Za-zÀ-ÿ]{3,}/.test(l) && !skip.test(upper[i])) || '').slice(0, 40);

  // Paiement
  let mode = null;
  if (/(TICKET\s*RESTAURANT|TITRE\s*RESTAURANT|SWILE|EDENRED|CONECS)/.test(full)) mode = 'Ticket restaurant';
  else if (/(\bCB\b|CARTE|VISA|MASTERCARD|SANS\s*CONTACT|CONTACTLESS)/.test(full)) mode = 'Carte bancaire';
  else if (/ESPECES/.test(full)) mode = 'Espèces';
  else if (/CHEQUE/.test(full)) mode = 'Chèque';

  return {
    date: date || null,
    commercant: commercant || null,
    montant_ttc: montant,
    devise: /\bUSD\b|\$/.test(full) ? 'USD' : 'EUR',
    categorie: guessCategory_(commercant + ' ' + full, categoryNames),
    sous_categorie: null,
    mode_paiement: mode,
    confiance: 0.3,
    remarques: 'Extraction heuristique (OCR Drive)',
  };
}

/** Catégorie par mots-clés (utilisée seulement si la catégorie existe dans l'onglet Budgets) */
function guessCategory_(text, categoryNames) {
  const t = normalizeKey_(text);
  const MAP = {
    'Alimentation': ['carrefour', 'leclerc', 'lidl', 'auchan', 'intermarche', 'monoprix', 'franprix', 'casino', 'aldi', 'picard', 'biocoop', 'superu', 'boulangerie'],
    'Restaurants': ['restaurant', 'brasserie', 'mcdonald', 'burger', 'pizza', 'sushi', 'starbucks', 'kfc', 'ubereats', 'deliveroo'],
    'Transport': ['sncf', 'ratp', 'esso', 'shell', 'carburant', 'gazole', 'sansplomb', 'peage', 'parking', 'bolt'],
    'Santé': ['pharmacie', 'medecin', 'docteur', 'optique', 'dentiste', 'laboratoire'],
    'Shopping': ['fnac', 'darty', 'amazon', 'decathlon', 'zara', 'ikea', 'leroymerlin', 'castorama', 'action'],
    'Loisirs': ['cinema', 'ugc', 'pathe', 'gaumont', 'musee', 'concert', 'theatre'],
    'Abonnements': ['netflix', 'spotify', 'deezer', 'canal', 'disney'],
    'Factures & Énergie': ['edf', 'engie', 'veolia', 'totalenergies', 'freebox', 'orange', 'sfr', 'bouygues'],
  };
  for (const cat in MAP) {
    const existing = matchFromList_(cat, categoryNames);
    if (existing && MAP[cat].some(k => t.indexOf(k) >= 0)) return existing;
  }
  return categoryNames.indexOf(CONFIG.DEFAULT_CATEGORY) >= 0 ? CONFIG.DEFAULT_CATEGORY : (categoryNames[0] || '');
}

/* ======================================================================
 *  OUTIL DE DIAGNOSTIC
 * ====================================================================== */

/** Vérifie la clé Groq et que le modèle configuré existe toujours dans le catalogue */
function checkGroqSetup() {
  const key = prop_('GROQ_API_KEY');
  if (!key) { Logger.log('❌ GROQ_API_KEY absente des propriétés du script'); return; }
  const r = UrlFetchApp.fetch(GROQ.MODELS_ENDPOINT, { headers: { Authorization: 'Bearer ' + key }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) { Logger.log('❌ Clé refusée (HTTP ' + r.getResponseCode() + ') : ' + r.getContentText().slice(0, 200)); return; }
  const ids = JSON.parse(r.getContentText()).data.map(m => m.id);
  if (ids.indexOf(GROQ.MODEL) >= 0) {
    Logger.log('✅ Clé valide, modèle "' + GROQ.MODEL + '" disponible.');
  } else {
    Logger.log('⚠️ Clé valide mais modèle "' + GROQ.MODEL + '" introuvable. Modèles disponibles :\n' + ids.sort().join('\n'));
    Logger.log('→ Choisissez un modèle vision sur https://console.groq.com/docs/vision et modifiez GROQ.MODEL dans OCR.gs');
  }
  Logger.log('Drive API avancée : ' + (typeof Drive !== 'undefined' ? '✅ activée' : '❌ non activée (repli OCR indisponible)'));
}
