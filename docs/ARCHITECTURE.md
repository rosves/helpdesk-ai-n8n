# Architecture

## Configuration et secrets

### Répartition

| Emplacement | Contenu | Versionné | Lu par |
|---|---|---|---|
| `config/helpdesk.env` | **Configuration métier** : seuil de confiance IA, délais SLA par priorité, valeurs de repli, adresse d'expéditeur | Oui, tel quel (aucun secret) | n8n, via `$env` |
| `config/baserow.env` | **Ids des tables Baserow** (`BASEROW_TABLE_*`), différents sur chaque machine | Non : généré par le seed (ignoré par Git) | n8n, via `$env` |
| `.env` | **Secrets d'infrastructure** : `N8N_ENCRYPTION_KEY`, mots de passe PostgreSQL, `SECRET_KEY` de Baserow, compte admin du seed | Non (seul `.env.example` l'est) | Docker Compose (`${...}`) et le script de seed |
| **Credentials n8n** | **Secrets applicatifs** : clé API Gemini, accès Baserow, SMTP | Non, chiffrés dans la base de n8n | Les nœuds n8n uniquement |

### Pourquoi `$env` et pas `$vars`

Le sujet interdit les valeurs métier en dur et cite `$vars`. Mais les variables personnalisées (`$vars`) sont réservées aux offres payantes de n8n (Business et Enterprise en auto-hébergé), et le sujet interdit tout service payant.

On utilise donc les variables d'environnement du conteneur, lues avec `$env`. Exemple dans un nœud :

```
{{ Number($env.HELPDESK_AI_CONFIDENCE_THRESHOLD) }}
```

### Changements que ça implique

**`compose.yml`, service `n8n` :**

```yaml
    env_file:
      - config/helpdesk.env                     # config métier
      - config/baserow.env                      # ids des tables, écrits par le seed
    environment:
      - N8N_ENCRYPTION_KEY=${N8N_ENCRYPTION_KEY}
      - N8N_BLOCK_ENV_ACCESS_IN_NODE=false      # $env est bloqué par défaut depuis n8n 2.0
```

**`compose.yml`, service `baserow` :** `env_file: .env` est retiré, car ses variables sont déjà listées dans `environment:`.

**`.env.example` :** les variables `HELPDESK_*` en sont retirées, puisqu'elles sont désormais dans `config/helpdesk.env`.

**Application d'une modification :** `docker compose up -d n8n`. Un simple `docker compose restart` ne relit pas `compose.yml` ni les fichiers d'environnement.

### Moindre privilège

Débloquer `$env` permet à n'importe quelle expression de lire **toutes** les variables du conteneur n8n. C'est pourquoi n8n ne charge que `config/helpdesk.env` et `config/baserow.env` (aucun secret), et non le `.env` complet. Les mots de passe de Baserow et de PostgreSQL ne sont donc jamais visibles depuis n8n.

Vérification :

```bash
docker compose exec n8n printenv | grep -E 'DATABASE|SECRET'   # ne doit rien afficher
```

Les secrets applicatifs restent dans les Credentials, qu'aucune expression ne peut lire.

### Limite connue

`N8N_ENCRYPTION_KEY` reste lisible via `$env`, car n8n en a besoin dans son environnement. Le risque est accepté : l'instance est locale et seuls les membres de l'équipe peuvent éditer des workflows.

En production, on irait plus loin : coffre à secrets externe (Vault, AWS Secrets Manager…), secrets montés sous forme de fichiers plutôt que de variables, et droits d'édition restreints.

---

## Contrats des sous-workflows

> Implémentés par Dane, conformément à ce contrat.

Chaque sous-workflow :
- démarre par un **Execute Workflow Trigger** en mode **Define Below** (entrées typées, pas de *pass-through*) ;
- se termine par un nœud **Edit Fields** qui normalise la sortie ;
- reprend ce contrat dans le champ **description** du workflow (Settings → Description).

Le contrat cache les détails de stockage aux workflows appelants (relations Baserow, JSON stocké en texte, champs automatiques). Si une table change de forme, seul le sous-workflow est à modifier.

### `Log-AuditEntry`

Écrit une ligne dans la table AuditLog. Appelé par W1, W2, W3, W4 et le workflow d'erreur.

**Entrées**

| Nom | Type | Obligatoire | Valeurs / exemple |
|---|---|---|---|
| `ticket_id` | number | Non | `42`. Absent si l'erreur survient avant la création du ticket |
| `action` | string | Oui | `triaged`, `reply_drafted`, `reply_sent`, `ai_error`, `sla_reminder`, `workflow_error` |
| `details` | object | Oui | `{ "category": "access", "priority": "P2", "confidence": 0.92, "summary": "...", "success": true }` |
| `outcome` | string | Oui | `success`, `failure` |

**Sortie**

| Nom | Type | Description |
|---|---|---|
| `log_id` | number | Identifiant de la ligne créée |
| `success` | boolean | `true` si l'écriture a réussi |

**Correspondance avec la table**

| Entrée | Champ AuditLog | Transformation |
|---|---|---|
| `ticket_id` | `ticket` (Link → Tickets) | `42` → `[42]`, ou vide si absent |
| `action` | `action` (Single select) | aucune |
| `details` | `details` (Long text) | `JSON.stringify(details)` |
| `outcome` | `outcome` (Single select) | aucune |
| — | `log_id`, `timestamp` | générés par Baserow |

### `Send-Notification`

Envoie un e-mail via le SMTP configuré dans les Credentials. Appelé par W1, W2, W4 et le workflow d'erreur (W3 envoie ses mails directement).

**Entrées**

| Nom | Type | Obligatoire | Valeurs / exemple |
|---|---|---|---|
| `to` | string | Oui | `jean.dupont@northwind.local` |
| `subject` | string | Oui | `[P1] Nouveau ticket TCK-20261211-128` |
| `body` | string | Oui | Corps du message (texte ou HTML) |
| `ticket_id` | number | Non | Pour tracer l'envoi dans les logs d'exécution |

L'expéditeur n'est pas une entrée : il est lu dans `$env.HELPDESK_MAIL_FROM`.

**Sortie**

| Nom | Type | Description |
|---|---|---|
| `sent` | boolean | `true` si l'envoi a réussi |
| `error` | string | Message d'erreur si `sent` vaut `false`, sinon vide |

**Gestion d'erreur** : le nœud d'envoi est réglé sur *On Error : Continue*. Un mail raté ne doit jamais faire échouer le workflow appelant (un ticket déjà créé, par exemple) : l'échec est renvoyé dans `sent` / `error`, et l'appelant décide quoi en faire.

---

## Robustesse de l'IA

Les trois appels à Gemini (W1, W2, W4) utilisent *Retry On Fail* (3 essais, 5 s) et *On Error : Continue (using error output)*. Un quota dépassé (429), une indisponibilité ou une réponse invalide part dans une branche de repli, et l'échec est journalisé dans AuditLog (`ai_error`).

| Workflow | Repli si l'IA échoue |
|---|---|
| W1 | Catégorie `other`, priorité `P3`, tag `manual_review`, pas d'affectation automatique. Même traitement si `confidence` < `HELPDESK_AI_CONFIDENCE_THRESHOLD` |
| W2 | Pas de brouillon : le technicien traite le ticket manuellement |
| W4 | Le rapport est quand même enregistré et envoyé, avec un texte de remplacement et les chiffres clés |

**Validation humaine (W2)** : le brouillon est enregistré en `draft` et n'est jamais envoyé au demandeur sans approbation d'un technicien (formulaire de validation, nœud *Wait*).

---

## Problèmes rencontrés

### 1. n8n ne peut pas joindre l'API Baserow (404)

**Problème** : l'aiguilleur Caddy de Baserow n'envoie les requêtes `/api/*` vers l'API que si le nom d'hôte est contenu dans `BASEROW_PUBLIC_URL` (`http://localhost`). n8n appelle Baserow sous le nom `baserow` : ses requêtes partent vers le frontend, qui répond 404.

**Solution** : déclarer le nom `baserow` comme URL publique supplémentaire de Baserow.

```yaml
# compose.yml, service baserow
      - BASEROW_EXTRA_PUBLIC_URLS=http://baserow
```

Interface sur http://localhost, credential n8n avec le host `http://baserow`.