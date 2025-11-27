# 使用 Dev Containers 官方 Node 22 映像，
# 與 @types/node 22.x 對應
FROM mcr.microsoft.com/vscode/devcontainers/javascript-node:22

# 設定工作目錄（真正掛載專案會由 devcontainer.json 控制）
WORKDIR /workspaces

# （可選）安裝你常用的 CLI 工具
RUN apt-get update && apt-get install -y \
    git \
    curl \
    bash-completion \
    && rm -rf /var/lib/apt/lists/*

# 啟用 corepack，方便使用 pnpm / yarn
RUN corepack enable

# 預設 user 就是 "node"（這個 image 內建），
# devcontainer.json 裡的 "remoteUser": "node" 會對應到這裡。
USER node
