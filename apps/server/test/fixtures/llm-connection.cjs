// This CLI double replaces login and inference with local files and fixed responses.
const { spawn } = require('node:child_process');
const { existsSync, readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { createInterface } = require('node:readline');

const args = process.argv.slice(2);
const isClaude = Boolean(process.env.CLAUDE_CONFIG_DIR);
const profile = isClaude ? process.env.CLAUDE_CONFIG_DIR : process.env.CODEX_HOME;
const settingsFile = join(__dirname, 'llm-fixture.json');
const settings = existsSync(settingsFile) ? JSON.parse(readFileSync(settingsFile, 'utf8')) : {};
const connected = profile && join(profile, 'connected.fixture');
const send = message => process.stdout.write(JSON.stringify(message) + '\n');

if (args.includes('--version')) {
  console.log('shortus-connection-fixture 1.0');
} else if (args.includes('status')) {
  const loggedIn = Boolean(connected && existsSync(connected));
  if (isClaude) send({ loggedIn });
  else console.error(loggedIn ? 'Logged in using ChatGPT' : 'Not logged in');
  process.exitCode = loggedIn ? 0 : 1;
} else if (args.includes('app-server')) {
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  writeFileSync(join(profile, 'pids.fixture.json'), JSON.stringify([process.pid, child.pid]));
  let approval;
  createInterface({ input: process.stdin }).on('line', line => {
    const request = JSON.parse(line);
    if (request.method === 'initialize') send({ id: request.id, result: {} });
    if (request.method === 'account/login/start') {
      if (settings.codex === 'disabled') {
        send({ id: request.id, error: { message: 'Device code disabled; enable it in account settings' } });
        return;
      }
      send({ id: request.id, result: { loginId: 'fixture-login', verificationUrl: 'https://example.com/device', userCode: 'FIXTURE-CODE' } });
      if (['approve', 'not_saved', 'reject'].includes(settings.codex)) {
        approval = setTimeout(() => {
          if (settings.codex === 'approve') writeFileSync(connected, 'fixture');
          send({ method: 'account/login/completed', params: {
            loginId: 'fixture-login', success: settings.codex !== 'reject', error: settings.codex === 'reject' ? 'Access rejected' : null,
          } });
        }, settings.delay ?? 450);
      }
    }
    if (request.method === 'account/login/cancel') {
      clearTimeout(approval);
      send({ id: request.id, result: { status: 'canceled' } });
    }
  });
} else if (args.includes('auth') && args.includes('login')) {
  if (process.env.ANTHROPIC_API_KEY || !process.env.BROWSER?.endsWith('/tools/open-windows-browser.sh')
    || !args.includes('--claudeai')) process.exit(91);
  process.stdin.once('data', () => process.exit(92));
  process.stdin.once('end', () => process.exit(93));
  process.stdin.resume();
  console.log('https://example.invalid/fixture-browser-sign-in');
  console.error('FIXTURE-BROWSER-CONFIDENTIAL');
  if (settings.claude === 'wait') {
    const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
    writeFileSync(join(profile, 'pids.fixture.json'), JSON.stringify([process.pid, child.pid]));
    setInterval(() => {}, 1000);
  } else {
    setTimeout(() => {
      if (settings.claude === 'reject') process.exit(2);
      if (settings.claude !== 'not_saved') writeFileSync(connected, 'fixture');
      process.exit(0);
    }, settings.delay ?? 450);
  }
} else {
  let prompt = '';
  process.stdin.setEncoding('utf8').on('data', chunk => { prompt += chunk; });
  process.stdin.on('end', () => {
    const output = prompt.includes('{"ok":true}') ? { ok: true } :
      { result: 'unclear', section: 1, source_quote: null, reason: 'Fixture response' };
    if (isClaude) send({ structured_output: output, is_error: false });
    else {
      writeFileSync(args[args.indexOf('-o') + 1], JSON.stringify(output));
      send({ type: 'turn.completed', usage: { input_tokens: 20, output_tokens: 10 } });
    }
  });
}
