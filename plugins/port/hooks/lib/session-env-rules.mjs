// Pure: the shell lines that make a session act as port-agent[bot].

// Deliberately invalid: a `gh` call that skips the wrapper fails instead of reading the operator's keyring.
export const PLACEHOLDER_TOKEN = 'port-wrapper-required';

const quoted = (value) => `'${String(value).replaceAll("'", "'\\''")}'`;
const assign = (name, value) => `export ${name}=${quoted(value)}`;
const forward = (path) => path.replaceAll('\\', '/');

/** A folder as Git Bash's PATH wants it: `C:\x` becomes `/c/x`. */
const pathEntry = (path, platform) =>
  platform === 'win32' ? forward(path).replace(/^([A-Za-z]):/, (_, drive) => `/${drive.toLowerCase()}`) : path;

/** All the lines, or only the invalid token when an input is missing, so `gh` fails rather than running as the operator. */
export function sessionEnvLines({ repo, pluginRoot, dataDir, platform, gitConfigCount }) {
  const token = assign('GH_TOKEN', PLACEHOLDER_TOKEN);
  if (!repo || !pluginRoot || !dataDir) return [token];
  const root = forward(pluginRoot);
  const data = forward(dataDir);
  const inherited = Number.parseInt(gitConfigCount ?? '0', 10);
  const base = Number.isNaN(inherited) ? 0 : inherited;
  // The empty entry clears the operator's own helpers for github.com before ours is added.
  const helpers = ['', `!node "${root}/tools/git-credential.mjs"`];
  return [
    `export PATH=${quoted(pathEntry(`${root}/shims`, platform))}:"$PATH"`,
    assign('PORT_GITHUB_REPO', repo),
    assign('PORT_PLUGIN_DATA', data),
    assign('PORT_GH_WRAPPER', `${root}/tools/gh.mjs`),
    assign('GH_CONFIG_DIR', `${data}/gh-config`),
    token,
    assign('GIT_CONFIG_COUNT', base + helpers.length),
    ...helpers.flatMap((helper, index) => [
      assign(`GIT_CONFIG_KEY_${base + index}`, 'credential.https://github.com.helper'),
      assign(`GIT_CONFIG_VALUE_${base + index}`, helper),
    ]),
  ];
}
