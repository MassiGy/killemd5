#!/usr/bin/env bash
set -euo pipefail

STACK_NAME="md5-swarm"
INFRA_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/infra" && pwd)"

echo "[*] Construction des images locales..."
docker build -t md5-swarm-backend:latest ./backend
docker build -t md5-swarm-worker:latest ./worker
docker build -t md5-swarm-frontend:latest ./frontend
docker build -t md5-swarm-proxy:latest ./proxy

echo "[*] Vérification du mode Swarm..."
if ! docker info 2>/dev/null | grep -q "Swarm: active"; then
  echo "[*] Swarm non initialisé, exécution de 'docker swarm init'..."
  docker swarm init --advertise-addr 10.67.138.118
else
  echo "[*] Swarm déjà actif."
fi

echo "[*] Déploiement de la stack '${STACK_NAME}'..."
cd "${INFRA_DIR}"
docker stack deploy -c stack.yml "${STACK_NAME}"

echo "[*] Stack déployée."
echo "    - Backend : http://localhost:8080"
echo "    - Frontend : http://localhost:5173"
echo "    - Vérifier les services : docker stack services ${STACK_NAME}"