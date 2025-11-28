const png2icons = require('png2icons');
const fs = require('fs');
const path = require('path');

const inputPath = path.join(__dirname, 'icon.png');
const outputPath = path.join(__dirname, 'icon.ico');

if (!fs.existsSync(inputPath)) {
  console.error('錯誤：找不到 icon.png 文件');
  console.error('請確保 build/icon.png 存在');
  process.exit(1);
}

try {
  const inputBuffer = fs.readFileSync(inputPath);
  
  // generate an ICO file with multiple sizes
  // parameters: input buffer, output format (ICO), whether to use BICUBIC interpolation, whether to include PNG compression
  const icoBuffer = png2icons.createICO(inputBuffer, png2icons.BICUBIC, 0);
  
  fs.writeFileSync(outputPath, icoBuffer);
  console.log('✓ 成功生成多尺寸 ICO 文件：build/icon.ico');
  console.log('  包含尺寸：16, 32, 48, 64, 128, 256');
} catch (error) {
  console.error('生成 ICO 文件時出錯：', error.message);
  process.exit(1);
}

