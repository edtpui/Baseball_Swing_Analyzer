import { useCallback, useEffect, useRef, useState } from "react"

import { BatScene, type Playback } from "@/components/bat-scene"
import { HistoryPanel } from "@/components/history-panel"
import { CloseIcon, PauseIcon, PlayIcon } from "@/components/icons"
import { MetricsPanel } from "@/components/metrics-panel"
import { SettingsDialog } from "@/components/settings-dialog"
import { HELP_BUTTON_ID, SiteHeader } from "@/components/site-header"
import { SpeedChart } from "@/components/speed-chart"
import { Tour } from "@/components/tour"
import { useSwingServer } from "@/hooks/use-swing-server"
import { batDirection, clockTime } from "@/lib/format"
import type { SpeedUnit, Theme } from "@/lib/types"

const SPEEDS = [
  { value: 1, label: "Real time" },
  { value: 0.25, label: "1/4 speed" },
  { value: 0.1, label: "1/10 speed" },
]
const DEFAULT_SPEED = 0.25
const DEFAULT_BAT_LENGTH_M = 0.838

function stored<T extends string, F>(key: string, allowed: readonly T[], fallback: F): T | F {
  try {
    const value = localStorage.getItem(key)
    return allowed.includes(value as T) ? (value as T) : fallback
  } catch {
    return fallback
  }
}

function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Private browsing: the choice simply lasts for this visit.
  }
}

export default function App() {
  const server = useSwingServer()
  const { selected, settings, selectSwing } = server

  const [unit, setUnit] = useState<SpeedUnit>(() => stored("swing.unit", ["mph", "km/h"], "mph" as const))
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.classList.contains("dark") ? "dark" : "light"))
  const [mode, setMode] = useState<"live" | "replay">("live")
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [tourOpen, setTourOpen] = useState(() => stored("swing.tour", ["done"], null) === null)
  const [playing, setPlaying] = useState(true)
  const [playSpeed, setPlaySpeed] = useState(DEFAULT_SPEED)
  const [cursor, setCursor] = useState(0)

  const playbackRef = useRef<Playback>({ index: 0, playing: true, speed: DEFAULT_SPEED })
  const yawOffsetRef = useRef(0)

  // The class is switched before React re-renders so the 3D scene, which reads
  // its colours from the CSS variables, sees the new theme.
  const applyTheme = (next: Theme) => {
    document.documentElement.classList.toggle("dark", next === "dark")
    remember("swing.theme", next)
    setTheme(next)
  }

  useEffect(() => remember("swing.unit", unit), [unit])

  // A newly selected swing plays from the start.
  const selectedId = selected?.id ?? null
  useEffect(() => {
    playbackRef.current.index = 0
    playbackRef.current.playing = true
    setPlaying(true)
    setCursor(0)
    setMode(selectedId ? "replay" : "live")
  }, [selectedId])

  const openSwing = useCallback(
    (id: string) => {
      // Picking the swing already shown must leave the live view and play it again too.
      if (id === selectedId) {
        playbackRef.current.index = 0
        playbackRef.current.playing = true
        setPlaying(true)
        setCursor(0)
        setMode("replay")
      }
      void selectSwing(id)
    },
    [selectedId, selectSwing],
  )

  // Mirror the animation position into React at a rate suited to the scrubber.
  useEffect(() => {
    if (mode !== "replay") return
    const timer = window.setInterval(() => setCursor(playbackRef.current.index), 40)
    return () => window.clearInterval(timer)
  }, [mode])

  const lastIndex = selected ? selected.path.knob.length - 1 : 0

  const seek = useCallback((index: number) => {
    setMode("replay") // the chart can be clicked from the live view too
    playbackRef.current.index = index
    playbackRef.current.playing = false
    setPlaying(false)
    setCursor(index)
  }, [])

  const togglePlay = () => {
    const next = !playing
    if (next && playbackRef.current.index >= lastIndex) playbackRef.current.index = 0
    playbackRef.current.playing = next
    setPlaying(next)
  }

  const changeSpeed = (value: number) => {
    playbackRef.current.speed = value
    setPlaySpeed(value)
  }

  const faceForward = () => {
    const live = server.liveRef.current
    if (!live) return
    const d = batDirection(live.q, settings?.sensor_faces_out ?? true)
    yawOffsetRef.current = Math.atan2(d[1], d[0])
  }

  // Skipping counts as seen. Focus lands on Help, which is where the tour can be found again.
  const closeTour = useCallback(() => {
    remember("swing.tour", "done")
    setTourOpen(false)
    document.getElementById(HELP_BUTTON_ID)?.focus()
  }, [])

  const online = server.socket === "open"
  const connected = online && server.status.state === "connected"
  const sensorLive = server.socket === "open" && server.status.state === "connected" && server.live !== null
  const cursorIndex = Math.min(lastIndex, Math.max(0, Math.round(cursor)))
  const cursorMs = selected ? selected.series.t_ms[cursorIndex] : 0
  const dry = selected !== null && !selected.metrics.impact
  const contact = dry ? "fastest point" : "contact"

  return (
    <div className="mx-auto flex min-h-screen max-w-[1680px] flex-col gap-3 p-3 lg:p-4">
      <SiteHeader
        socket={server.socket}
        status={server.status}
        live={server.live}
        simulate={server.simulate}
        unit={unit}
        theme={theme}
        settingsReady={settings !== null}
        onUnit={setUnit}
        onTheme={applyTheme}
        onRecalibrate={() => void server.recalibrate()}
        onSimulateSwing={() => void server.simulateSwing()}
        onOpenSettings={() => setSettingsOpen(true)}
        onHelp={() => setTourOpen(true)}
      />

      {server.notice && (
        <div role="status" className="panel flex items-center justify-between gap-3 px-4 py-2 text-sm">
          <span>{server.notice}</span>
          <button type="button" className="btn btn-icon border-transparent" aria-label="Dismiss" onClick={server.dismissNotice}>
            <CloseIcon />
          </button>
        </div>
      )}

      <main className="grid flex-1 grid-cols-[minmax(0,1fr)] items-start gap-3 lg:gap-4 xl:grid-cols-[minmax(0,1fr)_25rem] xl:grid-rows-[auto_1fr]">
        <section className="panel min-w-0 scroll-mt-3 overflow-hidden" data-tour="view">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
            <div className="flex items-center gap-3">
              <div className="segments shrink-0" role="group" aria-label="View">
                {(["live", "replay"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={mode === option}
                    disabled={option === "replay" && !selected}
                    onClick={() => setMode(option)}
                  >
                    {option === "live" ? "Live" : "Swing replay"}
                  </button>
                ))}
              </div>
              <span className="text-xs text-ink-secondary">
                {mode === "live"
                  ? server.simulate
                    ? "Demo bat, no real sensor"
                    : "Turns and tilts with your real bat"
                  : selected && `Replay of your ${clockTime(selected.recorded_at)} swing`}
              </span>
            </div>
            {mode === "live" && sensorLive && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-xs text-ink-secondary">Pointing the wrong way? Aim the bat forward, then</span>
                <button type="button" className="btn" onClick={faceForward}>
                  Set as forward
                </button>
              </div>
            )}
          </div>

          <div className="relative h-[26rem] bg-surface-sunken 2xl:h-[30rem]">
            <BatScene
              mode={mode}
              liveRef={server.liveRef}
              swing={selected}
              batLengthM={settings?.bat_length_m ?? DEFAULT_BAT_LENGTH_M}
              sensorFacesOut={settings?.sensor_faces_out ?? true}
              theme={theme}
              playbackRef={playbackRef}
              yawOffsetRef={yawOffsetRef}
            />

            {mode === "live" && !sensorLive && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="pointer-events-auto mx-3 max-w-md rounded-md border border-line-strong bg-surface px-4 py-3 text-sm select-text">
                  {!online ? (
                    server.socket === "closed" ? (
                      <>
                        <p className="font-medium">The app on this computer is not running</p>
                        <p className="mt-1 text-ink-secondary">
                          Open “{server.simulate ? "Try the demo" : "Start Swing Analyzer"}” in the app's folder again, or run this there:
                        </p>
                        <code className="mt-1 block font-mono text-xs">.venv\Scripts\python -m server{server.simulate && " --simulate"}</code>
                        <p className="mt-1 text-ink-secondary">This page reconnects by itself.</p>
                      </>
                    ) : (
                      <p>Starting up…</p>
                    )
                  ) : connected ? (
                    <p>{server.live?.imu_fault ? "The sensor has a fault. Switch it off and on." : "Connected. Waiting for the first readings…"}</p>
                  ) : (
                    <>
                      <p className="font-medium">
                        {server.status.state === "connecting" ? "Connecting to the sensor…" : "Looking for the sensor…"}
                      </p>
                      <ul className="mt-1 list-disc pl-5 text-ink-secondary">
                        <li>Switch the sensor on</li>
                        <li>Turn on Bluetooth on this computer</li>
                        <li>Keep the bat within a few steps</li>
                      </ul>
                      <p className="mt-1 text-ink-secondary">It connects by itself.</p>
                      {server.status.error && <p className="mt-1 text-ink-secondary">Last problem: {server.status.error}</p>}
                    </>
                  )}
                </div>
              </div>
            )}

            {mode === "replay" && (
              <ul className="pointer-events-none absolute top-3 left-3 flex max-w-60 flex-col gap-1 rounded-md border border-line bg-surface/90 px-2.5 py-2 text-xs text-ink-secondary">
                <li className="flex items-center gap-2">
                  <span className="h-0.5 w-4 rounded-full bg-series-bat" />
                  Barrel path (sweet spot)
                </li>
                <li className="flex items-center gap-2">
                  <span className="h-0.5 w-4 rounded-full bg-series-hand" />
                  Hand path (knob)
                </li>
                <li className="flex items-center gap-2 text-ink-muted">
                  <span className="w-4 border-t-2 border-dashed border-ink-muted" />
                  {dry ? "After the fastest point" : "After contact, estimated"}
                </li>
                <li className="text-ink-muted">Arrow: the way the barrel was moving at {contact}</li>
                {!dry && <li className="text-ink-muted">Ball: when contact happened, not where on the bat</li>}
              </ul>
            )}
            <p className="pointer-events-none absolute inset-x-3 bottom-2 text-right text-2xs text-ink-muted">
              Drag to turn · scroll or pinch to zoom · height above ground is not measured
            </p>
          </div>

          {mode === "replay" && selected && (
            <div className="flex flex-wrap items-center gap-3 border-t border-line px-4 py-2.5">
              <button type="button" className="btn btn-icon" aria-label={playing ? "Pause" : "Play"} onClick={togglePlay}>
                {playing ? <PauseIcon /> : <PlayIcon />}
              </button>
              <input
                type="range"
                aria-label="Replay position"
                className="h-1.5 min-w-40 flex-1 accent-accent"
                min={0}
                max={lastIndex}
                step={0.25}
                value={Math.min(cursor, lastIndex)}
                aria-valuetext={playing ? "Playing" : `${Math.abs(cursorMs).toFixed(0)} ms ${cursorMs < 0 ? "before" : "after"} ${contact}`}
                onChange={(e) => seek(Number(e.target.value))}
              />
              <span className="w-40 text-right text-xs tabular-nums text-ink-secondary">
                {cursorMs === 0
                  ? `at ${contact}`
                  : `${Math.abs(cursorMs).toFixed(0)} ms ${cursorMs < 0 ? "before" : "after"} ${contact}`}
              </span>
              <select
                aria-label="Replay speed"
                className="field w-28"
                value={playSpeed}
                onChange={(e) => changeSpeed(Number(e.target.value))}
              >
                {SPEEDS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </section>

        <div className="flex min-w-0 flex-col gap-3 lg:gap-4 xl:col-start-2 xl:row-span-2 xl:row-start-1">
          <MetricsPanel
            swing={selected}
            swings={server.swings}
            unit={unit}
            receiving={server.receiving}
            simulate={server.simulate}
            connected={connected}
            calibrated={server.live?.calibrated ?? false}
          />
          <HistoryPanel
            swings={server.swings}
            selectedId={selectedId}
            unit={unit}
            onSelect={openSwing}
            onDelete={server.deleteSwing}
          />
        </div>

        <section className="panel min-w-0 scroll-mt-3 p-4" data-tour="chart">
          <h2 className="panel-title">Speed through the swing</h2>
          {selected && <p className="mt-1 mb-3 text-xs text-ink-secondary">Click the chart to see the bat at that moment.</p>}
          {selected ? (
            <SpeedChart swing={selected} unit={unit} cursorIndex={mode === "replay" ? cursorIndex : null} onSeek={seek} />
          ) : (
            <p className="mt-3 text-ink-secondary">Shows how your bat and hands speed up during a swing.</p>
          )}
        </section>
      </main>

      {settings && (
        <SettingsDialog
          open={settingsOpen}
          settings={settings}
          onClose={() => setSettingsOpen(false)}
          onSave={server.saveSettings}
        />
      )}

      {tourOpen && (
        <Tour online={server.socket !== "closed"} simulate={server.simulate} hasSwing={selected !== null} settingsReady={settings !== null} onClose={closeTour} />
      )}
    </div>
  )
}
