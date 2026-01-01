#!/usr/bin/env bash
set -e

cd /workspaces/"${LOCAL_WORKSPACE_FOLDER_BASENAME:-${PWD##*/}}"

# 強力清理：先修復權限再刪除，確保徹底清理
echo "Cleaning up node_modules and pnpm cache..."
if [ -d node_modules ]; then
  chmod -R u+w node_modules 2>/dev/null || true
  chown -R root:root node_modules 2>/dev/null || true
  rm -rf node_modules
fi
if [ -d .pnpm-store ]; then
  chmod -R u+w .pnpm-store 2>/dev/null || true
  chown -R root:root .pnpm-store 2>/dev/null || true
  rm -rf .pnpm-store
fi
# 清理 pnpm 的全局 store 快取（如果存在權限問題）
pnpm store prune 2>/dev/null || true

# 確保工作目錄權限正確
chown -R root:root . 2>/dev/null || true
chmod -R u+w . 2>/dev/null || true

# 設置 pnpm 配置，確保使用正確的 store 路徑
export PNPM_HOME="${PNPM_HOME:-/root/.local/share/pnpm}"
mkdir -p "$PNPM_HOME" 2>/dev/null || true
chown -R root:root "$PNPM_HOME" 2>/dev/null || true

# 安裝依賴
if [ -f pnpm-lock.yaml ]; then
  echo "Installing dependencies with pnpm..."
  # 使用 --no-verify-store-integrity 避免 store 權限檢查問題
  pnpm install --frozen-lockfile --no-verify-store-integrity || pnpm install --frozen-lockfile
elif [ -f yarn.lock ]; then
  echo "Installing dependencies with yarn..."
  yarn install --frozen-lockfile
else
  echo "Installing dependencies with npm..."
  npm ci
fi
