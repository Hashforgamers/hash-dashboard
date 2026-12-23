import { AxiosError, type InternalAxiosRequestConfig } from "axios"
import { viewOnlyRefusal } from "@/lib/view-only"

/** Request interceptor step: throws the same error a server 403 would give, before anything is sent. */
export function refuseInViewOnly(config: InternalAxiosRequestConfig) {
  const url = String(config.url || "")
  const full = /^https?:/i.test(url) ? url : `${config.baseURL || ""}${url}`
  const refusal = viewOnlyRefusal(String(config.method || "get"), full, config.data)
  if (!refusal) return
  throw new AxiosError(refusal.message, AxiosError.ERR_BAD_REQUEST, config, {},
    { data: refusal, status: 403, statusText: "Forbidden", headers: {}, config, request: {} })
}
