"use client"
import { useEffect, useState } from "react"
import { BOOKING_URL, DASHBOARD_URL } from "@/src/config/env"
import { consolesBySize, mismatchedConsoleIds } from "@/lib/pricing-setup"
import { creditAuthHeaders } from "@/lib/credit-auth"
import { rateLabel, useDeskCards } from "./desk-rate-card"
import { useStationLabels } from "@/app/hooks/useStationLabels"
export type PhysicalConsole = { id: number; name: string; screen_size_inches: number | null }
export function ConsoleLinks({ vendor, game, screen, value, onChange, autoSelectAll=false }: {vendor:number|null;game:number;screen:number|null;value:number[];onChange:(ids:number[])=>void;autoSelectAll?:boolean}) {
  const [rows,setRows]=useState<PhysicalConsole[]>([]),[error,setError]=useState(""),[reload,setReload]=useState(0)
  const [sizeDraft,setSizeDraft]=useState<Record<number,string>>({}),[savingSize,setSavingSize]=useState<number|null>(null),[note,setNote]=useState("")
  // Standard station labels (PS 01, PC 02…) first; the machine name stays as secondary text.
  const { labelFor } = useStationLabels()
  useEffect(()=>{const abort=new AbortController();setError("");if(vendor&&game)fetch(`${BOOKING_URL}/api/vendor/${vendor}/desk-consoles/${game}`,{headers:creditAuthHeaders(),signal:abort.signal}).then(async r=>{const d=await r.json();if(!r.ok)throw Error(d.error||"Unable to load consoles");if(!abort.signal.aborted)setRows(d)}).catch(e=>{if(!abort.signal.aborted)setError(e.message)});return()=>abort.abort()},[vendor,game,reload])
  // A TV size on the card only allows consoles with that size: say so and offer the fix instead of failing on save.
  const mismatched=mismatchedConsoleIds(rows,value,screen)
  const eligible=(row:PhysicalConsole)=>!screen||row.screen_size_inches===screen
  const eligibleIds=rows.filter(eligible).map(row=>row.id)
  const allSelected=eligibleIds.length>0&&eligibleIds.every(id=>value.includes(id))
  async function saveSize(row:PhysicalConsole){
    const raw=(sizeDraft[row.id]??"").trim()
    const next=raw===""?null:Number(raw)
    if(next===row.screen_size_inches||(next!==null&&(!Number.isInteger(next)||next<1||next>1000))){setSizeDraft(d=>{const n={...d};delete n[row.id];return n});return}
    setSavingSize(row.id);setNote("")
    try{
      const r=await fetch(`${DASHBOARD_URL}/api/vendor/${vendor}/console-screen-sizes`,{method:"PUT",headers:creditAuthHeaders(),body:JSON.stringify({sizes:{[row.id]:next}})})
      const d=await r.json().catch(()=>({}))
      if(!r.ok)throw Error(d.error||"Could not save the TV size.")
      setRows(list=>list.map(item=>item.id===row.id?{...item,screen_size_inches:next}:item))
      setSizeDraft(d=>{const n={...d};delete n[row.id];return n})
      setNote(`${labelFor(row.id,row.name)} TV size saved.`)
    }catch(e){setNote(e instanceof Error?e.message:"Could not save the TV size.")}
    finally{setSavingSize(null)}
  }
  async function useSizeForAll(size:number){
    const targets=rows.filter(row=>!row.screen_size_inches)
    if(!targets.length)return
    setSavingSize(-1);setNote("")
    try{
      const r=await fetch(`${DASHBOARD_URL}/api/vendor/${vendor}/console-screen-sizes`,{method:"PUT",headers:creditAuthHeaders(),body:JSON.stringify({sizes:Object.fromEntries(targets.map(row=>[row.id,size]))})})
      const d=await r.json().catch(()=>({}))
      if(!r.ok)throw Error(d.error||"Could not save TV sizes.")
      setRows(list=>list.map(item=>item.screen_size_inches?item:{...item,screen_size_inches:size}))
      setNote(`TV size ${size}″ saved for ${targets.length} console${targets.length>1?"s":""}.`)
    }catch(e){setNote(e instanceof Error?e.message:"Could not save TV sizes.")}
    finally{setSavingSize(null)}
  }
  const missingSize=rows.filter(row=>!row.screen_size_inches).length
  // New cards start with every matching station ticked, so nobody saves a card that no station can use.
  const [autoDone,setAutoDone]=useState(false)
  useEffect(()=>{if(autoSelectAll&&!autoDone&&rows.length&&!value.length&&eligibleIds.length){setAutoDone(true);onChange(eligibleIds)}},[autoSelectAll,autoDone,rows,value.length,eligibleIds,onChange])

  return <fieldset className="space-y-3 rounded-md border p-3"><legend className="px-1 text-sm font-medium">Which stations use this rate?</legend>
    <p className="text-xs text-muted-foreground">{screen?`Only stations with a ${screen}″ TV can use this card. Fix a station's TV size right here if it is wrong.`:"Tick the stations where staff can sell this rate. Leave TV size empty above to allow any TV."}</p>
    {error&&<div role="alert" className="flex items-center gap-2 text-xs text-red-500">{error}<button type="button" className="underline" onClick={()=>setReload(n=>n+1)}>Retry</button></div>}
    {screen&&missingSize>0&&<div className="flex flex-wrap items-center gap-2 rounded-md bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
      {missingSize} station{missingSize>1?"s have":" has"} no TV size saved, so {missingSize>1?"they":"it"} can&apos;t use a {screen}″ card.
      <button type="button" disabled={savingSize!==null} className="rounded border border-amber-400/40 px-2 py-0.5 font-medium hover:bg-amber-500/20" onClick={()=>useSizeForAll(screen)}>Set {missingSize>1?"them all":"it"} to {screen}″</button>
    </div>}
    {mismatched.length>0&&<div role="alert" className="flex flex-wrap items-center gap-2 rounded-md bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
      {mismatched.map(id=>labelFor(id,`#${id}`)).join(", ")} {mismatched.length>1?"are":"is"} linked but {mismatched.length>1?"don't":"doesn't"} have a {screen}″ TV. Fix the TV size below, or
      <button type="button" className="rounded border border-amber-400/40 px-2 py-0.5 font-medium hover:bg-amber-500/20" onClick={()=>onChange(value.filter(id=>!mismatched.includes(id)))}>unlink {mismatched.length>1?"them":"it"}</button>
    </div>}
    {eligibleIds.length>0&&<div className="flex flex-wrap items-center gap-2">
      <button type="button" className="rounded-md border px-3 py-1.5 text-xs hover:bg-muted" onClick={()=>onChange(allSelected?value.filter(id=>!eligibleIds.includes(id)):[...new Set([...value,...eligibleIds])])}>
        {allSelected?"Untick all":screen?`Tick all ${screen}″ stations (${eligibleIds.length})`:`Tick all stations (${eligibleIds.length})`}
      </button>
      <span className="text-xs text-muted-foreground">{value.length} of {rows.length} linked</span>
    </div>}
    <div className="space-y-3">{consolesBySize(rows).map(group=><div key={String(group.size)} className="space-y-1.5">
      <p className="text-xs font-medium text-muted-foreground">{group.size?`${group.size}″ TV`:"No TV size saved"} · {group.consoles.length}</p>
      <div className="grid gap-1.5 sm:grid-cols-2">{group.consoles.map(row=>{const ok=eligible(row);const draft=sizeDraft[row.id];return <div key={row.id} className={`flex items-center gap-2 rounded-md border px-2 py-1.5 text-sm ${value.includes(row.id)?"border-primary/50 bg-primary/5":"border-border"} ${ok?"":"opacity-70"}`}>
        <label className="flex min-w-0 flex-1 items-center gap-2"><input type="checkbox" aria-label={`Link ${labelFor(row.id,row.name)}`} checked={value.includes(row.id)} disabled={!ok&&!value.includes(row.id)} onChange={e=>onChange(e.target.checked?[...value,row.id]:value.filter(id=>id!==row.id))}/>
          <span className="font-semibold">{labelFor(row.id,row.name)}</span><span className="truncate text-xs text-muted-foreground">{row.name}</span></label>
        <label className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground" title="TV size in inches">
          <input aria-label={`${labelFor(row.id,row.name)} TV size in inches`} type="number" min={1} max={1000} step={1} inputMode="numeric" placeholder="TV" disabled={savingSize!==null}
            className={`h-7 w-14 rounded border bg-background px-1 text-right tabular-nums ${!ok?"border-amber-500/60":""}`}
            value={draft??(row.screen_size_inches??"")} onChange={e=>setSizeDraft(d=>({...d,[row.id]:e.target.value}))}
            onBlur={()=>{if(draft!==undefined)void saveSize(row)}} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();(e.target as HTMLInputElement).blur()}}}/>″
        </label>
      </div>})}</div>
    </div>)}</div>
    {note&&<p role="status" className="text-xs text-muted-foreground">{note}</p>}
    {!error&&!rows.length&&<p className="text-xs text-muted-foreground">No stations of this type yet. Add them in Console Management first.</p>}
  </fieldset>
}
export function ConsoleRateLinks({vendor,consoleId}:{vendor:number|null;consoleId:number}) {
  const [revision,refresh]=useState(0),[status,setStatus]=useState(""),[busy,setBusy]=useState(false)
  const {cards,error}=useDeskCards(vendor,revision)
  const [games,setGames]=useState<number[]>([])
  useEffect(()=>{const abort=new AbortController();if(vendor)fetch(`${BOOKING_URL}/api/vendor/${vendor}/desk-console-games/${consoleId}`,{headers:creditAuthHeaders(),signal:abort.signal}).then(async r=>{if(!r.ok)throw Error("Unable to load console rates");return r.json()}).then(d=>{if(!abort.signal.aborted)setGames(d)}).catch(e=>{if(!abort.signal.aborted)setStatus(e.message)});return()=>abort.abort()},[vendor,consoleId])
  return <section className="space-y-2 rounded border p-3"><h3 className="text-sm font-medium">Rate cards</h3><p className="text-xs text-muted-foreground">Links save immediately. Save TV size changes before linking a matching card.</p>{cards.filter(c=>games.includes(c.game_id)&&!c.archived).map(card=><label key={`${card.game_id}-${card.profile}`} className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={busy} checked={(card.definition.console_ids||[]).includes(consoleId)} onChange={async e=>{const ids=card.definition.console_ids||[];const next=e.target.checked?[...ids,consoleId]:ids.filter(id=>id!==consoleId);setBusy(true);setStatus("");try{const r=await fetch(`${BOOKING_URL}/api/vendor/${vendor}/desk-rates`,{method:"PUT",headers:creditAuthHeaders(),body:JSON.stringify({game_id:card.game_id,profile:card.profile,revision:card.revision,definition:{...card.definition,console_ids:next}})});const d=await r.json();if(!r.ok)throw Error(d.error||"Unable to save link");refresh(n=>n+1);setStatus("Console rate link saved.")}catch(e){setStatus(e instanceof Error?e.message:"Unable to save link")}finally{setBusy(false)}}}/>{rateLabel(card)}</label>)}{(error||status)&&<p role="status" className="text-xs">{error||status}</p>}</section>
}
