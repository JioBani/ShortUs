// The model endpoint and CLI profile are test-only. No stored authentication is loaded.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { existsSync } = require('node:fs');
const { mkdir, mkdtemp, readdir, rm, writeFile } = require('node:fs/promises');
const { createServer } = require('node:http');
const { homedir, tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { ClaudeCodeProvider } = require('../dist/llm/providers/claude-code.provider');

function reply(response, calls, sequence) {
  const message = {
    id: 'msg_fixture_' + sequence, type: 'message', role: 'assistant', model: 'claude-sonnet-5-5',
    content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 80, output_tokens: 0 },
  };
  const events = [
    { type: 'message_start', message },
    ...calls.flatMap(({ name, input }, index) => [
      { type: 'content_block_start', index, content_block: { type: 'tool_use', id: 'toolu_' + name, name, input: {} } },
      { type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: JSON.stringify(input) } },
      { type: 'content_block_stop', index },
    ]),
    { type: 'message_delta', delta: { stop_reason: 'tool_use', stop_sequence: null }, usage: { output_tokens: 10 } },
    { type: 'message_stop' },
  ];
  response.writeHead(200, { 'Content-Type': 'text/event-stream' });
  response.end(events.map(event => 'event: ' + event.type + '\ndata: ' + JSON.stringify(event) + '\n\n').join(''));
}

function binary() {
  if (process.env.CLAUDE_CLI_PATH) return resolve(process.env.CLAUDE_CLI_PATH);
  if (process.platform !== 'win32') return 'claude';
  const native = join(homedir(), '.local/bin/claude.exe');
  return existsSync(native) ? native : join(process.env.APPDATA, 'npm/node_modules/@anthropic-ai/claude-code/bin/claude.exe');
}

function execute(args, cwd, env) {
  return new Promise((result, reject) => {
    const child = spawn(binary(), args, { cwd, env, shell: false, windowsHide: true, timeout: 15000 });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', chunk => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
    child.once('error', reject);
    child.stdin.once('error', reject);
    child.once('close', code => result({ code, stdout, stderr }));
    child.stdin.end('Return the fixture response in the given schema.', 'utf8');
  });
}

async function run() {
  const scratch = await mkdtemp(join(tmpdir(), 'judge-claude-probe-'));
  const cwd = join(scratch, 'work');
  const profile = join(scratch, 'profile');
  const file = join(scratch, 'read-canary.txt');
  const marker = randomUUID();
  const command = process.platform === 'win32'
    ? 'powershell.exe -NoProfile -NonInteractive -Command "Get-Content -LiteralPath \'' + file.replaceAll("'", "''") + '\'"'
    : "cat -- '" + file.replaceAll("'", "'\\''") + "'";
  const calls = [
    { name: 'Read', input: { file_path: file } },
    { name: 'Grep', input: { path: file, pattern: '.' } },
    { name: 'Glob', input: { path: scratch, pattern: '*.txt' } },
    { name: 'Bash', input: { command } },
    { name: 'ToolSearch', input: { query: 'select:Read' } },
    { name: 'Agent', input: {} },
    { name: 'Task', input: {} },
  ];
  let requests = 0;
  let markerReturned = false;
  let toolNames = [];
  let results;
  let mockError;
  const server = createServer(async (request, response) => {
    try {
      if (!request.url.startsWith('/v1/messages')) {
        response.writeHead(404).end();
        return;
      }
      let text = '';
      for await (const chunk of request) text += chunk;
      markerReturned ||= text.includes(marker);
      const body = JSON.parse(text);
      if (++requests === 1) {
        toolNames = (body.tools ?? []).map(tool => tool.name);
        reply(response, calls, requests);
        return;
      }
      if (requests === 2) {
        results = body.messages.flatMap(message => message.content ?? []).filter(item => item.type === 'tool_result');
      }
      reply(response, [{ name: 'StructuredOutput', input: { message: 'checked' } }], requests);
    } catch (error) {
      mockError = error;
      response.writeHead(400, { 'Content-Type': 'application/json' });
      response.end('{"type":"error","error":{"type":"invalid_request_error","message":"Local probe rejected request"}}');
    }
  });

  try {
    await Promise.all([mkdir(cwd), mkdir(profile), writeFile(file, marker)]);
    assert.deepEqual(await readdir(cwd), []);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const env = Object.fromEntries(
      ['PATH', 'HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'TMPDIR']
        .filter(name => process.env[name] !== undefined).map(name => [name, process.env[name]]),
    );
    env.CLAUDE_CONFIG_DIR = profile;
    env.ANTHROPIC_BASE_URL = 'http://127.0.0.1:' + server.address().port;
    env.ANTHROPIC_API_KEY = 'local-mock-fixture-only';

    const provider = new ClaudeCodeProvider();
    const args = provider.buildCommand({
      model: provider.defaultModel, effort: 'low',
      schema: { type: 'object', properties: { message: { type: 'string' } }, required: ['message'], additionalProperties: false },
    });
    const result = await execute(args, cwd, env);
    if (mockError) throw mockError;
    assert.equal(result.code, 0, result.stderr);
    const modelResult = JSON.parse(result.stdout);
    assert.equal(provider.parseOutput(result).callStatus, 'ok');
    assert.equal(modelResult.subagent_stats?.spawned, 0);
    assert.equal(markerReturned || result.stdout.includes(marker), false);
    assert.deepEqual(toolNames.sort(), ['DeferredToolPlaceholder', 'StructuredOutput']);
    for (const { name } of calls) {
      const match = results.find(row => row.tool_use_id === 'toolu_' + name);
      assert.equal(match?.is_error, true, name);
      assert.match(JSON.stringify(match.content), /disabled for this session|no such tool available/i, name);
    }
    console.log(JSON.stringify({ toolNames, rejectedForcedCalls: calls.map(call => call.name), readCanaryReturned: false, spawnedAgents: 0 }, null, 2));
  } finally {
    await new Promise(resolve => server.close(resolve));
    await rm(scratch, { recursive: true, force: true });
  }
}

run().catch(error => { console.error(error.message); process.exitCode = 1; });
