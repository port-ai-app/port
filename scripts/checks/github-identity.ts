// A plugin session acts as port-agent[bot] or fails: the `gh` wrapper, the credential helper, the session env and the prompts.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { root, walk, relOf } from '#lib/files.ts';
import { message } from '#lib/errors.ts';
import type { Reporter } from '#lib/report.ts';

const CHECK = 'github-identity';
const plugin = join(root, 'plugins/port');

export default async function ({ expect, fail, ok }: Reporter) {
  const load = (rel: string) => import(pathToFileURL(join(plugin, rel)).href);
  const { findRealGh } = await load('tools/gh.mjs');
  const { wantsToken } = await load('tools/git-credential.mjs');
  const { sessionEnvLines, PLACEHOLDER_TOKEN } = await load('hooks/lib/session-env-rules.mjs');
  const base = mkdtempSync(join(tmpdir(), 'port-identity-'));

  try {
    // --- A failed token fetch never reaches the real gh -----------------------
    const bin = join(base, 'bin');
    mkdirSync(bin);
    const fake = join(bin, process.platform === 'win32' ? 'gh.exe' : 'gh');
    if (process.platform === 'win32') copyFileSync(process.execPath, fake);
    else symlinkSync(process.execPath, fake);
    const path = `${bin}${delimiter}${process.env.PATH ?? ''}`;
    expect(findRealGh(path) === fake, CHECK, 'findRealGh must take the first gh on PATH');
    expect(findRealGh(bin, { shims: bin }) === null, CHECK, 'findRealGh must skip the shims folder');

    const env: NodeJS.ProcessEnv = { ...process.env, PATH: path, PORT_GITHUB_REPO: 'acme/widgets', PORT_PLUGIN_DATA: join(base, 'signed-out') };
    const run = (args: string[], input?: string) => {
      try {
        return { status: 0, out: execFileSync(process.execPath, args, { env, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }), err: '' };
      } catch (e: any) {
        return { status: e.status as number, out: String(e.stdout), err: String(e.stderr) };
      }
    };
    const marker = join(base, 'ran');
    const wrapped = run([join(plugin, 'tools/gh.mjs'), '-e', `require('fs').writeFileSync(${JSON.stringify(marker)}, '')`]);
    expect(wrapped.status === 1 && wrapped.err.startsWith('gh: no port token.'), CHECK, `a signed-out gh call must fail: ${JSON.stringify(wrapped)}`);
    expect(!existsSync(marker), CHECK, 'a failed token fetch must never run the real gh');

    // --- The credential helper answers github.com over https only -------------
    const request = (protocol: string, host: string) => `protocol=${protocol}\nhost=${host}\n\n`;
    expect(wantsToken('get', request('https', 'github.com')), CHECK, 'the helper must answer github.com');
    for (const [action, input] of [['get', request('https', 'example.com')], ['get', request('https', 'github.com.evil.test')], ['get', request('http', 'github.com')], ['store', request('https', 'github.com')]]) {
      expect(!wantsToken(action, input), CHECK, `the helper must stay silent for ${action} ${JSON.stringify(input)}`);
    }
    const helper = join(plugin, 'tools/git-credential.mjs');
    expect(run([helper, 'get'], request('https', 'example.com')).out === '', CHECK, 'another host must get no output');
    expect(run([helper, 'get'], request('https', 'github.com')).out === 'quit=1\n', CHECK, 'a failed token must stop git from asking anyone else');

    // --- The session's env lines ------------------------------------------------
    const windows = sessionEnvLines({ repo: 'acme/widgets', pluginRoot: "C:\\Users\\O'Neil\\my plugins\\port", dataDir: 'C:\\data', platform: 'win32', gitConfigCount: '1' });
    for (const line of [
      `export PATH='/c/Users/O'\\''Neil/my plugins/port/shims':"$PATH"`,
      `export PORT_GH_WRAPPER='C:/Users/O'\\''Neil/my plugins/port/tools/gh.mjs'`,
      `export GH_CONFIG_DIR='C:/data/gh-config'`,
      `export GH_TOKEN='${PLACEHOLDER_TOKEN}'`,
      `export GIT_CONFIG_COUNT='3'`,
      `export GIT_CONFIG_VALUE_1=''`,
    ]) {
      expect(windows.includes(line), CHECK, `Windows session env is missing ${line}: ${windows.join(' | ')}`);
    }
    const posix = sessionEnvLines({ repo: 'acme/widgets', pluginRoot: '/opt/my plugins/port', dataDir: '/data', platform: 'linux' });
    expect(posix.includes(`export PATH='/opt/my plugins/port/shims':"$PATH"`), CHECK, `POSIX PATH line: ${posix[0]}`);
    const incomplete = sessionEnvLines({ repo: 'acme/widgets', pluginRoot: '/opt/port', platform: 'linux' });
    expect(incomplete.join() === `export GH_TOKEN='${PLACEHOLDER_TOKEN}'`, CHECK, `a missing input must leave only the invalid token: ${incomplete.join()}`);

    // --- The hook no-ops where it has nothing to do ------------------------------
    const managed = join(base, 'managed');
    const unmanaged = join(base, 'unmanaged');
    mkdirSync(join(managed, '.claude'), { recursive: true });
    mkdirSync(unmanaged);
    writeFileSync(join(managed, '.claude', 'port.config.json'), JSON.stringify({ repo: 'acme/widgets' }));
    const hook = (cwd: string, extra: object, envFile: string | undefined) => {
      const hookEnv: NodeJS.ProcessEnv = { ...process.env, CLAUDE_PLUGIN_ROOT: plugin, CLAUDE_PLUGIN_DATA: join(base, 'data'), CLAUDE_ENV_FILE: envFile, ...extra };
      if (!('PORT_TOKEN_BRIDGE_URL' in extra)) delete hookEnv.PORT_TOKEN_BRIDGE_URL;
      if (envFile === undefined) delete hookEnv.CLAUDE_ENV_FILE;
      execFileSync(process.execPath, [join(plugin, 'hooks/session-env.mjs')], { cwd, env: hookEnv, stdio: 'pipe' });
    };
    const file = join(base, 'env-file');
    hook(unmanaged, {}, file);
    hook(managed, { PORT_TOKEN_BRIDGE_URL: 'http://127.0.0.1:1' }, file);
    hook(managed, {}, undefined);
    expect(!existsSync(file), CHECK, 'the hook must write nothing outside a managed repository or in a desktop session');
    hook(managed, {}, file);
    expect(existsSync(file) && readFileSync(file, 'utf8').includes("PORT_GITHUB_REPO='acme/widgets'"), CHECK, 'the hook must write the session env in a managed repository');

    // --- Tools that spawn gh run the wrapper -------------------------------------
    const helpers = ['artifacts', 'budget', 'tracker', 'worktrees'].map((name) => /^const ghCommand = .*$/m.exec(readFileSync(join(plugin, `tools/${name}.mjs`), 'utf8'))?.[0]);
    expect(helpers[0] !== undefined && helpers.every((line) => line === helpers[0]), CHECK, 'the ghCommand helper must be identical in artifacts, budget, tracker and worktrees');

    // --- No prompt pushes with git or names the operator `@me` -------------------
    for (const file of ['agents', 'skills', 'docs'].flatMap((dir) => walk(join(plugin, dir))).filter((path) => path.endsWith('.md'))) {
      const text = readFileSync(file, 'utf8').replaceAll('`@me` would', '');
      expect(!/git (-C \S+ )?push +(origin|--|-u|HEAD|<)/.test(text), CHECK, `${relOf(file)} still tells an agent to \`git push\``);
      expect(!/@me\b/.test(text), CHECK, `${relOf(file)} still names the operator \`@me\`, which is the app`);
      expect(!/gh api \/?user\b/.test(text), CHECK, `${relOf(file)} still runs \`gh api user\`, which GitHub refuses an app token`);
    }

    // --- The App install link and the sign-in reason match everywhere -----------
    const link = 'https://github.com/apps/port-agent/installations/new';
    const reason = 'Port works on GitHub as `port-agent[bot]`. Sign in so it can check which repositories you can write to.';
    const signInDocs = ['README.md', 'docs/USAGE.md', 'plugins/port/skills/sign-in/SKILL.md'];
    for (const rel of [...signInDocs, 'plugins/port/skills/init/SKILL.md']) {
      const text = readFileSync(join(root, rel), 'utf8');
      const links = text.match(/https:\/\/github\.com\/apps\/[\w/-]*/g) ?? [];
      expect(links.length > 0 && links.every((found) => found === link), CHECK, `${rel} must link the App install as ${link}, got ${JSON.stringify(links)}`);
      if (signInDocs.includes(rel)) expect(text.includes(reason), CHECK, `${rel} is missing the sign-in reason: ${reason}`);
    }
    ok();
  } catch (e) {
    fail(CHECK, `threw: ${message(e)}`);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}
