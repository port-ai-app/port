#!/usr/bin/env node
// Git credential helper that answers github.com over https with this repository's installation token.
import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const TOKEN_TOOL = join(dirname(fileURLToPath(import.meta.url)), 'github-token.mjs');

/** Whether git is asking for github.com's credential over https. */
export function wantsToken(action, input) {
  if (action !== 'get') return false;
  const fields = Object.fromEntries(input.split(/\r?\n/).filter((line) => line.includes('=')).map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]));
  return fields.protocol === 'https' && fields.host === 'github.com';
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  if (wantsToken(process.argv[2], readFileSync(0, 'utf8'))) {
    try {
      const args = [TOKEN_TOOL, 'token', '--repo', process.env.PORT_GITHUB_REPO ?? '', '--data', process.env.PORT_PLUGIN_DATA ?? ''];
      const token = execFileSync(process.execPath, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
      process.stdout.write(`username=x-access-token\npassword=${token}\n`);
    } catch (e) {
      console.error(`port: no token. ${String(e.stderr ?? '').trim()}`);
      // Stops git from asking anything else, which could answer with the operator's own login.
      process.stdout.write('quit=1\n');
    }
  }
}
