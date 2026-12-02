/**
 * ============================================================================
 *  Code.gs — Configuration, installation, base de données (Sheets), API Web App
 *  Projet : Finances_Perso — 100 % Google Apps Script, coût 0 €
 * ============================================================================
 *
 *  Fonctions à lancer à la main depuis l'éditeur (menu déroulant "Exécuter") :
 *    - setup()              → crée dossiers Drive + onglets + budgets par défaut
 *    - checkGroqSetup()     → vérifie la clé API et la disponibilité du modèle
 *    - installTrigger()     → installe le scan automatique des tickets (11h et 17h)
 *    - uninstallTrigger()   → le supprime
 *    - processPendingTickets() → traite immédiatement Tickets_A_Traiter
 *
 *  Les fonctions qui finissent par "_" sont privées (invisibles depuis la Web App).
 */

/* ------------------------------------------------------------------ CONFIG */

const CONFIG = {
  ROOT_FOLDER: 'Finances_Perso',
  INBOX_FOLDER: 'Tickets_A_Traiter',
  DONE_FOLDER: 'Tickets_Traites',
  SPREADSHEET_NAME: 'Finances_Perso_DB',   // utilisé seulement si le script n'est pas lié à un Sheet

  SHEET_EXPENSES: 'Depenses',
  SHEET_BUDGETS: 'Budgets',
  SHEET_LOGS: 'Logs',

  TRIGGER_HOURS: [11, 17],     // heures de passage du scan automatique (ici 11h et 17h)
  MAX_FILES_PER_RUN: 25,       // nb max de tickets par exécution
  MAX_RUN_MS: 4.5 * 60 * 1000, // on s'arrête avant la limite de 6 min d'Apps Script
  LOG_MAX_ROWS: 2000,          // l'onglet Logs est purgé au-delà

  PAYMENT_MODES: ['Carte bancaire', 'Espèces', 'Virement', 'Prélèvement', 'Chèque', 'Ticket restaurant', 'Autre'],
  TYPES: ['Variable', 'Fixe'],
  SOURCES: ['Photo Drive', 'Saisie manuelle'],
  STATUTS: ['OK', 'A vérifier'],
  DEFAULT_CATEGORY: 'Divers',
};

const HEADERS = {
  Depenses: ['ID', 'Date', 'Commercant', 'Categorie', 'Sous_Categorie', 'Montant_TTC', 'Mode_Paiement',
             'Type', 'Source', 'Lien_Justificatif', 'Statut_Verification', 'Notes'],
  Budgets:  ['Categorie', 'Budget_Mensuel', 'Couleur', 'Type_Defaut'],
  Logs:     ['Horodatage', 'Niveau', 'Action', 'Message', 'Fichier'],
};

/** Budgets créés au premier setup() — ensuite, tout se modifie directement dans l'onglet Budgets. */
const DEFAULT_BUDGETS = [
  ['Alimentation',        400, '#10b981', 'Variable'],
  ['Logement',            900, '#6366f1', 'Fixe'],
  ['Factures & Énergie',  150, '#0ea5e9', 'Fixe'],
  ['Abonnements',          60, '#64748b', 'Fixe'],
  ['Transport',           150, '#f59e0b', 'Variable'],
  ['Restaurants',         120, '#ef4444', 'Variable'],
  ['Santé',                50, '#06b6d4', 'Variable'],
  ['Loisirs',             100, '#ec4899', 'Variable'],
  ['Shopping',            100, '#8b5cf6', 'Variable'],
  ['Divers',               80, '#94a3b8', 'Variable'],
];

const FALLBACK_COLORS = ['#10b981', '#6366f1', '#0ea5e9', '#f59e0b', '#ef4444', '#06b6d4', '#ec4899', '#8b5cf6', '#84cc16', '#94a3b8'];

/* ------------------------------------------------------------ INSTALLATION */

/** Crée (ou retrouve) toute la structure. Peut être relancé sans risque. */
function setup() {
  const props = PropertiesService.getScriptProperties();

  // 1. Dossiers Drive
  const root  = findOrCreateFolder_(DriveApp.getRootFolder(), CONFIG.ROOT_FOLDER, props.getProperty('ROOT_FOLDER_ID'));
  const inbox = findOrCreateFolder_(root, CONFIG.INBOX_FOLDER, props.getProperty('INBOX_FOLDER_ID'));
  const done  = findOrCreateFolder_(root, CONFIG.DONE_FOLDER, props.getProperty('DONE_FOLDER_ID'));
  props.setProperties({
    ROOT_FOLDER_ID: root.getId(),
    INBOX_FOLDER_ID: inbox.getId(),
    DONE_FOLDER_ID: done.getId(),
  });

  // 2. Google Sheet (celui auquel le script est lié, sinon on en crée un)
  let ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    const id = props.getProperty('SPREADSHEET_ID');
    ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.create(CONFIG.SPREADSHEET_NAME);
  }
  props.setProperty('SPREADSHEET_ID', ss.getId());
  try { DriveApp.getFileById(ss.getId()).moveTo(root); } catch (e) { /* déjà rangé ou droits limités */ }
  ss.setSpreadsheetTimeZone(Session.getScriptTimeZone());

  // 3. Onglets, en-têtes, formats, validations
  ensureSheets_(ss);

  log_('INFO', 'setup', 'Installation terminée');
  Logger.log('✅ Installation OK');
  Logger.log('Sheet : ' + ss.getUrl());
  Logger.log('Dossier à surveiller : ' + inbox.getUrl());
  if (!props.getProperty('GROQ_API_KEY')) {
    Logger.log('⚠️  Ajoutez maintenant GROQ_API_KEY dans Paramètres du projet > Propriétés du script.');
  }
}

/** Installe le scan automatique : un passage par heure listée dans CONFIG.TRIGGER_HOURS. */
function installTrigger() {
  removeTriggers_();
  CONFIG.TRIGGER_HOURS.forEach(h => {
    ScriptApp.newTrigger('processPendingTickets')
      .timeBased()
      .everyDays(1)
      .atHour(h)           // Google exécute dans une fenêtre d'environ 15 min autour de l'heure
      .create();
  });
  log_('INFO', 'trigger', 'Déclencheurs installés à ' + CONFIG.TRIGGER_HOURS.join('h, ') + 'h');
  Logger.log('✅ Scan automatique chaque jour à ' + CONFIG.TRIGGER_HOURS.join('h et ') + 'h');
}

function uninstallTrigger() {
  removeTriggers_();
  Logger.log('Déclencheur supprimé');
}

function removeTriggers_() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'processPendingTickets')
    .forEach(t => ScriptApp.deleteTrigger(t));
}

function findOrCreateFolder_(parent, name, knownId) {
  if (knownId) {
    try {
      const f = DriveApp.getFolderById(knownId);
      if (!f.isTrashed()) return f;
    } catch (e) { /* dossier supprimé : on le recrée */ }
  }
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function ensureSheets_(ss) {
  const exp = getOrCreateSheet_(ss, CONFIG.SHEET_EXPENSES, HEADERS.Depenses);
  const bud = getOrCreateSheet_(ss, CONFIG.SHEET_BUDGETS, HEADERS.Budgets);
  getOrCreateSheet_(ss, CONFIG.SHEET_LOGS, HEADERS.Logs);

  // Budgets par défaut (uniquement si l'onglet est vide)
  if (bud.getLastRow() < 2) {
    bud.getRange(2, 1, DEFAULT_BUDGETS.length, 4).setValues(DEFAULT_BUDGETS);
    DEFAULT_BUDGETS.forEach((b, i) => bud.getRange(i + 2, 3).setBackground(b[2]).setFontColor('#ffffff'));
  }
  bud.getRange('B2:B').setNumberFormat('#,##0.00 "€"');
  bud.getRange('D2:D').setDataValidation(listRule_(CONFIG.TYPES));

  // Formats et listes déroulantes de l'onglet Depenses
  exp.getRange('B2:B').setNumberFormat('dd/mm/yyyy');
  exp.getRange('F2:F').setNumberFormat('#,##0.00 "€"');
  exp.getRange('D2:D').setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInRange(bud.getRange('A2:A'), true).setAllowInvalid(true).build());
  exp.getRange('G2:G').setDataValidation(listRule_(CONFIG.PAYMENT_MODES));
  exp.getRange('H2:H').setDataValidation(listRule_(CONFIG.TYPES));
  exp.getRange('I2:I').setDataValidation(listRule_(CONFIG.SOURCES));
  exp.getRange('K2:K').setDataValidation(listRule_(CONFIG.STATUTS));
  exp.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule()
      .whenTextEqualTo('A vérifier').setBackground('#fde68a').setFontColor('#92400e')
      .setRanges([exp.getRange('K2:K')]).build(),
  ]);

  // Supprime la feuille vide créée par défaut
  ['Feuille 1', 'Feuille1', 'Sheet1'].forEach(n => {
    const s = ss.getSheetByName(n);
    if (s && s.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(s);
  });
}

function getOrCreateSheet_(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  const first = sh.getRange(1, 1, 1, headers.length).getValues()[0];
  if (first.join('') === '') {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
  sh.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#0f172a').setFontColor('#ffffff');
  sh.setFrozenRows(1);
  return sh;
}

function listRule_(list) {
  return SpreadsheetApp.newDataValidation().requireValueInList(list, true).setAllowInvalid(true).build();
}

/* ---------------------------------------------------------------- ACCÈS */

let SS_CACHE_ = null;

function prop_(key) {
  return PropertiesService.getScriptProperties().getProperty(key);
}

function getSS_() {
  if (SS_CACHE_) return SS_CACHE_;
  const id = prop_('SPREADSHEET_ID');
  if (!id) throw new Error("Installation incomplète : lancez d'abord la fonction setup().");
  SS_CACHE_ = SpreadsheetApp.openById(id);
  return SS_CACHE_;
}

function getSheet_(name) {
  const sh = getSS_().getSheetByName(name);
  if (!sh) throw new Error('Onglet introuvable : ' + name + ' (relancez setup())');
  return sh;
}

function getFolder_(propKey) {
  const id = prop_(propKey);
  if (!id) throw new Error('Dossier non configuré (' + propKey + ') : lancez setup().');
  return DriveApp.getFolderById(id);
}

function tz_() {
  return Session.getScriptTimeZone();
}

/* ---------------------------------------------------------------- LOGS */

function log_(level, action, message, fileName) {
  const msg = String(message || '').slice(0, 1000);
  console.log('[' + level + '] ' + action + ' — ' + msg + (fileName ? ' (' + fileName + ')' : ''));
  try {
    const sh = getSheet_(CONFIG.SHEET_LOGS);
    sh.appendRow([new Date(), level, action, msg, fileName || '']);
    const extra = sh.getLastRow() - 1 - CONFIG.LOG_MAX_ROWS;
    if (extra > 0) sh.deleteRows(2, extra);
  } catch (e) {
    console.error('Écriture du log impossible : ' + e.message);
  }
}

/* --------------------------------------------------------- UTILITAIRES */

function round2_(n) {
  return Math.round(Number(n) * 100) / 100;
}

function toNumber_(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return isFinite(v) ? v : null;
  const s = String(v).replace(/\s/g, '').replace(/[€$£]/g, '').replace(',', '.').replace(/[^\d.\-]/g, '');
  const n = parseFloat(s);
  return isFinite(n) ? n : null;
}

/** Date (objet ou texte) → "AAAA-MM-JJ" ou "" */
function toIsoDate_(d) {
  if (d instanceof Date && !isNaN(d)) return Utilities.formatDate(d, tz_(), 'yyyy-MM-dd');
  const s = String(d || '').trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[1] + '-' + m[2] + '-' + m[3];
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  return '';
}

/** "AAAA-MM-JJ" → Date à midi (évite tout décalage de fuseau) */
function parseIsoDate_(s) {
  const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3], 12, 0, 0);
  return isNaN(d) ? null : d;
}

/** Supprime accents, casse et ponctuation (comparaison de commerçants) */
function normalizeKey_(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Empêche l'injection de formules dans le Sheet (texte commençant par = + - @) */
function safeCell_(v) {
  const s = String(v == null ? '' : v).trim();
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function newId_() {
  return 'DEP-' + Utilities.formatDate(new Date(), tz_(), 'yyyyMMdd-HHmmss') + '-' +
    Math.random().toString(36).slice(2, 5).toUpperCase();
}

/* ------------------------------------------------------------- BUDGETS */

function getBudgets_() {
  const sh = getSheet_(CONFIG.SHEET_BUDGETS);
  const n = sh.getLastRow() - 1;
  if (n < 1) return [];
  const range = sh.getRange(2, 1, n, 4);
  const values = range.getValues();
  const bgs = range.getBackgrounds();
  return values
    .map((r, i) => {
      const txt = String(r[2] || '').trim();
      const bg = bgs[i][2];
      const couleur = /^#[0-9a-f]{6}$/i.test(txt) ? txt
        : (bg && bg !== '#ffffff' ? bg : FALLBACK_COLORS[i % FALLBACK_COLORS.length]);
      return {
        categorie: String(r[0] || '').trim(),
        budget: Number(r[1]) || 0,
        couleur: couleur,
        typeDefaut: String(r[3]).trim() === 'Fixe' ? 'Fixe' : 'Variable',
      };
    })
    .filter(b => b.categorie);
}

function typeForCategory_(categorie, budgets) {
  const b = (budgets || getBudgets_()).find(x => x.categorie === categorie);
  return b ? b.typeDefaut : 'Variable';
}

/* ------------------------------------------------------------ DÉPENSES */

function readExpenses_() {
  const sh = getSheet_(CONFIG.SHEET_EXPENSES);
  const n = sh.getLastRow() - 1;
  if (n < 1) return [];
  const H = HEADERS.Depenses;
  return sh.getRange(2, 1, n, H.length).getValues()
    .map((r, i) => {
      const o = { _row: i + 2 };
      H.forEach((h, j) => { o[h] = r[j]; });
      return o;
    })
    .filter(o => String(o.ID).trim() !== '');
}

/** Ligne du Sheet → objet JSON envoyé au navigateur (pas d'objets Date) */
function serializeExpense_(o) {
  return {
    id: String(o.ID),
    date: toIsoDate_(o.Date),
    commercant: String(o.Commercant || ''),
    categorie: String(o.Categorie || ''),
    sousCategorie: String(o.Sous_Categorie || ''),
    montant: Number(o.Montant_TTC) || 0,
    modePaiement: String(o.Mode_Paiement || ''),
    type: String(o.Type || 'Variable'),
    source: String(o.Source || ''),
    lien: String(o.Lien_Justificatif || ''),
    statut: String(o.Statut_Verification || 'OK'),
    notes: String(o.Notes || ''),
  };
}

function expenseToRow_(id, e) {
  return [
    id,
    parseIsoDate_(e.date) || '',
    safeCell_(e.commercant),
    safeCell_(e.categorie),
    safeCell_(e.sousCategorie),
    e.montant === '' || e.montant == null ? '' : round2_(e.montant),
    safeCell_(e.modePaiement),
    e.type || 'Variable',
    e.source || 'Saisie manuelle',
    e.lien || '',
    e.statut || 'OK',
    safeCell_(e.notes),
  ];
}

function appendExpense_(e) {
  const id = e.id || newId_();
  getSheet_(CONFIG.SHEET_EXPENSES).appendRow(expenseToRow_(id, e));
  return id;
}

function updateExpenseRow_(rowNumber, id, e) {
  getSheet_(CONFIG.SHEET_EXPENSES)
    .getRange(rowNumber, 1, 1, HEADERS.Depenses.length)
    .setValues([expenseToRow_(id, e)]);
}

/** Doublon = même date + même montant + même commerçant (comparaison tolérante) */
function findDuplicate_(dateIso, montant, commercant, excludeId, rows) {
  if (!dateIso || montant === '' || montant == null) return null;
  const key = normalizeKey_(commercant);
  return (rows || readExpenses_()).find(o => {
    if (excludeId && String(o.ID) === String(excludeId)) return false;
    if (toIsoDate_(o.Date) !== dateIso) return false;
    if (Math.abs((Number(o.Montant_TTC) || 0) - Number(montant)) > 0.005) return false;
    const k = normalizeKey_(o.Commercant);
    return k === key || (k.length >= 4 && key.length >= 4 && (k.indexOf(key) >= 0 || key.indexOf(k) >= 0));
  }) || null;
}

/** Contrôle et nettoie les données envoyées par le formulaire */
function validateForm_(form, budgets) {
  form = form || {};
  const date = toIsoDate_(form.date);
  if (!date) throw new Error('Date invalide');
  const montant = toNumber_(form.montant);
  if (montant === null || montant === 0) throw new Error('Montant invalide');
  const commercant = String(form.commercant || '').trim();
  if (!commercant) throw new Error('Commerçant obligatoire');

  const cats = budgets.map(b => b.categorie);
  const categorie = cats.indexOf(form.categorie) >= 0 ? form.categorie
    : (cats.indexOf(CONFIG.DEFAULT_CATEGORY) >= 0 ? CONFIG.DEFAULT_CATEGORY : (cats[0] || CONFIG.DEFAULT_CATEGORY));

  return {
    id: form.id ? String(form.id) : '',
    fileId: form.fileId ? String(form.fileId) : '',
    date: date,
    commercant: commercant.slice(0, 80),
    categorie: categorie,
    sousCategorie: String(form.sousCategorie || '').trim().slice(0, 60),
    montant: round2_(montant),
    modePaiement: CONFIG.PAYMENT_MODES.indexOf(form.modePaiement) >= 0 ? form.modePaiement : '',
    type: CONFIG.TYPES.indexOf(form.type) >= 0 ? form.type : typeForCategory_(categorie, budgets),
    statut: CONFIG.STATUTS.indexOf(form.statut) >= 0 ? form.statut : 'OK',
    notes: String(form.notes || '').trim().slice(0, 500),
    source: form.fileId ? 'Photo Drive' : 'Saisie manuelle',
    lien: '',
  };
}

/* ======================================================================
 *  API APPELÉE PAR LA WEB APP (google.script.run)
 * ====================================================================== */

/** Toutes les données nécessaires au dashboard */
function getAppData() {
  const budgets = getBudgets_();
  const expenses = readExpenses_().map(serializeExpense_);
  return {
    budgets: budgets,
    expenses: expenses,
    paymentModes: CONFIG.PAYMENT_MODES,
    types: CONFIG.TYPES,
    statuts: CONFIG.STATUTS,
    today: toIsoDate_(new Date()),
    sheetUrl: getSS_().getUrl(),
    inboxUrl: getFolder_('INBOX_FOLDER_ID').getUrl(),
  };
}

/**
 * Création ou modification d'une dépense.
 * Retourne {status:'ok', data} ou {status:'duplicate', match} si un doublon est détecté
 * (renvoyer avec form.force = true pour enregistrer quand même).
 */
function saveExpense(form) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const budgets = getBudgets_();
    const f = validateForm_(form, budgets);
    const rows = readExpenses_();

    if (!form.force) {
      const dup = findDuplicate_(f.date, f.montant, f.commercant, f.id, rows);
      if (dup) return { status: 'duplicate', match: serializeExpense_(dup) };
    }

    // Justificatif envoyé depuis la Web App : renommage + archivage
    if (f.fileId) {
      const file = DriveApp.getFileById(f.fileId);
      archiveFile_(file, f.date, f.commercant, f.montant);
      f.lien = file.getUrl();
    }

    if (f.id) {
      const existing = rows.find(o => String(o.ID) === f.id);
      if (!existing) throw new Error('Dépense introuvable : ' + f.id);
      if (!f.fileId) {
        f.lien = String(existing.Lien_Justificatif || '');
        f.source = String(existing.Source || 'Saisie manuelle');
      }
      updateExpenseRow_(existing._row, f.id, f);
      log_('INFO', 'modification', f.id + ' — ' + f.commercant + ' ' + f.montant + ' €');
    } else {
      const id = appendExpense_(f);
      log_('INFO', 'ajout', id + ' — ' + f.commercant + ' ' + f.montant + ' € (' + f.source + ')');
    }
    return { status: 'ok', data: getAppData() };
  } finally {
    lock.releaseLock();
  }
}

/** Suppression d'une ligne (le justificatif reste dans Drive par sécurité) */
function deleteExpense(id) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const row = readExpenses_().find(o => String(o.ID) === String(id));
    if (!row) throw new Error('Dépense introuvable : ' + id);
    getSheet_(CONFIG.SHEET_EXPENSES).deleteRow(row._row);
    log_('INFO', 'suppression', id + ' — ' + row.Commercant + ' ' + row.Montant_TTC + ' €');
    return getAppData();
  } finally {
    lock.releaseLock();
  }
}

/**
 * Upload d'une photo depuis la Web App : enregistre dans Drive, analyse immédiatement
 * et renvoie l'extraction pour pré-remplir le formulaire.
 * Le fichier va directement dans Tickets_Traites (et non A_Traiter) pour que le
 * déclencheur automatique ne le traite pas une seconde fois.
 */
function uploadReceipt(base64, mimeType, originalName) {
  if (!/^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/.test(mimeType)) {
    throw new Error('Format non supporté : ' + mimeType);
  }
  const ext = extFromMime_(mimeType);
  const name = 'UPLOAD_' + Utilities.formatDate(new Date(), tz_(), 'yyyyMMdd_HHmmss') + '.' + ext;
  const blob = Utilities.newBlob(Utilities.base64Decode(base64), mimeType, name);
  const file = getFolder_('DONE_FOLDER_ID').createFile(blob);

  const extraction = analyzeReceiptFile_(file);
  const dup = findDuplicate_(extraction.date, extraction.montant, extraction.commercant, null, null);
  log_('INFO', 'upload-webapp',
    'Analyse ' + extraction.moteur + ' — ' + (extraction.commercant || '?') + ' ' + (extraction.montant || '?') + ' €',
    originalName || name);

  return {
    fileId: file.getId(),
    fileUrl: file.getUrl(),
    extraction: extraction,
    duplicate: dup ? serializeExpense_(dup) : null,
  };
}

function extFromMime_(mime) {
  return ({
    'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
    'image/heic': 'heic', 'image/heif': 'heif', 'application/pdf': 'pdf',
  })[mime] || 'bin';
}

/* ------------------------------------------------------------- WEB APP */

function doGet() {
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle('Mes Finances')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1')
    .setFaviconUrl('https://fonts.gstatic.com/s/e/notoemoji/latest/1f4b6/512.png');
}

/** Inclusion des fichiers HTML partiels (<?!= include('Styles') ?>) */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

/* ------------------------------------------------- MENU DANS LE SHEET */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('💶 Finances')
    .addItem('Traiter les tickets maintenant', 'processPendingTickets')
    .addItem("Afficher le lien de l'application", 'showWebAppUrl')
    .addToUi();
}

function showWebAppUrl() {
  const url = ScriptApp.getService().getUrl();
  SpreadsheetApp.getUi().alert(url ? 'Application : ' + url : "La Web App n'est pas encore déployée.");
}
