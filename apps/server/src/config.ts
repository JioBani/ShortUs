import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

export const serverDirectory = resolve(__dirname, '..');
export const projectDirectory = resolve(serverDirectory, '../..');

export function loadEnvironment() {
  const envPath = resolve(projectDirectory, '.env');
  if (existsSync(envPath)) process.loadEnvFile(envPath);
}

export function readPort(name: string, fallback: number) {
  const port = Number(process.env[name] || fallback);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`${name} must be a port from 1 through 65535`);
  }
  return port;
}
