import { setTimeout as delay } from 'node:timers/promises';
import { projectDirectory } from '../../config';
import type { CliLlmProvider, CliName } from '../providers/cli-llm-provider';
import type { CliProfile } from './cli-profile';
import { codexDeviceLogin, ConnectFailure } from './codex-device';

export type AuthMethod = 'terminal' | 'device_code' | 'api_key';
export type ConnectMethod = Exclude<AuthMethod, 'api_key'>;
export interface WaitingFields { verification_url?: string; user_code?: string; command?: string }

export function npmCommand(script: string) {
  const safe = process.platform === 'win32'
    ? projectDirectory.replace(/[`$"]/g, character => '`' + character)
    : projectDirectory.replace(/["\\$`]/g, character => '\\' + character);
  return `npm --prefix "${safe}" run ${script}`;
}

export abstract class CliAuth {
  abstract readonly method: ConnectMethod;
  abstract readonly limitMs: number;
  readonly methods: AuthMethod[];

  constructor(readonly name: CliName, readonly profile: CliProfile, protected readonly provider: CliLlmProvider, method: ConnectMethod) {
    this.methods = profile.supportsApiKey ? [method, 'api_key'] : [method];
  }

  status(signal?: AbortSignal) {
    return this.provider.status(signal);
  }

  setupCommand() {
    return npmCommand('setup:' + this.name);
  }

  abstract login(candidate: string, signal: AbortSignal, waiting: (fields: WaitingFields) => void): Promise<boolean>;

  async verify(candidate: string, signal: AbortSignal) {
    const status = await this.provider.status(signal, candidate);
    if (!status.logged_in) throw new ConnectFailure('login_not_saved');
  }
}

export class CodexAuth extends CliAuth {
  readonly method = 'device_code';
  readonly limitMs = 15 * 60_000;

  async login(candidate: string, signal: AbortSignal, waiting: (fields: WaitingFields) => void) {
    await codexDeviceLogin(this.profile, candidate, signal, waiting);
    return false;
  }
}

export class ClaudeCodeAuth extends CliAuth {
  readonly method = 'terminal';
  readonly limitMs = 10 * 60_000;

  async login(candidate: string, signal: AbortSignal, waiting: (fields: WaitingFields) => void) {
    waiting({ command: npmCommand('login:claude') });
    while (!signal.aborted) {
      await delay(3000, undefined, { signal });
      if ((await this.provider.status(signal, candidate)).logged_in) return true;
    }
    throw signal.reason;
  }
}
