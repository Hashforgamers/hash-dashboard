import axios, { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from "axios"
import { gatewayFetch } from "@/lib/api-gateway"

/** Axios adapter that sends the finished request through the scrambled gateway. */
export async function gatewayAdapter(config: InternalAxiosRequestConfig, send: typeof fetch): Promise<AxiosResponse> {
  const headers: Record<string, string> = {}
  Object.entries(config.headers.toJSON()).forEach(([name, value]) => {
    if (value != null && typeof value !== "object" && value !== false) headers[name] = String(value)
  })
  const res = await gatewayFetch(axios.getUri(config), {
    method: String(config.method || "get").toUpperCase(), headers, body: config.data ?? undefined,
    signal: (config.signal as AbortSignal | undefined) ?? (config.timeout ? AbortSignal.timeout(config.timeout) : undefined),
  }, send).catch((error) => {
    if (error?.name === "TimeoutError") throw new AxiosError(`timeout of ${config.timeout}ms exceeded`, AxiosError.ECONNABORTED, config, {})
    if (config.signal?.aborted) throw new axios.CanceledError(undefined, AxiosError.ERR_CANCELED, config, {})
    throw new AxiosError("Network Error", AxiosError.ERR_NETWORK, config, {})
  })
  const responseHeaders: Record<string, string> = {}
  res.headers.forEach((value, name) => { responseHeaders[name] = value })
  const response = { data: await res.text(), status: res.status, statusText: res.statusText, headers: responseHeaders, config, request: {} }
  if (!config.validateStatus || config.validateStatus(res.status)) return response
  throw new AxiosError(`Request failed with status code ${res.status}`,
    res.status >= 500 ? AxiosError.ERR_BAD_RESPONSE : AxiosError.ERR_BAD_REQUEST, config, {}, response)
}
