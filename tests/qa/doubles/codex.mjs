// Isolated CLI double for the Codex provider's version, login, and JSON protocol.
import { readFile, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

const args = process.argv.slice(2);
const config = await readFile(new URL('./qa-codex.json', import.meta.url), 'utf8')
  .then(JSON.parse, error => {
    if (error.code !== 'ENOENT') throw error;
    return {};
  });
const mode = config.mode ?? 'supported';
if (args.includes('--version')) {
  console.log('qa-codex-double 1.0');
} else if (args.includes('login') && args.includes('status')) {
  console.log(mode === 'not-logged-in' ? 'Not logged in' : 'Logged in');
} else {
  process.stdin.resume();
  await new Promise((resolve, reject) => {
    process.stdin.once('end', resolve);
    process.stdin.once('error', reject);
  });
  if (mode === 'timeout') await delay(600_000);
  if (Number.isFinite(config.delayMs) && config.delayMs > 0) await delay(config.delayMs);
  const supportedQuote = config.quote ?? '새봄도서관이 주말에 수리 교실을 엽니다.';
  const result = mode === 'unsupported' || mode === 'unclear' ? mode : 'supported';
  const quote = mode === 'bad-quote' ? 'QA fixture intentionally absent' : supportedQuote;
  const outcome = {
    result,
    section: 1,
    source_quote: result === 'supported' ? quote : null,
    reason: '격리된 QA 대역 응답',
  };
  const out = args[args.indexOf('-o') + 1];
  await writeFile(out, JSON.stringify(outcome));
  console.log(JSON.stringify({ type: 'turn.completed', usage: { input_tokens: 20, output_tokens: 10 } }));
}
