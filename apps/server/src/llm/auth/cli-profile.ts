import { randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { projectDirectory } from '../../config';
import { cliEnvironment, type CliName } from '../providers/cli-llm-provider';

export type CliPurpose = 'judge' | 'test' | 'status' | 'login';
export type ProfileMode = 'app' | 'system';
interface PendingProfile { id: string; expires_at: string }
interface ProfileSelection { current?: string; pending?: PendingProfile }
type Selections = Partial<Record<CliName, ProfileSelection>>;
const marker = '.shortus-judge-profile';
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

function metadata(path: string) {
  return lstatSync(path, { throwIfNoEntry: false });
}

function inside(parent: string, dir: string) {
  const difference = relative(parent, dir);
  return difference === '' || (!difference.startsWith('..') && !isAbsolute(difference));
}

function appDirectory() {
  const configured = process.env.SHORTUS_JUDGE_DATA_DIR;
  if (configured) {
    if (!isAbsolute(configured)) throw new Error('SHORTUS_JUDGE_DATA_DIR must be absolute');
    return resolve(configured);
  }
  if (process.platform === 'win32') return join(process.env.LOCALAPPDATA ?? join(homedir(), 'AppData/Local'), 'shortus-judge');
  if (process.platform === 'darwin') return join(homedir(), 'Library/Application Support/shortus-judge');
  return join(process.env.XDG_DATA_HOME ?? join(homedir(), '.local/share'), 'shortus-judge');
}

export class ProfileStore {
  readonly directory: string;

  constructor(directory = appDirectory()) {
    this.directory = resolve(directory);
    const protectedPaths = [projectDirectory, join(homedir(), '.claude'), join(homedir(), '.codex'),
      process.env.CLAUDE_CONFIG_DIR, process.env.CODEX_HOME].filter((path): path is string => Boolean(path));
    if (!isAbsolute(directory) || protectedPaths.some(path => inside(resolve(path), this.directory))) {
      throw new Error('Unsafe application profile directory');
    }
  }

  select(name: CliName): ProfileSelection {
    return this.read()[name] ?? {};
  }

  acquire() {
    this.ensureRoot();
    const filename = join(this.directory, 'server.lock');
    const nonce = randomUUID();
    const readLock = () => {
      const stat = metadata(filename);
      if (!stat) return undefined;
      if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('Unsafe profile lock');
      const lock = JSON.parse(readFileSync(filename, 'utf8')) as { pid: number; nonce: string };
      if (!Number.isSafeInteger(lock?.pid) || lock.pid < 1 || !uuid.test(lock.nonce)) throw new Error('Invalid profile lock');
      return lock;
    };
    const previous = readLock();
    if (previous) {
      try {
        process.kill(previous.pid, 0);
        throw new Error('Application profiles are already in use');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
      }
      if (readLock()?.nonce === previous.nonce) unlinkSync(filename);
    }
    writeFileSync(filename, JSON.stringify({ pid: process.pid, nonce }), { mode: 0o600, flag: 'wx' });
    return () => { if (readLock()?.nonce === nonce) unlinkSync(filename); };
  }

  update(name: CliName, selection: ProfileSelection) {
    this.ensureRoot();
    const state = this.read();
    state[name] = selection;
    const scratch = join(this.directory, `current.${randomUUID()}.tmp`);
    writeFileSync(scratch, JSON.stringify(state), { mode: 0o600, flag: 'wx' });
    renameSync(scratch, join(this.directory, 'current.json'));
  }

  ensureProfile(name: CliName, id?: string) {
    this.ensureRoot();
    const directory = id ? this.profilePath(name, id) : join(this.directory, name + '-apikey');
    if (id) this.ensureDirectory(join(this.directory, name));
    this.ensureDirectory(directory);
    const ownerFile = join(directory, marker);
    if (!metadata(ownerFile)) {
      if (readdirSync(directory).length) throw new Error('Unowned CLI profile directory');
      writeFileSync(ownerFile, 'shortus-judge\n', { flag: 'wx', mode: 0o600 });
    }
    this.assertOwner(directory);
    return directory;
  }

  selectedPath(name: CliName, id: string) {
    this.assertOwner(this.directory);
    this.assertDirectory(join(this.directory, name));
    const path = this.profilePath(name, id);
    this.assertOwner(path);
    return path;
  }

  async remove(name: CliName, id: string) {
    for (let attempt = 0; attempt < 11; attempt++) {
      let path: string;
      try {
        path = this.selectedPath(name, id);
      } catch {
        return false;
      }
      const selection = this.select(name);
      if (selection.current === id || selection.pending?.id === id) return false;
      try {
        await rm(path, { recursive: true, force: true });
        return true;
      } catch (error) {
        if (attempt === 10 || !['EBUSY', 'EPERM', 'ENOTEMPTY', 'EACCES'].includes((error as NodeJS.ErrnoException).code ?? '')) return false;
        await new Promise(resolveDelay => setTimeout(resolveDelay, 1000));
      }
    }
    return false;
  }

  async cleanUnselected() {
    if (!metadata(this.directory)) return;
    if (metadata(this.directory)?.isDirectory() && !metadata(join(this.directory, marker)) && readdirSync(this.directory).length === 0) return;
    this.assertOwner(this.directory);
    for (const name of ['claude', 'codex'] as const) {
      const { current, pending } = this.select(name);
      if (pending) this.update(name, { current });
      const parent = join(this.directory, name);
      if (!metadata(parent)) continue;
      this.assertDirectory(parent);
      const ids = readdirSync(parent).filter(id => uuid.test(id) && id !== current);
      await Promise.all(ids.map(id => this.remove(name, id)));
    }
  }

  private read(): Selections {
    if (!metadata(this.directory)) return {};
    this.assertOwner(this.directory);
    const path = join(this.directory, 'current.json');
    const stat = metadata(path);
    if (!stat) return {};
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('Unsafe profile state file');
    const state = JSON.parse(readFileSync(path, 'utf8')) as Selections;
    if (!state || typeof state !== 'object' || Array.isArray(state)) throw new Error('Invalid profile state');
    for (const name of ['claude', 'codex'] as const) {
      if (!Object.hasOwn(state, name)) continue;
      const value = state[name];
      if (!value || typeof value !== 'object' || Array.isArray(value) ||
        (value.current !== undefined && (typeof value.current !== 'string' || !uuid.test(value.current))) ||
        (value.pending !== undefined && (!value.pending || typeof value.pending.id !== 'string' ||
          !uuid.test(value.pending.id) || !Number.isFinite(Date.parse(value.pending.expires_at))))) {
        throw new Error('Invalid profile selection');
      }
    }
    return state;
  }

  private profilePath(name: CliName, id: string) {
    if (!uuid.test(id)) throw new Error('Invalid profile identifier');
    return join(this.directory, name, id);
  }

  private ensureRoot() {
    if (!metadata(this.directory)) {
      mkdirSync(this.directory, { recursive: true, mode: 0o700 });
    }
    this.assertDirectory(this.directory);
    const ownerFile = join(this.directory, marker);
    if (!metadata(ownerFile) && readdirSync(this.directory).length === 0) {
      writeFileSync(ownerFile, 'shortus-judge\n', { flag: 'wx', mode: 0o600 });
    }
    this.assertOwner(this.directory);
  }

  private ensureDirectory(path: string) {
    if (!metadata(path)) mkdirSync(path, { mode: 0o700 });
    this.assertDirectory(path);
  }

  private assertDirectory(path: string) {
    const stat = metadata(path);
    if (!stat?.isDirectory() || stat.isSymbolicLink() || relative(path, realpathSync(path)) !== '') {
      throw new Error('Unsafe CLI profile path');
    }
  }

  private assertOwner(path: string) {
    this.assertDirectory(path);
    const ownerFile = join(path, marker);
    const stat = metadata(ownerFile);
    if (!stat?.isFile() || stat.isSymbolicLink() || readFileSync(ownerFile, 'utf8') !== 'shortus-judge\n') {
      throw new Error('Unowned CLI profile directory');
    }
  }
}

export class CliProfile {
  private keyOverride: string | null | undefined;

  constructor(
    readonly name: CliName, readonly mode: ProfileMode, readonly store?: ProfileStore,
    readonly supportsApiKey = name === 'claude',
  ) {}

  current() {
    return this.store?.select(this.name).current;
  }

  pending() {
    return this.store?.select(this.name).pending;
  }

  begin(expiresAt: string) {
    const store = this.requireStore();
    const candidate = randomUUID();
    store.update(this.name, { current: this.current(), pending: { id: candidate, expires_at: expiresAt } });
    try {
      store.ensureProfile(this.name, candidate);
    } catch (error) {
      store.update(this.name, { current: this.current() });
      throw error;
    }
    return candidate;
  }

  promote(candidate: string) {
    if (this.pending()?.id !== candidate) throw new Error('Connection was canceled');
    this.requireStore().selectedPath(this.name, candidate);
    this.requireStore().update(this.name, { current: candidate });
  }

  async abandon(candidate: string) {
    if (this.pending()?.id === candidate) this.requireStore().update(this.name, { current: this.current() });
    await this.requireStore().remove(this.name, candidate);
  }

  async unlink() {
    const id = this.current();
    if (!id) return;
    const store = this.requireStore();
    store.update(this.name, { pending: this.pending() });
    await store.remove(this.name, id);
  }

  apiKey() {
    if (this.mode === 'system' || !this.supportsApiKey) return null;
    const fallback = process.env[this.name === 'codex' ? 'OPENAI_API_KEY' : 'ANTHROPIC_API_KEY'];
    return this.keyOverride === undefined ? fallback?.trim() || null : this.keyOverride;
  }

  setKey(key: string | null) {
    this.keyOverride = key;
  }

  environment(purpose: CliPurpose, id?: string) {
    const env = cliEnvironment(this.name, this.mode === 'system');
    if (this.mode === 'system') return env;
    const store = this.requireStore();
    const key = purpose === 'judge' || purpose === 'test' ? this.apiKey() : null;
    const selected = key ? undefined : (id ?? this.current());
    const directory = selected ? store.selectedPath(this.name, selected) : store.ensureProfile(this.name);
    env[this.name === 'claude' ? 'CLAUDE_CONFIG_DIR' : 'CODEX_HOME'] = directory;
    if (key) env[this.name === 'claude' ? 'ANTHROPIC_API_KEY' : 'JUDGE_OPENAI_API_KEY'] = key;
    return env;
  }

  private requireStore() {
    if (!this.store || this.mode !== 'app') throw new Error('Application profile is unavailable');
    return this.store;
  }
}
