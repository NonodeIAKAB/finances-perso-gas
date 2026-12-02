<div align="center">

# 💶 Finances Perso — OCR de tickets & dashboard budgétaire

**Je photographie un ticket de caisse : la dépense est lue par IA, classée, archivée et visible dans mon dashboard en quelques secondes.**
**Coût d'exploitation : 0 €. Aucun serveur. Aucune installation.**

![Google Apps Script](https://img.shields.io/badge/Google%20Apps%20Script-V8-4285F4?logo=google&logoColor=white)
![Google Sheets](https://img.shields.io/badge/Base%20de%20données-Google%20Sheets-34A853?logo=googlesheets&logoColor=white)
![Groq](https://img.shields.io/badge/IA%20Vision-Groq%20API-F55036)
![Tailwind CSS](https://img.shields.io/badge/UI-Tailwind%20CSS-06B6D4?logo=tailwindcss&logoColor=white)
![Chart.js](https://img.shields.io/badge/Charts-Chart.js-FF6384?logo=chartdotjs&logoColor=white)
![Coût](https://img.shields.io/badge/co%C3%BBt-0%20%E2%82%AC-success)
![Licence](https://img.shields.io/badge/licence-MIT-lightgrey)

*Automated personal-finance tracker: AI receipt OCR (vision LLM) + serverless dashboard, built entirely on Google's free tier.*

</div>

---

## 📸 Aperçu

| Dashboard (clair) | Dashboard (sombre) | Scan mobile |
|---|---|---|
| ![Dashboard](docs/screenshots/dashboard-light.png) | ![Dark mode](docs/screenshots/dashboard-dark.png) | ![Scan](docs/screenshots/mobile-scan.png) |

> Les captures utilisent des **données fictives** générées par [`src/Demo.gs`](src/Demo.gs) (voir [Mode démo](#-mode-démo)).

---

## 🎯 Le problème

Suivre ses dépenses, c'est fastidieux : on garde les tickets, on les recopie dans un tableur… puis on abandonne au bout de trois semaines.
Les applications du marché sont payantes, enferment les données ou demandent un accès à son compte bancaire.

**Objectif :** un système qui demande **moins de 10 secondes par dépense**, qui fonctionne sur téléphone et ordinateur, dont **je garde la propriété des données**, et qui ne coûte **rien**.

## ✨ Fonctionnalités

**Capture**
- 📷 **Photo depuis le téléphone** → envoi dans Drive → lecture IA → formulaire pré-rempli à valider
- 📂 **Dépôt dans un dossier Drive** → traitement automatique planifié (11h / 17h), sans ouvrir l'application
- ⚡ **Saisie manuelle éclair** : un commerçant déjà connu remplit automatiquement catégorie, type et moyen de paiement

**Intelligence**
- 🤖 Extraction par **LLM vision** (Groq) en **JSON strict** : date, commerçant, total TTC, devise, catégorie, moyen de paiement, **score de confiance**
- 🛟 **Repli automatique sur l'OCR natif de Google Drive** si l'API IA échoue ou atteint son quota
- 💱 **Conversion automatique en EUR** des tickets en devise étrangère (taux BCE du jour de l'achat)
- 🔁 **Détection de doublons** (date + montant + commerçant normalisé)
- 🚦 **Contrôle qualité** : une ligne est toujours créée, mais passe en « À vérifier » si montant/date illisible, confiance faible, date suspecte ou lecture par le moteur de secours
- 🗂️ Fichiers **renommés** `AAAA-MM-JJ_Commercant_Montant.ext` et **archivés**, lien inscrit dans la base

**Pilotage**
- 📊 Dashboard responsive : **4 KPI** (total, budget restant avec jauge, moyenne/jour, transactions + alerte), **donut** par catégorie, **dépensé vs budget**, **évolution sur 12 mois**
- 🔎 Filtres dynamiques (année, mois, catégorie, fixe/variable, recherche plein texte) ; graphiques cliquables pour filtrer
- ✏️ Tableau triable avec accès au justificatif en un clic, **modification et suppression**
- 🎯 **Budgets éditables dans le Sheet** (montant, couleur, type) — sans toucher au code
- 🌓 Mode clair / sombre, installable sur l'écran d'accueil du téléphone

---

## 🏗️ Architecture

```mermaid
flowchart LR
    subgraph Capture
        P[📱 Photo<br/>Web App] 
        D[📂 Dépôt<br/>Drive]
    end

    subgraph GAS["Google Apps Script (serverless)"]
        W[Web App<br/>doGet + google.script.run]
        T[⏰ Déclencheur<br/>11h / 17h]
        O[Pipeline OCR<br/>OCR.gs]
        DB[Accès données<br/>Code.gs]
    end

    subgraph Externe["Services gratuits"]
        G[Groq API<br/>LLM vision]
        F[Frankfurter<br/>taux BCE]
    end

    DO[Google Drive OCR<br/>repli]
    S[(Google Sheets<br/>Depenses · Budgets · Logs)]
    A[🗄️ Tickets_Traites]

    P --> W --> O
    D --> T --> O
    O -->|image base64| G
    O -.->|erreur / quota| DO
    O --> F
    O --> DB --> S
    O --> A
    S --> W --> UI[📊 Dashboard<br/>Tailwind + Chart.js]
```

### Pipeline de lecture d'un ticket

```mermaid
sequenceDiagram
    participant U as Utilisateur
    participant W as Web App
    participant O as OCR.gs
    participant G as Groq Vision
    participant D as OCR Drive
    participant S as Sheets

    U->>W: photo (redimensionnée à 1600 px côté navigateur)
    W->>O: uploadReceipt(base64)
    O->>G: prompt + image → JSON strict
    alt succès
        G-->>O: {date, commercant, montant_ttc, devise, categorie, confiance…}
    else erreur / quota 429
        O->>D: conversion OCR → texte
        D-->>O: texte brut → extraction heuristique (regex)
    end
    O->>O: normalisation, conversion EUR, contrôles, doublons
    O-->>W: formulaire pré-rempli + statut (OK / À vérifier)
    U->>W: valide
    W->>S: ligne enregistrée + fichier renommé et archivé
```

---

## 🧠 Choix techniques

| Décision | Pourquoi |
|---|---|
| **Google Apps Script + Sheets** comme backend | Hébergement, authentification, planification et stockage inclus dans un compte Google gratuit. Les données restent lisibles et exportables dans un tableur. |
| **LLM vision plutôt qu'un OCR classique** | Un OCR renvoie du texte brut ; un LLM vision comprend la structure du ticket (total TTC vs sous-total vs TVA) et catégorise en une seule passe. |
| **Sortie JSON strict + validation côté serveur** | Le modèle n'est jamais cru sur parole : dates impossibles ou futures rejetées, montants bornés, catégories ramenées à la liste autorisée, confiance plafonnée. |
| **Modèle configurable par une constante** | Les catalogues de modèles évoluent vite. Changer de modèle = modifier `GROQ.MODEL`. Une fonction de diagnostic vérifie sa disponibilité. Le client réessaie automatiquement si un paramètre n'est plus supporté. |
| **Dégradation gracieuse** | Groq indisponible → OCR Drive + heuristiques. Aucune perte : la dépense est créée et marquée « À vérifier ». |
| **Compression côté client** | Photo ramenée à 1600 px / JPEG 85 % avant l'envoi : upload rapide en 4G et consommation de jetons réduite. |
| **Fichiers Web App archivés directement** | Évite qu'un même ticket soit traité deux fois (upload + déclencheur). |
| **`LockService`** | Sérialise les écritures concurrentes (déclencheur + Web App) dans le Sheet. |
| **Traitement par lots avec garde-fou temps** | Le script s'arrête avant la limite d'exécution d'Apps Script ; les fichiers restants passent au cycle suivant. |

## 🔒 Sécurité & confidentialité

- **Clé API** stockée dans `PropertiesService` (Script Properties), **jamais dans le code** ni dans ce dépôt.
- Web App déployée en **« Exécuter en tant que moi / Accès : moi uniquement »** : personne d'autre ne peut l'ouvrir.
- **Échappement HTML** systématique côté client (le texte lu sur un ticket n'est jamais injecté brut dans la page).
- **Protection contre l'injection de formules** dans Google Sheets (`=`, `+`, `-`, `@`).
- Justificatifs conservés dans le Drive personnel ; une suppression dans l'application ne supprime jamais le fichier.

---

## 🛠️ Stack

| Couche | Technologies |
|---|---|
| Backend | Google Apps Script (JavaScript V8), service avancé Drive API v3, `UrlFetchApp`, `LockService`, `PropertiesService`, déclencheurs temporels |
| Données | Google Sheets (3 onglets, validations de données, mise en forme conditionnelle) |
| IA | Groq API (endpoint compatible OpenAI), modèle vision, mode JSON |
| Secours | OCR Google Drive + extraction heuristique (expressions régulières) |
| Frontend | HTML5, Tailwind CSS (CDN), Chart.js 4, JavaScript vanilla (ES2020) |
| Données ouvertes | API Frankfurter (taux de change BCE) |

## 📁 Structure

```
.
├── src/
│   ├── Code.gs            # Config, installation, accès Sheets, API de la Web App, doublons, logs
│   ├── OCR.gs             # Pipeline : Groq Vision → normalisation → repli OCR Drive → archivage
│   ├── Index.html         # Structure de l'interface
│   ├── Styles.html        # Styles complémentaires (cartes, animations, mode sombre)
│   ├── JavaScript.html    # Logique client : filtres, KPI, graphiques, tableau, upload
│   ├── Demo.gs            # Jeu de données fictif sur 12 mois (mode démo)
│   └── appsscript.json    # Manifeste : fuseau, runtime V8, service Drive, accès Web App
└── docs/
    ├── INSTALLATION.md    # Guide d'installation pas à pas
    └── screenshots/
```

## 🚀 Installation

Environ 15 minutes, sans rien installer sur son ordinateur → **[docs/INSTALLATION.md](docs/INSTALLATION.md)**

En résumé : créer un Google Sheet → coller les fichiers de `src/` dans Apps Script → exécuter `setup()` → ajouter la clé Groq dans les propriétés du script → déployer en Web App → exécuter `installTrigger()`.

## 🧪 Mode démo

Pour essayer l'application sans saisir de vraies dépenses, `src/Demo.gs` génère **12 mois de données fictives** (décembre 2024 → novembre 2025, environ 345 dépenses) :

- **saisonnalité réaliste** : électricité plus chère l'hiver, cadeaux en décembre, soldes en janvier, vacances en août, rentrée en septembre ;
- **génération déterministe** (générateur pseudo-aléatoire à graine) : le même jeu de données à chaque exécution ;
- un mois « vitrine » (novembre 2025) qui illustre toutes les fonctionnalités : catégories en dépassement de budget, tickets « À vérifier », sources photo et saisie manuelle, plusieurs moyens de paiement ;
- adaptation automatique aux catégories de l'onglet `Budgets`.

| Fonction | Effet |
|---|---|
| `addDemoData()` | Ajoute les 12 mois de données (refuse de s'exécuter si des données démo existent déjà) |
| `removeDemoData()` | Supprime uniquement les lignes dont l'ID commence par `DEMO-` |

Dans le dashboard, choisir ensuite **2025 → Novembre** : la courbe « Évolution sur 12 mois » est entièrement remplie.

## 🗺️ Évolutions envisagées

- [ ] Import des relevés bancaires (CSV) et rapprochement automatique avec les tickets
- [ ] Récapitulatif mensuel envoyé par e-mail (`MailApp`)
- [ ] Alertes de dépassement de budget par catégorie
- [ ] Détection des dépenses récurrentes (abonnements)
- [ ] Tests unitaires des fonctions d'extraction et de normalisation
- [ ] Lien de démonstration public alimenté par le jeu de données fictif

## 🎓 Compétences mobilisées

`Architecture serverless` · `Intégration d'API REST` · `IA générative / LLM vision` · `Prompt engineering avec sortie structurée` · `Validation et qualité des données` · `Gestion des erreurs et repli` · `Automatisation planifiée` · `UI/UX responsive` · `Data visualisation` · `Sécurité applicative` · `Contraintes de coût et de quotas`

---

## 📄 Licence

[MIT](LICENSE) — libre de réutilisation.
