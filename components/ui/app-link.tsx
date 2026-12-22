import NextLink from "next/link"
import type { ComponentPropsWithoutRef } from "react"
import { forwardRef } from "react"

/**
 * next/link, but without preloading every link on screen. Each preload is a billed Vercel CDN
 * request, and the sidebar alone has over 15 links on every page. Pass prefetch to opt back in.
 */
const AppLink = forwardRef<HTMLAnchorElement, ComponentPropsWithoutRef<typeof NextLink>>(
  function AppLink({ prefetch = false, ...props }, ref) {
    return <NextLink ref={ref} prefetch={prefetch} {...props} />
  },
)

export default AppLink
