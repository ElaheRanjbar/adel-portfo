#!/usr/bin/env bash
# Load this script into the current shell: source scripts/use-node.sh

set -e

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_ROOT"

if [[ -z "${NVM_DIR:-}" ]]; then
  if [[ -d "$HOME/.nvm" ]]; then
    NVM_DIR="$HOME/.nvm"
  elif [[ -d "/opt/homebrew/opt/nvm" ]]; then
    NVM_DIR="/opt/homebrew/opt/nvm"
  elif [[ -d "/usr/local/opt/nvm" ]]; then
    NVM_DIR="/usr/local/opt/nvm"
  fi
  export NVM_DIR
fi

if [[ -n "${NVM_DIR:-}" && -s "$NVM_DIR/nvm.sh" ]]; then
  # nvm is a shell function, so it must be loaded into this shell.
  source "$NVM_DIR/nvm.sh"
elif [[ -s "$HOME/.nvm/nvm.sh" ]]; then
  export NVM_DIR="$HOME/.nvm"
  source "$NVM_DIR/nvm.sh"
fi

if ! command -v nvm >/dev/null 2>&1; then
  echo "nvm was not found. Install nvm, then run: nvm install 24.18.0" >&2
  return 1 2>/dev/null || exit 1
fi

nvm install 24.18.0
nvm use 24.18.0

if [[ "$(node -v)" != "v24.18.0" ]]; then
  echo "Could not activate Node.js 24.18.0 (active: $(node -v))." >&2
  return 1 2>/dev/null || exit 1
fi

echo "Node.js $(node -v) is active in this terminal."
