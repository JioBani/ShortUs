const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { mkdir, mkdtemp, readFile, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { test } = require('node:test');
const { checkHost } = require('../../../tools/check-host.cjs');
const { CliProfile, ProfileStore } = require('../dist/llm/auth/cli-profile');

const root = resolve(__dirname, '../../..');
const launcher = join(root, 'tools/open-windows-browser.sh');

test('startup guard rejects Windows and mounted drives and warns for non-WSL Linux', () => {
  assert.match(checkHost(root, 'win32').error, /WSL2/);
  assert.match(checkHost('/mnt', 'linux', 'microsoft-standard-WSL2').error, /\/mnt/);
  assert.match(checkHost(root, 'linux', '6.8.0-generic').warning, /WSL2/);
  assert.deepEqual(checkHost(root, 'linux', 'microsoft-standard-WSL2'), {});
  assert.throws(() => new ProfileStore('/mnt/unsafe-example'), /Unsafe/);
});

test('Claude WSL browser path is login-only and forwards one HTTPS argument without output', async () => {
  const scratch = await mkdtemp(join(tmpdir(), 'shortus-bridge-fixture-'));
  try {
    const store = new ProfileStore(join(scratch, 'app'));
    const profile = new CliProfile('claude', 'app', store);
    const id = profile.begin(new Date(Date.now() + 60000).toISOString());
    assert.equal(profile.environment('login', id).BROWSER, launcher);
    assert.equal(profile.environment('status', id).BROWSER, undefined);
    assert.equal(new CliProfile('codex', 'app', store).environment('status').BROWSER, undefined);

    const bin = join(scratch, 'bin');
    await mkdir(bin);
    const fixture = [
      '#!/bin/sh',
      '[ "$#" -eq 2 ] && [ "$1" = "url.dll,FileProtocolHandler" ] || exit 4',
      '[ "$2" = "https://example.invalid/browser-fixture?first=a&second=b" ] || exit 5',
      'printf called > "$SHORTUS_FIXTURE_MARKER"',
      'printf fixture-stdout',
      'printf fixture-stderr >&2',
    ].join('\n');
    await writeFile(join(bin, 'rundll32.exe'), fixture, { mode: 0o700 });
    const marker = join(scratch, 'invoked');
    const env = { PATH: bin, SHORTUS_FIXTURE_MARKER: marker };
    const run = (url) => spawnSync(launcher, [url], { env, encoding: 'utf8' });
    assert.equal(run('file:///fixture').status, 1);
    await assert.rejects(readFile(marker), { code: 'ENOENT' });
    const opened = run('https://example.invalid/browser-fixture?first=a&second=b');
    assert.deepEqual([opened.status, opened.stdout, opened.stderr], [0, '', '']);
    assert.equal(await readFile(marker, 'utf8'), 'called');
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
});
