#!/bin/sh
set -e

# Initialize workspace directory if empty (e.g., first run with empty PVC)
if [ ! -f /workspace/README.md ] && [ ! -f /workspace/.git/HEAD ]; then
  cd /workspace
  git init
  git config --global --add safe.directory /workspace
  git config --global user.email "forge@secureai.local"
  git config --global user.name "SecureAI Forge"
  echo "# SecureAI Workspace" > README.md
  echo "" >> README.md
  echo "Created with SecureAI Forge." >> README.md
  git add README.md
  git commit -m "Initial commit from SecureAI Forge"
  echo "[entrypoint] Initialized git repo and README.md in /workspace"
fi

# Start code-server (VS Code in browser) in background
# Explicitly set port to 8080 and unset PORT env var to avoid conflicts
(export PORT=8080; code-server /workspace --bind-addr 0.0.0.0:8080 --auth none) &

# Start workspace-agent (file ops, health, terminal)
cd /app
exec node packages/workspace-agent/dist/server.js
