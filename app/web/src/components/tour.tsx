import { memo, useEffect, useLayoutEffect, useRef, useState } from "react"

interface TourProps {
  online: boolean
  simulate: boolean
  hasSwing: boolean
  settingsReady: boolean
  onClose: () => void
}

interface Step {
  /** Value of the `data-tour` attribute on the part of the page being described. */
  target: string | null
  title: string
  text: string
}

const MARGIN = 12
const GAP = 14
const NARROW_PX = 768
const TWO_COLUMN_PX = 1280

function buildSteps({ online, simulate, hasSwing, settingsReady }: Omit<TourProps, "onClose">): Step[] {
  return [
    {
      target: null,
      title: "Welcome to Swing Analyzer",
      text: "A small sensor on the knob of your bat measures each swing and sends it here. This quick tour shows where everything is. You can skip it and come back later from Help.",
    },
    {
      target: "status",
      title: "Is the sensor ready?",
      text: !online
        ? "This shows whether the sensor is connected. The app on this computer isn't running right now, but you can still finish the tour."
        : simulate
          ? "This shows whether the sensor is connected. You're in demo mode with no real sensor, so press “Try a demo swing” after the tour to see how it works."
          : "Switch the sensor on and it connects by itself. Then lay the bat down, hands off, for a second. When this says “Ready to swing”, you're set.",
    },
    {
      target: "view",
      title: "Your bat in 3D",
      text: `${
        simulate ? "Live shows a made-up bat in this demo." : "Live turns and tilts with your real bat."
      } After each swing, this switches to a slow-motion replay. Drag to look at it from another side.`,
    },
    {
      target: "results",
      title: "Your numbers",
      text: hasSwing
        ? "These are the results of the swing you have open. The big number is how fast the bat was moving. Press “What do these numbers mean?” for a plain explanation of each one."
        : simulate
          ? "A moment after each swing the results appear here, with how fast the bat was moving at the top."
          : "Get in your stance, hold still for half a second, then swing. A moment later your results appear here, with how fast the bat was moving at the top.",
    },
    {
      target: "swings",
      title: "Every swing is saved",
      text: "The newest swing is at the top. Choose any swing to watch it again and see its numbers.",
    },
    {
      target: "chart",
      title: "How your speed built up",
      text: "One line is the bat and the other is your hands. Click anywhere on the chart to see the bat at that moment in the replay.",
    },
    {
      target: "settings",
      title: "Before you swing: your bat length",
      text: `${
        settingsReady ? "Open Settings" : "Once the app on this computer is running, open Settings"
      } and enter your bat's length, because the speeds depend on it. Help brings this tour back any time.`,
    },
  ]
}

interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high))

/** Where the card goes, and which part of the target stays visible beside it. */
function place(target: DOMRect | null, cardW: number, cardH: number, viewW: number, viewH: number) {
  const middle = { left: (viewW - cardW) / 2, top: Math.max(MARGIN, (viewH - cardH) / 2) }
  if (!target || target.width === 0 || target.height === 0) return { card: middle, box: null }
  if (target.bottom <= 0 || target.top >= viewH) return { card: middle, box: null }

  const box: Box = {
    left: Math.max(2, target.left - 4),
    top: Math.max(2, target.top - 4),
    right: Math.min(viewW - 2, target.right + 4),
    bottom: Math.min(viewH - 2, target.bottom + 4),
  }
  const besideTop = clamp(box.top, MARGIN, Math.max(MARGIN, viewH - cardH - MARGIN))
  const alignedLeft = clamp(box.left, MARGIN, Math.max(MARGIN, viewW - cardW - MARGIN))

  if (viewW >= NARROW_PX) {
    if (box.right + GAP + cardW + MARGIN <= viewW) return { card: { left: box.right + GAP, top: besideTop }, box }
    if (box.left - GAP - cardW >= MARGIN) return { card: { left: box.left - GAP - cardW, top: besideTop }, box }
  }
  if (box.bottom + GAP + cardH + MARGIN <= viewH) return { card: { left: alignedLeft, top: box.bottom + GAP }, box }
  if (box.top - GAP - cardH >= MARGIN) return { card: { left: alignedLeft, top: box.top - GAP - cardH }, box }

  // No room beside it: cover the end of the target furthest from its middle.
  const atTop = (box.top + box.bottom) / 2 > viewH / 2
  if (atTop) box.top = Math.max(box.top, MARGIN + cardH + GAP)
  else box.bottom = Math.min(box.bottom, viewH - MARGIN - cardH - GAP)
  return { card: { left: middle.left, top: atTop ? MARGIN : viewH - cardH - MARGIN }, box }
}

/**
 * The guided tour. A modal <dialog>, so the browser keeps the page behind it
 * inert, holds focus inside and closes it on Escape.
 */
export const Tour = memo(function Tour({ online, simulate, hasSwing, settingsReady, onClose }: TourProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const highlightRef = useRef<HTMLDivElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const nextRef = useRef<HTMLButtonElement>(null)
  const [index, setIndex] = useState(0)
  const [moved, setMoved] = useState(false)

  const steps = buildSteps({ online, simulate, hasSwing, settingsReady })
  const step = steps[index]
  const last = index === steps.length - 1

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (!dialog.open) dialog.showModal()
    // The tour does the scrolling. By hand, the described part could be scrolled away.
    const root = document.documentElement
    root.style.overflow = "hidden"
    return () => {
      root.style.overflow = ""
      dialog.close()
    }
  }, [])

  // Follows the target every frame: it moves when the page scrolls or resizes, and
  // when a swing arrives and the panels around it grow.
  useLayoutEffect(() => {
    const find = () => (step.target ? document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`) : null)
    find()?.scrollIntoView({ block: document.documentElement.clientWidth < TWO_COLUMN_PX ? "start" : "nearest" })
    nextRef.current?.focus({ preventScroll: true })

    let previous = ""
    const update = () => {
      const card = cardRef.current
      const highlight = highlightRef.current
      if (!card || !highlight) return
      const viewW = document.documentElement.clientWidth
      const viewH = window.innerHeight
      const placed = place(find()?.getBoundingClientRect() ?? null, card.offsetWidth, card.offsetHeight, viewW, viewH)
      const box = placed.box ?? { left: viewW / 2, right: viewW / 2, top: viewH / 2, bottom: viewH / 2 }
      const values = [placed.card.left, placed.card.top, box.left, box.top, box.right - box.left, box.bottom - box.top].map(Math.round)
      const key = values.join()
      if (key === previous) return
      previous = key
      card.style.left = `${values[0]}px`
      card.style.top = `${values[1]}px`
      highlight.style.left = `${values[2]}px`
      highlight.style.top = `${values[3]}px`
      highlight.style.width = `${Math.max(0, values[4])}px`
      highlight.style.height = `${Math.max(0, values[5])}px`
      highlight.style.outlineStyle = placed.box ? "solid" : "none"
    }
    update()
    let frame = requestAnimationFrame(function loop() {
      update()
      frame = requestAnimationFrame(loop)
    })
    return () => cancelAnimationFrame(frame)
  }, [step.target, hasSwing])

  // The page may have been scrolled along the way; the start is the place to begin.
  useEffect(() => () => window.scrollTo(0, 0), [])

  // Closed here and now: the browser's own close event waits for the next drawn
  // frame, which can be a while on a busy page.
  const finish = () => {
    dialogRef.current?.close()
    onClose()
  }

  const go = (to: number) => {
    setMoved(true)
    setIndex(to)
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="tour-title"
      aria-describedby="tour-text"
      // For Escape. The event can also arrive late, after the dialog has been opened again.
      onClose={() => !dialogRef.current?.open && onClose()}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-hidden border-0 bg-transparent p-0 text-ink backdrop:bg-transparent"
    >
      <div
        ref={highlightRef}
        aria-hidden="true"
        className="pointer-events-none absolute rounded-lg shadow-[0_0_0_200vmax_rgb(0_0_0/0.55)] outline-2 outline-accent"
      />
      <div
        ref={cardRef}
        className="panel absolute flex max-h-[calc(100dvh-1.5rem)] w-[min(22rem,calc(100%-1.5rem))] flex-col gap-2 overflow-auto border-line-strong p-4"
      >
        <p className="text-xs tabular-nums text-ink-secondary">
          Step {index + 1} of {steps.length}
        </p>
        <h2 id="tour-title" className="text-base font-semibold">
          {step.title}
        </h2>
        <p id="tour-text" className="text-sm text-ink-secondary">
          {step.text}
        </p>
        <div className="mt-2 flex items-center gap-2">
          {!last && (
            <button type="button" className="btn border-transparent px-2 text-ink-secondary" onClick={finish}>
              Skip tour
            </button>
          )}
          <span className="ml-auto" />
          {index > 0 && (
            <button type="button" className="btn" onClick={() => go(index - 1)}>
              Back
            </button>
          )}
          <button
            ref={nextRef}
            type="button"
            className="btn btn-primary"
            onClick={() => (last ? finish() : go(index + 1))}
          >
            {last ? "Done" : index === 0 ? "Start" : "Next"}
          </button>
        </div>
      </div>
      <p className="sr-only" aria-live="polite">
        {moved && `Step ${index + 1} of ${steps.length}. ${step.title}. ${step.text}`}
      </p>
    </dialog>
  )
})
