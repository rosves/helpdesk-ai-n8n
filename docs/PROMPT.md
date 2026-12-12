# Prompts — HelpDesk IA

Tous les prompts utilisés par les workflows, avec le modèle et les paramètres.
Toute modification d'un prompt passe par un commit (`feat(prompt): ...`) : ce fichier est la source de vérité.

---

## W1 — Classification d'un ticket (`Classify-Ticket`)

| Élément | Valeur |
|---|---|
| Nœud n8n | Basic LLM Chain + Google Gemini Chat Model + Structured Output Parser |
| Modèle | gemini-3.5-flash-lite (free tier). Version stable préférée aux versions *Preview*, qui peuvent changer sans préavis |
| Température | 0 (classification : on veut une sortie stable et reproductible) |
| Retry | 3 essais, 5 s entre chaque (paramètre *Retry On Fail* du nœud) |
| En cas d'échec | Sortie d'erreur → branche de repli (`other` / `P3` / `manual_review`, log `ai_error`) |

### Pourquoi une Basic LLM Chain et pas un agent ?

La classification est une tâche **déterministe** : une entrée (la demande), une sortie (un JSON au schéma fixe), aucun outil à appeler.
Un agent n'est justifié que si le modèle doit **décider dynamiquement** d'appeler des outils (chercher dans une base, appeler une API…).
Ici, un agent ajouterait de la latence, de la consommation de quota et de l'imprévisibilité, sans rien apporter.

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

### JSON Schema de sortie (Structured Output Parser → *Define using JSON Schema*)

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
- `required_skill` reprend exactement les options du champ `Technicians.skills`, plus `none` pour la catégorie `other`.
- `minimum` / `maximum` sur `confidence` : bornes numériques exigées par le sujet.
- `maxLength: 280` sur `summary` : contrainte du cahier des charges.

---

## W2 — Brouillon de réponse

*À compléter par Dane.*

## W4 — Rapport hebdomadaire

*À compléter par Dane.*