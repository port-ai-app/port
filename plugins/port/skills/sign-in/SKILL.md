---
name: sign-in
description: Sign this machine in to port's GitHub App, check the sign-in, or sign out. The sign-in is what port's tools use to get short-lived, one-repository tokens. Uninstalling the plugin deletes it.
disable-model-invocation: true
allowed-tools: Bash
---

# Sign in to GitHub

The sign-in is per machine, not per repository: it covers every repository on this machine, and this skill reads no repository config. It is stored in the plugin's data folder, so **uninstalling the plugin deletes the sign-in**. The tokens are not encrypted. On macOS and Linux the files are readable by you alone; on Windows they rely on your user profile folder's own permissions.

**Never run the `token` command.** It prints a token, which would put it in the transcript.

Run each command as written, one call each, and show the operator what it prints.

## Signing in

1. Check the current state:

   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/tools/github-token.mjs" status --data "${CLAUDE_PLUGIN_DATA}"
   ```

   Exit 0 means already signed in: say so and stop. Exit 4 means signed out: carry on.

2. Start the sign-in. The tool looks up the address of port's token service itself, so don't ask for it. Only if the operator gave an address with this command, add `--service "<address>"`.

   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/tools/github-token.mjs" sign-in --data "${CLAUDE_PLUGIN_DATA}"
   ```

   - Exit 0: show the operator the link and the code **in your reply**, before running anything else.
   - Exit 8: the lookup failed. Show the message and ask whether to retry or give an address, then run the command again accordingly. Never guess it or take it from a repository's files.
   - Any other exit: show the message and stop.

3. Wait for the approval. Run this with a Bash timeout of 240000 ms, because it can outlast the default and a killed call loses the approved sign-in:

   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/tools/github-token.mjs" sign-in --wait --data "${CLAUDE_PLUGIN_DATA}"
   ```

   Exit 3 means still pending: run the same command again. Any other exit is final: exit 0 is signed in, and anything else explains what to do next.

## Signing out

Only when the operator asks:

```bash
node "${CLAUDE_PLUGIN_ROOT}/tools/github-token.mjs" sign-out --data "${CLAUDE_PLUGIN_DATA}"
```
