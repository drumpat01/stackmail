#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
npx tauri build --no-bundle
install -Dm755 src-tauri/target/release/agentmail-local "$HOME/.local/bin/agentmail-local"
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "$HOME/.local/share/applications" || true
fi
echo "Installed AgentMail Local to $HOME/.local/bin/agentmail-local"
