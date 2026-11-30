const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { connect } = require('node:net');
const { join } = require('node:path');

async function requireOfflineDocker() {
  assert.equal(process.platform, 'linux', 'Run these probes in a Linux Docker container on an internal network.');
  assert.ok(existsSync('/.dockerenv'), 'Docker is required for these probes.');
  assert.ok(!existsSync(join(__dirname, '../../../.env')), 'Use a checkout without a .env file.');
  const routes = readFileSync('/proc/net/route', 'utf8').trim().split('\n').slice(1);
  assert.ok(!routes.some(route => route.trim().split(/\s+/)[1] === '00000000'), 'An external IPv4 route is present.');

  for (const host of ['1.1.1.1', '2606:4700:4700::1111']) {
    const code = await new Promise(resolve => {
      const socket = connect({ host, port: 443 });
      socket.setTimeout(2000, () => { socket.destroy(); resolve('timeout'); });
      socket.on('connect', () => { socket.destroy(); resolve('connected'); });
      socket.on('error', error => resolve(error.code));
    });
    assert.ok(['ENETUNREACH', 'EHOSTUNREACH'].includes(code), 'External route check failed: ' + code);
    console.log(JSON.stringify({ phase: 'egress preflight', os: process.platform, target: host, port: 443, attempts: 1, status: code }));
  }
}

module.exports = { requireOfflineDocker };
