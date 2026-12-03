// The `herdr` module as views/files-ops.js uses it, on this machine only: exec runs the program itself (no shell,
// the arguments passed as they are), resolving {code, stdout, stderr} as strings; a timeout, a signal or a program
// that cannot start rejects, as Herdr's exec does. A remote `on` is refused: the tests never leave this machine.
// A test may set globalThis.__lazuliExecEnv ({NAME: value}, undefined unsets NAME) to change the environment of the
// programs it runs (a fake HOME, a PATH with shims first); without it they inherit process.env.
import { spawn } from 'node:child_process';

export function exec(program, args = [], opts = {}) {
  if (opts.on) return Promise.reject(new Error(`stub exec: no remote machine (${opts.on})`));
  const over = globalThis.__lazuliExecEnv;
  let env;
  if (over) {
    env = { ...process.env };
    for (const [k, v] of Object.entries(over)) if (v === undefined) delete env[k]; else env[k] = v;
  }
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, { cwd: opts.cwd, env, timeout: opts.timeout, stdio: ['ignore', 'pipe', 'pipe'] });
    const out = [];
    const err = [];
    child.stdout.on('data', (c) => out.push(c));
    child.stderr.on('data', (c) => err.push(c));
    child.on('error', reject);
    child.on('close', (code, signal) => {
      if (code === null) reject(new Error(`stub exec: ${program} ended by ${signal}`));
      else resolve({ code, stdout: Buffer.concat(out).toString('utf8'), stderr: Buffer.concat(err).toString('utf8') });
    });
  });
}

export const window = () => ({ platform: process.platform === 'darwin' ? 'macos' : 'linux' });
