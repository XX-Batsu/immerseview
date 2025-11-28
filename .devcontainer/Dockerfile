# 專門給 electron-builder 用來從 Linux 打包 Windows 的 image（含 wine）
# 參考：https://www.electron.build/multi-platform-build.html
FROM electronuserland/builder:wine

ENV DEBIAN_FRONTEND=noninteractive

# 你需要的額外工具（選擇性）
RUN apt-get update && apt-get install -y \
    git \
    vim \
    bash-completion \
    && rm -rf /var/lib/apt/lists/*

# electronuserland/builder:wine 預設工作目錄是 /project
WORKDIR /project

# 啟用 corepack，方便用 pnpm / yarn
RUN corepack enable
