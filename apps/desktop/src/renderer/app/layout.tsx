// The one React root — the dev-build banner, sidebar, the routed main area, the app-wide dialogs, the toaster.
import { Outlet } from '@tanstack/react-router'
import { DevBuildBanner } from '@/renderer/app/dev-build-banner'
import { Sidebar } from '@/renderer/app/sidebar'
import { HeldGate } from '@/renderer/app/held-gate'
import { OlderModelNotice } from '@/renderer/app/older-model-notice'
import { TelemetryNotice } from '@/renderer/app/telemetry-notice'
import { CommandPalette } from '@/renderer/app/palette'
import { Toaster } from '@/renderer/components/ui/sonner'
import { DecisionDialog } from '@/renderer/actions/decision/dialog'
import { NewSessionDialog } from '@/renderer/session/new-session-dialog'

export function ShellLayout() {
  return (
    <>
      <DevBuildBanner />
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <main id="main-area" className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-auto">
          <OlderModelNotice />
          {/* The held card centres on this box, so it never covers the banner. */}
          <div className="relative flex min-h-0 flex-1 flex-col">
            <HeldGate>
              <Outlet />
            </HeldGate>
          </div>
        </main>
      </div>
      <CommandPalette />
      <DecisionDialog />
      <NewSessionDialog />
      <TelemetryNotice />
      <Toaster />
    </>
  )
}
