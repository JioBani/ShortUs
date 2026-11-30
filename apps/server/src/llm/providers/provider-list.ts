import { ClaudeCodeProvider } from './claude-code.provider';
import { CodexProvider } from './codex.provider';
import type { LlmProvider } from './llm-provider';

export const providers: LlmProvider[] = [new ClaudeCodeProvider(), new CodexProvider()];
