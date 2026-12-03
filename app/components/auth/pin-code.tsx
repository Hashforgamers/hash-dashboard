"use client"

import { useEffect, useState } from "react"
import { Eye, EyeOff } from "lucide-react"

type PinCodeProps = {
  value: string
  onChange: (value: string) => void
  onEnter?: () => void
  id?: string
  disabled?: boolean
  error?: boolean
  autoFocus?: boolean
  /** Show a "Show / Hide" toggle. The PIN hides again when the window loses focus. */
  revealable?: boolean
}

/** Four PIN boxes over a single real input: digits only, max 4, Enter submits. */
export function PinCode({ value, onChange, onEnter, id, disabled, error, autoFocus = true, revealable = false }: PinCodeProps) {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    if (!revealable) return
    const hide = () => setVisible(false)
    window.addEventListener("blur", hide)
    document.addEventListener("visibilitychange", hide)
    return () => {
      window.removeEventListener("blur", hide)
      document.removeEventListener("visibilitychange", hide)
    }
  }, [revealable])

  const classes = ["hx-pin-code", error ? "is-error" : "", disabled ? "is-disabled" : ""].filter(Boolean).join(" ")
  return (
    <>
      <div className={classes}>
        <input
          id={id}
          aria-label="4-digit PIN"
          type={visible ? "text" : "password"}
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          autoFocus={autoFocus}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
          onKeyDown={(e) => { if (e.key === "Enter") onEnter?.() }}
        />
        {[0, 1, 2, 3].map((i) => {
          const digit = value[i]
          const active = i === Math.min(value.length, 3)
          return (
            <span key={i} aria-hidden="true" className={`hx-pin-box${digit ? " filled" : ""}${active ? " active" : ""}`}>
              {digit ? (visible ? digit : <span className="dot" />) : null}
            </span>
          )
        })}
      </div>
      {revealable && (
        <button
          type="button"
          className="hx-pin-reveal"
          aria-label={visible ? "Hide PIN" : "Show PIN"}
          aria-pressed={visible}
          onClick={() => setVisible((v) => !v)}
        >
          {visible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          {visible ? "Hide PIN" : "Show PIN"}
        </button>
      )}
    </>
  )
}
