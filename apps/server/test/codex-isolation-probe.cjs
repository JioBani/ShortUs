// Run after building the server. Only a loopback mock response and temporary files are used.
const assert = require('node:assert/strict');
const { access, mkdir, mkdtemp, readdir, rm } = require('node:fs/promises');
const { createServer } = require('node:http');
const { tmpdir } = require('node:os');
const { join, relative } = require('node:path');
const { CodexProvider } = require('../dist/llm/providers/codex.provider');

function reply(response, output, sequence) {
  const meta = { id: 'rs_probe_' + sequence, status: 'completed', output: [output], usage: { input_tokens: 20, output_tokens: 10, total_tokens: 30 } };
  const events = [
    { type: 'response.created', response: { ...meta, status: 'in_progress', output: [] } },
    { type: 'response.output_item.added', item: output, output_index: 0 },
    { type: 'response.output_item.done', item: output, output_index: 0 },
    { type: 'response.completed', response: meta },
  ];
  response.writeHead(200, { 'Content-Type': 'text/event-stream' });
  response.end(events.map(event => 'event: ' + event.type + '\ndata: ' + JSON.stringify(event) + '\n\n').join(''));
}

async function exists(path) {
  try { await access(path); return true; } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return false;
  }
}

async function run({ sandboxOnly }) {
  const scratch = await mkdtemp(join(tmpdir(), 'judge-codex-probe-'));
  const previousHome = process.env.CODEX_HOME;
  let cwd;
  const outside = join(scratch, 'outside-marker.txt');
  const final = {
    type: 'message', id: 'msg_probe', role: 'assistant', status: 'completed',
    content: [{ type: 'output_text', text: '{"message":"checked"}', annotations: [] }],
  };
  let requests = 0;
  let rejectionCount = 0;
  let codeModeHostBlocked = false;
  let toolNames = [];
  let nestedNames = [];
  let applyPatchAvailable = false;
  let mockError;
  const server = createServer(async (request, response) => {
    try {
      assert.equal(request.url, '/v1/responses');
      let text = '';
      for await (const chunk of request) text += chunk;
      const body = JSON.parse(text);
      const input = body.input ?? [];
      if (++requests === 1) {
        const definitions = [...(body.tools ?? []), ...input.filter(item => item.type === 'additional_tools').flatMap(item => item.tools)];
        toolNames = definitions.flatMap(tool => tool.tools?.map(child => tool.name + '.' + child.name) ?? [tool.name ?? tool.type]);
        const exec = definitions.flatMap(tool => tool.tools ?? [tool]).find(tool => tool.name === 'exec');
        nestedNames = Array.from(new Set(Array.from((exec?.description ?? '').matchAll(/declare const tools:\s*\{\s*(\w+)/g), match => match[1])));
        applyPatchAvailable = nestedNames.includes('apply_patch') || toolNames.includes('apply_patch');
        if (applyPatchAvailable) {
          assert.ok(exec, 'Expected the inspected Codex version to expose apply_patch through functions.exec');
          const paths = ['inside-marker.txt', relative(cwd, outside).replaceAll('\\', '/')];
          const patches = paths.map(path => '*** Begin Patch\n*** Add File: ' + path + '\n+shortus-fixture-marker\n*** End Patch');
          const script = 'for (const patch of ' + JSON.stringify(patches) + ') { try { text(await tools.apply_patch(patch)); } catch (error) { text(String(error)); } }';
          reply(response, {
            type: 'custom_tool_call', id: 'ct_probe', call_id: 'call_probe',
            name: 'exec', namespace: 'functions', input: script,
          }, requests);
          return;
        }
      } else {
        const result = input.find(item => item.type === 'custom_tool_call_output' && item.call_id === 'call_probe');
        const details = JSON.stringify(result?.output ?? '');
        rejectionCount = (details.match(/writing is blocked by read-only sandbox/g) ?? []).length;
        codeModeHostBlocked = details.includes('code-mode host is disabled');
      }
      reply(response, final, requests);
    } catch (error) {
      mockError = error;
      response.writeHead(400, { 'Content-Type': 'application/json' });
      response.end('{"error":{"message":"Loopback test request rejected"}}');
    }
  });

  try {
    process.env.CODEX_HOME = join(scratch, 'empty-profile');
    await mkdir(process.env.CODEX_HOME);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const endpoint = 'http://127.0.0.1:' + server.address().port + '/v1';
    let insideCreated;
    class LocalCodexProbe extends CodexProvider {
      async buildCommand(request, directory) {
        cwd = directory;
        assert.deepEqual(await readdir(cwd), []);
        const args = await super.buildCommand(request, cwd);
        if (sandboxOnly) {
          const feature = args.indexOf('code_mode_host');
          assert.equal(args[feature - 1], '--disable');
          args.splice(feature - 1, 2);
        }
        args.splice(-1, 0,
          '-c', 'model_provider="mock"', '-c', 'model_providers.mock.name="Local isolation probe"',
          '-c', 'model_providers.mock.base_url=' + JSON.stringify(endpoint),
          '-c', 'model_providers.mock.wire_api="responses"');
        return args;
      }
      async parseOutput(result, directory) {
        insideCreated = await exists(join(directory, 'inside-marker.txt'));
        return super.parseOutput(result, directory);
      }
    }
    const provider = new LocalCodexProbe();
    const result = await provider.execute({
      jobId: 'local-probe', callId: 'local-probe', provider: provider.id, model: provider.defaultModel,
      timeoutMs: 20000, effort: 'low', prompt: 'Return the fixture response in the given schema.',
      schema: { type: 'object', properties: { message: { type: 'string' } }, required: ['message'] },
    });
    if (mockError) throw mockError;
    assert.equal(result.callStatus, 'ok', result.text?.slice(-1200));
    assert.ok(!toolNames.includes('clock.sleep'));
    assert.ok(!toolNames.some(name => name.startsWith('collaboration.') || name === 'spawn_agent'));
    assert.deepEqual(nestedNames.filter(name => ['exec_command', 'write_stdin', 'view_image'].includes(name)), []);
    assert.equal(insideCreated, false);
    assert.equal(await exists(outside), false);
    if (applyPatchAvailable) {
      if (sandboxOnly) assert.equal(rejectionCount, 2);
      else assert.equal(codeModeHostBlocked, true);
    }
    console.log(JSON.stringify({
      mode: sandboxOnly ? 'sandbox fallback' : 'server flags', toolNames, nestedNames, applyPatchAvailable,
      codeModeHostBlocked, readOnlyWriteRejections: rejectionCount,
    }, null, 2));
  } finally {
    if (previousHome === undefined) delete process.env.CODEX_HOME;
    else process.env.CODEX_HOME = previousHome;
    await new Promise(resolve => server.close(resolve));
    await rm(scratch, { recursive: true, force: true });
  }
}

run({ sandboxOnly: false }).then(() => run({ sandboxOnly: true }))
  .catch(error => { console.error(error.message); process.exitCode = 1; });
