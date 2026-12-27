import { fileURLToPath, URL } from 'node:url'
import { readFileSync } from 'node:fs'
import { defineConfig, externalizeDepsPlugin, loadEnv } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { buildCommit, releaseBuild } from './scripts/build-info.mjs'
import { fixtureBuild } from './scripts/fixture-modes.mjs'

const alias = { '@': fileURLToPath(new URL('./src', import.meta.url)) }

/** The PostHog key, compiled in only for a `production` build that has one; every other mode is a no-op build. */
function telemetryKey(mode: string): string | null {
  const key = process.env['PORT_POSTHOG_KEY']
  return mode === 'production' && typeof key === 'string' && key.length > 0 ? key : null
}

/** The `owner/name` slug from the root `.claude/port.config.json`; throws a named error rather than guess. */
function releaseRepo(): string {
  const configPath = fileURLToPath(new URL('../../.claude/port.config.json', import.meta.url))
  let repo: unknown
  try {
    repo = (JSON.parse(readFileSync(configPath, 'utf8')) as { repo?: unknown }).repo
  } catch (error) {
    throw new Error(`electron.vite.config.mts: could not read ${configPath}: ${error instanceof Error ? error.message : String(error)}`, { cause: error })
  }
  if (typeof repo !== 'string' || !/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    throw new Error(`electron.vite.config.mts: ${configPath} has no valid 'repo' (expected owner/name)`)
  }
  return repo
}

// Only `development`, `--mode fixtures` and `--mode smoke` bundle fixture data; `smoke` alone also honours `PORT_FIXTURES` when packaged. Every other mode, `production` included, resolves `#app-fixtures` to the stub.
export default defineConfig(({ mode }) => {
  const fixtures = fixtureBuild(mode)
  const e2e = mode === 'e2e'
  // The repository root's `.env`; a variable already in the environment wins.
  const env = loadEnv(mode, fileURLToPath(new URL('../..', import.meta.url)), ['PORT_GITHUB_CLIENT_ID', 'PORT_TOKEN_SERVICE_URL'])
  return {
    main: {
      resolve: {
        alias: {
          ...alias,
          '#app-fixtures': fileURLToPath(new URL(fixtures.compiled ? './tests/fixtures/app/index.ts' : './src/main/app/modes/absent.ts', import.meta.url)),
          '#app-route': fileURLToPath(new URL(e2e ? './tests/e2e/route.ts' : './src/main/platform/route.ts', import.meta.url))
        }
      },
      define: {
        __PORT_E2E__: JSON.stringify(e2e),
        __PORT_FIXTURES__: JSON.stringify(fixtures.compiled),
        __PORT_PACKAGED_FIXTURES__: JSON.stringify(fixtures.packaged),
        __PORT_BUILD_COMMIT__: JSON.stringify(buildCommit()),
        __PORT_RELEASE_BUILD__: JSON.stringify(releaseBuild()),
        __PORT_RELEASE_REPO__: JSON.stringify(releaseRepo()),
        __PORT_TELEMETRY_KEY__: JSON.stringify(telemetryKey(mode)),
        __PORT_GITHUB_CLIENT_ID__: JSON.stringify(env['PORT_GITHUB_CLIENT_ID'] ?? null),
        __PORT_TOKEN_SERVICE_URL__: JSON.stringify(env['PORT_TOKEN_SERVICE_URL'] ?? null)
      },
      plugins: [externalizeDepsPlugin()],
      build: {
        rollupOptions: {
          input: {
            index: fileURLToPath(new URL('./src/main/index.ts', import.meta.url)),
            'state-worker': fileURLToPath(new URL('./src/main/worker/worker.ts', import.meta.url))
          }
        }
      }
    },
    preload: {
      resolve: { alias },
      plugins: [externalizeDepsPlugin()]
    },
    renderer: {
      resolve: { alias },
      plugins: [react(), tailwindcss()]
    }
  }
})
