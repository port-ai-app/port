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
- `PORT_TOKEN_SERVICE_URL`: the address of the token service release builds use. It has no default. Never commit it.
- `PORT_TOKEN_SERVICE_URL_DEV` (optional): the same for the release pull request's test installers, which can't sign in without it.

## Before publishing

- Check `NEWEST_MODELS` in `apps/desktop/src/utils/runtime/models.ts` against Anthropic's current models.

## After publishing

- The `desktop-release` workflow runs once the release is published.

The version files and the marketplace `ref` are checked by port before it publishes. The `portVersion` pins and the leftover `next` migration keys are checked by `scripts/release-check.ts` in CI on the release pull request.
