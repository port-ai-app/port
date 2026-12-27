# Releasing

How this repository writes and publishes a release.

## Notes

- Bullets only, each short and in plain language.
- Only what a user would care about: features and fixes they can see.
- Leave out dependency bumps, CI, docs, refactors and chores.
- No ticket numbers.
- When unsure whether a change matters to a user, leave it out.
- The last bullet is always exactly `- Minor enhancements and bug fixes`.
- No heading; the release title is the version.
- If nothing is user-facing, that single bullet stands alone.

## Repository variables

The `desktop-release` build fails when one of the first three is empty. All are public values, not secrets.

- `POSTHOG_PROJECT_TOKEN`: the telemetry project token.
- `PORT_GITHUB_CLIENT_ID`: the client ID of the port GitHub App, which sign-in needs.
- `PORT_TOKEN_SERVICE_URL`: the address of the token service release builds use. It has no default. Never commit it. Each release also publishes it as `token-service.json`, where `/port:sign-in` reads it, so it must be a plain https address.
- `PORT_TOKEN_SERVICE_URL_DEV` (optional): the same for the release pull request's test installers, which can't sign in without it.

## Before publishing

- Check `NEWEST_MODELS` in `apps/desktop/src/utils/runtime/models.ts` against Anthropic's current models.

## After publishing

- The `desktop-release` workflow runs once the release is published.
- Confirm `token-service.json` is attached to the release. Until it is, `/port:sign-in` asks for the address.

The version files and the marketplace `ref` are checked by port before it publishes. The `portVersion` pins and the leftover `next` migration keys are checked by `scripts/release-check.ts` in CI on the release pull request.

## Changing the token service address

1. Update the `PORT_TOKEN_SERVICE_URL` repository variable.
2. Write `.temp/token-service.json`, holding `{ "url": "<address>" }`.
3. Replace the file on the latest release: `gh release upload <latest tag> .temp/token-service.json --clobber`.

- Don't re-run the workflow for this, because it also rebuilds and replaces the installers.
- Existing plugin sessions and installed desktop apps keep the old address, so keep it running until they have moved.
