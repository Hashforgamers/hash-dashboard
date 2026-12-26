# Public demo: demo.hashforgamers.com

The same source runs two deployments:

| Site | Vercel project | `NEXT_PUBLIC_DEMO_MODE` |
| --- | --- | --- |
| dashboard.hashforgamers.com | existing project | unset (real dashboard) |
| demo.hashforgamers.com | new project, e.g. `hash-dashboard-demo` | `true` |

## What demo mode does (`lib/demo.ts`)

- **Login:** one "Try Demo" button (`app/components/auth/demo-login.tsx`). It calls
  `POST {LOGIN_URL}/api/auth/demo-login`, which needs no credentials and returns the demo
  cafes and a 2-hour demo token. On the cafe screen, `/api/validatePin` is sent with
  `Authorization: Bearer <demo token>` and the owner PIN `0000`, shown as a hint.
- **No writes leave the browser:** `lib/network-runtime.ts` answers every
  POST/PUT/PATCH/DELETE (fetch wrapper and axios) from a sessionStorage overlay
  (`hash_demo_overlay_v1`) with a success JSON that echoes the body, so the UI reacts.
  Three read-only POSTs still go out: `getSlotsBatch`, `flex-booking/quote` and
  `bookings/pricing-preview`, as do the two demo auth calls. The backends refuse any
  demo-token write anyway (`403 {"demo": true}`).
- **Staff:** `lib/access-api.ts` keeps visitor-created staff, their PINs and role
  permissions in sessionStorage. The owner session is made in the browser, so
  `/access/session/owner` is never called and no staff-session row is written. Browser-made
  staff tokens are swapped for the demo token before any request is sent.
- **Banner:** a "Demo mode: nothing is saved" banner with a link to the PS TV demo
  (https://hash-ps-tv.vercel.app).
- Without `NEXT_PUBLIC_DEMO_MODE=true` none of this is active.

## Deploy steps

1. **Backends first.** Merge and deploy `feature/public-demo` in hfg-login-service (demo-login),
   hfg-dashboard-service, hfg-booking, hfg-user-onboard and hfg-onboard. Their defaults
   already fit: `DEMO_VENDOR_IDS=41,98`, `DEMO_ACCOUNT_ID=17`, `DEMO_OWNER_PIN=0000`,
   `DEMO_ALLOWED_ORIGINS=https://demo.hashforgamers.com`.
2. **Vercel project.** Vercel → Add New → Project → import `Hashforgamers/hash-dashboard`, with
   the same framework and build settings as the real dashboard. Production branch: `main`.
3. **Environment variables (Production).** Copy every `NEXT_PUBLIC_*` value from the real
   dashboard project (`NEXT_PUBLIC_DASHBOARD_URL`, `NEXT_PUBLIC_LOGIN_URL`,
   `NEXT_PUBLIC_BOOKING_URL`, `NEXT_PUBLIC_VENDOR_ONBOARD`, `NEXT_PUBLIC_USER_ONBOARD`,
   `NEXT_PUBLIC_SOCKET_DASHBOARD_URL`, ...). All of them must be `https://` URLs. Then add:
   - `NEXT_PUBLIC_DEMO_MODE=true`
   - `NEXT_PUBLIC_DEMO_OWNER_PIN=0000` (optional; it must match the login service's `DEMO_OWNER_PIN`)
   Don't add any server secret: the demo needs none, and `NEXT_PUBLIC_*` values ship to browsers.
4. **Domain.** In the project, go to Settings → Domains → add `demo.hashforgamers.com`. In DNS for
   hashforgamers.com, add `CNAME demo → cname.vercel-dns.com` (or the record Vercel shows),
   then wait for Vercel to issue the certificate.
5. **CORS on the backends.** If a backend restricts `CORS_ALLOWED_ORIGINS`, add
   `https://demo.hashforgamers.com`. To try a Vercel preview URL, add it to
   `DEMO_ALLOWED_ORIGINS` on every backend, since demo tokens from other origins are refused.
6. **Check:** open the site, click Try Demo, pick a cafe and enter PIN 0000. Edit something:
   the banner counter should go up, and the Network tab should show no POST/PUT/PATCH/DELETE
   going to the APIs.

## Same-origin API proxy

Set `NEXT_PUBLIC_API_PROXY=true` on the demo Vercel project. The browser then calls
`/api/hfg/<service>/...` on demo.hashforgamers.com and `middleware.ts` forwards to
the backend (`dashboard`, `login`, `booking`, `onboard`, `user`), so DevTools never
shows the onrender hosts. The socket (`NEXT_PUBLIC_SOCKET_DASHBOARD_URL`) stays
direct, since Vercel can't proxy websockets.

Set `DEMO_PROXY_SECRET` (server-only, no `NEXT_PUBLIC_` prefix) to the same random
value here and on all five backends. The proxy sends the visitor's IP in
`X-Hash-Client-IP` with that secret, so the backends' per-IP demo limits count the
visitor and not Vercel. Without a matching secret the header is ignored.

## Scrambled API gateway

On by default in every production build that knows the five backend addresses, on the demo
and on the real dashboard. Each backend call is sealed with AES-256-GCM in the browser and
sent as `POST /api/g`, so the Network tab shows only `/api/g` with unreadable bytes both
ways. `app/api/g/route.ts` (Edge runtime) opens it, forwards it to the right backend with
the caller's `Authorization`, gzips and seals the answer. `lib/gateway-wire.ts` holds the
format.

`scripts/gateway-env.mjs` makes a new key pair for each build, so there is no secret to
store. A page from an older build gets 409 with the new public key and resends the call once.

- `NEXT_PUBLIC_API_GATEWAY=false` turns it off after a redeploy.
- `GATEWAY_*_URL` (server only) win over the `NEXT_PUBLIC_*` addresses.
- `GATEWAY_PRIVATE_KEY` (base64 PEM) pins the key pair. Not needed.
- `DEMO_PROXY_SECRET`, the same value as on the backends, passes on the visitor's IP.
- Uploads above 4 MB use the plain `/api/hfg` proxy, because Vercel limits function bodies.
- Vercel can't proxy websockets, so the live updates socket goes straight to
  `NEXT_PUBLIC_SOCKET_DASHBOARD_URL`. Point that at `https://live.hashforgamers.com` (a custom
  domain on the hfg-dashboard Render service) to keep the onrender name out of DevTools. Its
  messages are sealed too: `lib/live-socket.ts` here, `app/services/sealed_websocket.py` there.

**This is obfuscation, not security.** The browser holds the key, so anyone can read their
own traffic with a debugger. What protects the APIs is on the servers: signed tokens,
permission checks, the demo guard and rate limits.

## Demo shift

The cash drawer shift is kept in the tab's sessionStorage in demo mode
(`lib/demo-shift.ts`), so Start shift, cash drops, handover and End shift work
without reaching a backend.
