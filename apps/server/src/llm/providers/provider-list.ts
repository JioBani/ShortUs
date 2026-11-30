import { ClaudeCodeProvider } from './claude-code.provider';
import { CodexProvider } from './codex.provider';
import { CliProfile, type ProfileMode, type ProfileStore } from '../auth/cli-profile';
import { ClaudeCodeAuth, CodexAuth, type CliAuth } from '../auth/provider-auth';
import type { LlmProvider } from './llm-provider';

export function makeProviders(mode: ProfileMode, store?: ProfileStore) {
  const claudeProfile = new CliProfile('claude', mode, store);
  const codexProfile = new CliProfile('codex', mode, store);
  const claude = new ClaudeCodeProvider(claudeProfile);
  const codex = new CodexProvider(codexProfile);
  const providers: LlmProvider[] = [claude, codex];
  const auth = new Map<string, CliAuth>([
    [claude.id, new ClaudeCodeAuth('claude', claudeProfile, claude, 'terminal')],
    [codex.id, new CodexAuth('codex', codexProfile, codex, 'device_code')],
  ]);
  return { providers, auth };
}
