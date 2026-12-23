// lib/api.ts
import { DASHBOARD_URL } from "@/src/config/env"
import { httpJson } from "@/lib/http-client"

export interface ApiResponse<T = any> {
  success?: boolean
  status?: string
  data?: T
  message?: string
  error?: string
}

function subscriptionAuthHeaders(): Record<string, string> {
  if (typeof window === "undefined") return {}
  const token = localStorage.getItem("rbac_access_token_v1") || localStorage.getItem("jwtToken")
  return token ? { Authorization: `Bearer ${token}` } : {}
}

export async function apiCall<T = any>(
  endpoint: string,
  options?: RequestInit
): Promise<ApiResponse<T> & T> {
  try {
    const separator = endpoint.includes('?') ? '&' : '?'
    const url = `${DASHBOARD_URL}${endpoint}${separator}t=${Date.now()}`
    
    const method = (options?.method || "GET").toUpperCase()
    const baseHeaders: Record<string, string> = subscriptionAuthHeaders()
    if (method !== "GET" && method !== "HEAD") {
      baseHeaders["Content-Type"] = "application/json"
    }

    const data = await httpJson<ApiResponse<T> & T>(url, {
      ...options,
      headers: {
        ...baseHeaders,
        ...(options?.headers || {}),
      },
      cache: "no-store",
      credentials: "omit",
      timeoutMs: 12_000,
      retries: method === "GET" ? 2 : 0,
      retryDelayMs: 300,
      dedupe: method === "GET",
      dedupeKey: `${method}:${url}`,
    })
    return data
  } catch (error: any) {
    console.error("API call failed:", endpoint, error)
    
    // ✅ Better error messages
    if (error.message.includes("Failed to fetch")) {
      throw new Error("Network error. Please check your connection.")
    }
    
    throw error
  }
}

// Subscription API calls
export const subscriptionApi = {
  // Check if subscription is active
  checkStatus: async (vendorId: number) => {
    const url = `${DASHBOARD_URL}/api/vendors/${vendorId}/subscription/status?t=${Date.now()}`
    return httpJson(url, {
      headers: subscriptionAuthHeaders(),
      cache: "no-store",
      credentials: "omit",
      timeoutMs: 10_000,
      retries: 2,
      retryDelayMs: 250,
      dedupe: true,
      dedupeKey: `GET:${url}`,
    })
  },

  // Get subscription details
  getSubscription: (vendorId: number) =>
    apiCall(`/api/vendors/${vendorId}/subscription/`),

  // Stay on a plan that is no longer sold
  keepPlan: (vendorId: number) =>
    apiCall(`/api/vendors/${vendorId}/subscription/plan-choice`, {method: "POST", body: JSON.stringify({choice: "keep"})}),

  // Get all packages
  // Flask route is registered on /api/packages/ (with trailing slash).
  // Hitting /api/packages can return 308 HTML redirect in some envs.
  getPackages: () => apiCall("/api/packages/"),

  // Create Razorpay order
  createOrder: (
    vendorId: number,
    packageCode: string,
    action: "new" | "renew" = "new",
    billingCycle: "monthly" | "quarterly" | "yearly" = "monthly"
  ) =>
    apiCall(`/api/vendors/${vendorId}/subscription/create-order`, {
      method: "POST",
      body: JSON.stringify({ package_code: packageCode, action, billing_cycle: billingCycle }),
    }),

  // Verify payment and activate subscription
  verifyPayment: (
    vendorId: number,
    paymentData: {
      razorpay_order_id: string
      razorpay_payment_id: string
      razorpay_signature: string
      package_code: string
      action: "new" | "renew"
      billing_cycle?: "monthly" | "quarterly" | "yearly"
    }
  ) =>
    apiCall(`/api/vendors/${vendorId}/subscription/verify-payment`, {
      method: "POST",
      body: JSON.stringify(paymentData),
    }),

  checkPayment: (vendorId: number, orderId: string) =>
    apiCall(`/api/vendors/${vendorId}/subscription/check-payment/${encodeURIComponent(orderId)}`),

  // Get subscription history
  getHistory: (vendorId: number) =>
    apiCall(`/api/vendors/${vendorId}/subscription/history`),
}
