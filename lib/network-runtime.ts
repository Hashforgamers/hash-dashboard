"use client"

import axios, { AxiosError } from "axios"
import { refuseInViewOnly } from "@/lib/view-only-axios"
import { gatewayFetch, isGatewayUrl } from "@/lib/api-gateway"
import { ensureFreshLoginToken, getPreferredAuthToken, refreshLoginToken, renewRequestAuthorization, shouldAttachAuth } from "@/lib/auth-session"
import { viewOnlyRefusal } from "@/lib/view-only"
import { demoInstagramAnswer, demoJsonResponse, isLocalDemoToken, recordDemoWrite, shouldInterceptWrite } from "@/lib/demo"

const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504])

declare global {
  interface Window {
    __hashNetworkRuntimeInstalled?: boolean
    __hashOriginalFetch?: typeof window.fetch
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function withTimeoutSignal(timeoutMs: number, originalSignal?: AbortSignal | null) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(new Error("Request timeout")), timeoutMs)

  const onAbort = () => controller.abort(originalSignal?.reason || new Error("Request aborted"))
  if (originalSignal) {
    if (originalSignal.aborted) {
      controller.abort(originalSignal.reason || new Error("Request aborted"))
    } else {
      originalSignal.addEventListener("abort", onAbort, { once: true })
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timeout)
      if (originalSignal) originalSignal.removeEventListener("abort", onAbort)
    },
  }
}

// Demo staff sessions use browser-made tokens; the servers only know the demo login.
function demoAuthorization(value: string) {
  const token = value.replace(/^Bearer /, "")
  if (!isLocalDemoToken(token)) return value
  const login = localStorage.getItem("jwtToken")
  return login ? `Bearer ${login}` : value
}

function shouldRetry(status?: number) {
  if (typeof status !== "number") return false
  return RETRYABLE_STATUS.has(status)
}

export function installNetworkRuntime() {
  if (typeof window === "undefined") return
  if (window.__hashNetworkRuntimeInstalled) return
  window.__hashNetworkRuntimeInstalled = true

  const originalFetch = window.fetch.bind(window)
  window.__hashOriginalFetch = originalFetch
  // Encrypted gateway mode: backend calls are sealed and posted to /api/g.
  const send = async (input: RequestInfo | URL, init: RequestInit, url: string) => {
    if (!isGatewayUrl(url)) return originalFetch(input, init)
    const body = init.body ?? (input instanceof Request && !["GET", "HEAD"].includes(input.method) ? await input.clone().text() : undefined)
    return gatewayFetch(url, { ...init, body }, originalFetch)
  }
  const defaultTimeoutMs = 12_000
  const getRetries = 1

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl =
      typeof input === "string"
        ? input
        : input instanceof URL
        ? input.toString()
        : input.url
    const method = ((init?.method || (input instanceof Request ? input.method : "GET")) || "GET").toUpperCase()
    const retries = method === "GET" || method === "HEAD" ? getRetries : 0
    const skipAuthRefresh = (new Headers(init?.headers || undefined)).get("X-Skip-Auth-Refresh") === "1"

    // View only (owner watching a staff member's shift): writes are refused here, never sent.
    const refusal = viewOnlyRefusal(method, rawUrl, init?.body)
    if (refusal) return new Response(JSON.stringify(refusal), { status: 403, headers: { "Content-Type": "application/json" } })
    // Public demo: Instagram/Meta reads as "not connected" and is never sent.
    const instagram = demoInstagramAnswer(rawUrl)
    if (instagram) return demoJsonResponse(instagram.body, instagram.status)
    // Public demo: writes are answered from the sessionStorage overlay, never sent.
    if (shouldInterceptWrite(method, rawUrl)) {
      return demoJsonResponse(recordDemoWrite(method, rawUrl, init?.body ?? null))
    }

    for (let attempt = 0; attempt <= retries; attempt += 1) {
      const requestHeaders = new Headers(input instanceof Request ? input.headers : undefined)
      const initHeaders = new Headers(init?.headers || undefined)
      initHeaders.forEach((value, key) => requestHeaders.set(key, value))
      if (!requestHeaders.has("X-Client-Source")) {
        requestHeaders.set("X-Client-Source", "dashboard")
      }
      if (!requestHeaders.has("Authorization") && shouldAttachAuth(rawUrl)) {
        await ensureFreshLoginToken(90)
        const token = getPreferredAuthToken()
        if (token) {
          requestHeaders.set("Authorization", `Bearer ${token}`)
        }
      }

      if (!skipAuthRefresh && requestHeaders.has("Authorization")) {
        requestHeaders.set("Authorization", await renewRequestAuthorization(requestHeaders.get("Authorization")!))
      }
      if (requestHeaders.has("Authorization")) {
        requestHeaders.set("Authorization", demoAuthorization(requestHeaders.get("Authorization")!))
      }
      // httpJson owns its timeout and cancellation. Do not shorten a booking's
      // explicit deadline with the global fallback used for raw fetch callers.
      const requestedTimeout = (init as (RequestInit & { timeoutMs?: number }) | undefined)?.timeoutMs
      const timeoutMs = typeof requestedTimeout === "number" && Number.isFinite(requestedTimeout) && requestedTimeout > 0
        ? requestedTimeout : defaultTimeoutMs
      const { signal, cleanup } = withTimeoutSignal(timeoutMs, init?.signal || (input instanceof Request ? input.signal : null))
      try {
        const response = await send(input, {
          ...init,
          method,
          headers: requestHeaders,
          signal,
        }, rawUrl)
        if (response.status === 401 && !skipAuthRefresh && shouldAttachAuth(rawUrl) && requestHeaders.get("Authorization") === `Bearer ${localStorage.getItem("jwtToken")}`) {
          const refreshed = await refreshLoginToken("401")
          if (refreshed) {
            requestHeaders.set("Authorization", `Bearer ${refreshed}`)
            const retryResponse = await send(input, {
              ...init,
              method,
              headers: requestHeaders,
              signal,
            }, rawUrl)
            return retryResponse
          }
        }
        if (attempt < retries && shouldRetry(response.status)) {
          await sleep(250 + Math.floor(Math.random() * 120))
          continue
        }
        return response
      } catch (error) {
        if (attempt >= retries) throw error
        await sleep(250 + Math.floor(Math.random() * 120))
      } finally {
        cleanup()
      }
    }

    return send(input, init || {}, rawUrl)
  }

  axios.defaults.timeout = 12_000
  axios.defaults.withCredentials = false
  axios.defaults.headers.common["X-Client-Source"] = "dashboard"
  axios.interceptors.request.use(async (config) => {
    const url = String(config.url || "")
    const method = String(config.method || "get").toUpperCase()
    const fullUrl = /^https?:/i.test(url) ? url : `${config.baseURL || ""}${url}`
    refuseInViewOnly(config)
    const instagram = demoInstagramAnswer(fullUrl)
    if (instagram) {
      config.adapter = async (cfg) => ({
        data: instagram.body, status: instagram.status, statusText: "", headers: { "x-demo-mode": "1" }, config: cfg, request: {},
      })
      config.validateStatus = () => instagram.status < 400
      return config
    }
    if (shouldInterceptWrite(method, fullUrl)) {
      // Public demo: answer locally; the adapter replaces the network call.
      config.adapter = async (cfg) => ({
        data: recordDemoWrite(method, fullUrl, cfg.data ?? null),
        status: 200,
        statusText: "OK",
        headers: { "x-demo-mode": "1" },
        config: cfg,
        request: {},
      })
      return config
    }
    if (isGatewayUrl(fullUrl)) {
      // Runs after every interceptor, so the final headers (auth included) are sealed.
      config.adapter = async (cfg) => {
        const target = axios.getUri(cfg)
        const headers: Record<string, string> = {}
        Object.entries((cfg.headers as any)?.toJSON?.() ?? cfg.headers ?? {}).forEach(([name, value]) => {
          if (value != null && typeof value !== "object") headers[name] = String(value)
        })
        const res = await gatewayFetch(target, {
          method: String(cfg.method || "get").toUpperCase(), headers,
          body: cfg.data == null ? undefined : typeof cfg.data === "string" ? cfg.data : JSON.stringify(cfg.data),
          signal: (cfg.signal as AbortSignal | undefined) ?? (cfg.timeout ? AbortSignal.timeout(cfg.timeout) : undefined),
        }, originalFetch)
        const text = await res.text()
        let data: unknown = text
        if ((res.headers.get("content-type") || "").includes("json") && text) {
          try { data = JSON.parse(text) } catch { /* keep the text */ }
        }
        const responseHeaders: Record<string, string> = {}
        res.headers.forEach((value, name) => { responseHeaders[name] = value })
        const response = { data, status: res.status, statusText: res.statusText, headers: responseHeaders, config: cfg, request: {} }
        const ok = cfg.validateStatus ? cfg.validateStatus(res.status) : res.status >= 200 && res.status < 300
        if (!ok) {
          throw new AxiosError(`Request failed with status code ${res.status}`,
            res.status >= 500 ? AxiosError.ERR_BAD_RESPONSE : AxiosError.ERR_BAD_REQUEST, cfg as any, {}, response as any)
        }
        return response as any
      }
    }
    if (config.headers && !config.headers.Authorization && shouldAttachAuth(url)) {
      await ensureFreshLoginToken(90)
      const token = getPreferredAuthToken()
      if (token) {
        config.headers.Authorization = `Bearer ${token}`
      }
    }
    if (config.headers?.Authorization) {
      config.headers.Authorization = demoAuthorization(await renewRequestAuthorization(String(config.headers.Authorization)))
    }
    return config
  })

  axios.interceptors.response.use(
    (response) => response,
    async (error) => {
      const config = error?.config as any
      if (!config) return Promise.reject(error)

      const method = String(config.method || "get").toUpperCase()
      const retryableMethod = method === "GET" || method === "HEAD"
      const retryCount = Number(config.__retryCount || 0)
      const maxRetries = retryableMethod ? 1 : 0
      const status = error?.response?.status

      if (status === 401 && !config.__authRetried && shouldAttachAuth(String(config.url || "")) && config.headers?.Authorization === `Bearer ${localStorage.getItem("jwtToken")}`) {
        config.__authRetried = true
        const refreshed = await refreshLoginToken("401")
        if (refreshed) {
          config.headers = config.headers || {}
          config.headers.Authorization = `Bearer ${refreshed}`
          return axios(config)
        }
      }

      if (retryCount < maxRetries && (status == null || shouldRetry(status))) {
        config.__retryCount = retryCount + 1
        await sleep(250 + Math.floor(Math.random() * 120))
        return axios(config)
      }

      return Promise.reject(error)
    }
  )
}
