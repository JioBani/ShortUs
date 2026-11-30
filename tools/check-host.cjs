const { realpathSync } = require('node:fs');
const { release } = require('node:os');
const { resolve } = require('node:path');

function checkHost(project = resolve(__dirname, '..'), platform = process.platform, kernel = release()) {
  const guidance = 'WSL2 Ubuntu 터미널에서 저장소를 홈 폴더 아래에 복제한 뒤 npm ci와 npm start를 실행하세요.';
  if (platform === 'win32') {
    return { error: 'Windows 네이티브 환경에서는 실행할 수 없습니다. ' + guidance };
  }
  if (/^\/mnt(?:\/|$)/.test(realpathSync(project))) {
    return { error: 'Windows 드라이브(/mnt)에서 실행할 수 없습니다. ' + guidance };
  }
  if (platform !== 'linux' || !/microsoft.*wsl2/i.test(kernel)) {
    return { warning: '지원 실행 환경은 WSL2 Ubuntu입니다. 현재 환경은 자동 시험에만 사용하세요.' };
  }
  return {};
}

if (require.main === module) {
  const { error } = checkHost();
  if (error) {
    console.error(error);
    process.exitCode = 1;
  }
}

module.exports = { checkHost };
