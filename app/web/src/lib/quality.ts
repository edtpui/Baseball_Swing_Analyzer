// The server describes recording problems in engineering terms, and stored swings
// already contain that text. This turns each one into what it means and what to do.

const TIGHT = "Check that the sensor is tight on the knob, then swing again."

const PLAIN: [RegExp, string][] = [
  [
    /^bat was not still before the swing$/,
    "The bat was already moving, so there was no steady starting point. Pause in your stance for half a second before you swing.",
  ],
  [
    /^no lead-in captured$/,
    "The moment before the swing is missing. Wait for “Ready to swing”, pause for half a second, then swing.",
  ],
  [/^acceleration went past \d+ g before contact$/, `The swing pulled harder than the sensor can measure. ${TIGHT}`],
  [/^accelerometer saturated before contact$/, `The swing pulled harder than the sensor can measure. ${TIGHT}`],
  [
    /^the high-g readings disagreed with the 16 g ones/,
    `Two readings that should match did not, so fast swings may be off. ${TIGHT} If it happens every time, the sensor may be faulty.`,
  ],
  [/^gyroscope saturated before contact$/, `The bat turned faster than the sensor can measure. ${TIGHT}`],
  [
    /^gyro bias not calibrated$/,
    "The sensor had not found its zero yet. Lay the bat down, hands off, until the top of the page says “Ready to swing”.",
  ],
  [
    /^swing ran past the capture window$/,
    "The movement lasted too long to record in full. Pause first, make one swing, then let the bat stop.",
  ],
]

/** Plain wording for a reason from the server, or null for one this page does not know. */
export function explainReason(reason: string): string | null {
  return PLAIN.find(([pattern]) => pattern.test(reason))?.[1] ?? null
}
