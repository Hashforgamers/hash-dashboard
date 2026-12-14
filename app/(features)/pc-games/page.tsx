import { redirect } from "next/navigation"

/** Old short link: games installed on PCs now live under Games. */
export default function Page() {
  redirect("/games?view=pcs")
}
