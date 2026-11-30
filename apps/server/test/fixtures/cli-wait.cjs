const { spawn } = require('node:child_process');
const { renameSync, writeFileSync } = require('node:fs');

if (process.argv.includes('--version')) {
  console.log('test-cli 1');
} else if (process.argv.at(-1) === 'status') {
  console.log('Logged in to test CLI');
} else {
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
    stdio: 'ignore', windowsHide: true,
  });
  const pidsPath = process.env.JUDGE_TEST_CLI_PIDS;
  writeFileSync(pidsPath + '.tmp', JSON.stringify([process.pid, child.pid]));
  renameSync(pidsPath + '.tmp', pidsPath);
  process.stdin.resume();
  setInterval(() => {}, 1000);
}
