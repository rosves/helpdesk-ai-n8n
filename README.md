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

- Docker et Docker Compose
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

2. **Démarrer la stack** :
   ```bash
   docker compose up -d
   ```
   Baserow met une à deux minutes à démarrer la première fois.

3. **Initialiser la base Baserow** (tables + données de test) :
   ```bash
   node --env-file=.env seed/seed.js
   ```
   Le script crée le compte admin s'il n'existe pas encore, puis les tables et les données manquantes. Il peut être relancé sans créer de doublons.

## Structure du projet

```
.
├── compose.yml      # services Docker (n8n, Baserow, Postgres, Mailpit)
├── .env.example     # variables d'environnement à copier dans .env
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
