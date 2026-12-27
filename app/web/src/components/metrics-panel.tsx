import { memo, useState } from "react"

import { CheckIcon, WarningIcon } from "@/components/icons"
import { fixed, signed, speed } from "@/lib/format"
import { explainReason } from "@/lib/quality"
import type { Metrics, Quality, SpeedUnit, SwingListItem, SwingRecord, SwingSummary } from "@/lib/types"

interface MetricsPanelProps {
  swing: SwingRecord | null
  swings: SwingListItem[]
  unit: SpeedUnit
  receiving: SwingSummary | null
  simulate: boolean
  connected: boolean
  calibrated: boolean
}

interface TileProps {
  label: string
  /** The name coaches and other sensors use. */
  term?: string
  value: string
  unit?: string
  hint?: string
  help: string
  explain: boolean
}

function Tile({ label, term, value, unit, hint, help, explain }: TileProps) {
  return (
    <div className="bg-surface px-3 py-2.5">
      <dt>
        <span className="block text-xs font-medium">{label}</span>
        {term && <span className="block text-2xs text-ink-muted">{term}</span>}
      </dt>
      <dd>
        <span className="mt-0.5 flex items-baseline gap-1">
          <span className="text-2xl font-semibold tabular-nums tracking-tight">{value}</span>
          {unit && <span className="text-xs text-ink-secondary">{unit}</span>}
        </span>
        {hint && <span className="block text-xs text-ink-secondary">{hint}</span>}
        {explain && <span className="mt-1.5 block max-w-prose text-xs text-ink-secondary">{help}</span>}
      </dd>
    </div>
  )
}

function FirstSwing({ simulate, connected, calibrated }: { simulate: boolean; connected: boolean; calibrated: boolean }) {
  const steps = simulate
    ? [{ done: false, title: "Press “Try a demo swing”", text: "It is at the top of the page. Demo swings are made up, to show how the app works." }]
    : [
        { done: connected, title: "Switch the sensor on", text: "It connects to this computer by itself." },
        {
          done: connected && calibrated,
          title: "Lay the bat down for a second",
          text: "Rest it on something solid, hands off, so the sensor can find its zero.",
        },
        {
          done: false,
          title: "Take your stance, pause, then swing",
          text: "Hold still for half a second first. The swing is measured from that moment.",
        },
      ]
  const current = steps.findIndex((s) => !s.done)
  return (
    <ol className="mt-3 flex flex-col gap-3">
      {steps.map((s, i) => (
        <li key={s.title} className="flex gap-3" aria-current={i === current ? "step" : undefined}>
          <span
            className={`flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums ${
              s.done ? "border-good text-good" : i === current ? "border-accent bg-accent text-accent-ink" : "border-line-strong text-ink-secondary"
            }`}
          >
            {s.done ? <CheckIcon className="size-3.5" aria-label="Done" aria-hidden={false} role="img" /> : i + 1}
          </span>
          <div>
            <div className="font-medium">{s.title}</div>
            <p className="text-xs text-ink-secondary">{s.text}</p>
          </div>
        </li>
      ))}
    </ol>
  )
}

function QualityNote({ quality }: { quality: Quality }) {
  if (quality.confidence !== "reduced") {
    return (
      <div className="mt-3 flex items-start gap-2 rounded-md border border-line px-2.5 py-2 text-xs">
        <CheckIcon className="mt-px shrink-0 text-good" />
        <div>
          <span className="font-medium">Clean recording.</span>{" "}
          <span className="text-ink-secondary">The sensor data had no problems.</span>
        </div>
      </div>
    )
  }
  const explained = quality.reasons.filter((r) => explainReason(r) !== null)
  const texts = [...new Set(quality.reasons.map((r) => explainReason(r) ?? r.charAt(0).toUpperCase() + r.slice(1)))]
  return (
    <div className="mt-3 flex items-start gap-2 rounded-md border border-warning/40 px-2.5 py-2 text-xs">
      <WarningIcon className="mt-px shrink-0 text-warning" />
      <div>
        <div className="font-medium">Less reliable reading</div>
        <p className="text-ink-secondary">This is about the recording, not your swing. The numbers may be off.</p>
        <ul className="mt-1.5 flex flex-col gap-1.5">
          {texts.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
        {explained.length > 0 && (
          <details className="mt-1.5 text-ink-secondary">
            <summary className="w-fit">Technical detail</summary>
            <ul className="mt-0.5">
              {explained.map((reason) => (
                <li key={reason}>{reason.charAt(0).toUpperCase() + reason.slice(1)}</li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </div>
  )
}

function tiles(m: Metrics, unit: SpeedUnit): Omit<TileProps, "explain">[] {
  const at = m.impact ? "at contact" : "at the fastest point"
  return [
    {
      label: "Hand speed",
      term: "Peak hand speed",
      value: fixed(speed(m.peak_hand_speed_mps, unit)),
      unit,
      hint: "Fastest during the swing",
      help: "The fastest your hands moved, measured on the handle. It usually comes earlier in the swing than the top bat speed.",
    },
    {
      label: "Swing angle",
      term: "Attack angle",
      value: `${signed(m.attack_angle_deg)}°`,
      hint: m.attack_angle_deg >= 0 ? "Barrel moving upward" : "Barrel moving downward",
      help: `Whether the barrel was travelling up (+) or down (−) ${at}. Zero is level. This is the way the bat moved, not how it was tilted or where the ball went.`,
    },
    {
      label: "Bat tilt",
      term: "Vertical bat angle",
      value: `${signed(m.vertical_bat_angle_deg)}°`,
      hint: m.vertical_bat_angle_deg <= 0 ? "Barrel below the hands" : "Barrel above the hands",
      help: `How the bat was tilted ${at}. Zero is flat, minus means the barrel was lower than your hands, plus means higher.`,
    },
    {
      label: "Swing time",
      term: m.impact ? "Time to contact" : "Time to fastest point",
      value: fixed(m.time_to_contact_ms, 0),
      unit: "ms",
      hint: "1000 ms is one second",
      help: `From when the bat starts turning quickly until ${m.impact ? "contact" : "its fastest point"}. It leaves out your stride and reaction time.`,
    },
    {
      label: "Turning speed",
      term: "Peak rotation",
      value: fixed(m.peak_omega_dps, 0),
      unit: "°/s",
      hint: "Fastest during the swing",
      help: "How quickly the bat was turning at its quickest, in degrees per second. 360 °/s would be one full turn every second.",
    },
    {
      label: "Batting side",
      value: m.handedness === "R" ? "Right" : "Left",
      hint: "Detected by the sensor",
      help: "The side you batted from, worked out from which way the bat turned. It says nothing about your throwing hand.",
    },
  ]
}

export const MetricsPanel = memo(function MetricsPanel(props: MetricsPanelProps) {
  const { swing, swings, unit, receiving } = props
  const [explain, setExplain] = useState(false)

  if (!swing) {
    return (
      <section className="panel scroll-mt-3 p-4" data-tour="results">
        <h2 className="panel-title">{receiving ? "Swing detected" : "Your first swing"}</h2>
        {receiving ? (
          <p className="mt-3 text-ink-secondary">Getting the numbers from the sensor…</p>
        ) : (
          <FirstSwing simulate={props.simulate} connected={props.connected} calibrated={props.calibrated} />
        )}
      </section>
    )
  }

  const m = swing.metrics
  const batSpeed = speed(m.bat_speed_mps, unit)
  const others = swings.filter((s) => s.id !== swing.id)
  const average = others.length ? others.reduce((sum, s) => sum + speed(s.metrics.bat_speed_mps, unit), 0) / others.length : null

  return (
    <section className="panel scroll-mt-3 overflow-hidden" data-tour="results">
      <div className="p-4">
        <div className="flex items-center justify-between">
          <h2 className="panel-title">Bat speed</h2>
          {receiving && <span className="text-xs text-ink-secondary">Receiving next swing…</span>}
        </div>
        <div className="mt-1 flex items-baseline gap-2">
          <span className="text-hero font-semibold tabular-nums tracking-tighter">{fixed(batSpeed)}</span>
          <span className="text-lg text-ink-secondary">{unit}</span>
        </div>
        <p className="mt-1 text-xs text-ink-secondary">
          {m.impact ? "Speed of the sweet spot at contact" : "Top speed of the sweet spot. No contact detected."}
        </p>
        {average !== null && (
          <p className="text-xs text-ink-secondary">
            <span className="font-medium tabular-nums text-ink">{signed(batSpeed - average)}</span> {unit} compared with{" "}
            {others.length === 1 ? "your other swing" : `the average of your other ${others.length} swings`}
          </p>
        )}
        {explain && (
          <p className="mt-2 max-w-prose text-xs text-ink-secondary">
            This is the speed of the bat, not the ball. {m.impact ? "Contact" : "“No contact” is normal for a practice swing. Contact"} means the
            sensor felt a sudden jolt, so a very soft hit can be missed. Speeds are estimates, best for comparing your own swings.
          </p>
        )}
        <QualityNote quality={swing.quality} />
      </div>

      <dl className={`grid gap-px border-t border-line bg-line ${explain ? "sm:grid-cols-2 xl:grid-cols-1" : "grid-cols-2"}`}>
        {tiles(m, unit).map((tile) => (
          <Tile key={tile.label} {...tile} explain={explain} />
        ))}
      </dl>
      <div className="border-t border-line px-3 py-2">
        <button type="button" className="btn w-full" onClick={() => setExplain(!explain)}>
          {explain ? "Hide explanations" : "What do these numbers mean?"}
        </button>
      </div>
    </section>
  )
})
