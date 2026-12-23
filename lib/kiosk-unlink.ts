/** What to tell staff after POST /api/vendors/<id>/pcs/unlink. The server answers 200 with
 * closed: 0 when it left the PC linked (e.g. a session is running on it) and says why. */
export function unlinkResult(data: { closed?: number; message?: string } | null | undefined) {
  if (Number(data?.closed) > 0) return { ok: true, message: "Kiosk unlinked. You can link this PC again from the kiosk app." }
  return { ok: false, message: data?.message || "This PC wasn't unlinked. End any running session on it, then try again." }
}

export function unlinkErrorText(status?: number) {
  if (status === 401) return "Your login has expired. Sign in again, then unlink the kiosk."
  if (status === 403) return "Your role can't unlink a kiosk. Ask the owner or a manager."
  return "Couldn't unlink the kiosk. Please try again."
}
