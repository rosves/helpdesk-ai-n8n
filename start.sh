#!/usr/bin/env bash
# Démarre toute la stack HelpDesk IA : Docker, seed Baserow, import des workflows
set -euo pipefail          # s'arrête à la première erreur
cd "$(dirname "$0")"       # se place à la racine du repo, d'où qu'on le lance

# 0. Vérifier que le .env existe
if [ ! -f .env ]; then
  echo "Fichier .env manquant : copie .env.example en .env et remplis-le."
  exit 1
fi

echo "1/5 Démarrage des conteneurs..."
docker compose up -d

echo "2/5 Attente de Baserow (1 à 2 minutes la première fois)..."
tries=0
until curl -sf http://localhost/api/settings/ > /dev/null; do
  tries=$((tries+1))
  if [ $tries -ge 60 ]; then echo "Baserow ne répond pas après 5 min. Vérifie PUBLIC_URL dans .env."; exit 1; fi
  sleep 5
done

echo "3/5 Seed Baserow (tables, données, ids)..."
node --env-file=.env seed/seed.js

echo "4/5 Redémarrage de n8n pour lire config/baserow.env..."
docker compose up -d --force-recreate n8n
until curl -sf http://localhost:5678/healthz > /dev/null; do sleep 3; done

echo "Si c'est le premier démarrage, crée ton compte sur http://localhost:5678"
read -r -p "Appuie sur Entrée quand c'est fait..."

echo "5/5 Import des workflows..."
read -r -p "Importer les workflows ? (écrase ceux de n8n et dépublie tout) [o/N] " ans
if [ "$ans" = "o" ]; then
  MSYS_NO_PATHCONV=1 docker compose exec -T n8n n8n import:workflow --separate --input=/workflows
fi

echo "Terminé. Il reste à faire dans n8n :"
echo "  - sélectionner les credentials (Baserow Northwind, Header Auth account, SMTP account, Gemini)"
echo "  - publier dans l'ordre : Log-AuditEntry, Send-Notification, Handle-WorkflowError, puis W1 à W4"