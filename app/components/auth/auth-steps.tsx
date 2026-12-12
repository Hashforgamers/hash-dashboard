import { Check } from "lucide-react"

const STEPS = ["Sign in", "Choose cafe", "Unlock with PIN"]

/** Where the person is on the way from sign-in to the dashboard (1, 2 or 3). */
export function AuthSteps({ current, compact = false }: { current: 1 | 2 | 3; compact?: boolean }) {
  return (
    <ol className={compact ? "hx-steps compact" : "hx-steps"} aria-label={`Step ${current} of ${STEPS.length}`}>
      {STEPS.map((label, i) => {
        const n = i + 1
        const state = n < current ? "done" : n === current ? "current" : "next"
        return (
          <li key={label} className={`hx-step ${state}`} aria-current={state === "current" ? "step" : undefined}>
            <span className="hx-step-dot">{state === "done" ? <Check className="h-3 w-3" strokeWidth={3} /> : n}</span>
            <span className="hx-step-label">{label}</span>
          </li>
        )
      })}
    </ol>
  )
}
