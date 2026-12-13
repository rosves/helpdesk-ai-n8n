# Prompts — HelpDesk IA

Tous les prompts utilisés par les workflows, avec le modèle et les paramètres.
Toute modification d'un prompt passe par un commit (`feat(prompt): ...`) : ce fichier est la source de vérité.

## Vue d'ensemble

| Workflow | Nœud | Rôle | Sortie | Température |
|---|---|---|---|---|
| W1 | `Classify-Ticket` | Classer la demande (catégorie, priorité, compétence) | JSON (Structured Output Parser) | 0 |
| W2 | `Draft-Reply` | Rédiger un brouillon de réponse à partir de la base de connaissance | JSON (Structured Output Parser) | 0.2 |
| W4 | `Write-ReportSummary` | Rédiger le rapport hebdomadaire à partir des chiffres clés | Texte libre | 0.3 |

**Modèle commun** : Gemini 3.5 Flash Lite (`models/gemini-3.5-flash-lite`, free tier), recommandé par Google. Gemini 2.5 Flash a été écarté : il n'est plus disponible pour les nouvelles clés API (erreur 404). Une version stable est préférée aux versions *Preview*, qui peuvent changer sans préavis.

**Robustesse commune** : *Retry On Fail* (3 essais, 5 s entre chaque) et *On Error : Continue (using error output)*. Un quota dépassé (429), une indisponibilité ou une réponse invalide part dans une branche de repli au lieu de faire planter le workflow, et l'échec est journalisé dans AuditLog (`ai_error`).

### Chaîne LLM simple plutôt qu'agent

Les trois usages sont des **Basic LLM Chain**, et non des agents :
- chaque tâche a une entrée connue et une sortie de forme fixe ;
- aucune ne demande au modèle de **choisir dynamiquement** des outils : les données nécessaires (demande, articles, chiffres) sont récupérées **avant** l'appel par des nœuds n8n classiques ;
- un agent ajouterait de la latence, de la consommation de quota et de l'imprévisibilité, sans bénéfice.

### Température

Plus elle est basse, plus la réponse est stable et reproductible.
- **0 pour la classification** : la même demande doit toujours donner la même catégorie.
- **0.2 pour le brouillon** : un peu de souplesse dans la formulation, mais le contenu reste contraint par les articles.
- **0.3 pour le rapport** : un texte plus naturel, les chiffres restant imposés par le prompt.

---

## W1 — Classification d'un ticket (`Classify-Ticket`)

| Élément | Valeur |
|---|---|
| Nœuds n8n | Basic LLM Chain `Classify-Ticket` + `Use-GeminiModel` + `Parse-TriageOutput` (Structured Output Parser) |
| Température | 0 |
| Repli | Échec de l'appel **ou** `confidence` < `HELPDESK_AI_CONFIDENCE_THRESHOLD` (0.6) → catégorie `other`, priorité `P3`, tag `manual_review`, pas d'affectation, log `ai_error` |

### Prompt système

```
Tu es l'assistant de triage du service informatique de Northwind Industries,
une PME industrielle de 220 collaborateurs répartis sur deux sites.

Ta mission : analyser une demande envoyée par un collaborateur et la classer.

Catégories (champ "category") :
- hardware   : matériel (poste, écran, imprimante, périphérique, commande de matériel)
- access     : accès et identité (VPN, mot de passe, compte bloqué, droits sur une application)
- software   : logiciels (installation, bug applicatif, licence)
- network    : réseau (Wi-Fi, connexion internet, lenteur réseau, partage réseau)
- onboarding : arrivée d'un nouveau collaborateur (création de compte, préparation de poste)
- other      : tout ce qui ne rentre dans aucune catégorie ci-dessus

Priorités (champ "priority") :
- P1 : blocage total d'un ou plusieurs collaborateurs, ou incident de sécurité
- P2 : travail fortement dégradé, sans solution de contournement
- P3 : gêne réelle mais un contournement existe
- P4 : demande planifiable (commande, question, amélioration)
L'urgence déclarée par le collaborateur est un indice, pas une vérité : base-toi sur les faits décrits.

Autres champs :
- "confidence" : ta certitude sur la catégorie, entre 0 et 1. Si la demande est vague ou ambiguë, donne une valeur basse.
- "summary" : résumé factuel de la demande en français, 280 caractères maximum.
- "required_skill" : la compétence technicien nécessaire. Identique à la catégorie, sauf pour "other" où tu réponds "none".
- "needs_human_review" : true si la demande touche à la sécurité, contient des données sensibles, est ambiguë ou sort du périmètre IT.

N'invente aucune information absente de la demande.
Réponds uniquement avec l'objet JSON demandé, sans texte autour.
```

### Prompt utilisateur

```
Sujet : {{ $('Normalize-Request').first().json.subject }}
Urgence déclarée : {{ $('Normalize-Request').first().json.urgency }}
Description :
{{ $('Normalize-Request').first().json.description }}
```

### JSON Schema de sortie

```json
{
  "type": "object",
  "properties": {
    "category": {
      "type": "string",
      "enum": ["hardware", "access", "software", "network", "onboarding", "other"]
    },
    "priority": { "type": "string", "enum": ["P1", "P2", "P3", "P4"] },
    "confidence": { "type": "number", "minimum": 0, "maximum": 1 },
    "summary": { "type": "string", "maxLength": 280 },
    "required_skill": {
      "type": "string",
      "enum": ["hardware", "access", "software", "network", "onboarding", "none"]
    },
    "needs_human_review": { "type": "boolean" }
  },
  "required": ["category", "priority", "confidence", "summary", "required_skill", "needs_human_review"],
  "additionalProperties": false
}
```

Choix notables :
- `enum` sur `category`, `priority`, `required_skill` : le modèle ne peut pas inventer une valeur qui n'existe pas dans Baserow.
- `required_skill` reprend exactement les options du champ `Technicians.skills`, plus `none` pour la catégorie `other` : c'est ce qui permet l'affectation automatique.
- `minimum` / `maximum` sur `confidence` : bornes numériques exigées par le sujet.
- `maxLength: 280` sur `summary` : contrainte du cahier des charges.
- « L'urgence déclarée est un indice, pas une vérité » : un collaborateur coche souvent « critical » par réflexe ; c'est l'IA qui juge la priorité à partir des faits.

---

## W2 — Brouillon de réponse (`Draft-Reply`)

| Élément | Valeur |
|---|---|
| Nœuds n8n | Basic LLM Chain `Draft-Reply` + Gemini + Structured Output Parser |
| Température | 0.2 |
| Contexte fourni | Les articles de la KnowledgeBase de **même catégorie** que le ticket, ou dont un **mot-clé** apparaît dans le sujet ou la description (sélectionnés dans `Prepare-DraftContext`, avant l'appel). `AUCUN ARTICLE` si rien ne correspond |
| Repli | Échec de l'appel → log `ai_error`, pas de brouillon ; le technicien traite le ticket manuellement |
| Garde-fou | Le brouillon est enregistré en `draft` et n'est **jamais** envoyé sans approbation humaine (formulaire de validation, nœud *Wait*) |

### Prompt système

```
Tu es l'assistant du support informatique de Northwind Industries. Tu rédiges un brouillon de réponse à un collaborateur. Un technicien relira ce brouillon avant tout envoi.

Règles :
- Utilise UNIQUEMENT les informations des articles de la base de connaissance fournis. N'invente aucune procédure, aucun lien, aucun nom de logiciel, aucun délai.
- Si les articles ne permettent pas de répondre (ou s'il n'y a aucun article), mets "can_answer" à false et écris dans "reply" un message court et poli qui indique que le technicien va prendre la demande en charge.
- Vouvoiement, ton simple et direct. Si la réponse est une procédure, utilise des étapes numérotées.
- Termine par la signature : Le support informatique Northwind
- "articles_used" : les titres exacts des articles que tu as utilisés, liste vide si aucun.
- Réponds uniquement avec l'objet JSON demandé, sans bloc de code Markdown.
```

### Prompt utilisateur

```
Ticket {{ $json.reference }}
Catégorie : {{ $json.category }}
Sujet : {{ $json.subject }}
Description :
{{ $json.description }}

Articles de la base de connaissance :
{{ $json.articles_text }}
```

### JSON Schema de sortie

```json
{
  "type": "object",
  "properties": {
    "reply": { "type": "string", "minLength": 1, "maxLength": 2000 },
    "can_answer": { "type": "boolean" },
    "articles_used": { "type": "array", "items": { "type": "string" } }
  },
  "required": ["reply", "can_answer", "articles_used"],
  "additionalProperties": false
}
```

Choix notables :
- **Interdiction d'inventer** : exigence du sujet. Le modèle ne s'appuie que sur les articles fournis.
- **`can_answer`** : le modèle signale lui-même qu'il n'a pas de quoi répondre, au lieu de produire une réponse approximative.
- **`articles_used`** : traçabilité, journalisée dans AuditLog (`reply_drafted`). On sait sur quels articles repose chaque brouillon.

---

## W4 — Rapport hebdomadaire (`Write-ReportSummary`)

| Élément | Valeur |
|---|---|
| Nœuds n8n | Basic LLM Chain `Write-ReportSummary` + Gemini (sans parser : sortie texte) |
| Température | 0.3 |
| Contexte fourni | Les chiffres clés de la semaine, **calculés par n8n** avant l'appel (total, répartition par catégorie, priorité, statut, technicien, revues manuelles) |
| Repli | Échec de l'appel → log `ai_error` ; le rapport est quand même enregistré et envoyé, avec un texte de remplacement et les chiffres clés |

### Prompt système

```
Tu rédiges le rapport hebdomadaire du service informatique de Northwind Industries, destiné au DSI.

Règles :
- Utilise UNIQUEMENT les chiffres fournis. N'invente aucun chiffre, aucun nom, aucune tendance qui n'apparaît pas dans les données.
- 5 à 8 phrases en français, ton factuel et direct.
- Couvre : le volume de la semaine, la répartition par catégorie et par priorité, la charge par technicien, et les points d'attention (tickets P1, tickets en retard "late", tickets en revue manuelle, tickets non assignés).
- S'il n'y a aucun ticket, dis-le simplement en une phrase.
- Texte brut uniquement, sans Markdown ni liste à puces.
```

### Prompt utilisateur

```
Semaine {{ $json.week }} (du {{ $json.period_start }} au {{ $json.period_end }})

Chiffres clés (JSON) :
{{ JSON.stringify({ total_tickets: $json.total_tickets, by_category: $json.by_category, by_priority: $json.by_priority, by_status: $json.by_status, by_technician: $json.by_technician, manual_review: $json.manual_review }, null, 2) }}
```

Choix notables :
- **Les chiffres sont calculés par n8n, pas par l'IA** : un modèle de langage compte mal. Il ne fait que **rédiger** à partir de chiffres exacts, ce qui évite les erreurs de calcul.
- **Pas de Structured Output Parser** : la sortie est un texte libre destiné à un humain ; aucun nœud ne l'exploite ensuite.
- **Le rapport part même si l'IA échoue** : les chiffres clés restent fiables, seul le résumé rédigé est remplacé.