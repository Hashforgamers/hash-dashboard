// src/config/env.ts
// NEXT_PUBLIC_API_PROXY=true sends API calls through this site's own domain
// (see middleware.ts), so the backend hosts never show in the browser.
// NEXT_PUBLIC_API_GATEWAY=true goes further: calls are sealed and sent to /api/g
// (lib/api-gateway.ts), so the network tab shows neither hosts nor paths.
export const API_PROXY = process.env.NEXT_PUBLIC_API_PROXY === "true" || process.env.NEXT_PUBLIC_API_GATEWAY === "true";
export const DASHBOARD_URL = API_PROXY ? "/api/hfg/dashboard" : process.env.NEXT_PUBLIC_DASHBOARD_URL!;
export const LOGIN_URL = API_PROXY ? "/api/hfg/login" : process.env.NEXT_PUBLIC_LOGIN_URL!;
export const USER_ONBOARD_URL = API_PROXY ? "/api/hfg/user" : process.env.NEXT_PUBLIC_USER_ONBOARD!;
export const VENDOR_ONBOARD_URL = API_PROXY ? "/api/hfg/onboard" : process.env.NEXT_PUBLIC_VENDOR_ONBOARD!;
export const BOOKING_URL = API_PROXY ? "/api/hfg/booking" : process.env.NEXT_PUBLIC_BOOKING_URL!;
export const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_DASHBOARD_URL!;
export const RAZORPAY_KEY_ID = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || "rzp_test_viVAhwtbVdu1X4";
export const ANDROID_APK_URL = process.env.NEXT_PUBLIC_ANDROID_APK_URL || "";
