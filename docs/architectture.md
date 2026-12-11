# Architecture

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