"use client"
// End session, extra time: who stayed for it. Each player is charged only for the minutes they stayed.
import { useState } from "react"
import { cn } from "@/lib/utils"
import { formatRupees } from "@/lib/desk-bill"
import { clockFromIso, joinedAtIso } from "@/lib/session-players"
import { playerName } from "@/lib/player-checkout"
import type { VisitPlayer } from "@/lib/visit-breakdown"
import { useTimeFormat } from "@/app/hooks/useTimeFormat"
import { TimeField } from "../time-field"

const chip = (on: boolean) => cn("h-8 whitespace-nowrap rounded-md border px-2.5 text-xs font-medium tabular-nums transition-colors disabled:cursor-not-allowed disabled:opacity-50",
  on ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground hover:border-primary/60 hover:text-foreground")

export function LeftTimes({ players, left, onChange, start, bookedEnd, amounts, disabled }: {
  players: VisitPlayer[]
  /** When each player who did not stay left (cafe-local ISO). */
  left: Record<number, string>; onChange: (left: Record<number, string>) => void
  start: string; bookedEnd: string
  /** Each player's extra time, null while it is being priced. */
  amounts: Record<number, number> | null; disabled?: boolean
}) {
  const { time } = useTimeFormat()
  const [typing, setTyping] = useState<number[]>([])
  const booked = bookedEnd.slice(0, 16)
  const set = (position: number, at: string | null) => {
    const next = { ...left }
    if (at) next[position] = at; else delete next[position]
    onChange(next)
  }
  return (
    <fieldset className="mb-3">
      <legend className="mb-1.5 text-xs font-medium text-muted-foreground">Who stayed for the extra time?</legend>
      <div className="divide-y divide-border rounded-lg border border-border px-3">
        {players.map((player) => {
          const at = left[player.position], other = typing.includes(player.position)
          // Somebody has to be there until the end.
          const last = !at && Object.keys(left).length >= players.length - 1
          const pick = (value: string | null, type = false) => {
            setTyping((list) => type ? [...list, player.position] : list.filter((p) => p !== player.position))
            set(player.position, value)
          }
          const name = playerName(player)
          return (
            <div key={player.position} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2">
              <span className="min-w-[6rem] flex-1 truncate max-sm:min-w-[60%] font-medium text-foreground">{name}</span>
              <span className="flex flex-wrap items-center gap-1.5 max-sm:order-last max-sm:w-full" role="radiogroup" aria-label={`When ${name} left`}>
                <button type="button" role="radio" aria-checked={!at} disabled={disabled} onClick={() => pick(null)} className={chip(!at)}>Stayed</button>
                <button type="button" role="radio" aria-checked={at === booked && !other} disabled={disabled || last} onClick={() => pick(booked)} className={chip(at === booked && !other)}>Left {time(clockFromIso(booked))}</button>
                {other && at
                  ? <TimeField aria-label={`${name} left at`} minuteStep={1} disabled={disabled} value={clockFromIso(at)} onValueChange={(clock) => clock && set(player.position, joinedAtIso(clock, start)?.slice(0, 16) || at)} />
                  : <button type="button" role="radio" aria-checked={false} disabled={disabled || last} onClick={() => pick(at || booked, true)} className={chip(false)}>Other</button>}
              </span>
              <span className="w-14 text-right tabular-nums text-foreground">{amounts ? formatRupees(Math.round(amounts[player.position] || 0)) : "…"}</span>
            </div>
          )
        })}
      </div>
    </fieldset>
  )
}
