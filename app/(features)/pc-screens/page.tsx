import { redirect } from "next/navigation"

/** Short link into the PC Kiosk hub. */
export default function Page() {
  redirect("/pc-kiosk?tab=screens")
}
