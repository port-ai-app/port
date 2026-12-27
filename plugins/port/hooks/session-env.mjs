// SessionStart hook: puts port's `gh` and `port-push` first on the Bash PATH. No-ops outside a port-managed repository.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { sessionEnvLines } from './lib/session-env-rules.mjs';

function configRoot(from) {
  let dir = resolve(from);
  for (;;) {
    if (existsSync(join(dir, '.claude', 'port.config.json'))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

const env = process.env;
const root = configRoot(process.cwd());

// The desktop app sets up its own sessions, which the bridge variable marks.
if (root && env.CLAUDE_ENV_FILE && !env.PORT_TOKEN_BRIDGE_URL) {
  let repo;
  let dataDir = env.CLAUDE_PLUGIN_DATA;
  try {
    repo = JSON.parse(readFileSync(join(root, '.claude', 'port.config.json'), 'utf8')).repo;
    if (dataDir) mkdirSync(join(dataDir, 'gh-config'), { recursive: true });
  } catch {
    // An incomplete set still writes the invalid token.
    dataDir = undefined;
  }
  const lines = sessionEnvLines({ repo, dataDir, pluginRoot: env.CLAUDE_PLUGIN_ROOT, platform: process.platform, gitConfigCount: env.GIT_CONFIG_COUNT });
  appendFileSync(env.CLAUDE_ENV_FILE, `${lines.join('\n')}\n`);
}
