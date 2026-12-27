#!/usr/bin/env node
// Pushes local commits by replaying each through the REST git data API, so GitHub signs them as the app, then moves the checkout onto the signed copies.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const TOKEN_TOOL = join(dirname(fileURLToPath(import.meta.url)), 'github-token.mjs');
const REQUEST_TIMEOUT_MS = 60_000;
const EXPIRY_MARGIN_MS = 5 * 60_000;
const MAX_OUTPUT = 512 * 1024 * 1024;

class Stop extends Error {}

const moved = (branch) => new Stop(`\`${branch}\` has commits this worktree never had. Fetch it, rebase onto it, then push again.`);

function git(cwd, args, encoding = 'utf8') {
  try {
    return execFileSync('git', args, { cwd, encoding, maxBuffer: MAX_OUTPUT, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    throw new Stop(String(e.stderr ?? '').trim() || `git ${args[0]} failed.`);
  }
}

const succeeds = (cwd, args) => {
  try {
    git(cwd, args);
    return true;
  } catch {
    return false;
  }
};

const contains = (cwd, commit, ancestor) => succeeds(cwd, ['merge-base', '--is-ancestor', ancestor, commit]);

/** The earlier reset that moved HEAD from `entries[index]`'s sha onto `tip`, which that entry therefore undid, or -1. */
function undoneReset(cwd, entries, index, tip) {
  const returnedTo = entries[index].sha;
  for (let older = index + 1; older < entries.length - 1; older++) {
    if (entries[older].action.startsWith('reset:') && entries[older + 1].sha === returnedTo && contains(cwd, entries[older].sha, tip)) return older;
  }
  return -1;
}

/** Whether HEAD's own history rewrote `tip`; a visit by checkout or an undone reset, or a rebase that was aborted, is not that. */
export function rewrote(cwd, tip) {
  const entries = git(cwd, ['reflog', 'show', '--format=%H%x09%gs', 'HEAD'])
    .split('\n')
    .map((line) => {
      const [sha = '', action = ''] = line.trim().split('\t');
      return { sha, action };
    })
    .filter((entry) => entry.sha !== '');
  // Newest first; each entry moved HEAD from the sha of the one after it.
  let index = 0;
  while (index < entries.length - 1) {
    const { sha, action } = entries[index];
    if (/^checkout:|\(abort\):/.test(action)) {
      // HEAD went back to an older state, so what happened in between is not part of it.
      index = entries.findIndex((entry, older) => older > index && entry.sha === sha);
      if (index === -1) return false;
      continue;
    }
    const undone = action.startsWith('reset:') ? undoneReset(cwd, entries, index, tip) : -1;
    if (undone !== -1) {
      index = undone + 1;
      continue;
    }
    const from = entries[index + 1].sha;
    const rewrites = /\(start\):|^commit \(amend\):/.test(action) || (action.startsWith('reset:') && contains(cwd, tip, sha));
    if (rewrites && contains(cwd, from, tip)) return true;
    index++;
  }
  return false;
}

function client({ repo, apiUrl, fetchToken, now }) {
  let held = null;
  return async (method, endpoint, body) => {
    if (held === null || held.expiresAt - now() <= EXPIRY_MARGIN_MS) held = await fetchToken();
    let response;
    try {
      response = await fetch(`${apiUrl}/repos/${repo}/${endpoint}`, {
        method,
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${held.token}`,
          'User-Agent': 'port-plugin',
          'X-GitHub-Api-Version': '2022-11-28',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (e) {
      throw new Stop(`GitHub didn't answer ${method} ${endpoint} (${e.name}).`);
    }
    const reply = await response.json().catch(() => null);
    return { status: response.status, body: reply };
  };
}

const refPath = (branch) => branch.split('/').map(encodeURIComponent).join('/');

async function send(api, method, endpoint, body) {
  const reply = await api(method, endpoint, body);
  if (reply.status >= 300) throw new Stop(`GitHub refused ${method} ${endpoint}: ${reply.status} ${reply.body?.message ?? ''}`.trim());
  return reply.body;
}

/** The branch's sha on GitHub, or null when GitHub doesn't have it. */
async function branchTip(api, branch) {
  const reply = await api('GET', `git/ref/heads/${refPath(branch)}`);
  if (reply.status === 404) return null;
  if (reply.status >= 300) throw new Stop(`GitHub refused to read \`${branch}\`: ${reply.status} ${reply.body?.message ?? ''}`.trim());
  return reply.body.object.sha;
}

async function treeEntry(cwd, api, uploaded, meta, path) {
  const [oldMode, mode, , sha] = meta.slice(1).split(' ');
  if (mode === '000000') return { path, mode: oldMode, type: oldMode === '160000' ? 'commit' : 'blob', sha: null };
  if (mode === '160000') return { path, mode, type: 'commit', sha };
  if (uploaded.has(sha)) return { path, mode, type: 'blob', sha };
  const bytes = git(cwd, ['cat-file', 'blob', sha], 'buffer');
  const text = bytes.toString('utf8');
  if (Buffer.from(text, 'utf8').equals(bytes)) return { path, mode, type: 'blob', content: text };
  await send(api, 'POST', 'git/blobs', { content: bytes.toString('base64'), encoding: 'base64' });
  uploaded.add(sha);
  return { path, mode, type: 'blob', sha };
}

/** Uploads `commit`'s changes against its first parent; the tree GitHub builds must match the local one. */
async function replayTree(cwd, api, uploaded, commit, tree, parent) {
  const range = parent === undefined ? ['--root', commit] : [parent, commit];
  const fields = git(cwd, ['diff-tree', '-r', '-z', '--raw', '--no-renames', '--no-commit-id', ...range]).split('\0');
  const entries = [];
  for (let index = 0; index + 1 < fields.length; index += 2) entries.push(await treeEntry(cwd, api, uploaded, fields[index], fields[index + 1]));
  // An empty commit changes nothing, so its tree is already on GitHub.
  if (entries.length === 0 && parent !== undefined) return tree;
  const base = parent === undefined ? {} : { base_tree: git(cwd, ['rev-parse', `${parent}^{tree}`]).trim() };
  const created = await send(api, 'POST', 'git/trees', { ...base, tree: entries });
  if (created.sha !== tree) throw new Stop(`GitHub built a different tree for \`${commit}\`. Nothing was pushed.`);
  return tree;
}

/** Recreates every commit origin doesn't have, oldest first, and returns what HEAD became. */
async function replay(cwd, api, head, tip) {
  const known = tip !== null && succeeds(cwd, ['cat-file', '-e', `${tip}^{commit}`]) ? [tip] : [];
  const lines = git(cwd, ['rev-list', '--reverse', '--topo-order', '--parents', head, '--not', '--remotes=origin', ...known])
    .split('\n')
    .filter((line) => line.trim() !== '');
  const replaced = new Map();
  const uploaded = new Set();
  for (const line of lines) {
    const [commit, ...parents] = line.trim().split(' ');
    const raw = git(cwd, ['cat-file', 'commit', commit]);
    const headerEnd = raw.indexOf('\n\n');
    const tree = await replayTree(cwd, api, uploaded, commit, /^tree (\w+)/.exec(raw)[1], parents[0]);
    const message = headerEnd === -1 ? '' : raw.slice(headerEnd + 2);
    // No author or committer, so GitHub signs the commit as the app.
    const created = await send(api, 'POST', 'git/commits', { message, tree, parents: parents.map((parent) => replaced.get(parent) ?? parent) });
    replaced.set(commit, created.sha);
  }
  return { sha: replaced.get(head) ?? head, commits: lines.length };
}

function rebasing(cwd) {
  return ['rebase-merge', 'rebase-apply'].some((name) => existsSync(git(cwd, ['rev-parse', '--path-format=absolute', '--git-path', name]).trim()));
}

async function run({ cwd, branch, protectedBranches, api }) {
  if (!succeeds(cwd, ['check-ref-format', '--branch', branch]) || git(cwd, ['check-ref-format', '--branch', branch]).trim() !== branch) {
    throw new Stop(`\`${branch}\` isn't a plain branch name.`);
  }
  if (protectedBranches.includes(branch)) throw new Stop(`port never pushes to \`${branch}\`. Push to the ticket's branch.`);
  if (!succeeds(cwd, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}'])) throw new Stop('This checkout has no commit to push.');
  if (rebasing(cwd)) throw new Stop('A rebase is in progress. Finish or abort it, then push again.');
  const head = git(cwd, ['rev-parse', 'HEAD']).trim();

  const before = await branchTip(api, branch);
  if (before === head) return { ok: true, message: `\`${branch}\` is already up to date at \`${head}\`.` };
  const forward = before === null || contains(cwd, head, before);
  if (!forward && !rewrote(cwd, before)) throw moved(branch);

  const { sha, commits } = await replay(cwd, api, head, before);
  // GitHub has no lease on a ref update, so the tip is read again right before the move.
  if ((await branchTip(api, branch)) !== before) throw moved(branch);
  try {
    if (before === null) await send(api, 'POST', 'git/refs', { ref: `refs/heads/${branch}`, sha });
    else await send(api, 'PATCH', `git/refs/heads/${refPath(branch)}`, { sha, force: !forward });
  } catch (e) {
    // A dropped response can follow a move GitHub applied, so the branch is read before calling it failed.
    if ((await branchTip(api, branch).catch(() => undefined)) !== sha) throw e;
  }

  const synced =
    succeeds(cwd, ['fetch', '--no-tags', 'origin', `refs/heads/${branch}`]) &&
    git(cwd, ['rev-parse', 'HEAD']).trim() === head &&
    succeeds(cwd, ['reset', '--soft', sha]);
  if (!synced) {
    return { ok: false, message: `Pushed \`${sha}\`, but this checkout couldn't be updated. Run \`git fetch origin ${branch}\`, then \`git reset --soft ${sha}\`.` };
  }
  return { ok: true, message: `Pushed ${commits} ${commits === 1 ? 'commit' : 'commits'} to \`${branch}\`. HEAD is now \`${sha}\`.` };
}

/** `{ ok, message }` for one push; `apiUrl`, `fetchToken` and `now` are parameters for tests only. */
export async function push({ cwd, branch, repo, protectedBranches, fetchToken, apiUrl = 'https://api.github.com', now = Date.now }) {
  try {
    const name = branch.replace(/^refs\/heads\//, '');
    return await run({ cwd, branch: name, protectedBranches, api: client({ repo, apiUrl, fetchToken, now }) });
  } catch (e) {
    if (e instanceof Stop) return { ok: false, message: e.message };
    throw e;
  }
}

/** The integration and production branches of the repository `from` is in, plus any `CLAUDE.md` renames of them. */
export function protectedBranches(from) {
  let dir = resolve(from);
  while (!existsSync(join(dir, '.claude', 'port.config.json'))) {
    if (dirname(dir) === dir) throw new Error('No .claude/port.config.json here or above.');
    dir = dirname(dir);
  }
  const { branches = {} } = JSON.parse(readFileSync(join(dir, '.claude', 'port.config.json'), 'utf8'));
  const names = [branches.integration ?? 'dev', branches.production === undefined ? 'main' : branches.production];
  const claude = join(dir, 'CLAUDE.md');
  if (existsSync(claude)) {
    for (const [, value] of readFileSync(claude, 'utf8').matchAll(/^branches\.(?:integration|production)\s*=\s*([^\s#]+)/gm)) names.push(value);
  }
  return names.filter((name) => typeof name === 'string');
}

async function main(argv, env) {
  if (argv.length !== 1 || argv[0].startsWith('-')) return { ok: false, message: 'Usage: port-push <branch>' };
  const repo = env.PORT_GITHUB_REPO ?? '';
  if (!/^[\w-]+\/[\w.-]+$/.test(repo)) return { ok: false, message: 'port-push: this session has no port repository. Start a new session.' };
  const fetchToken = async () => {
    try {
      const args = [TOKEN_TOOL, 'token', '--json', '--repo', repo, '--data', env.PORT_PLUGIN_DATA ?? ''];
      const reply = JSON.parse(execFileSync(process.execPath, args, { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
      return { token: reply.token, expiresAt: Date.parse(reply.expires_at) };
    } catch (e) {
      throw new Stop(`port-push: no port token. ${String(e.stderr ?? '').trim()}`);
    }
  };
  return push({ cwd: process.cwd(), branch: argv[0], repo, protectedBranches: protectedBranches(process.cwd()), fetchToken });
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  // `exitCode`, not `exit`: exiting with a request's socket open can crash Node on Windows.
  try {
    const result = await main(process.argv.slice(2), process.env);
    (result.ok ? console.log : console.error)(result.message);
    process.exitCode = result.ok ? 0 : 1;
  } catch (e) {
    console.error(`port-push: ${e.message}`);
    process.exitCode = 1;
  }
}
