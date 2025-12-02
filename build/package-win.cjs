// build/package-win.cjs
const { execSync, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

function getLatestGitTag() {
  try {
    // approach 1: list every tag and sort by version (descending), take the first
    // this does not depend on the current commit position; it can fetch the latest of every tag in the repo
    const tags = execSync('git tag -l --sort=-version:refname', {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe']
    }).trim().split('\n').filter(t => t.length > 0);
    
    if (tags.length > 0) {
      const latestTag = tags[0];
      console.log(`  找到 ${tags.length} 個 git tag，使用最新的: ${latestTag}`);
      // strip the leading 'v' prefix (if present)
      return latestTag.replace(/^v/, '');
    }
    
    // if approach 1 yields nothing, try approach 2: sort by creation time
    const tagsByDate = execSync('git tag -l --sort=-creatordate', {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe']
    }).trim().split('\n').filter(t => t.length > 0);
    
    if (tagsByDate.length > 0) {
      const latestTag = tagsByDate[0];
      console.log(`  按創建時間找到最新 tag: ${latestTag}`);
      return latestTag.replace(/^v/, '');
    }
    
    return null;
  } catch (error) {
    console.warn(`⚠️  獲取 git tag 時出錯: ${error.message}`);
    return null;
  }
}

const pkgPath = path.join(__dirname, '..', 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
const originalVersion = pkg.version;

// fetch the git tag version
const gitVersion = getLatestGitTag();
const version = gitVersion || originalVersion;

if (gitVersion) {
  console.log(`📦 使用 git tag 版本號: ${version}`);
} else {
  console.log(`📦 倉庫中沒有 git tag，使用 package.json 版本號: ${version}`);
}

// temporarily override the version in package.json (only when it differs from the git tag version)
if (gitVersion && gitVersion !== originalVersion) {
  pkg.version = gitVersion;
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
  console.log(`  已更新 package.json 版本: ${originalVersion} → ${gitVersion}`);
}

// run electron-builder
const electronBuilder = spawn('electron-builder', ['--win', '--x64'], {
  stdio: 'inherit',
  shell: true,
  cwd: path.join(__dirname, '..')
});

electronBuilder.on('close', (code) => {
  // restore the original version number (only if it was modified)
  if (gitVersion && gitVersion !== originalVersion) {
    pkg.version = originalVersion;
    fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
    console.log(`  已恢復 package.json 版本: ${gitVersion} → ${originalVersion}`);
  }
  
  if (code !== 0) {
    console.error(`❌ electron-builder 執行失敗，退出碼: ${code}`);
  }
  process.exit(code);
});

electronBuilder.on('error', (error) => {
  // if startup fails, restore the version too
  if (gitVersion && gitVersion !== originalVersion) {
    pkg.version = originalVersion;
    fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
  }
  console.error(`❌ 無法啟動 electron-builder: ${error.message}`);
  process.exit(1);
});