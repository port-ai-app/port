// `port-push` against a temporary checkout, a bare origin and a fake git data API built on that origin.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { root } from '#lib/files.ts';
import { message } from '#lib/errors.ts';
import type { Reporter } from '#lib/report.ts';

const CHECK = 'port-push';
const HOUR = 3_600_000;
const ZERO = '0'.repeat(40);

const git = (cwd: string, args: string[], input?: string | Buffer, env: object = {}) =>
  execFileSync('git', args, { cwd, input, encoding: 'utf8', env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'] }).trim();

/** The git data API's endpoints, backed by the bare repository `origin`. */
async function fakeApi(origin: string) {
  const state = { commits: [] as Record<string, unknown>[], forced: [] as boolean[], blobs: 0, wrongTree: false };
  const bot = { GIT_AUTHOR_NAME: 'bot', GIT_AUTHOR_EMAIL: 'bot@example.com', GIT_COMMITTER_NAME: 'bot', GIT_COMMITTER_EMAIL: 'bot@example.com' };
  const blob = (bytes: string | Buffer) => git(origin, ['hash-object', '-w', '--stdin'], bytes);

  const buildTree = (body: any) => {
    const env = { GIT_INDEX_FILE: join(origin, 'api-index') };
    rmSync(env.GIT_INDEX_FILE, { force: true });
    if (body.base_tree) git(origin, ['read-tree', body.base_tree], undefined, env);
    const lines = body.tree.map((entry: any) =>
      entry.sha === null ? `0 ${ZERO}\t${entry.path}` : `${entry.mode} ${entry.content === undefined ? entry.sha : blob(entry.content)}\t${entry.path}`,
    );
    git(origin, ['update-index', '--index-info'], `${lines.join('\n')}\n`, env);
    return git(origin, ['write-tree'], undefined, env);
  };

  const server = createServer(async (req, res) => {
    let raw = '';
    req.setEncoding('utf8');
    for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : {};
    const reply = (status: number, value: object) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(value));
    };
    try {
      const endpoint = (req.url ?? '').replace('/repos/acme/widgets/', '');
      if (req.method === 'GET' && endpoint.startsWith('git/ref/')) {
        const sha = git(origin, ['for-each-ref', '--format=%(objectname)', `refs/${decodeURIComponent(endpoint.slice(8))}`]);
        return sha ? reply(200, { object: { sha } }) : reply(404, {});
      }
      if (endpoint === 'git/blobs') {
        state.blobs++;
        return reply(201, { sha: blob(Buffer.from(body.content, 'base64')) });
      }
      if (endpoint === 'git/trees') return reply(201, { sha: state.wrongTree ? ZERO : buildTree(body) });
      if (endpoint === 'git/commits') {
        state.commits.push(body);
        const parents = body.parents.flatMap((parent: string) => ['-p', parent]);
        return reply(201, { sha: git(origin, ['commit-tree', body.tree, ...parents, '-F', '-'], body.message, bot) });
      }
      if (req.method === 'POST' && endpoint === 'git/refs') {
        git(origin, ['update-ref', body.ref, body.sha]);
        return reply(201, {});
      }
      if (req.method === 'PATCH') {
        state.forced.push(body.force);
        git(origin, ['update-ref', `refs/${endpoint.slice('git/refs/'.length)}`, body.sha]);
        return reply(200, {});
      }
      return reply(404, {});
    } catch (e) {
      return reply(500, { message: message(e) });
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const url = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
  return { state, url, close: () => server.close() };
}

export default async function ({ expect, fail, ok }: Reporter) {
  const tool = await import(pathToFileURL(join(root, 'plugins/port/tools/push.mjs')).href);
  const base = mkdtempSync(join(tmpdir(), 'port-push-'));
  const origin = join(base, 'origin.git');
  const work = join(base, 'work');
  mkdirSync(origin);
  mkdirSync(work);
  let server: Awaited<ReturnType<typeof fakeApi>> | undefined;

  try {
    git(origin, ['init', '-q', '--bare', '-b', 'main']);
    git(work, ['init', '-q', '-b', 'main']);
    for (const [key, value] of [['user.name', 'op'], ['user.email', 'op@example.com'], ['core.autocrlf', 'false'], ['commit.gpgsign', 'false']]) {
      git(work, ['config', key, value]);
    }
    git(work, ['remote', 'add', 'origin', origin]);

    const commit = (file: string, content: string | Buffer, subject: string) => {
      writeFileSync(join(work, file), content);
      git(work, ['add', '-A']);
      git(work, ['commit', '-q', '-m', subject]);
    };
    const head = () => git(work, ['rev-parse', 'HEAD']);
    const remote = (branch: string) => git(origin, ['for-each-ref', '--format=%(objectname)', `refs/heads/${branch}`]);

    commit('shared.txt', 'one\n', 'base');
    commit('gone.txt', 'bye\n', 'a file to delete');
    git(work, ['push', '-q', 'origin', 'main']);
    git(work, ['checkout', '-q', '--detach']);

    server = await fakeApi(origin);
    const api = server;
    let fetches = 0;
    const push = (branch: string, extra: object = {}) =>
      tool.push({
        cwd: work,
        branch,
        repo: 'acme/widgets',
        protectedBranches: ['main'],
        apiUrl: api.url,
        fetchToken: async () => ({ token: `token-${++fetches}`, expiresAt: Date.now() + HOUR }),
        ...extra,
      });
    const says = (name: string, result: { ok: boolean; message: string }, wantOk: boolean, part: string) =>
      expect(result.ok === wantOk && result.message.includes(part), CHECK, `${name}: got ${JSON.stringify(result)}, want ok=${wantOk} containing "${part}"`);

    // --- A new branch, with binary, deleted and executable files ---------------
    git(work, ['rm', '-q', 'gone.txt']);
    commit('binary.bin', Buffer.from([0, 255, 254, 1]), 'binary and deletion');
    writeFileSync(join(work, 'run.sh'), '#!/bin/sh\n');
    git(work, ['add', 'run.sh']);
    git(work, ['update-index', '--chmod=+x', 'run.sh']);
    git(work, ['commit', '-q', '-m', 'executable\n\nWith a body.']);
    const tree = git(work, ['rev-parse', 'HEAD^{tree}']);

    says('new branch', await push('1-x', { fetchToken: async () => ({ token: `token-${++fetches}`, expiresAt: Date.now() + 60_000 }) }), true, 'Pushed 2 commits to `1-x`. HEAD is now');
    expect(fetches > 1, CHECK, 'a token about to expire must be fetched again during a push');
    expect(head() === remote('1-x'), CHECK, 'HEAD must move onto the commit GitHub created');
    expect(git(work, ['rev-parse', 'HEAD^{tree}']) === tree, CHECK, 'the pushed tree must equal the local one');
    expect(git(work, ['log', '-1', '--format=%an %B']).startsWith('bot executable\n\nWith a body.'), CHECK, 'the message must survive and the author be GitHub’s');
    expect(api.state.blobs === 1, CHECK, `only the binary file needs a blob upload, got ${api.state.blobs}`);
    for (const payload of api.state.commits) {
      expect(Object.keys(payload).sort().join() === 'message,parents,tree', CHECK, `a commit payload must name no author or committer: ${Object.keys(payload).join()}`);
    }

    says('up to date', await push('1-x'), true, 'is already up to date');
    commit('two.txt', 'two\n', 'forward');
    says('fast-forward', await push('refs/heads/1-x'), true, 'Pushed 1 commit to `1-x`');
    expect(api.state.forced.at(-1) === false, CHECK, 'a fast-forward must not force');

    git(work, ['commit', '-q', '--amend', '-m', 'forward, amended']);
    says('after an amend', await push('1-x'), true, 'Pushed 1 commit');
    expect(api.state.forced.at(-1) === true, CHECK, 'rewritten history must force');

    // --- Remote commits this checkout never had --------------------------------
    const foreign = git(origin, ['commit-tree', `${remote('main')}^{tree}`, '-p', remote('1-x'), '-m', 'someone else'], undefined, {
      GIT_AUTHOR_NAME: 'x', GIT_AUTHOR_EMAIL: 'x@example.com', GIT_COMMITTER_NAME: 'x', GIT_COMMITTER_EMAIL: 'x@example.com',
    });
    git(origin, ['update-ref', 'refs/heads/1-x', foreign]);
    commit('shared.txt', 'mine\n', 'local work');
    const mine = head();
    const refused = async (name: string) => {
      says(name, await push('1-x'), false, 'has commits this worktree never had');
      expect(remote('1-x') === foreign, CHECK, `${name}: the remote branch must not move`);
    };
    await refused('unknown remote commits');

    git(work, ['fetch', '-q', 'origin']);
    git(work, ['checkout', '-q', '--detach', foreign]);
    git(work, ['checkout', '-q', '--detach', mine]);
    await refused('after a checkout visit');

    git(work, ['reset', '-q', '--hard', foreign]);
    git(work, ['reset', '-q', '--hard', mine]);
    await refused('after an undone reset');

    const conflicting = git(work, ['commit-tree', `${mine}^^{tree}`, '-p', `${mine}^`, '-m', 'unused']);
    git(work, ['checkout', '-q', '--detach', conflicting]);
    commit('shared.txt', 'theirs\n', 'a conflicting change');
    const onto = head();
    git(work, ['checkout', '-q', '--detach', mine]);
    const stops = () => {
      try {
        git(work, ['rebase', onto]);
        return false;
      } catch {
        return true;
      }
    };
    expect(stops(), CHECK, 'the fixture rebase must stop on a conflict');
    says('rebase in progress', await push('1-x'), false, 'A rebase is in progress');
    git(work, ['rebase', '--abort']);
    await refused('after an aborted rebase');

    // --- A real rebase may force -------------------------------------------------
    git(work, ['push', '-q', 'origin', `${mine}:refs/heads/2-y`]);
    git(work, ['checkout', '-q', '--detach', 'origin/main']);
    commit('main.txt', 'main moved\n', 'main moves');
    git(work, ['push', '-q', 'origin', 'HEAD:refs/heads/main']);
    git(work, ['checkout', '-q', '--detach', mine]);
    git(work, ['rebase', '-q', 'origin/main']);
    says('after a rebase', await push('2-y'), true, 'to `2-y`');
    expect(head() === remote('2-y') && api.state.forced.at(-1) === true, CHECK, 'a rebased branch must be forced and checked out');

    // --- Refusals and failures ---------------------------------------------------
    says('protected branch', await push('main'), false, 'port never pushes to `main`');
    says('bad name', await push('a..b'), false, 'isn’t a plain branch name'.replace('’', "'"));
    commit('three.txt', 'three\n', 'tree mismatch');
    api.state.wrongTree = true;
    const before = remote('2-y');
    says('tree mismatch', await push('2-y'), false, 'GitHub built a different tree');
    expect(remote('2-y') === before, CHECK, 'a tree mismatch must move no ref');

    // --- Which branches are protected --------------------------------------------
    mkdirSync(join(work, '.claude'));
    const config = (branches: object) => writeFileSync(join(work, '.claude', 'port.config.json'), JSON.stringify({ branches }));
    const protectedNames = () => JSON.stringify(tool.protectedBranches(work));
    config({});
    expect(protectedNames() === '["dev","main"]', CHECK, `default protected branches: got ${protectedNames()}`);
    config({ integration: 'trunk', production: null });
    expect(protectedNames() === '["trunk"]', CHECK, `no production branch: got ${protectedNames()}`);
    writeFileSync(join(work, 'CLAUDE.md'), 'branches.production = release  # renamed\n');
    expect(protectedNames() === '["trunk","release"]', CHECK, `a CLAUDE.md override must add its branch: got ${protectedNames()}`);
    ok();
  } catch (e) {
    fail(CHECK, `threw: ${message(e)}`);
  } finally {
    server?.close();
    rmSync(base, { recursive: true, force: true });
  }
}
