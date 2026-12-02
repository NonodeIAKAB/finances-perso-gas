# 🚀 Installation pas à pas

Durée : environ 15 minutes. Prérequis : un compte Google personnel et un compte gratuit sur [console.groq.com](https://console.groq.com).

---

## 1. Créer le Google Sheet et le projet Apps Script

1. Créer un Google Sheet vide (par exemple sur [sheets.new](https://sheets.new)) et le nommer `Finances_Perso_DB`.
2. Ouvrir **Extensions → Apps Script**, puis renommer le projet `Finances_Perso`.

> Lier le script au Sheet permet d'avoir le menu **💶 Finances** dans le tableur. Un projet autonome fonctionne aussi : `setup()` crée alors le Sheet automatiquement.

## 2. Activer le manifeste

1. **⚙️ Paramètres du projet** → cocher **Afficher le fichier manifeste "appsscript.json"**.
2. Dans l'éditeur, remplacer le contenu de `appsscript.json` par celui de [`src/appsscript.json`](../src/appsscript.json).

Ce fichier règle le fuseau horaire (Europe/Paris), active le runtime V8 et le service avancé **Drive API v3** (utilisé par l'OCR de secours), et configure l'accès à la Web App.

## 3. Copier le code

| Fichier du dépôt | À créer dans l'éditeur | Type (bouton ＋) |
|---|---|---|
| `src/Code.gs` | `Code` (existe déjà) | Script |
| `src/OCR.gs` | `OCR` | Script |
| `src/Index.html` | `Index` | HTML |
| `src/Styles.html` | `Styles` | HTML |
| `src/JavaScript.html` | `JavaScript` | HTML |

Taper les noms **sans extension** et en respectant les majuscules, effacer le contenu par défaut, coller, puis enregistrer (Ctrl+S).

> 💡 Alternative pour développeurs : [clasp](https://github.com/google/clasp) permet de pousser le dossier `src/` en ligne de commande (`clasp create`, puis `clasp push`).

## 4. Initialiser

Ouvrir `Code.gs`, sélectionner la fonction **`setup`**, puis cliquer sur **Exécuter** et accepter les autorisations (*Paramètres avancés → Accéder au projet*).

`setup()` crée :
- les dossiers Drive `Finances_Perso/Tickets_A_Traiter` et `Finances_Perso/Tickets_Traites` ;
- les onglets `Depenses`, `Budgets` (10 catégories d'exemple) et `Logs`, avec en-têtes, formats et listes déroulantes.

La fonction peut être relancée sans risque.

## 5. Clé API Groq

1. Sur [console.groq.com](https://console.groq.com), ouvrir **API Keys → Create API Key**, puis copier la clé (`gsk_…`).
2. Dans Apps Script : **⚙️ Paramètres du projet → Propriétés du script → Ajouter**.
   - Propriété : `GROQ_API_KEY`
   - Valeur : la clé
3. Ouvrir `OCR.gs` et exécuter **`checkGroqSetup`**. Résultat attendu :
   ```
   ✅ Clé valide, modèle "…" disponible.
   Drive API avancée : ✅ activée
   ```

> Le modèle vision se change dans `OCR.gs` → `GROQ.MODEL`. La liste à jour des modèles est sur [console.groq.com/docs/vision](https://console.groq.com/docs/vision).

## 6. Déployer la Web App

1. **Déployer → Nouveau déploiement → ⚙️ → Application Web**.
2. Choisir **Exécuter en tant que : Moi** et **Qui a accès : Moi uniquement**, puis **Déployer**.
3. Copier l'URL `…/exec`, l'ouvrir sur le téléphone, puis l'ajouter à l'écran d'accueil.

> Après une modification du code : **Gérer les déploiements → ✏️ → Version : Nouvelle version → Déployer**. L'URL ne change pas.

## 7. Activer le scan automatique

Dans `Code.gs`, exécuter **`installTrigger`**. Par défaut, le scan passe chaque jour à **11h et 17h** ; les horaires se modifient dans `CONFIG.TRIGGER_HOURS` (relancer ensuite `installTrigger`).

Pour un traitement immédiat : menu **💶 Finances → Traiter les tickets maintenant** dans le Sheet.

## 8. (Facultatif) Charger des données de démonstration

1. Créer un fichier Script nommé `Demo` et y coller [`src/Demo.gs`](../src/Demo.gs).
2. Exécuter **`addDemoData`** : 12 mois de dépenses fictives (déc. 2024 → nov. 2025) sont ajoutés, avec un récapitulatif mensuel dans le journal.
3. Dans la Web App : **⟳**, puis filtres **2025 → Novembre**.
4. Pour tout retirer : exécuter **`removeDemoData`** (seules les lignes `DEMO-…` sont supprimées).

---

## ✅ Tests de validation

| Test | Résultat attendu |
|---|---|
| Saisie manuelle dans la Web App | Toast ✅, KPI et graphiques mis à jour, ligne « Saisie manuelle » dans le Sheet |
| Même saisie une seconde fois | Avertissement « Doublon probable » |
| Modifier ✏️ / supprimer 🗑️ | Le Sheet et le dashboard sont mis à jour |
| Photo d'un ticket dans la Web App | Formulaire pré-rempli, « Groq Vision », fichier renommé dans `Tickets_Traites` |
| Fichier déposé dans `Tickets_A_Traiter` puis traitement lancé | Ligne « Photo Drive », fichier archivé, entrée `INFO ticket` dans `Logs` |
| Clé Groq renommée temporairement | Lecture par « OCR Drive (secours) », statut « À vérifier » |

## 🩺 Dépannage

- **Une dépense n'apparaît pas dans le dashboard** : vérifier les filtres année/mois (la date lue peut être différente de celle attendue), ou utiliser la recherche, qui couvre toutes les périodes.
- **Fichier renommé `ERREUR_…`** : consulter l'onglet `Logs`, corriger, retirer le préfixe pour qu'il soit retraité.
- **`Modèle introuvable`** : exécuter `checkGroqSetup`, choisir un modèle vision disponible, mettre à jour `GROQ.MODEL`.
- **La Web App affiche l'ancien code** : publier une nouvelle version du déploiement, puis recharger avec Ctrl+F5.
