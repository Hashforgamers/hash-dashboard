import { gatewayBuildEnv } from './scripts/gateway-env.mjs'

// Must run before Next collects NEXT_PUBLIC_* values. The build's worker processes inherit them.
Object.assign(process.env, gatewayBuildEnv(process.env))

let userConfig = undefined
try {
  userConfig = await import('./v0-user-next.config')
} catch (e) {
  // ignore error
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // Server only: read by app/api/g/route.ts and never referenced in browser code.
  env: { GATEWAY_BUILD_KEY: process.env.GATEWAY_BUILD_KEY },
  // Browser logs would repeat what the gateway hides.
  compiler: { removeConsole: process.env.NODE_ENV === 'production' ? { exclude: ['error', 'warn'] } : false },
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  // Tournament hosts have their own app now. Old bookmarks and emails keep working.
  async redirects() {
    const host = (process.env.ORGANIZER_URL || "https://host.hashforgamers.com").replace(/\/$/, "")
    return [{ source: "/organizer/:path*", destination: `${host}/:path*`, permanent: false }]
  },
  // Logos and icons in public/ are otherwise re-checked with the CDN on every page load.
  // Names aren't hashed, so a replaced file can take up to a day to show.
  async headers() {
    return [
      {
        source: "/:file*.(png|svg|jpg|ico|webmanifest|woff2)",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
    ]
  },
}

mergeConfig(nextConfig, userConfig)

function mergeConfig(nextConfig, userConfig) {
  if (!userConfig) {
    return
  }

  for (const key in userConfig) {
    if (
      typeof nextConfig[key] === 'object' &&
      !Array.isArray(nextConfig[key])
    ) {
      nextConfig[key] = {
        ...nextConfig[key],
        ...userConfig[key],
      }
    } else {
      nextConfig[key] = userConfig[key]
    }
  }
}

export default nextConfig
