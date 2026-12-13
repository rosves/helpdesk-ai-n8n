# HelpDesk IA

Back-office automatisé pour le service IT de Northwind Industries : les tickets sont triés, routés, répondus et suivis automatiquement par n8n et un modèle d'IA, avec Baserow comme base de données.

Projet NoCode Avancé, ESGI 5e année.

## Stack

| Service | Rôle | URL |
|---|---|---|
| n8n | Workflows d'automatisation | http://localhost:5678 |
| Baserow | Base de données (tickets, techniciens…) | http://localhost |
| Mailpit | Faux serveur mail pour tester les envois | http://localhost:8025 |

Tout tourne en local avec Docker Compose. Aucun service payant n'est utilisé.

## Prérequis

- Docker et Docker Compose 2.24 ou plus récent (vérifier avec `docker compose version`)
- Node.js 20.6 ou plus récent (pour le script de seed)

## Installation

1. **Créer le fichier `.env`** à partir de l'exemple :
   ```bash
   cp .env.example .env
   ```
   Puis remplir les valeurs vides. Les clés secrètes se génèrent avec :
   ```bash
   openssl rand -hex 32
   ```

2. **Lancer le script de démarrage** :
   ```bash
   bash start.sh
   ```
   Le script :
   - démarre les conteneurs et attend que Baserow soit prêt (1 à 2 minutes la première fois) ;
   - lance le seed : compte admin, tables, données de test, et écrit les ids des tables dans `config/baserow.env` ;
   - redémarre n8n pour qu'il lise ces ids ;
   - fait une pause pour créer le compte n8n sur http://localhost:5678 (au premier démarrage) ;
   - propose d'importer les workflows du dossier `workflows/` : répondre `o` au premier démarrage, Entrée ensuite.

   Sous Windows, lancer le script depuis **Git Bash**.

3. **Créer les credentials dans n8n** (Overview → Credentials) :

   | Nom | Type | Réglages |
   |---|---|---|
   | `Baserow Northwind` | Baserow (Database Token) | Host `http://baserow` + database token Baserow |
   | `Header Auth account` | Header Auth | Name `Authorization`, Value `Token <database token>` |
   | `SMTP account` | SMTP | Host `mailpit`, port `1025`, SSL désactivé, user/password quelconques |
   | `Google Gemini(PaLM) Api account` | Google Gemini (PaLM) API | clé gratuite depuis Google AI Studio |

   Le database token se crée dans Baserow : Settings → Database tokens, avec les 4 droits.
   Après l'import, ouvrir chaque nœud qui utilise un credential et le resélectionner.

4. **Publier les workflows, dans cet ordre** (les sous-workflows d'abord, sinon n8n refuse) :
   1. `Log-AuditEntry`
   2. `Send-Notification`
   3. `Handle-WorkflowError`
   4. `W1-Triage-Ticket`, `W2-Draft-Reply`, `W3-Sla-Reminders`, `W4-Weekly-Report`

## Structure du projet

```
.
├── compose.yml      # services Docker (n8n, Baserow, Postgres, Mailpit)
├── start.sh         # script de démarrage (stack, seed, import des workflows)
├── .env.example     # variables d'environnement à copier dans .env
├── config/          # helpdesk.env (valeurs métier) + baserow.env (ids des tables, généré par le seed)
├── seed/            # script d'initialisation de Baserow + données de test
├── workflows/       # exports JSON des workflows n8n
└── docs/            # documentation (architecture, prompts)
```

## Base de données

Le seed crée les tables suivantes dans Baserow :

- **Collaborators** : les collaborateurs qui ouvrent des tickets
- **Technicians** : les techniciens IT, leurs compétences et leur charge
- **KnowledgeBase** : les articles utilisés par l'IA pour répondre
- **Tickets** : les demandes, liées à un collaborateur et à un technicien
- **Replies** : les réponses proposées par l'IA, en attente de validation
- **AuditLog** : l'historique des décisions prises par l'IA
- **Reports** : les rapports hebdomadaires générés par W4
