# Architecture

## Schéma de l'ensemble

```mermaid
flowchart LR
  subgraph Triggers
    T1["Form Trigger<br/>(collaborateur)"]
    T3["Schedule<br/>toutes les heures"]
    T4["Schedule<br/>vendredi 17 h"]
    TE["Error Trigger<br/>(échec d'un workflow)"]
  end

  subgraph Workflows
    W1["W1-Triage-Ticket"]
    W2["W2-Draft-Reply"]
    W3["W3-Sla-Reminders"]
    W4["W4-Weekly-Report"]
    WE["Handle-WorkflowError"]
  end

  subgraph Sous-workflows
    LOG["Log-AuditEntry"]
    MAIL["Send-Notification"]
  end

  subgraph Baserow
    COL[(Collaborators)]
    TEC[(Technicians)]
    KB[(KnowledgeBase)]
    TIC[(Tickets)]
    REP[(Replies)]
    AUD[(AuditLog)]
    RPT[(Reports)]
  end

  GEM{{"Gemini<br/>(free tier)"}}
  MP{{"Mailpit<br/>(SMTP local)"}}

  T1 --> W1
  T3 --> W3
  T4 --> W4
  TE --> WE

  W1 -- "lance sans attendre" --> W2
  W1 --> COL & TEC & TIC
  W1 --> GEM
  W2 --> KB & REP & TIC
  W2 --> GEM
  W3 --> TIC
  W3 --> MP
  W4 --> TIC & RPT
  W4 --> GEM

  W1 & W2 & W3 & W4 & WE --> LOG
  W1 & W2 & W4 & WE --> MAIL
  LOG --> AUD
  MAIL --> MP
```

**Lecture** : chaque workflow métier a son propre déclencheur. Toutes les écritures dans AuditLog passent par le sous-workflow `Log-AuditEntry`, et presque tous les mails par `Send-Notification`. W3 envoie ses mails directement, pour pouvoir tracer l'échec du mail dans son log. `Handle-WorkflowError` est branché dans les Settings de W1 à W4.

## Workflows dans n8n

### W1-Triage-Ticket

![W1-Triage-Ticket dans l'éditeur n8n](screenshots/w1-triage-ticket.png)

À la réception du formulaire, W1 normalise la demande, retrouve le collaborateur et cherche un ticket ouvert le même jour. Si c'est un doublon, le ticket existant est mis à jour et le workflow s'arrête. Sinon, Gemini classe le ticket (`Classify-Ticket`). Si la confiance est suffisante, W1 garde les techniciens disponibles et qualifiés, puis choisit le moins chargé. Si la confiance est trop basse ou si l'IA échoue, il applique un triage de repli (`Set-FallbackTriage`). Le ticket est ensuite créé. Si un technicien a été assigné, sa charge est incrémentée et il est prévenu, W2 est lancé (`Start-DraftReply`) et le triage est journalisé. Dans tous les cas, le demandeur reçoit une notification.

### W2-Draft-Reply

![W2-Draft-Reply dans l'éditeur n8n](screenshots/w2-draft-reply.png)

Lancé par W1, W2 relit le ticket et s'arrête s'il n'est plus ouvert. Il récupère les articles de la KnowledgeBase, prépare le contexte, puis Gemini rédige un brouillon de réponse au format structuré (`Draft-Reply`). En cas d'échec de l'IA, `Log-AiError` journalise l'erreur. Sinon, le brouillon est enregistré dans Replies, le ticket passe en attente, l'action est journalisée et le validateur est prévenu. Le workflow attend ensuite sa décision (`Wait-ForValidation`). Si la réponse est approuvée, elle est envoyée au demandeur et l'envoi est journalisé. Si elle est rejetée, elle est marquée comme telle.

### W3-Sla-Reminders

![W3-Sla-Reminders dans l'éditeur n8n](screenshots/w3-sla-reminders.png)

Toutes les heures, W3 récupère les tickets ouverts et garde ceux qui approchent de leur échéance SLA. Il prévient le technicien directement par mail (sans passer par `Send-Notification`, pour que l'échec éventuel de l'envoi apparaisse dans le log). Si le SLA est déjà dépassé, le ticket est marqué en retard. Dans les deux cas, le rappel est journalisé (`Log-SlaReminder`).

### W4-Weekly-Report

![W4-Weekly-Report dans l'éditeur n8n](screenshots/w4-weekly-report.png)

Le vendredi à 17 h, W4 récupère les tickets, garde ceux de la semaine et calcule les chiffres clés. Gemini rédige le résumé (`Write-ReportSummary`) ; en cas d'échec, `Log-AiError` journalise l'erreur et le rapport est construit quand même. W4 met ensuite à jour le rapport de la semaine s'il existe déjà, ou en crée un, puis prévient la direction via `Send-Notification`.
### Handle-WorkflowError

![Handle-WorkflowError dans l'éditeur n8n](screenshots/handle-workflowerror.png)

Déclenché par l'Error Trigger quand W1, W2, W3 ou W4 échoue. Il rassemble les informations utiles (workflow, nœud, message), les journalise dans AuditLog via `Log-AuditEntry`, puis prévient l'administrateur via `Send-Notification`.

## Configuration et secrets

### Répartition

| Emplacement | Contenu | Versionné | Lu par |
|---|---|---|---|
| `config/helpdesk.env` | **Configuration métier** : seuil de confiance IA, délais SLA par priorité, valeurs de repli, adresse d'expéditeur | Oui, tel quel (aucun secret) | n8n, via `$env` |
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
    env_file: config/helpdesk.env               # uniquement la config métier, pas le .env
    environment:
      - N8N_ENCRYPTION_KEY=${N8N_ENCRYPTION_KEY}
      - N8N_BLOCK_ENV_ACCESS_IN_NODE=false      # $env est bloqué par défaut depuis n8n 2.0
```

**`compose.yml`, service `baserow` :** `env_file: .env` est retiré, car ses variables sont déjà listées dans `environment:`.

**`.env.example` :** les variables `HELPDESK_*` en sont retirées, puisqu'elles sont désormais dans `config/helpdesk.env`.

**Application d'une modification :** `docker compose up -d n8n`. Un simple `docker compose restart` ne relit pas `compose.yml` ni les fichiers d'environnement.

### Moindre privilège

Débloquer `$env` permet à n'importe quelle expression de lire **toutes** les variables du conteneur n8n. C'est pourquoi n8n ne charge que `config/helpdesk.env`, et non le `.env` complet. Les mots de passe de Baserow et de PostgreSQL ne sont donc jamais visibles depuis n8n.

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

![Log-AuditEntry dans l'éditeur n8n](screenshots/log-auditentry.png)

Si une entrée obligatoire manque, la ligne n'est pas créée et la sortie est normalisée quand même.

**Entrées**

| Nom | Type | Obligatoire | Valeurs / exemple |
|---|---|---|---|
| `ticket_id` | number | Non | `42`. Absent si l'erreur survient avant la création du ticket |
| `action` | string | Oui | `triaged`, `reply_drafted`, `reply_sent`, `ai_error`, `sla_reminder` |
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

Envoie un e-mail via le SMTP configuré dans les Credentials. Appelé par W1, W2, W4 et le workflow d'erreur. W3 envoie ses mails directement (voir le schéma de l'ensemble).

![Send-Notification dans l'éditeur n8n](screenshots/send-notification.png)

Si une entrée obligatoire manque, le mail n'est pas envoyé et la sortie est normalisée quand même.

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

**Solution** : un seul nom valable pour le navigateur et pour n8n.

```env
# .env
PUBLIC_URL=http://baserow.localhost
```

```yaml
# compose.yml, service baserow
      - BASEROW_EXTRA_ALLOWED_HOSTS=baserow,localhost
```

Interface sur http://baserow.localhost, credential n8n avec le host `http://baserow`.