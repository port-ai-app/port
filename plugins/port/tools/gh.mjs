#!/usr/bin/env node
// Runs the real `gh` as port-agent[bot], with a token for this repository fetched for each call.
import { execFileSync, spawnSync } from 'node:child_process';
import { realpathSync, statSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const TOKEN_TOOL = join(HERE, 'github-token.mjs');
const SHIMS = join(HERE, '..', 'shims');

const canonical = (path) => {
  try {
    const real = realpathSync(path);
    return process.platform === 'win32' ? real.toLowerCase() : real;
  } catch {
    return null;
  }
};

/** The first `gh` on PATH outside the shims folder, or null. Windows takes only an `.exe`, which needs no shell. */
export function findRealGh(path, { platform = process.platform, shims = SHIMS } = {}) {
  const name = platform === 'win32' ? 'gh.exe' : 'gh';
  const skipped = canonical(shims);
  for (const dir of (path ?? '').split(delimiter)) {
    if (dir === '' || canonical(dir) === skipped) continue;
    const candidate = join(dir, name);
    try {
      if (statSync(candidate).isFile()) return candidate;
    } catch {
      // Not in this folder.
    }
  }
  return null;
}

function tokenTool(env, args) {
  try {
    return execFileSync(process.execPath, [TOKEN_TOOL, ...args, '--data', env.PORT_PLUGIN_DATA ?? ''], {
      env,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch (e) {
    throw new Error(String(e.stderr ?? '').trim() || "The token fetch didn't run.");
  }
}

function main(argv, env) {
  const repo = env.PORT_GITHUB_REPO ?? '';
  let token;
  try {
    if (repo === '') throw new Error('This session has no port repository. Start a new session.');
    token = tokenTool(env, ['token', '--repo', repo]);
    if (argv[0] === 'port-identity') {
      const { login } = JSON.parse(tokenTool(env, ['status', '--json']));
      console.log(`port-agent[bot] on ${repo}, operator @${login}`);
      return 0;
    }
  } catch (e) {
    console.error(`gh: no port token. ${e.message}`);
    return 1;
  }
  const gh = findRealGh(env.PATH ?? env.Path);
  if (gh === null) {
    console.error('gh: the GitHub CLI is not on PATH.');
    return 1;
  }
  const childEnv = { ...env };
  delete childEnv.GITHUB_TOKEN;
  childEnv.GH_TOKEN = token;
  const result = spawnSync(gh, argv, { env: childEnv, stdio: 'inherit' });
  if (result.error) console.error(`gh: ${result.error.message}`);
  return result.status ?? 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2), process.env);
}
