import { useState } from "react"

import { CheckIcon, GearIcon, MoonIcon, OfflineIcon, SearchIcon, SunIcon, WarningIcon } from "@/components/icons"
import type { SocketState } from "@/hooks/use-swing-server"
import type { LinkStatus, LiveData, SpeedUnit, Theme } from "@/lib/types"

export const HELP_BUTTON_ID = "help-button"

interface SiteHeaderProps {
  socket: SocketState
  status: LinkStatus
  live: LiveData | null
  simulate: boolean
  unit: SpeedUnit
  theme: Theme
  settingsReady: boolean
  onUnit: (unit: SpeedUnit) => void
  onTheme: (theme: Theme) => void
  onRecalibrate: () => void
  onSimulateSwing: () => void
  onOpenSettings: () => void
  onHelp: () => void
}

interface Badge {
  label: string
  detail?: string
  tone: "good" | "warning" | "critical" | "neutral"
  icon: React.ReactNode
}

/** What the person holding the bat should know or do right now. */
function readiness(live: LiveData): Badge {
  if (live.transferring) return { label: "Sending your swing", tone: "good", icon: <CheckIcon /> }
  if (live.state === "swinging") return { label: "Swing in progress", tone: "good", icon: <CheckIcon /> }
  if (!live.calibrated) {
    return { label: "Almost ready", detail: "Lay the bat down, hands off, for a second", tone: "warning", icon: <WarningIcon /> }
  }
  if (live.state === "settling") return { label: "Hold the bat steady", tone: "good", icon: <CheckIcon /> }
  return { label: "Ready to swing", tone: "good", icon: <CheckIcon /> }
}

function linkBadge(socket: SocketState, status: LinkStatus, live: LiveData | null): Badge {
  if (socket !== "open") {
    return socket === "connecting"
      ? { label: "Starting up", tone: "neutral", icon: <OfflineIcon /> }
      : { label: "App not running", detail: "Start it again on this computer", tone: "critical", icon: <OfflineIcon /> }
  }
  switch (status.state) {
    case "connected":
      if (live?.imu_fault) {
        return {
          label: "Sensor fault",
          detail: "The motion chip is not answering. Switch the sensor off and on.",
          tone: "critical",
          icon: <WarningIcon />,
        }
      }
      return live ? readiness(live) : { label: "Sensor connected", detail: "Waiting for its first readings", tone: "neutral", icon: <CheckIcon /> }
    case "connecting":
      return { label: "Connecting to the sensor", tone: "neutral", icon: <SearchIcon /> }
    case "disconnected":
      return { label: "Sensor disconnected", detail: status.error ? `Trying again. Last problem: ${status.error}` : "Trying again by itself", tone: "warning", icon: <WarningIcon /> }
    default:
      return { label: "Looking for the sensor", detail: "Switch it on and keep it nearby", tone: "neutral", icon: <SearchIcon /> }
  }
}

const TONE_CLASS: Record<Badge["tone"], string> = {
  good: "text-good",
  warning: "text-warning",
  critical: "text-critical",
  neutral: "text-ink-muted",
}

const LINK_LABEL: Record<LinkStatus["state"], string> = {
  starting: "Starting",
  scanning: "Searching",
  connecting: "Connecting",
  connected: "Connected",
  disconnected: "Disconnected",
}

const STATE_LABEL: Record<LiveData["state"], string> = {
  idle: "Waiting for a swing",
  swinging: "Swing in progress",
  settling: "Waiting for the bat to steady",
  unknown: "Unknown",
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-ink-secondary">{label}</dt>
      <dd className="font-medium tabular-nums">{children}</dd>
    </div>
  )
}

export function SiteHeader(props: SiteHeaderProps) {
  const { socket, status, live, simulate, unit, theme } = props
  const [detailsOpen, setDetailsOpen] = useState(false)
  const badge = linkBadge(socket, status, live)
  const online = socket === "open"
  const connected = online && status.state === "connected"
  const readings = connected && live && !live.imu_fault ? live : null

  return (
    <header className="panel px-4 py-2.5">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <h1 className="text-base font-semibold tracking-tight">Swing Analyzer</h1>

        <div className="flex scroll-mt-3 flex-wrap items-center gap-x-3 gap-y-1" data-tour="status">
          <div className="flex items-start gap-2" role="status">
            <span className={`mt-0.5 ${TONE_CLASS[badge.tone]}`}>{badge.icon}</span>
            <span>
              <span className="font-medium">{badge.label}</span>
              {badge.detail && <span className="ml-2 text-xs text-ink-secondary">{badge.detail}</span>}
            </span>
          </div>
          <button
            type="button"
            className="btn"
            aria-expanded={detailsOpen}
            aria-controls="sensor-details"
            onClick={() => setDetailsOpen(!detailsOpen)}
          >
            {detailsOpen ? "Hide sensor details" : "Sensor details"}
          </button>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {simulate && (
            <>
              <span className="text-xs text-ink-secondary">Demo, no real sensor</span>
              <button type="button" className="btn btn-primary" onClick={props.onSimulateSwing} disabled={!connected}>
                Try a demo swing
              </button>
            </>
          )}

          <div className="segments" role="group" aria-label="Speed unit">
            {(["mph", "km/h"] as const).map((option) => (
              <button key={option} type="button" aria-pressed={unit === option} onClick={() => props.onUnit(option)}>
                {option}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="btn btn-icon"
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            onClick={() => props.onTheme(theme === "dark" ? "light" : "dark")}
          >
            {theme === "dark" ? <SunIcon /> : <MoonIcon />}
          </button>
          <div className="flex scroll-mt-3 gap-2" data-tour="settings">
            <button type="button" className="btn" onClick={props.onOpenSettings} disabled={!props.settingsReady}>
              <GearIcon />
              Settings
            </button>
            <button id={HELP_BUTTON_ID} type="button" className="btn" onClick={props.onHelp}>
              Help
            </button>
          </div>
        </div>
      </div>

      {detailsOpen && (
        <div id="sensor-details" className="mt-2.5 flex flex-wrap items-end gap-x-6 gap-y-3 border-t border-line pt-2.5 text-xs">
          <dl className="flex flex-wrap gap-x-6 gap-y-2">
            <Detail label="Connection">{online ? LINK_LABEL[status.state] : "App not running"}</Detail>
            {online && status.name && <Detail label="Sensor">{status.name}</Detail>}
            {online && status.error && <Detail label="Last problem">{status.error}</Detail>}
            {readings && (
              <>
                <Detail label="State">{readings.transferring ? "Sending swing" : STATE_LABEL[readings.state]}</Detail>
                <Detail label="Turning speed">
                  <span className="inline-block min-w-14">{readings.gyro_dps.toFixed(0)} °/s</span>
                </Detail>
                <Detail label="Sampling">{readings.sample_rate_hz.toFixed(0)} Hz</Detail>
                <Detail label="Gyro">{readings.calibrated ? "Calibrated" : "Not calibrated"}</Detail>
              </>
            )}
          </dl>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <button type="button" className="btn" onClick={props.onRecalibrate} disabled={!connected}>
              Calibrate gyro
            </button>
            <span className="max-w-80 text-ink-secondary">
              Sets the zero of the gyro, the part that senses turning. Rarely needed: it happens by itself whenever the bat rests on something
              solid.
            </span>
          </div>
        </div>
      )}
    </header>
  )
}
