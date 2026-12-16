// HTTP client for the Console Lock / PS TV routes on the dashboard backend.
// The global axios interceptor only attaches the login token to *.hashforgamers
// hosts, and DASHBOARD_URL is the onrender.com backend, so plain axios calls
// went out without Authorization and got 401. Send the same token PC Kiosk's
// cafeCall uses (RBAC access token, falling back to the login token).
import axios from "axios"

export function tvAuthToken(storage: Pick<Storage, "getItem"> | null = typeof window === "undefined" ? null : window.localStorage) {
  if (!storage) return null
  return storage.getItem("rbac_access_token_v1") || storage.getItem("jwtToken") || null
}

export const tvHttp = axios.create()
tvHttp.interceptors.request.use((config) => {
  const token = tvAuthToken()
  if (token && config.headers && !config.headers.Authorization) config.headers.Authorization = `Bearer ${token}`
  return config
})
