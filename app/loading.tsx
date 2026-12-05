import { HashLoader } from "@/components/ui/hash-loader"

// Shown by Next.js while any page loads.
export default function Loading() {
  return <HashLoader fullScreen label="Loading…" />
}
