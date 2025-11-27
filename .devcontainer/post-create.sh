#!/usr/bin/env bash
set -e

cd /workspaces/"${LOCAL_WORKSPACE_FOLDER_BASENAME:-${PWD##*/}}"

# 如果你有特定偏好，可以改成只用其中一種
if [ -f pnpm-lock.yaml ]; then
  echo "Detected pnpm-lock.yaml, using pnpm"
  corepack enable
  pnpm install
elif [ -f yarn.lock ]; then
  echo "Detected yarn.lock, using yarn"
  corepack enable
  yarn install
else
  echo "Using npm"
  npm install
fi
