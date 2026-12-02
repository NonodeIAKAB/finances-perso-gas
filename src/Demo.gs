/**
 * ============================================================================
 *  Demo.gs — Données FICTIVES pour les captures d'écran / démonstration
 *  - addDemoData()    : ajoute 12 mois de dépenses fictives (déc. 2024 → nov. 2025)
 *  - removeDemoData() : supprime toutes les lignes dont l'ID commence par DEMO-
 *
 *  Les montants sont générés de façon déterministe (même résultat à chaque fois),
 *  avec une saisonnalité réaliste : chauffage l'hiver, cadeaux en décembre,
 *  vacances en août, rentrée en septembre.
 * ============================================================================
 */

/** Novembre 2025 : mois "vitrine", soigné à la main (2 tickets À vérifier, 2 catégories en dépassement) */
const DEMO_NOV_2025 = [
  // [jour, commerçant, catégorie, sous-catégorie, montant, paiement, source, statut, note]
  [1,  'Loyer appartement',  'Logement',           'Loyer',            890.00, 'Virement',          'Saisie manuelle', 'OK', ''],
  [1,  'Lidl',               'Alimentation',       'Courses',           38.45, 'Carte bancaire',    'Photo Drive',     'OK', ''],
  [2,  'Boulangerie Paul',   'Alimentation',       'Boulangerie',        6.80, 'Espèces',           'Saisie manuelle', 'OK', ''],
  [3,  'Total Energies',     'Voiture',            'Carburant',         62.30, 'Carte bancaire',    'Photo Drive',     'OK', ''],
  [3,  'Netflix',            'Abonnements',        'Streaming',         13.49, 'Prélèvement',       'Saisie manuelle', 'OK', ''],
  [4,  'Carrefour Market',   'Alimentation',       'Courses',           74.12, 'Carte bancaire',    'Photo Drive',     'OK', ''],
  [5,  'EDF',                'Factures & Énergie', 'Électricité',       78.00, 'Prélèvement',       'Saisie manuelle', 'OK', ''],
  [5,  'Spotify',            'Abonnements',        'Musique',           11.12, 'Prélèvement',       'Saisie manuelle', 'OK', ''],
  [6,  'Le Comptoir',        'Restaurants',        'Déjeuner',          18.50, 'Ticket restaurant', 'Photo Drive',     'OK', ''],
  [7,  'Pharmacie du Centre','Santé',              'Pharmacie',         14.90, 'Carte bancaire',    'Photo Drive',     'OK', ''],
  [8,  'Leclerc',            'Alimentation',       'Courses',           96.37, 'Carte bancaire',    'Photo Drive',     'OK', ''],
  [8,  'Cinéma Pathé',       'Loisirs',            'Cinéma',            24.00, 'Carte bancaire',    'Saisie manuelle', 'OK', ''],
  [9,  'Free Mobile',        'Factures & Énergie', 'Téléphone',         19.99, 'Prélèvement',       'Saisie manuelle', 'OK', ''],
  [10, 'Sushi Shop',         'Restaurants',        'Dîner',             32.60, 'Carte bancaire',    'Photo Drive',     'OK', ''],
  [11, 'Decathlon',          'Shopping',           'Sport',             49.99, 'Carte bancaire',    'Photo Drive',     'OK', ''],
  [12, 'Picard',             'Alimentation',       'Surgelés',          27.84, 'Carte bancaire',    'Photo Drive',     'OK', ''],
  [12, 'Parking Indigo',     'Voiture',            'Parking',            8.40, 'Carte bancaire',    'Saisie manuelle', 'OK', ''],
  [13, 'Boulangerie Paul',   'Alimentation',       'Boulangerie',        5.20, 'Espèces',           'Saisie manuelle', 'OK', ''],
  [14, 'Le Comptoir',        'Restaurants',        'Déjeuner',          16.90, 'Ticket restaurant', 'Photo Drive',     'OK', ''],
  [15, 'Monoprix',           'Alimentation',       'Courses',           42.18, 'Carte bancaire',    'Photo Drive',     'A vérifier', '⚠ confiance faible (0.55) | Lu par groq'],
  [15, 'Assurance auto',     'Voiture',            'Assurance',         54.00, 'Prélèvement',       'Saisie manuelle', 'OK', ''],
  [17, 'Médecin généraliste','Santé',              'Consultation',      30.00, 'Carte bancaire',    'Saisie manuelle', 'OK', 'Remboursement Sécu attendu'],
  [20, 'Pizzeria Napoli',    'Restaurants',        'Dîner',             41.00, 'Carte bancaire',    'Photo Drive',     'OK', ''],
  [22, 'Musée d\'Orsay',     'Loisirs',            'Culture',           16.00, 'Carte bancaire',    'Saisie manuelle', 'OK', ''],
  [23, 'Boulangerie Paul',   'Alimentation',       'Boulangerie',        7.40, 'Espèces',           'Saisie manuelle', 'OK', ''],
  [24, 'Veolia',             'Factures & Énergie', 'Eau',               32.00, 'Prélèvement',       'Saisie manuelle', 'OK', ''],
  [25, 'Le Comptoir',        'Restaurants',        'Déjeuner',          17.20, 'Ticket restaurant', 'Photo Drive',     'OK', ''],
  [27, 'Leclerc',            'Alimentation',       'Courses',           63.29, 'Carte bancaire',    'Photo Drive',     'OK', ''],
  [28, 'Concert Olympia',    'Loisirs',            'Sortie',            29.00, 'Carte bancaire',    'Saisie manuelle', 'OK', ''],
  [28, 'Péage A13',          'Voiture',            'Péage',              9.60, 'Carte bancaire',    'Photo Drive',     'A vérifier', '⚠ date illisible, corrigée à la main'],
  [29, 'Brasserie du Marché','Restaurants',        'Dîner',             38.70, 'Carte bancaire',    'Photo Drive',     'OK', ''],
  [29, 'Picard',             'Alimentation',       'Surgelés',          19.95, 'Carte bancaire',    'Photo Drive',     'OK', ''],
  [30, 'Cadeau anniversaire','Divers',             'Cadeau',            35.00, 'Carte bancaire',    'Saisie manuelle', 'OK', ''],
  [30, 'Lidl',               'Alimentation',       'Courses',           33.58, 'Carte bancaire',    'Photo Drive',     'OK', ''],
];

/** Ajoute 12 mois de dépenses fictives : décembre 2024 → novembre 2025. */
function addDemoData() {
  const sh = getSheet_(CONFIG.SHEET_EXPENSES);
  if (readExpenses_().some(o => String(o.ID).indexOf('DEMO-') === 0)) {
    Logger.log('⚠️ Des données DEMO existent déjà. Lancez removeDemoData() avant de les recréer.');
    return;
  }

  const budgets = getBudgets_();
  const cats = budgets.map(b => b.categorie);
  const resolveCat = c => {
    if (cats.indexOf(c) >= 0) return c;
    if (c === 'Voiture' && cats.indexOf('Transport') >= 0) return 'Transport';
    return cats.indexOf('Divers') >= 0 ? 'Divers' : (cats[0] || c);
  };

  // 11 mois générés (déc. 2024 → oct. 2025) + novembre 2025 soigné à la main
  let entries = [];
  for (let k = 0; k < 11; k++) {
    const d = new Date(2024, 11 + k, 1);
    entries = entries.concat(generateDemoMonth_(d.getFullYear(), d.getMonth()));
  }
  DEMO_NOV_2025.forEach(r => entries.push({ y: 2025, m: 10, r: r }));

  const counters = {};
  const rows = entries.map(e => {
    const key = e.y + ('0' + (e.m + 1)).slice(-2);
    counters[key] = (counters[key] || 0) + 1;
    const r = e.r;
    const cat = resolveCat(r[2]);
    return [
      'DEMO-' + key + '-' + ('0' + counters[key]).slice(-2),
      new Date(e.y, e.m, r[0], 12, 0, 0),
      r[1], cat, r[3], Math.round(r[4] * 100) / 100, r[5],
      typeForCategory_(cat, budgets),
      r[6], '', r[7], r[8],
    ];
  });

  sh.getRange(sh.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);

  // Récapitulatif par mois dans le journal
  const byMonth = {};
  rows.forEach(r => {
    const k = Utilities.formatDate(r[1], tz_(), 'yyyy-MM');
    byMonth[k] = (byMonth[k] || 0) + r[5];
  });
  Logger.log('✅ ' + rows.length + ' dépenses fictives ajoutées sur 12 mois');
  Object.keys(byMonth).sort().forEach(k => Logger.log('   ' + k + ' : ' + byMonth[k].toFixed(2) + ' €'));
}

/** Génère les dépenses d'un mois (m : 0 = janvier). Déterministe grâce à une graine par mois. */
function generateDemoMonth_(y, m) {
  const rand = seededRandom_(y * 100 + m + 7);
  const dim = new Date(y, m + 1, 0).getDate();
  const day = () => 1 + Math.floor(rand() * dim);
  const amt = (min, max) => Math.round((min + rand() * (max - min)) * 100) / 100;
  const pick = arr => arr[Math.floor(rand() * arr.length)];
  const between = (min, max) => min + Math.floor(rand() * (max - min + 1));
  const winter = [11, 0, 1, 2].indexOf(m) >= 0;
  const out = [];
  const add = (d, who, cat, sub, montant, pay, src) =>
    out.push({ y: y, m: m, r: [Math.min(d, dim), who, cat, sub, montant, pay, src || 'Saisie manuelle', 'OK', ''] });

  // Charges fixes
  add(1, 'Loyer appartement', 'Logement', 'Loyer', 890, 'Virement');
  add(3, 'Netflix', 'Abonnements', 'Streaming', 13.49, 'Prélèvement');
  add(5, 'Spotify', 'Abonnements', 'Musique', 11.12, 'Prélèvement');
  add(5, 'EDF', 'Factures & Énergie', 'Électricité', winter ? amt(92, 118) : amt(52, 74), 'Prélèvement');
  add(9, 'Free Mobile', 'Factures & Énergie', 'Téléphone', 19.99, 'Prélèvement');
  add(15, 'Assurance auto', 'Voiture', 'Assurance', 54, 'Prélèvement');
  if (m % 2 === 0) add(24, 'Veolia', 'Factures & Énergie', 'Eau', amt(58, 68), 'Prélèvement');

  // Courses
  const vacances = m === 7;                     // août : moins de courses à domicile
  for (let i = 0, n = vacances ? 4 : between(6, 8); i < n; i++) {
    const shop = pick(['Lidl', 'Carrefour Market', 'Leclerc', 'Monoprix', 'Picard']);
    add(day(), shop, 'Alimentation', shop === 'Picard' ? 'Surgelés' : 'Courses', amt(22, 92), 'Carte bancaire', 'Photo Drive');
  }
  for (let i = 0, n = between(2, 4); i < n; i++) add(day(), 'Boulangerie Paul', 'Alimentation', 'Boulangerie', amt(4, 9), 'Espèces');

  // Restaurants
  for (let i = 0, n = between(3, 5); i < n; i++) {
    if (rand() < 0.55) add(day(), 'Le Comptoir', 'Restaurants', 'Déjeuner', amt(14, 21), 'Ticket restaurant', 'Photo Drive');
    else add(day(), pick(['Sushi Shop', 'Pizzeria Napoli', 'Brasserie du Marché', 'Le Petit Bistrot']), 'Restaurants', 'Dîner', amt(26, 48), 'Carte bancaire', 'Photo Drive');
  }

  // Voiture
  for (let i = 0, n = vacances ? 3 : 2; i < n; i++) add(day(), pick(['Total Energies', 'Shell', 'Esso']), 'Voiture', 'Carburant', amt(48, 66), 'Carte bancaire', 'Photo Drive');
  if (rand() < 0.7) add(day(), pick(['Parking Indigo', 'Péage A13']), 'Voiture', rand() < 0.5 ? 'Parking' : 'Péage', amt(6, 14), 'Carte bancaire');

  // Santé, loisirs, shopping
  for (let i = 0, n = between(0, 2); i < n; i++) add(day(), pick(['Pharmacie du Centre', 'Médecin généraliste']), 'Santé', 'Pharmacie', amt(9, 30), 'Carte bancaire', 'Photo Drive');
  for (let i = 0, n = between(1, 2); i < n; i++) add(day(), pick(['Cinéma Pathé', 'Musée d\'Orsay', 'Bowling Star', 'Escape Game']), 'Loisirs', 'Sortie', amt(12, 38), 'Carte bancaire');
  for (let i = 0, n = between(0, 2); i < n; i++) add(day(), pick(['Decathlon', 'Fnac', 'Zara', 'Amazon']), 'Shopping', 'Achats', amt(19, 65), 'Carte bancaire', 'Photo Drive');

  // Saisonnalité
  if (m === 11) {                               // décembre : fêtes
    add(12, 'Fnac', 'Shopping', 'Cadeaux de Noël', amt(120, 160), 'Carte bancaire', 'Photo Drive');
    add(18, 'Galeries Lafayette', 'Shopping', 'Cadeaux de Noël', amt(85, 130), 'Carte bancaire', 'Photo Drive');
    add(23, 'Grand Frais', 'Alimentation', 'Réveillon', amt(95, 120), 'Carte bancaire', 'Photo Drive');
  }
  if (m === 0) add(8, 'Soldes Zara', 'Shopping', 'Vêtements', amt(60, 90), 'Carte bancaire', 'Photo Drive');
  if (m === 7) {                                // août : vacances
    add(4, 'Airbnb Biarritz', 'Loisirs', 'Vacances', 420, 'Carte bancaire');
    add(9, 'Surf School', 'Loisirs', 'Vacances', 85, 'Carte bancaire');
    add(11, 'Restaurant La Plage', 'Restaurants', 'Vacances', amt(55, 75), 'Carte bancaire', 'Photo Drive');
  }
  if (m === 8) add(3, 'Cultura', 'Shopping', 'Rentrée', amt(70, 95), 'Carte bancaire', 'Photo Drive');
  if (m === 3) add(14, 'Dentiste', 'Santé', 'Soins', 70, 'Carte bancaire');
  if (rand() < 0.4) add(day(), 'Cadeau anniversaire', 'Divers', 'Cadeau', amt(25, 45), 'Carte bancaire');

  return out;
}

/** Petit générateur pseudo-aléatoire à graine (mulberry32) : résultats reproductibles */
function seededRandom_(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Supprime toutes les lignes dont l'ID commence par DEMO- (vos vraies dépenses ne sont pas touchées) */
function removeDemoData() {
  const sh = getSheet_(CONFIG.SHEET_EXPENSES);
  const n = sh.getLastRow() - 1;
  if (n < 1) return;
  const width = HEADERS.Depenses.length;
  const range = sh.getRange(2, 1, n, width);
  const all = range.getValues();
  const keep = all.filter(r => String(r[0]).indexOf('DEMO-') !== 0);
  // Réécriture en un seul bloc : beaucoup plus rapide que de supprimer les lignes une à une
  range.clearContent();
  if (keep.length) sh.getRange(2, 1, keep.length, width).setValues(keep);
  Logger.log('🗑️ ' + (all.length - keep.length) + ' ligne(s) de démonstration supprimée(s)');
}
