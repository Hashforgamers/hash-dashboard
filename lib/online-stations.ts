/** Settings > Stations open for booking. The rules themselves live in hfg-booking (services/online_consoles.py). */
export type StationType = {
  game_id: number
  name: string
  /** Most that can be booked online at once. null: all of them, also ones added later. */
  online_limit: number | null
  stations: { console_id: number; name: string; out_of_service: boolean }[]
}

export function onlineChoices(game: StationType) {
  const total = game.stations.length
  const fewer = Array.from({ length: Math.max(total - 1, 0) }, (_, i) => total - 1 - i)
  // A limit saved before stations were removed can be above today's total.
  if (game.online_limit !== null && game.online_limit >= total && game.online_limit > 0) fewer.unshift(game.online_limit)
  return [
    { value: "all", label: `All ${total}` },
    ...fewer.map(n => ({ value: String(n), label: `${n} of ${total}` })),
    { value: "0", label: "None" },
  ]
}

/** What gamers see now, in one line. */
export function onlineSummary(game: StationType) {
  const total = game.stations.length
  const broken = game.stations.filter(s => s.out_of_service).length
  const online = Math.min(game.online_limit ?? total, total - broken)
  const repair = broken ? `, ${broken} out of service` : ""
  if (game.online_limit === 0) return `Hidden from the app and website${repair}`
  return `${online} of ${total} open on the app and website${repair}`
}

/** What still happens on a station after it is taken out of service. Empty when nothing does. */
export function stationNote(name: string, inSession: boolean, upcoming: number) {
  if (!inSession && !upcoming) return ""
  const parts = [
    inSession ? "The session running on it continues." : "",
    upcoming ? `${upcoming} upcoming ${upcoming === 1 ? "booking is" : "bookings are"} on it. Move ${upcoming === 1 ? "it" : "them"} to another station.` : "",
  ]
  return [`${name} is out of service.`, ...parts].filter(Boolean).join(" ")
}
