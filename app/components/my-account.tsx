"use client";
import { SubscriptionManager } from "@/app/components/subscription-manager"
import { toast } from "sonner";
import WhatsAppSettings from "./whatsapp-settings";
import OwnerSecuritySettings from "./owner-security-settings";
import { TimeFormatSettings } from "./time-format-settings";
import { TimeField } from "./time-field";

import { normalizeOperatingHours, validateOperatingDay, type OperatingDay } from "@/lib/operating-hours";
import { CafeRequests } from './cafe-requests';
import { CafeWalletWorkspace } from './cafe-wallet-workspace';
import { SettlementSummaryPanel } from "./settlement-summary-panel";
import { useState, useEffect, useRef } from "react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge, badgeVariants } from "@/components/ui/badge";
import { User, MapPin, Calendar, Clock, Mail, Phone, Lock,  FileCheck, FileText, Camera, Building2, Sparkles, Shield, BellRing, Wallet, Settings, Globe, Coffee, ImageIcon, Save , Edit,  Ghost, X, Loader2, CreditCard , DollarSign, Download, Keyboard, Activity, Receipt, LifeBuoy, QrCode } from 'lucide-react';
import { cn } from "@/lib/utils";
import Link from "next/link";
import { jwtDecode } from "jwt-decode";
import { DASHBOARD_URL } from "@/src/config/env";
import { VENDOR_ONBOARD_URL } from "@/src/config/env"
import { BOOKING_URL } from "@/src/config/env"
import { SectionSkeleton } from "@/components/ui/section-skeleton";
import { motion } from "framer-motion";
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faIndianRupeeSign } from '@fortawesome/free-solid-svg-icons'
import { OTPVerificationModal } from "./otpVerificationModal";
import { useAccess } from "@/app/context/AccessContext";
import { useApiClient } from "@/app/hooks/useApiClient";
import { CafeKeyboardShortcuts } from "@/app/components/cafe-keyboard-shortcuts";
import { CafeLocationEditor } from "@/app/components/cafe-location-editor";
import { FlexBookingSettings } from "@/app/components/flex-booking-settings";
import { UnusedTimeSettings } from "@/app/components/unused-time-settings";
import { CafeBookingLink } from "@/app/components/cafe-booking-link";
import { lengthError, nameError, phoneError, urlError } from "@/lib/validation";

/** Checks for the editable business details on Settings. */
const businessFieldError = (key: string, value: string) => {
  if (key === "displayName") return nameError(value, { label: "Display name", required: false, max: 120 });
  if (key === "phone") return phoneError(value, { required: false, landline: true });
  if (key === "website") return urlError(value);
  if (key === "address") return lengthError(value, { label: "Address", min: 10, max: 300, required: true });
  return null;
};

// Grouped the way a cafe owner thinks about them. Labels double as ?section= slugs,
// so keep them stable; PC Kiosk moved to its own page in the main nav.
const ACCOUNT_NAV_GROUPS = [
  { title: "Café profile", items: [
    { icon: Building2, label: "Business Details" },
    { icon: ImageIcon, label: "Cafe Gallery" },
    { icon: Clock, label: "Operating Hours" },
    { icon: FileCheck, label: "Verified Documents" },
    { icon: QrCode, label: "Booking Link & QR" },
  ] },
  { title: "Bookings & sessions", items: [
    { icon: Clock, label: "Session Timing" },
    { icon: QrCode, label: "Self QR & Wallet" },
  ] },
  { title: "Payments", items: [
    { icon: Settings, label: "Payment Methods" },
    { icon: DollarSign, label: "GST Setup" },
    { icon: CreditCard, label: "Bank Details" },
  ] },
  { title: "Payouts & billing", items: [
    { icon: Wallet, label: "Payout History" },
    { icon: Receipt, label: "Settlement Report" },
    { icon: Calendar, label: "Subscription Details" },
  ] },
  { title: "Team & security", items: [
    { icon: Shield, label: "Owner Security" },
    { icon: Activity, label: "Staff Activity" },
  ] },
  { title: "Preferences & help", items: [
    { icon: BellRing, label: "Notification Preferences" },
    { icon: Keyboard, label: "Keyboard Shortcuts" },
    { icon: Clock, label: "Time Format" },
    { icon: LifeBuoy, label: "Report an issue" },
  ] },
];
const ACCOUNT_SECTIONS = ACCOUNT_NAV_GROUPS.flatMap(group => group.items.map(item => item.label));
const sectionSlug = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

export function MyAccount() {
  const api = useApiClient();
  const HFG_DEFAULT_LOGO = "https://res.cloudinary.com/dxjjigepf/image/upload/v1774472024/hash_for_gamer_logo_d1v4wc.png";
  const REQUIRED_DOCUMENT_TYPES: Array<{ key: string; label: string; hint: string }> = [
    { key: "business_registration", label: "Business Registration", hint: "GST/Udyam/MSME or equivalent registration proof." },
    { key: "owner_identification_proof", label: "Owner Identification Proof", hint: "Owner KYC proof (Aadhaar/PAN/Voter/Passport)." },
    { key: "tax_identification_number", label: "Tax Identification Number", hint: "GSTIN/PAN/Tax identifier document." },
    { key: "bank_acc_details", label: "Bank Account Details", hint: "Bank first-page proof with account holder details." },
  ];
  const { activeStaff, can } = useAccess();
  const isOwnerSession = (activeStaff?.role || "owner") === "owner";
  const [cafeImages, setCafeImages] = useState<string[]>([]);
  const [page, setPage] = useState<string | null>("Business Details");
  const [notificationTab, setNotificationTab] = useState("whatsapp");
  const linkedSectionRef = useRef<string | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const linked = params.get("section");
    if (linked === "pc-kiosk") { window.location.replace("/pc-kiosk?tab=settings"); return; }
    const match = linked ? ACCOUNT_SECTIONS.find(label => sectionSlug(label) === linked) : null;
    if (match) linkedSectionRef.current = match;
    else if (window.location.hash === "#subscription") linkedSectionRef.current = "Subscription Details";
  }, []);
  useEffect(() => {
    if (!page) return;
    const url = new URL(window.location.href);
    const slug = sectionSlug(page);
    if (url.searchParams.get("section") === slug) return;
    url.searchParams.set("section", slug);
    url.hash = "";
    window.history.replaceState(window.history.state, "", url.toString());
  }, [page]);
  const prevPageRef = useRef<string | null>(null);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [vendorId, setVendorId] = useState(null);
  const [uploadMessage, setUploadMessage] = useState<string | null>(null);
  const [previewDocument, setPreviewDocument] = useState<string | null>(null);
  const [previewDocumentName, setPreviewDocumentName] = useState<string>("");
  const [previewDocumentKind, setPreviewDocumentKind] = useState<"pdf" | "image" | "file">("pdf");
  const [previewDocumentState, setPreviewDocumentState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [previewDocumentError, setPreviewDocumentError] = useState<string>("");
  const [previewDocumentFileName, setPreviewDocumentFileName] = useState<string>("document");
  const [uploadingDocumentId, setUploadingDocumentId] = useState<number | null>(null);
  const [uploadingDocumentType, setUploadingDocumentType] = useState<string | null>(null);
  const [documentActionMessage, setDocumentActionMessage] = useState<string | null>(null);
  const [cafeImageObjects, setCafeImageObjects] = useState<{id: number, url: string, public_id: string}[]>([]);


  // New state for operating hours editing
  const [editingSlot, setEditingSlot] = useState<string | null>(null);
  const [hoursData, setHoursData] = useState<OperatingDay[]>([]);
  const savedHoursRef = useRef<OperatingDay[]>([]);
  const [hoursMessage, setHoursMessage] = useState("");
  const [savingSlot, setSavingSlot] = useState<string | null>(null);

  // Add these new state variables after your existing state
const [profileImage, setProfileImage] = useState<string>("");
const [uploadingProfile, setUploadingProfile] = useState<boolean>(false);
const [profileUploadMessage, setProfileUploadMessage] = useState<string | null>(null);

// Add these state variables after your existing ones
const [editingBusinessField, setEditingBusinessField] = useState<string | null>(null);
const [businessFormData, setBusinessFormData] = useState<any>({});
const [savingBusinessField, setSavingBusinessField] = useState<string | null>(null);

// Bank Transfer Details state
const [bankDetails, setBankDetails] = useState(null);
const [loadingBank, setLoadingBank] = useState(false);
const [bankForm, setBankForm] = useState({
  accountHolderName: '',
  bankName: '',
  accountNumber: '',
  ifscCode: '',
  upiId: '',
});
const [editingBank, setEditingBank] = useState(false);
const [savingBank, setSavingBank] = useState(false);

// Payout state
const [payouts, setPayouts] = useState([]);
const [loadingPayouts, setLoadingPayouts] = useState(false);
const [payoutPage, setPayoutPage] = useState(1);
const [payoutTotalPages, setPayoutTotalPages] = useState(1);
const [notificationPrefs, setNotificationPrefs] = useState({
  app_booking_notifications_enabled: true,
  pay_at_cafe_enabled: true,
  hash_wallet_enabled: true,
  payment_gateway_enabled: true,
  pass_enabled: true,
});
const [loadingNotificationPrefs, setLoadingNotificationPrefs] = useState(false);
const [savingNotificationPrefs, setSavingNotificationPrefs] = useState(false);
const [payAtCafeAutomation, setPayAtCafeAutomation] = useState({
  auto_accept_enabled: false,
  auto_reject_enabled: false,
  auto_reject_after_minutes: 15,
});
const [loadingPayAtCafeAutomation, setLoadingPayAtCafeAutomation] = useState(false);
const [savingPayAtCafeAutomation, setSavingPayAtCafeAutomation] = useState(false);
const [subscriptionHistory, setSubscriptionHistory] = useState<any[]>([]);
const [loadingSubscriptionHistory, setLoadingSubscriptionHistory] = useState(false);
// Add these new state variables after your existing bank states
const [showPaymentDialog, setShowPaymentDialog] = useState(false);
const [selectedPaymentMethod, setSelectedPaymentMethod] = useState('bank'); // 'bank' or 'upi'
const [tempPaymentSelection, setTempPaymentSelection] = useState('bank');

// Add these state variables to your MyAccount component
const [otpModalOpen, setOtpModalOpen] = useState(false);
const [pendingPage, setPendingPage] = useState<string | null>(null);
const [verifiedPages, setVerifiedPages] = useState(new Set());

// GST setup state (moved from separate billing module into My Account)
const [gstProfile, setGstProfile] = useState({
  gst_registered: false,
  gst_enabled: false,
  gst_rate: 18,
  tax_inclusive: false,
  gstin: "",
  legal_name: "",
  state_code: "",
  place_of_supply_state_code: "",
});
const [loadingGst, setLoadingGst] = useState(false);
const [savingGst, setSavingGst] = useState(false);
const [gstMessage, setGstMessage] = useState<string | null>(null);

// Add these state variables after your existing bank states
const [paymentMethods, setPaymentMethods] = useState([]);
const [loadingPaymentMethods, setLoadingPaymentMethods] = useState(false);
const [togglingMethod, setTogglingMethod] = useState(null);
const [paymentMethodError, setPaymentMethodError] = useState(null);
const [paymentMethodSuccess, setPaymentMethodSuccess] = useState(null);
const [otpLoading, setOtpLoading] = useState(false);
const [bankDetailsHistory, setBankDetailsHistory] = useState<any[]>([]);
const [loadingBankHistory, setLoadingBankHistory] = useState(false);



// Fetch payment methods for vendor
// Fetch all available payment methods and vendor's selections
// Updated fetch function
const fetchPaymentMethods = async () => {
  if (!vendorId) return;
  setLoadingPaymentMethods(true);
  setPaymentMethodError(null);
  
  try {
    const response = await api.get<any>(`${DASHBOARD_URL}/api/vendor/${vendorId}/paymentMethods`, {
      timeoutMs: 10_000,
      retries: 1,
    });
    
    if (response.success) {
      setPaymentMethods(response.payment_methods);
    } else {
      throw new Error(response.error || 'Failed to fetch payment methods');
    }
  } catch (error: any) {
    console.error('Error fetching payment methods:', error);
    const errorMessage = error?.details?.error || 
                        error.message || 
                        'Failed to load payment methods';
    setPaymentMethodError(errorMessage);
    
  } finally {
    setLoadingPaymentMethods(false);
  }
};

// Toggle payment method
const handleTogglePaymentMethod = async (payMethodId, currentState) => {
  if (!vendorId) return;
  
  setTogglingMethod(payMethodId);
  setPaymentMethodError(null);
  setPaymentMethodSuccess(null);
  
  try {
    const response = await api.post<any, string>(
      `${DASHBOARD_URL}/api/vendor/${vendorId}/paymentMethods/toggle`,
      JSON.stringify({ pay_method_id: payMethodId, is_enabled: !currentState }),
      {
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('rbac_access_token_v1') || localStorage.getItem('jwtToken') || ''}` },
        timeoutMs: 10_000,
        retries: 0,
      }
    );

    if (response.success) {
      // Update the local state
      setPaymentMethods(prevMethods => 
        prevMethods.map(method => 
          method.pay_method_id === payMethodId 
            ? { ...method, is_enabled: response.data.is_enabled }
            : method
        )
      );
      
      // Show success message
      setPaymentMethodSuccess(response.message);
      setTimeout(() => setPaymentMethodSuccess(null), 3000);
    } else {
      throw new Error(response.error || 'Failed to toggle payment method');
    }
  } catch (error: any) {
    console.error('Error toggling payment method:', error);
    const errorMessage = error?.details?.error || 
                        error.message || 
                        'Failed to update payment method';
    setPaymentMethodError(errorMessage);
    setTimeout(() => setPaymentMethodError(null), 5000);
  } finally {
    setTogglingMethod(null);
  }
};



// Clear messages
const clearPaymentMethodMessages = () => {
  setPaymentMethodError(null);
  setPaymentMethodSuccess(null);
};

const normalizePaymentMethodName = (methodName: string) => {
  const cleaned = String(methodName || "").trim().toLowerCase().replace(/[-_]/g, " ");
  if (["pay at cafe", "pay in cafe", "pay at cafe", "pay_in_cafe"].includes(cleaned)) {
    return "pay_at_cafe";
  }
  if (["hash", "hash global pass", "hash_global_pass"].includes(cleaned)) {
    return "hash_global_pass";
  }
  if (["cafe specific pass", "cafe_specific_pass", "vendor pass"].includes(cleaned)) {
    return "cafe_specific_pass";
  }
  return cleaned;
};


// Add OTP verification functions
const checkPageVerification = async (pageType) => {
  try {
    const response = await api.get<any>(`${VENDOR_ONBOARD_URL}/api/vendor/${vendorId}/check-verification?page_type=${pageType}`, {
      timeoutMs: 10_000,
      retries: 1,
    });
    return response.is_verified;
  } catch (error) {
    console.error('Error checking verification:', error);
    return false;
  }
};

const getRestrictedPageType = (pageName: string) =>
  pageName === "Bank Details" ? "bank_transfer" : "payout_history";

const handleRestrictedPageClick = async (pageName: string) => {
  const pageType = getRestrictedPageType(pageName);

  // Owner should never be blocked by OTP inside My Account restricted pages.
  if (isOwnerSession) {
    setPage(pageName);
    return;
  }

  setOtpLoading(true);
  
  // Check if already verified
  const isVerified = await checkPageVerification(pageType);
  setOtpLoading(false);
  
  if (isVerified || verifiedPages.has(pageType)) {
    setPage(pageName);
  } else {
    setPendingPage(pageName);
    setOtpModalOpen(true);
  }
};

// Open a deep-linked section once, through the same OTP gate as a click.
useEffect(() => {
  const linked = linkedSectionRef.current;
  if (!linked) return;
  const restricted = linked === "Bank Details" || linked === "Payout History";
  // Wait for the staff identity so a restricted link never skips the OTP check.
  if (restricted && !activeStaff) return;
  linkedSectionRef.current = null;
  if (restricted) void handleRestrictedPageClick(linked);
  else setPage(linked);
});

const handleOTPVerifySuccess = () => {
  if (!pendingPage) return;
  const pageType = getRestrictedPageType(pendingPage);
  setVerifiedPages(prev => new Set([...prev, pageType]));
  setPage(pendingPage);
  setPendingPage(null);
};




// Fetch bank details
const fetchBankDetails = async () => {
  if (!vendorId) return;
  setLoadingBank(true);
  try {
    const res = await api.get<any>(`${DASHBOARD_URL}/api/vendor/${vendorId}/bank-details`, {
      timeoutMs: 10_000,
      retries: 1,
    });
    if (res.success) {
      setBankDetails(res.bankDetails);
      setBankForm({
        accountHolderName: res.bankDetails.accountHolderName || '',
        bankName: res.bankDetails.bankName || '',
        accountNumber: res.bankDetails.fullAccountNumber || '',
        ifscCode: res.bankDetails.ifscCode || '',
        upiId: res.bankDetails.upiId || '',
      });
    }
  } catch (error) {
    console.error('Error fetching bank details:', error);
    setBankDetails(null);
  } finally {
    setLoadingBank(false);
  }
};

const fetchBankDetailsHistory = async () => {
  if (!vendorId) return;
  setLoadingBankHistory(true);
  try {
    const res = await api.get<any>(`${DASHBOARD_URL}/api/vendor/${vendorId}/bank-details/history?limit=100`, {
      timeoutMs: 10_000,
      retries: 1,
    });
    if (res?.success && Array.isArray(res?.history)) {
      setBankDetailsHistory(res.history);
    } else {
      setBankDetailsHistory([]);
    }
  } catch (error) {
    console.error("Error fetching bank detail history:", error);
    setBankDetailsHistory([]);
  } finally {
    setLoadingBankHistory(false);
  }
};

// Fetch payouts
const fetchPayouts = async (page = 1) => {
  if (!vendorId) return;
  setLoadingPayouts(true);
  try {
    const res = await api.get<any>(`${DASHBOARD_URL}/api/vendor/${vendorId}/payouts?page=${page}&per_page=10`, {
      timeoutMs: 10_000,
      retries: 1,
    });
    if (res.success && Array.isArray(res.payouts)) {
      setPayouts(res.payouts);
      setPayoutTotalPages(res.pagination?.total_pages || 1);
    } else {
      setPayouts([]); // Fallback to empty array
      setPayoutTotalPages(1);
    }
    } catch (error) {
    console.error('Error fetching payouts:', error);
    setPayouts([]); // Fallback to empty array on error
    setPayoutTotalPages(1);
  } finally {
    setLoadingPayouts(false);
  }
};

const fetchNotificationPreferences = async () => {
  if (!vendorId) return;
  setLoadingNotificationPrefs(true);
  try {
    const res = await api.get<any>(`${DASHBOARD_URL}/api/vendor/${vendorId}/notification-preferences`, {
      timeoutMs: 10_000,
      retries: 1,
    });
    if (res?.success && res?.preferences) {
      setNotificationPrefs({
        app_booking_notifications_enabled: !!res.preferences.app_booking_notifications_enabled,
        pay_at_cafe_enabled: !!res.preferences.pay_at_cafe_enabled,
        hash_wallet_enabled: !!res.preferences.hash_wallet_enabled,
        payment_gateway_enabled: !!res.preferences.payment_gateway_enabled,
        pass_enabled: !!res.preferences.pass_enabled,
      });
    }
  } catch (error) {
    console.error("Error fetching notification preferences:", error);
  } finally {
    setLoadingNotificationPrefs(false);
  }
};

const fetchPayAtCafeAutomation = async () => {
  if (!vendorId) return;
  setLoadingPayAtCafeAutomation(true);
  try {
    const res = await api.get<any>(`${BOOKING_URL}/api/pay-at-cafe/settings/${vendorId}`, {
      timeoutMs: 10_000,
      retries: 1,
    });
    if (res?.success && res?.settings) {
      setPayAtCafeAutomation({
        auto_accept_enabled: !!res.settings.auto_accept_enabled,
        auto_reject_enabled: !!res.settings.auto_reject_enabled,
        auto_reject_after_minutes: Number(res.settings.auto_reject_after_minutes || 15),
      });
    }
  } catch (error) {
    console.error("Error fetching pay-at-cafe automation settings:", error);
  } finally {
    setLoadingPayAtCafeAutomation(false);
  }
};

const savePayAtCafeAutomation = async (next: any) => {
  if (!vendorId) return;
  setSavingPayAtCafeAutomation(true);
  try {
    const payload = {
      auto_accept_enabled: !!next.auto_accept_enabled,
      auto_reject_enabled: !!next.auto_reject_enabled,
      auto_reject_after_minutes: Math.max(1, Math.min(240, Number(next.auto_reject_after_minutes || 15))),
    };
    const res = await api.put<any, string>(`${BOOKING_URL}/api/pay-at-cafe/settings/${vendorId}`, JSON.stringify(payload), {
      headers: { "Content-Type": "application/json" },
      timeoutMs: 10_000,
      retries: 0,
    });
    if (res?.success && res?.settings) {
      setPayAtCafeAutomation({
        auto_accept_enabled: !!res.settings.auto_accept_enabled,
        auto_reject_enabled: !!res.settings.auto_reject_enabled,
        auto_reject_after_minutes: Number(res.settings.auto_reject_after_minutes || 15),
      });
    }
  } catch (error) {
    console.error("Error saving pay-at-cafe automation settings:", error);
    toast.error("Failed to update pay-at-cafe auto settings");
  } finally {
    setSavingPayAtCafeAutomation(false);
  }
};

const saveNotificationPreferences = async (nextPrefs: any) => {
  if (!vendorId) return;
  setSavingNotificationPrefs(true);
  try {
    const res = await api.put<any, string>(
      `${DASHBOARD_URL}/api/vendor/${vendorId}/notification-preferences`,
      JSON.stringify(nextPrefs),
      {
        headers: { "Content-Type": "application/json" },
        timeoutMs: 10_000,
        retries: 0,
      }
    );
    if (res?.success) {
      setNotificationPrefs(res.preferences || nextPrefs);
    }
  } catch (error) {
    console.error("Error saving notification preferences:", error);
    toast.error("Failed to update notification preferences");
  } finally {
    setSavingNotificationPrefs(false);
  }
};

const fetchSubscriptionHistory = async () => {
  if (!vendorId) return;
  setLoadingSubscriptionHistory(true);
  try {
    const res = await api.get<any>(`${DASHBOARD_URL}/api/vendors/${vendorId}/subscription/history`, {
      timeoutMs: 10_000,
      retries: 1,
    });
    setSubscriptionHistory(Array.isArray(res?.subscriptions) ? res.subscriptions : []);
  } catch (error) {
    console.error("Error fetching subscription history:", error);
    setSubscriptionHistory([]);
  } finally {
    setLoadingSubscriptionHistory(false);
  }
};

// Handle bank form changes
const handleBankFormChange = (field, value) => {
  setBankForm(prev => ({ ...prev, [field]: value }));
};

// Save bank details
const handleSaveBankDetails = async () => {
  setSavingBank(true);
  try {
    const hasAnyBankField = Boolean(
      bankForm.accountHolderName?.trim() ||
      bankForm.bankName?.trim() ||
      bankForm.accountNumber?.trim() ||
      bankForm.ifscCode?.trim()
    );
    const hasUpi = Boolean(bankForm.upiId?.trim());

    if (!hasAnyBankField && !hasUpi) {
      toast.error("Please add at least bank account details or UPI ID.");
      return;
    }

    if (hasAnyBankField) {
      if (!bankForm.accountHolderName?.trim()) {
        toast.error("Account holder name is required.");
        return;
      }
      if (!bankForm.bankName?.trim()) {
        toast.error("Bank name is required.");
        return;
      }
      if (!bankForm.accountNumber?.trim()) {
        toast.error("Account number is required.");
        return;
      }
      if (!bankForm.ifscCode?.trim() || bankForm.ifscCode.trim().length !== 11) {
        toast.error("Valid IFSC code (11 characters) is required.");
        return;
      }
    }

    const dataToSend = {
      accountHolderName: hasAnyBankField ? bankForm.accountHolderName.trim() : null,
      bankName: hasAnyBankField ? bankForm.bankName.trim() : null,
      accountNumber: hasAnyBankField ? bankForm.accountNumber.trim() : null,
      ifscCode: hasAnyBankField ? bankForm.ifscCode.toUpperCase().trim() : null,
      upiId: hasUpi ? bankForm.upiId.trim() : null,
      changed_by_name: activeStaff?.name || "Owner",
      changed_by_staff_id: activeStaff?.id || "owner",
    };

    const response = await api.post<any, string>(
      `${DASHBOARD_URL}/api/vendor/${vendorId}/bank-details`,
      JSON.stringify(dataToSend),
      {
        headers: { "Content-Type": "application/json" },
        timeoutMs: 12_000,
        retries: 0,
      }
    );
    
    if (response.success) {
      toast.success('Bank details saved successfully!');
      setEditingBank(false);
      fetchBankDetails();
      fetchBankDetailsHistory();
    } else {
      toast.error(response.message || 'Failed to save bank details');
    }
  } catch (error: any) {
    console.error('Error saving bank details:', error);
    const errorMessage = error?.details?.error || 
                        error?.details?.message || 
                        'Failed to save bank details. Please try again.';
    toast.error(errorMessage);
  } finally {
    setSavingBank(false);
  }
};



// Add this to your existing useEffect or create a new one
useEffect(() => {
  if (page === "Bank Details") {
    fetchBankDetails();
    fetchBankDetailsHistory();
  } else if (page === "Payout History") {
    fetchPayouts(payoutPage);
  } else if (page === "Notification Preferences") {
    fetchNotificationPreferences();
    fetchPayAtCafeAutomation();
  } else if (page === "Payment Methods") {
    fetchPaymentMethods();
  } else if (page === "Subscription Details") {
    // SubscriptionManager loads its own data.

  }
}, [page, vendorId, payoutPage]);




// Add these handler functions after your existing ones
const handleEditBusinessField = (field: string) => {
  setEditingBusinessField(field);
  // Initialize form data with current values from API data
  setBusinessFormData({
    displayName: businessDetails.displayName || "",
    businessName: businessDetails.businessName || data?.cafeProfile?.name || "",
    businessType: businessDetails.businessType || "cafe", 
    phone: businessDetails.phone || "",
    website: businessDetails.website || "",
    address: businessDetails.address || ""
  });
};

const handleBusinessFieldChange = (field: string, value: string) => {
  setBusinessFormData(prev => ({
    ...prev,
    [field]: value
  }));
};

const handleSaveBusinessField = async (field: string) => {
  setSavingBusinessField(field);
  
  try {
    if (!vendorId) {
      throw new Error('Vendor ID not available');
    }

    // Prepare the data to send - only send the field being updated
    const updateData = {
      [field]: businessFormData[field]
    };


    // Call your new API endpoint
    const response = await api.patch<any, string>(
      `${DASHBOARD_URL}/api/vendor/${vendorId}/business-details`,
      JSON.stringify(updateData),
      {
        headers: { 'Content-Type': 'application/json' },
        timeoutMs: 10_000,
        retries: 0,
      }
    );

    if (response.success) {
      const savedValue = field === "displayName"
        ? (response.data?.displayName ?? businessFormData[field])
        : businessFormData[field];
      toast.success(`${field === "displayName" ? "Display name" : field} updated successfully!`);
      
      // Update local data to reflect the change
      setData(prevData => ({
        ...prevData,
        businessDetails: {
          ...prevData.businessDetails,
          [field]: savedValue
        },
        ...((field === 'displayName' || field === 'businessName') && {
          cafeProfile: {
            ...prevData.cafeProfile,
            name: response.data?.publicName || prevData.businessDetails.businessName,
            displayName: response.data?.displayName ?? prevData.cafeProfile.displayName
          }
        })
      }));
      
      setEditingBusinessField(null);
      
      // Optionally refresh the entire dashboard data
      // window.dispatchEvent(new Event('refresh-dashboard'));
      
    } else {
      throw new Error(response.message || 'Update failed');
    }
    
  } catch (error: any) {
    console.error('Error saving business field:', error);
    
    // Better error handling
    const errorMessage = error?.details?.error || 
                        error?.details?.message || 
                        error.message || 
                        'Error saving changes. Please try again.';
    
    toast.error(`Error updating ${field}: ${errorMessage}`);
  } finally {
    setSavingBusinessField(null);
  }
};

const handleCancelBusinessEdit = () => {
  setEditingBusinessField(null);
  setBusinessFormData({});
};


// Profile image upload handler
const handleProfileImageUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
  const file = event.target.files?.[0];
  if (!file || !vendorId) return;

  setUploadingProfile(true);
  setProfileUploadMessage("Uploading profile image…");

  const formData = new FormData();
  formData.append("profileImage", file);

  try {
    const response = await api.post<any, FormData>(
      `${DASHBOARD_URL}/api/vendor/${vendorId}/update-profile-image`,
      formData,
      { timeoutMs: 20_000, retries: 0 }
    );

    if (response.success) {
      const uploadedImageUrl = response.profileImage.url;
      setProfileImage(uploadedImageUrl);
      setProfileUploadMessage("Profile image updated successfully!");
      setTimeout(() => setProfileUploadMessage(null), 3000);
    } else {
      console.error("Profile upload failed:", response.message);
      setProfileUploadMessage(`Upload failed: ${response.message}`);
      setTimeout(() => setProfileUploadMessage(null), 5000);
    }
  } catch (error) {
    console.error("Error uploading profile image:", error);
    setProfileUploadMessage("Error uploading profile image. Please try again.");
    setTimeout(() => setProfileUploadMessage(null), 5000);
  } finally {
    setUploadingProfile(false);
    event.target.value = ""; // Reset file input
  }
};



    // Initialize hours data when data is loaded
 // Update these handler functions
// Utility function to convert 24h to 12h format for display
// Utility function to convert 24h to 12h format for API
const convertTo12HourFormat = (time24: string) => {
  if (!time24) return "";
  if (time24 === "24:00") return "12:00 AM";
  const [hours, minutes] = time24.split(':');
  if (hours === undefined || minutes === undefined) return "";
  const hour = parseInt(hours, 10);
  if (Number.isNaN(hour)) return "";
  const ampm = hour >= 12 ? 'PM' : 'AM';
  const hour12 = hour % 12 || 12;
  return `${hour12.toString().padStart(2, '0')}:${minutes} ${ampm}`;
};

const normalizeDayForApi = (dayValue: string) => {
  const raw = (dayValue || "").toLowerCase().trim();
  const map: Record<string, string> = {
    monday: "mon",
    tuesday: "tue",
    wednesday: "wed",
    thursday: "thu",
    friday: "fri",
    saturday: "sat",
    sunday: "sun",
  };
  if (map[raw]) return map[raw];
  return raw.slice(0, 3);
};

const OPERATING_HOURS_SAVE_WINDOW_DAYS = 14;

// API function to update operating hours
const updateOperatingHours = async (vendorId: number, dayData: OperatingDay) => {
  try {
    const is24Hours = Boolean(dayData.isEnabled && dayData.open && dayData.close && dayData.open === dayData.close);
    const payload = {
      start_time: convertTo12HourFormat(dayData.open), // Convert 24h to 12h
      end_time: convertTo12HourFormat(dayData.close),   // Convert 24h to 12h
      slot_duration: dayData.slotDurationMinutes,
      day: normalizeDayForApi(dayData.day),
      is_enabled: Boolean(dayData.isEnabled),
      is_24_hours: is24Hours,
      // Keep synchronous save responsive on Render; booking API self-heals
      // missing far-future dates from vendor_day_slot_config when requested.
      window_days: OPERATING_HOURS_SAVE_WINDOW_DAYS
    };


    const result = await api.post<any, string>(
      `${VENDOR_ONBOARD_URL}/api/vendor/${vendorId}/updateSlot`,
      JSON.stringify(payload),
      {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${localStorage.getItem("jwtToken")}`,
        },
        timeoutMs: 60_000,
        retries: 0,
      }
    )

    return { success: true, data: result };
  } catch (error: any) {
    console.error('Error updating operating hours:', error);
    return { success: false, error: error.message };
  }
};

// Function to handle save slot (integrates with your existing UI)
// Updated handleSaveSlot function
const handleSaveSlot = async (day: string) => {
  if (savingSlot) return;
  setSavingSlot(day);
  setHoursMessage("");
  
  try {
    const token = localStorage.getItem("jwtToken");
    if (!token) throw new Error('No authentication token found');
    
    const decodedToken = jwtDecode<{ sub: { id: number } }>(token);
    const currentVendorId = decodedToken.sub.id;
    
    const dayData = hoursData.find(entry => entry.day === day);
    
    if (!dayData) {
      throw new Error('Day data not found');
    }

    const validationError = validateOperatingDay(dayData);
    if (validationError) throw new Error(validationError);

    // Show initial feedback
    
    const result = await updateOperatingHours(currentVendorId, dayData);
    
    if (result.success) {
      const confirmed = result.data?.operatingHours;
      if (!confirmed) throw new Error('The server did not confirm the saved hours. Reload before retrying.');
      const updated = normalizeOperatingHours(savedHoursRef.current.map(entry => entry.day === day ? confirmed : entry));
      savedHoursRef.current = updated;
      setHoursData(updated);
      setData((previous: any) => ({ ...previous, operatingHours: updated }));
      const preserved = Number(result.data?.preserved_slots ?? 0);
      setHoursMessage(`${day.toUpperCase()} hours saved and applied to ${result.data?.updated_days ?? 0} scheduled dates.${preserved ? ` ${preserved} booked or held slots kept; those slots are closed to new bookings.` : ""}`);
      setEditingSlot(null);
      window.dispatchEvent(new Event('refresh-dashboard'));
      
    } else {
      throw new Error(result.error);
    }
    
  } catch (error: any) {
    console.error('Error saving slot:', error);
    setHoursMessage(error.message || 'Failed to save operating hours');
  } finally {
    setSavingSlot(null);
  }
};


// Function to handle time changes with validation
const handleTimeChange = (day: string, timeType: "open" | "close", value: string) => {
  setHoursData(prevData => 
    prevData.map(entry => {
      if (entry.day === day) {
        return { ...entry, [timeType]: value, hasChanges: true };
      }
      return entry;
    })
  );
};

// Function to handle slot duration changes with validation
const handleSlotDurationChange = (day: string, duration: number) => {
  setHoursData(prevData => 
    prevData.map(entry => 
      entry.day === day 
        ? { ...entry, slotDurationMinutes: duration, hasChanges: true }
        : entry
    )
  );
};

// Function to handle enable/disable toggle
const handleSlotToggle = (day: string, isEnabled: boolean) => {
  setHoursData(prevData => 
    prevData.map(entry => 
      entry.day === day 
        ? { ...entry, isEnabled, hasChanges: true }
        : entry
    )
  );
};


// Loading Overlay Component
const UpdatingOverlay = ({ visible }: { visible: boolean }) => {
  if (!visible) return null;
  
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/60 backdrop-blur-sm"
    >
      <div className="bg-card border border-border rounded-lg p-4 shadow-xl max-w-md mx-4">
        <div className="flex flex-col items-center space-y-4 text-center">
          {/* Animated Spinner */}
          <div className="relative">
            <div className="w-16 h-16 border-4 border-muted rounded-full animate-spin border-t-primary"></div>
            <div className="absolute inset-0 w-16 h-16 border-4 border-transparent rounded-full animate-ping border-t-primary/30"></div>
          </div>
          
          {/* Title */}
          <h3 className="text-xl font-semibold text-foreground">
            Updating Operating Hours
          </h3>
          
          {/* Description */}
          <div className="space-y-2 text-sm text-muted-foreground">
            <p>Please wait while we update your slot configurations.</p>
            <p className="font-medium text-amber-400">
              This process may take 2-3 minutes.
            </p>
            <p>Please do not close this window or navigate away.</p>
          </div>
          
          {/* Progress Dots */}
          <div className="flex space-x-1">
            <div className="w-2 h-2 bg-primary rounded-full animate-bounce"></div>
            <div className="w-2 h-2 bg-primary rounded-full animate-bounce" style={{ animationDelay: '0.1s' }}></div>
            <div className="w-2 h-2 bg-primary rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></div>
          </div>
        </div>
      </div>
    </motion.div>
  );
};


// Keep the last confirmed schedule separate from editable values.
useEffect(() => {
  if (!data?.operatingHours) return;
  const confirmed = normalizeOperatingHours(data.operatingHours);
  savedHoursRef.current = confirmed;
  if (!editingSlot) setHoursData(confirmed);
}, [data?.operatingHours, editingSlot]);

const handleEditSlot = (day: string) => {
  setHoursMessage("");
  setEditingSlot(day);
};
const handleCancelEdit = () => {
  setHoursData(savedHoursRef.current.map(entry => ({ ...entry })));
  setEditingSlot(null);
  setHoursMessage("");
};





  // Decode token once when the component mounts
  useEffect(() => {
    const token = localStorage.getItem("jwtToken");
    if (token) {
      try {
        const decoded_token = jwtDecode<{ sub: { id: number } }>(token);
        setVendorId(decoded_token.sub.id);
         
      } catch (error) {
        console.error('Error decoding token:', error);
        // Handle invalid token, e.g., redirect to login
      }
    } else {
      // Handle no token, e.g., redirect to login
    }
  }, []);

  useEffect(() => {
    if (page === "GST Setup" && vendorId) {
      fetchGstProfile();
    }
  }, [page, vendorId]);

  const fetchGstProfile = async () => {
    if (!vendorId) return;
    setLoadingGst(true);
    setGstMessage(null);
    try {
      const data = await api.get<any>(`${DASHBOARD_URL}/api/vendor/${vendorId}/tax-profile`, {
        timeoutMs: 10_000,
        retries: 1,
      });
      const profile = data?.profile || {};
      setGstProfile({
        gst_registered: Boolean(profile.gst_registered),
        gst_enabled: Boolean(profile.gst_enabled),
        gst_rate: Number(profile.gst_rate ?? 18),
        tax_inclusive: Boolean(profile.tax_inclusive),
        gstin: profile.gstin || "",
        legal_name: profile.legal_name || "",
        state_code: profile.state_code || "",
        place_of_supply_state_code: profile.place_of_supply_state_code || "",
      });
    } catch (error) {
      console.error("GST profile load error:", error);
      setGstMessage("Unable to load GST setup.");
    } finally {
      setLoadingGst(false);
    }
  };

  const saveGstProfile = async () => {
    if (!vendorId) return;
    setSavingGst(true);
    setGstMessage(null);
    try {
      const data = await api.put<any, string>(
        `${DASHBOARD_URL}/api/vendor/${vendorId}/tax-profile`,
        JSON.stringify({
          gst_registered: gstProfile.gst_registered,
          gst_enabled: gstProfile.gst_enabled,
          gst_rate: Number(gstProfile.gst_rate || 0),
          tax_inclusive: gstProfile.tax_inclusive,
          gstin: gstProfile.gstin || null,
          legal_name: gstProfile.legal_name || null,
          state_code: gstProfile.state_code || null,
          place_of_supply_state_code: gstProfile.place_of_supply_state_code || null,
        }),
        {
          headers: { "Content-Type": "application/json" },
          timeoutMs: 10_000,
          retries: 0,
        }
      );
      if (!data?.success) throw new Error(data?.message || "Failed to save GST setup");
      setGstMessage("GST setup saved successfully.");
      setTimeout(() => setGstMessage(null), 2500);
    } catch (error) {
      console.error("GST profile save error:", error);
      setGstMessage(error instanceof Error ? error.message : "Unable to save GST setup.");
    } finally {
      setSavingGst(false);
    }
  };

  const handleImageUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !vendorId) return;

    setUploadMessage("Uploading image…"); // Show loading message

    const formData = new FormData();
    formData.append("image", file);

    try {
      const response = await api.post<any, FormData>(
        `${VENDOR_ONBOARD_URL}/api/vendor/${vendorId}/add-image`, // Corrected URL to use DASHBOARD_URL
        formData,
        { timeoutMs: 20_000, retries: 0 }
      );

      if (response.success) {
        const uploadedImageUrl = response.image.url;
        if (Array.isArray(response.all_images) && response.all_images.length > 0) {
          // Keep URLs and ids aligned with the server so delete-by-id works right after upload.
          setCafeImageObjects(response.all_images);
          setCafeImages(response.all_images.map((img: any) => img.url).filter(Boolean));
        } else {
          setCafeImages((prevImages) => [...prevImages, uploadedImageUrl]);
          setCafeImageObjects([]);
        }
        setUploadMessage("Image uploaded successfully!");
        setTimeout(() => setUploadMessage(null), 3000);
      } else {
        console.error("Upload failed:", response.message);
        setUploadMessage(`Upload failed: ${response.message}`);
        setTimeout(() => setUploadMessage(null), 5000);
      }
    } catch (error) {
      console.error("Error uploading image:", error);
      setUploadMessage("Error uploading image. Please try again.");
      setTimeout(() => setUploadMessage(null), 5000);
    } finally {
      event.target.value = ""; // Reset file input value
    }
  };

  const handleRemoveImage = (indexToRemove: number) => {
    setCafeImages((prevImages) =>
      prevImages.filter((_, index) => index !== indexToRemove)
    );
  };

  const handleViewInpage = async (e: React.MouseEvent<HTMLButtonElement>) => {
    const label = e.currentTarget.dataset.label;
    if (label === "Bank Details" || label === "Payout History") {
    await handleRestrictedPageClick(label);
  } else {
    setPage(label);
  }
  };

  // Documents are shown through the backend (hfg-dashboard -> hfg-onboard), which checks the
  // owner's login and fetches the file from storage with a signed link. Raw storage links
  // break for PDFs and Word files, so they are never opened directly.
  const ownerAuthHeaders = (): Record<string, string> => {
    const token = typeof window !== "undefined" ? localStorage.getItem("jwtToken") : null;
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const fetchDocumentBlob = async (documentId: number) => {
    const response = await fetch(`${DASHBOARD_URL}/api/vendor/${vendorId}/documents/${documentId}/file`, {
      headers: ownerAuthHeaders(),
      cache: "no-store",
    });
    if (!response.ok) {
      let message = "Could not open this document. Try again in a moment.";
      try { message = (await response.json())?.message || message; } catch {}
      if (response.status === 401) message = "Your login has expired. Sign in again to view documents.";
      throw new Error(message);
    }
    const disposition = response.headers.get("Content-Disposition") || "";
    const fileName = /filename="?([^";]+)"?/i.exec(disposition)?.[1] || "document";
    return { blob: await response.blob(), fileName };
  };

  const handleDocumentPreview = async (doc: { id?: number | null; name?: string }) => {
    if (!vendorId || !doc?.id) return;
    if (previewDocument) URL.revokeObjectURL(previewDocument);
    setPreviewDocument(null);
    setPreviewDocumentName(doc.name || "Document");
    setPreviewDocumentError("");
    setPreviewDocumentState("loading");
    try {
      const { blob, fileName } = await fetchDocumentBlob(Number(doc.id));
      const type = blob.type || "";
      setPreviewDocumentKind(type === "application/pdf" ? "pdf" : type.startsWith("image/") ? "image" : "file");
      setPreviewDocumentFileName(fileName);
      setPreviewDocument(URL.createObjectURL(blob));
      setPreviewDocumentState("ready");
    } catch (error: any) {
      setPreviewDocumentError(error?.message || "Could not open this document.");
      setPreviewDocumentState("error");
    }
  };

  const downloadDocument = async (doc: { id?: number | null }) => {
    if (!vendorId || !doc?.id) return;
    try {
      const { blob, fileName } = await fetchDocumentBlob(Number(doc.id));
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (error: any) {
      setDocumentActionMessage(error?.message || "Could not download this document.");
    }
  };

  const DOCUMENT_EXTENSIONS = ["pdf", "jpg", "jpeg", "png", "webp", "doc", "docx"];
  const documentFileProblem = (file: File) => {
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    if (!DOCUMENT_EXTENSIONS.includes(ext)) return "Upload a PDF, JPG, PNG, WEBP, DOC or DOCX file.";
    if (file.size === 0) return "The file is empty. Choose the document again.";
    if (file.size > 8 * 1024 * 1024) return "The file is larger than 8 MB. Upload a smaller copy or a photo of it.";
    return null;
  };

  const handleReplaceDocument = async (documentId: number, file: File | null) => {
    if (!vendorId || !documentId || !file) return;
    const problem = documentFileProblem(file);
    if (problem) { setDocumentActionMessage(problem); return; }
    setUploadingDocumentId(documentId);
    setDocumentActionMessage(null);
    try {
      const formData = new FormData();
      formData.append("document", file);
      const response = await api.put<any, FormData>(
        `${DASHBOARD_URL}/api/vendor/${vendorId}/documents/${documentId}`,
        formData,
        { timeoutMs: 90_000, retries: 0, headers: ownerAuthHeaders() }
      );
      if (!response?.success) {
        throw new Error(response?.message || "Failed to update document");
      }
      setDocumentActionMessage("Document updated and sent for re-verification.");
      const dashboardRes = await api.get<any>(`${DASHBOARD_URL}/api/vendor/${vendorId}/dashboard`, {
        timeoutMs: 10_000,
        retries: 1,
      });
      if (dashboardRes) {
        setData(dashboardRes);
      }
      window.dispatchEvent(new CustomEvent("refresh-dashboard"));
    } catch (error: any) {
      console.error("Failed to replace document:", error);
      setDocumentActionMessage(error?.response?.data?.message || error?.message || "Failed to update document");
    } finally {
      setUploadingDocumentId(null);
    }
  };

  const handleUploadMissingDocument = async (documentType: string, file: File | null) => {
    if (!vendorId || !documentType || !file) return;
    const problem = documentFileProblem(file);
    if (problem) { setDocumentActionMessage(problem); return; }
    setUploadingDocumentType(documentType);
    setDocumentActionMessage(null);
    try {
      const formData = new FormData();
      formData.append("document_type", documentType);
      formData.append("document", file);
      const response = await api.post<any, FormData>(
        `${DASHBOARD_URL}/api/vendor/${vendorId}/documents`,
        formData,
        { timeoutMs: 90_000, retries: 0, headers: ownerAuthHeaders() }
      );
      if (!response?.success) {
        throw new Error(response?.message || "Failed to upload document");
      }
      setDocumentActionMessage("Document uploaded and sent for verification.");
      const dashboardRes = await api.get<any>(`${DASHBOARD_URL}/api/vendor/${vendorId}/dashboard`, {
        timeoutMs: 10_000,
        retries: 1,
      });
      if (dashboardRes) {
        setData(dashboardRes);
      }
      window.dispatchEvent(new CustomEvent("refresh-dashboard"));
    } catch (error: any) {
      console.error("Failed to upload missing document:", error);
      setDocumentActionMessage(error?.response?.data?.message || error?.message || "Failed to upload document");
    } finally {
      setUploadingDocumentType(null);
    }
  };

  const closePreview = () => {
    if (previewDocument) URL.revokeObjectURL(previewDocument);
    setPreviewDocumentState("idle");
    setPreviewDocumentError("");
    setPreviewDocument(null);
    setPreviewDocumentName("");
  };

  // Document Preview Modal Component
  const DocumentPreviewModal = () => {
    if (previewDocumentState === "idle") return null;
    return (
      <div className="fixed inset-0 flex items-center justify-center z-50 p-4 bg-black/60 backdrop-blur-sm">
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.9 }}
          className="bg-card rounded-lg p-4 max-w-5xl max-h-[90vh] w-full mx-auto shadow-xl border border-border"
        >
          <div className="flex justify-between items-center mb-4 border-b border-border pb-3">
            <h3 className="text-lg md:text-xl font-semibold text-foreground">Preview: {previewDocumentName}</h3>
            <Button
              variant="ghost"
              size="sm"
              onClick={closePreview}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="h-5 w-5" />
            </Button>
          </div>
          <div className="w-full h-[70vh] bg-muted rounded-md overflow-hidden flex items-center justify-center">
            {previewDocumentState === "loading" ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Opening document…</div>
            ) : previewDocumentState === "error" ? (
              <div className="max-w-sm text-center text-sm text-muted-foreground">
                <p className="font-medium text-foreground">This document could not be opened</p>
                <p className="mt-1">{previewDocumentError}</p>
              </div>
            ) : previewDocument && previewDocumentKind === "image" ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewDocument} alt={previewDocumentName} className="max-h-full max-w-full object-contain" />
            ) : previewDocument && previewDocumentKind === "pdf" ? (
              <iframe src={previewDocument} className="w-full h-full border-0" title="Document Preview" />
            ) : (
              <div className="max-w-sm text-center text-sm text-muted-foreground">
                <p className="font-medium text-foreground">No preview for this file type</p>
                <p className="mt-1">Word files can't be shown here. Download it to check the contents.</p>
              </div>
            )}
          </div>
          <div className="mt-4 flex justify-end space-x-2">
            <Button
              onClick={closePreview}
              variant="outline"
              className="border-border text-foreground hover:bg-muted hover:text-foreground"
            >
              Close
            </Button>
            <Button
              onClick={() => {
                if (!previewDocument) return;
                const link = document.createElement("a");
                link.href = previewDocument;
                link.download = previewDocumentFileName;
                link.click();
              }}
              disabled={previewDocumentState !== "ready"}
              variant="default"
              className="bg-primary hover:bg-primary/90 text-primary-foreground"
            >
              <Download className="mr-1 h-4 w-4" />
              Download
            </Button>
          </div>
        </motion.div>
      </div>
    );
  };

  // Fetch vendor dashboard on vendorId change
 useEffect(() => {
  async function fetchVendorDashboard() {
    if (!vendorId) {
      return;
    }
    setLoading(true);
    try {
      const res = await api.get<any>(
        `${DASHBOARD_URL}/api/vendor/${vendorId}/dashboard`
      ,
        { timeoutMs: 10_000, retries: 1, cache: "no-store", dedupe: false }
      );

      // Set profile image
      const profileImg = res.cafeProfile.profileImage || HFG_DEFAULT_LOGO;
      setProfileImage(profileImg);

      if (res && res.cafeProfile) {
        setData(res);
        
        const imagesData = res.cafeGallery?.images || [];
        console.log("Images data:", imagesData); // Debug log
        
        // Check if images are objects with IDs or just URLs
        if (imagesData.length > 0 && typeof imagesData[0] === 'object' && imagesData[0]?.id) {
          // New format: objects with IDs
          setCafeImageObjects(imagesData);
          const imageUrls = imagesData.map((img: any) => img.url || "").filter(Boolean);
          setCafeImages(imageUrls);
        } else {
          // Old format: just URLs or mixed format - handle safely
          setCafeImageObjects([]);
          
          const images = imagesData
            .filter((item: any) => item !== null && item !== undefined) // Remove null/undefined
            .map((item: any) => {
              let imgUrl = "";
              
              // Handle different data types
              if (typeof item === 'string') {
                imgUrl = item;
              } else if (typeof item === 'object' && item.url) {
                imgUrl = item.url;
              } else if (typeof item === 'object' && item.path) {
                imgUrl = item.path;
              } else {
                console.warn("Unexpected image data format:", item);
                return "";
              }
              
              // Skip empty strings
              if (!imgUrl || imgUrl.trim() === "") return "";
              
              // Handle URL formatting
              if (imgUrl.startsWith("http")) {
                return imgUrl;
              } else {
                return `${DASHBOARD_URL.replace(/\/$/, "")}${
                  imgUrl.startsWith("/") ? "" : "/"
                }${imgUrl}`;
              }
            })
            .filter(Boolean); // Remove empty strings
            
          setCafeImages(images);
        }
      } else {
        console.error("Dashboard API returned no expected data:", res);
        setData(null);
      }
    } catch (error) {
      console.error("Error fetching dashboard data:", error);
      setData(null);
    } finally {
      setLoading(false);
    }
  }
  fetchVendorDashboard();
}, [vendorId]);


const handleDeleteImageByUrl = async (imageIndex: number) => {
  
  if (!vendorId) {
    return;
  }

  setUploadMessage("Deleting image…");

  try {
    const imageUrl = cafeImages[imageIndex];
    
    if (!imageUrl) {
      throw new Error("Image URL not found");
    }

    const response = await api.del<any, string>(
      `${VENDOR_ONBOARD_URL}/api/vendor/${vendorId}/delete-image-by-url`,
      JSON.stringify({ imageUrl: imageUrl }),
      { headers: { "Content-Type": "application/json" }, timeoutMs: 10_000, retries: 0 }
    );


    if (response.success) {
      setCafeImages((prevImages) =>
        prevImages.filter((_, index) => index !== imageIndex)
      );
      
      setUploadMessage("Image deleted successfully!");
      setTimeout(() => setUploadMessage(null), 3000);
    } else {
      throw new Error(response.message || 'Delete failed');
    }
  } catch (error: any) {
    console.error("Error deleting image:", error);
    const errorMessage = error?.details?.message || 
                        error.message || 
                        'Error deleting image. Please try again.';
    setUploadMessage(errorMessage);
    setTimeout(() => setUploadMessage(null), 5000);
  }
};



  // Updated delete function using image IDs
const handleDeleteImage = async (imageIndex: number) => {
  if (!vendorId || !cafeImageObjects[imageIndex]) return;

  // Show loading state
  setUploadMessage("Deleting image…");

  try {
    const imageId = cafeImageObjects[imageIndex]?.id;
    
    if (!imageId) {
      throw new Error("Image ID not found");
    }

    const response = await api.del<any>(
      `${VENDOR_ONBOARD_URL}/api/vendor/${vendorId}/delete-image/${imageId}`
    ,
      undefined,
      { timeoutMs: 10_000, retries: 0 }
    );

    if (response.success) {
      // Remove image from both arrays
      setCafeImages((prevImages) =>
        prevImages.filter((_, index) => index !== imageIndex)
      );
      
      setCafeImageObjects((prevImages) =>
        prevImages.filter((_, index) => index !== imageIndex)
      );
      
      // Show success message
      setUploadMessage("Image deleted successfully!");
      setTimeout(() => setUploadMessage(null), 3000);
      
      // Optional: Update with remaining images from backend
      if (response.remaining_images) {
        const remainingUrls = response.remaining_images.map((img: any) => img.url);
        setCafeImages(remainingUrls);
        setCafeImageObjects(response.remaining_images);
      }
      
    } else {
      throw new Error(response.message || 'Delete failed');
    }
  } catch (error: any) {
    console.error("Error deleting image:", error);
    const errorMessage = error?.details?.message || 
                        error.message || 
                        'Error deleting image. Please try again.';
    setUploadMessage(errorMessage);
    setTimeout(() => setUploadMessage(null), 5000);
  }
};





  useEffect(() => {
    if (prevPageRef.current !== page) {
    }
    prevPageRef.current = page;
  }, [page]);

  if (loading) return <SectionSkeleton variant="cards" rows={4} label="Loading your account…" />;
  if (!data) return <div className="text-center text-destructive p-8">Failed to load data. Please try again later.</div>;

  // Add this Toggle Switch component before your main component
const ToggleSwitch = ({ 
  enabled, 
  onToggle, 
  disabled = false, 
  loading = false,
  size = "default" 
}) => {
  const sizeClasses = {
    sm: "w-8 h-4",
    default: "w-11 h-6",
    lg: "w-14 h-7"
  };

  const thumbSizeClasses = {
    sm: "w-3 h-3",
    default: "w-5 h-5", 
    lg: "w-6 h-6"
  };

  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled || loading}
      className={cn(
        "relative inline-flex shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2",
        sizeClasses[size],
        enabled 
          ? "bg-primary" 
          : "bg-muted",
        disabled && "opacity-50 cursor-not-allowed"
      )}
      role="switch"
      aria-checked={enabled}
    >
      <span className="sr-only">Toggle setting</span>
      <span
        className={cn(
          "pointer-events-none relative inline-block rounded-full bg-white shadow transform ring-0 transition duration-200 ease-in-out",
          thumbSizeClasses[size],
          enabled 
            ? size === "sm" ? "translate-x-4" : size === "lg" ? "translate-x-7" : "translate-x-5"
            : "translate-x-0"
        )}
      >
        {loading && (
          <div className="absolute inset-0 flex items-center justify-center">
            <Loader2 className={cn(
              "animate-spin text-muted-foreground",
              size === "sm" ? "w-2 h-2" : size === "lg" ? "w-4 h-4" : "w-3 h-3"
            )} />
          </div>
        )}
      </span>
    </button>
  );
};


  const { navigation, cafeProfile, businessDetails, operatingHours, billingDetails, verifiedDocuments } = data;
  const documentsByType = new Map(
    (Array.isArray(verifiedDocuments) ? verifiedDocuments : [])
      .map((doc: any) => [String(doc?.document_type || "").toLowerCase(), doc])
  );
  const normalizedVerifiedDocuments = REQUIRED_DOCUMENT_TYPES.map((docMeta) => {
    const found = documentsByType.get(docMeta.key);
    if (found) {
      return {
        ...found,
        name: found.name || docMeta.label,
        document_type: docMeta.key,
        hint: docMeta.hint,
      };
    }
    return {
      id: null,
      name: docMeta.label,
      document_type: docMeta.key,
      status: "missing",
      expiry: null,
      uploadedAt: null,
      documentUrl: null,
      publicId: null,
      hint: docMeta.hint,
    };
  });

  return (
    <div className="account-content min-w-0 text-foreground">
      <div className="w-full space-y-3">
        <CafeRequests notificationsOnly vendorId={vendorId} onDocuments={()=>setPage("Verified Documents")} />
        <div className="account-layout grid items-start gap-3">
          {/* Left Sidebar */}
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.3 }}
            className="min-w-0 space-y-3"
          >
            {/* Cafe Profile Card - Now in sidebar */}
           {/** {cafeProfile && (
              <Card className="bg-card border border-border shadow-lg">
                <CardHeader>
                  <CardTitle className="account-section-title flex items-center gap-2">Cafe Profile</CardTitle>
                  <CardDescription className="account-description">
                    Your public profile information
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-4 space-y-3">
                  <div className="flex flex-col items-center space-y-3">
                   
                    <div className="relative transition-transform duration-300 ease-in-out hover:scale-105">
                      <div className="h-32 w-32 rounded-full border border-border p-[4px]">
                        <div className="h-full w-full rounded-full bg-background flex items-center justify-center overflow-hidden">
                          <img
                            src={HFG_DEFAULT_LOGO}
                            alt="Avatar"
                            className="h-full w-full object-cover rounded-full"
                          />
                        </div>
                      </div>
                    </div>
                    <div className="text-center">
                      <h3 className="font-medium text-foreground">{cafeProfile.name || "Cafe Name"}</h3>
                      <p className="text-sm text-muted-foreground">
                        {cafeProfile.membershipStatus || "Standard Member"}
                      </p>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center space-x-2 text-sm text-foreground">
                      <Globe className="h-4 w-4 text-muted-foreground" />
                      <span className="truncate">{cafeProfile.website || "Not Available"}</span>
                    </div>
                    <div className="flex items-center space-x-2 text-sm text-foreground">
                      <Mail className="h-4 w-4 text-muted-foreground" />
                      <span className="truncate">{cafeProfile.email || "No Email Provided"}</span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )} **/}

            {/* Updated Cafe Profile Card with editable image */}
{cafeProfile && (
  <Card className="account-panel overflow-hidden">
    <CardHeader className="space-y-1.5 pb-3">
      <CardTitle className="account-section-title flex items-center gap-2">Cafe Profile</CardTitle>
      <CardDescription className="account-description">
        Your public profile information
      </CardDescription>
    </CardHeader>
    <CardContent className="space-y-3 px-4 pb-5 pt-1 md:px-5">
      {/* Profile Upload Message */}
      {profileUploadMessage && (
        <div className={cn(
          "rounded-lg border px-3 py-2 text-center text-xs font-medium",
          profileUploadMessage.includes("successfully") 
            ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200" 
            : "border-red-400/40 bg-red-500/15 text-red-200"
        )}>
          {profileUploadMessage}
        </div>
      )}
      
      <div className="flex flex-col items-center gap-3 text-center">
        {/* Editable Profile Image */}
        <div className="group relative transition-transform duration-300 ease-in-out hover:scale-105">
          <div className="h-20 w-20 rounded-full bg-muted p-[3px]">
            <div className="h-full w-full rounded-full bg-background flex items-center justify-center overflow-hidden">
              <img
                src={profileImage || HFG_DEFAULT_LOGO}
                alt="Profile Avatar"
                className="h-full w-full object-cover rounded-full"
              />
              
              {/* Loading overlay */}
              {uploadingProfile && (
                <div className="absolute inset-0 bg-black/50 rounded-full flex items-center justify-center">
                  <Loader2 className="h-6 w-6 text-white animate-spin" />
                </div>
              )}
            </div>
          </div>
          
          {/* Edit Button */}
          <label 
            htmlFor="profile-image-upload"
            className="absolute -bottom-1 -right-1 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border-2 border-background bg-primary text-primary-foreground shadow-lg transition-all duration-200 hover:scale-110 hover:bg-primary"
          >
            <input
              id="profile-image-upload"
              type="file"
              className="hidden"
              accept="image/*"
              onChange={handleProfileImageUpload}
              disabled={uploadingProfile}
            />
            <Edit className="h-4 w-4 text-primary-foreground" />
          </label>
        </div>
        
        <div className="space-y-2">
          <h3 className="text-base font-semibold text-foreground">{cafeProfile.name || "Cafe Name"}</h3>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <span className={badgeVariants({ variant: "success" })}>
              Gaming Cafe - Live
            </span>
            <span className={badgeVariants({ variant: "info" })}>
              {cafeProfile.membershipStatus || "Standard Member"}
            </span>
          </div>
        </div>
      </div>
      
      <div className="space-y-2">
        <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-foreground">
          <Globe className="h-4 w-4 text-primary" />
          <span className="truncate">{cafeProfile.website || "Not Available"}</span>
        </div>
        <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-foreground">
          <Mail className="h-4 w-4 text-primary" />
          <span className="truncate">{cafeProfile.email || "No Email Provided"}</span>
        </div>
      </div>
    </CardContent>
  </Card>
)}


            {/* Navigation Menu */}
            <Card className="account-panel overflow-hidden">
              <CardContent className="p-4">
                <nav className="space-y-2" aria-label="Account sections">
                  {ACCOUNT_NAV_GROUPS.map(group => {
                    const items = group.items.filter(item =>
                      (item.label !== "Owner Security" || activeStaff?.role === "owner") &&
                      (item.label !== "Staff Activity" || can("transactions.view")) &&
                      (item.label !== "Self QR & Wallet" || can("account.manage")) &&
                      (item.label !== "Session Timing" || can("booking.manage") || can("account.manage")) &&
                      (item.label !== "Booking Link & QR" || can("booking.manage") || can("account.manage")));
                    if (!items.length) return null;
                    return (
                      <div key={group.title} className="space-y-1">
                        <p className="px-2 pt-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group.title}</p>
                        {items.map(item => (
                          <Button
                            key={item.label}
                            variant="ghost"
                            className={cn(
                              "account-nav-item h-9 w-full justify-start rounded-md text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground",
                              page === item.label && "bg-muted text-foreground"
                            )}
                            aria-current={page === item.label ? "page" : undefined}
                            onClick={handleViewInpage}
                            data-label={item.label}
                          >
                            <item.icon className={cn("mr-2 h-4 w-4", page === item.label ? "text-primary" : "text-muted-foreground")} />
                            {item.label}
                          </Button>
                        ))}
                      </div>
                    );
                  })}
                </nav>
              </CardContent>
            </Card>
          </motion.div>

          {/* Main Content */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: 0.1 }}
            className="min-w-0 space-y-3"
          >
            {page === "Report an issue" && <CafeRequests vendorId={vendorId} onDocuments={()=>setPage("Verified Documents")} />}
            <div className="space-y-3">

{page === "Keyboard Shortcuts" && <CafeKeyboardShortcuts />}
{page === "Time Format" && <TimeFormatSettings />}
{page === "Booking Link & QR" && <CafeBookingLink />}
{page === "Session Timing" && <><FlexBookingSettings vendorId={vendorId ? Number(vendorId) : null} canEdit={can("account.manage")} /><UnusedTimeSettings vendorId={vendorId ? Number(vendorId) : null} canEdit={can("account.manage")} /></>}

 {page === "Cafe Gallery" && (
  <div>
    <Card className="account-panel overflow-hidden">
      <CardHeader className="pb-4">
        <CardTitle className="account-section-title flex items-center gap-2">Cafe Gallery</CardTitle>
        <CardDescription className="account-description">
          Photos shown on your cafe profile
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {uploadMessage && (
          <div className={cn(
            "p-3 rounded-md text-sm font-medium",
            uploadMessage.includes("successfully") || uploadMessage.includes("deleted") 
              ? "bg-emerald-500/20 text-emerald-400" 
              : uploadMessage.includes("Uploading") || uploadMessage.includes("Deleting")
              ? "bg-primary/20 text-primary"
              : "bg-red-500/20 text-red-400"
          )}>
            {uploadMessage}
          </div>
        )}
        
        <div className="account-gallery-grid">
          {cafeImages.map((image, index) => (
            <div
              key={cafeImageObjects[index]?.id ?? `${index}-${image}`}
              className="relative group aspect-square flex items-center justify-center border border-border rounded-md overflow-hidden shadow-sm"
            >
              <img
                src={image || "/placeholder.svg"}
                alt={`Cafe Image ${index + 1}`}
                className="object-cover w-full h-full rounded-md"
              />
              <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity rounded-md flex items-center justify-center">
                {/* Delete Button */}
                <Button
                  type="button"  // Prevent form submission
                  size="icon"
                  variant="ghost"
                  className="absolute top-2 right-2 text-white hover:bg-red-500/80 hover:text-white transition-colors"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    console.log('Delete button clicked for index:', index); // Debug log
                    
                    // Use appropriate delete function
                    if (cafeImageObjects.length > 0 && cafeImageObjects[index]?.id) {
                      handleDeleteImage(index);
                    } else {
                      handleDeleteImageByUrl(index);
                    }
                  }}
                  disabled={uploadMessage?.includes("Deleting")}
                  title="Delete image"
                >
                  {uploadMessage?.includes("Deleting") ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <X className="w-5 h-5" />
                  )}
                  <span className="sr-only">Remove image</span>
                </Button>
                
                {/* View Full Size Button */}
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="absolute top-2 left-2 text-white hover:bg-primary/80 hover:text-white transition-colors opacity-0 group-hover:opacity-100"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    window.open(image, '_blank');
                  }}
                  title="View full size"
                >
                  <ImageIcon className="w-5 h-5" />
                  <span className="sr-only">View full size</span>
                </Button>
                
                {/* Image Info Overlay */}
                <div className="absolute bottom-0 left-0 right-0 bg-black/60 p-2">
                  <p className="text-white text-xs font-medium">Image {index + 1}</p>
                </div>
              </div>
            </div>
          ))}
          
          {/* Add Photo Button */}
          <label className="aspect-square flex flex-col items-center justify-center border-2 border-dashed border-muted-foreground/50 rounded-md cursor-pointer hover:border-primary/70 transition-colors duration-200 bg-muted/20 text-muted-foreground">
            <input
              type="file"
              className="hidden"
              onChange={handleImageUpload}
              accept="image/*"
              disabled={uploadMessage?.includes("Uploading") || uploadMessage?.includes("Deleting")}
            />
            <div className="text-center">
              {uploadMessage?.includes("Uploading") ? (
                <>
                  <Loader2 className="w-8 h-8 mx-auto mb-2 animate-spin" />
                  <span className="text-sm font-medium">Uploading…</span>
                </>
              ) : (
                <>
                  <Camera className="w-8 h-8 mx-auto mb-2" />
                  <span className="text-sm font-medium">Add Photo</span>
                </>
              )}
            </div>
          </label>
        </div>
        
        {/* Gallery Stats */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between pt-4 border-t border-border space-y-2 sm:space-y-0">
          <div className="text-sm text-muted-foreground">
            {cafeImages.length} / 12 images uploaded
          </div>
          <div className="text-xs text-muted-foreground">
            Supported formats: JPG, PNG, WebP (Max 5MB each)
          </div>
        </div>
      </CardContent>
    </Card>
  </div>
)}



              
                    {page === "Business Details" && businessDetails && (
  <Card className="account-panel overflow-hidden">
    <CardHeader className="pb-4">
      <CardTitle className="account-section-title flex items-center gap-2">Business Details</CardTitle>
      <CardDescription className="account-description">
        Update your cafe's basic information
      </CardDescription>
    </CardHeader>
    <CardContent className="space-y-3">
      
      {/* Editable Business Details */}
      <div className="space-y-4">
        {[
          { key: 'displayName', label: 'Display name', type: 'text', value: businessDetails.displayName || businessDetails.businessName },
          { key: 'phone', label: 'Phone', type: 'tel', value: businessDetails.phone || "" },
          { key: 'website', label: 'Website', type: 'url', value: businessDetails.website || "" },
          { key: 'address', label: 'Address', type: 'textarea', value: businessDetails.address || "123 Cafe Street, Food District, City, 12345" }
        ].map((field) => (
          <div key={field.key} className="flex items-center space-x-3 p-3 rounded-lg border border-border hover:bg-muted/20 transition-colors">
            
            {/* Field Label and Content */}
            <div className="flex-1 space-y-1">
              <Label className="text-sm font-medium text-foreground">{field.label}</Label>
              {field.key === "displayName" && <p className="text-xs text-muted-foreground">Shown to gamers. Leave blank to use your business name.</p>}
              
              {editingBusinessField === field.key ? (
                // Edit Mode
                <div className="space-y-2">
                  {field.type === 'textarea' ? (
                    <Textarea
                      value={businessFormData[field.key] || ''}
                      onChange={(e) => handleBusinessFieldChange(field.key, e.target.value)}
                      className="bg-input border-input text-foreground resize-none"
                      rows={3}
                      maxLength={300}
                      aria-invalid={Boolean(businessFieldError(field.key, businessFormData[field.key] || '')) || undefined}
                    />
                  ) : (
                    <Input
                      type={field.type}
                      maxLength={field.key === "displayName" ? 120 : field.key === "phone" ? 16 : 200}
                      aria-label={field.label}
                      aria-invalid={Boolean(businessFieldError(field.key, businessFormData[field.key] || '')) || undefined}
                      value={businessFormData[field.key] || ''}
                      onChange={(e) => handleBusinessFieldChange(field.key, e.target.value)}
                      className="bg-input border-input text-foreground"
                    />
                  )}
                  {businessFieldError(field.key, businessFormData[field.key] || '') && (
                    <p role="alert" className="text-xs font-medium text-red-400">{businessFieldError(field.key, businessFormData[field.key] || '')}</p>
                  )}
                </div>
              ) : (
                // View Mode
                <p className="text-sm text-muted-foreground break-words">
                  {field.value || `No ${field.label.toLowerCase()} provided`}
                </p>
              )}
            </div>

            {/* Edit/Save/Cancel Buttons */}
            <div className="flex items-center space-x-2 shrink-0">
              {editingBusinessField === field.key ? (
                <>
                  <Button variant="soft-success"
                    type="button"
                    size="sm"
                    onClick={() => handleSaveBusinessField(field.key)}
                    disabled={savingBusinessField === field.key || Boolean(businessFieldError(field.key, businessFormData[field.key] || ''))}>
                    {savingBusinessField === field.key ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <>
                        <Save className="h-4 w-4 mr-1" />
                        Save
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleCancelBusinessEdit}
                    disabled={savingBusinessField === field.key}
                    className="border-border text-muted-foreground hover:bg-muted/10 hover:border-border"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => handleEditBusinessField(field.key)}
                  disabled={editingBusinessField !== null}
                  className="text-muted-foreground hover:text-foreground hover:bg-muted p-2"
                >
                  <Edit className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Non-editable Business Details */}
      <div className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-3 rounded-lg border border-border bg-muted/10">
            <Label className="text-sm font-medium text-foreground">Business Name</Label>
            <p className="text-sm text-muted-foreground mt-1">
              {businessDetails.businessName || "-"}
            </p>
          </div>
          <div className="p-3 rounded-lg border border-border bg-muted/10">
            <Label className="text-sm font-medium text-foreground">Business Type</Label>
            <p className="text-sm text-muted-foreground mt-1 capitalize">
              {businessDetails.businessType || "cafe"}
            </p>
          </div>
        </div>
      </div>
    </CardContent>
  </Card>
)}
{page === "Business Details" && businessDetails && (
  <CafeLocationEditor
    vendorId={vendorId}
    latitude={businessDetails.latitude}
    longitude={businessDetails.longitude}
    address={businessDetails.address}
    onSaved={point => setData((prev: any) => ({ ...prev, businessDetails: { ...prev?.businessDetails, latitude: String(point.lat), longitude: String(point.lng) } }))}
  />
)}

{page === "Operating Hours" && (
  <Card className="account-panel overflow-hidden">
    <CardHeader className="pb-4">
      <CardTitle className="account-section-title flex items-center gap-2">
        <Clock className="h-5 w-5 text-primary" />
        Operating Hours
      </CardTitle>
      <CardDescription className="account-description">
        Manage your cafe's working hours and slot durations
      </CardDescription>
    </CardHeader>
    <CardContent className="space-y-3">
      <div className="space-y-4">
        <Label className="text-foreground">Operating Hours</Label>
        {hoursMessage && <p role="status" className="text-sm">{hoursMessage}</p>}
        {!isOwnerSession && <p className="text-sm text-muted-foreground">Sign in as the cafe owner to change operating hours.</p>}
        <p className="text-sm text-muted-foreground">Closing before opening means overnight; equal times mean 24 hours. Existing bookings are kept.</p>
        <p className="text-xs text-muted-foreground">Set `open` and `close` to same time (or use `24H`) for 24-hour operation.</p>
        
        <div className="space-y-3">
          {hoursData.map((entry, index) => (
            <div key={index} className="flex items-center space-x-3 p-3 rounded-lg border border-border hover:bg-muted/20 transition-colors">
              {/* Day Name */}
              <div className="w-20">
                <span className="text-sm font-medium text-foreground capitalize">{entry.day}</span>
              </div>
              
              {/* Enable/Disable Checkbox */}
              <Checkbox 
                id={`day-${entry.day}`}
                checked={entry.isEnabled}
                onCheckedChange={(checked) => handleSlotToggle(entry.day, checked === true)}
                className="border-border data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
                disabled={editingSlot !== entry.day || savingSlot !== null}
              />
              
              {/* Time Inputs */}
              <div className="flex-1 grid grid-cols-2 gap-3">
                <TimeField
                  aria-label={`${entry.day} opening time`}
                  value={entry.open}
                  onValueChange={(value) => handleTimeChange(entry.day, 'open', value)}
                  className={`flex ${!entry.isEnabled ? 'opacity-50' : ''}`}
                  disabled={editingSlot !== entry.day || !entry.isEnabled || savingSlot !== null}
                />
                <TimeField
                  aria-label={`${entry.day} closing time`}
                  value={entry.close}
                  onValueChange={(value) => handleTimeChange(entry.day, 'close', value)}
                  className={`flex ${!entry.isEnabled ? 'opacity-50' : ''}`}
                  disabled={editingSlot !== entry.day || !entry.isEnabled || savingSlot !== null}
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  handleTimeChange(entry.day, 'open', '00:00');
                  handleTimeChange(entry.day, 'close', '00:00');
                }}
                disabled={editingSlot !== entry.day || !entry.isEnabled || savingSlot !== null}
                className="text-xs"
              >
                24H
              </Button>
              
              {/* Slot Duration Input */}
              <div className="flex items-center gap-1">
                <Label className="text-xs text-muted-foreground whitespace-nowrap">Duration:</Label>
                <div className="relative flex items-center">
                  <Input
                    type="number"
                    value={Number.isNaN(entry.slotDurationMinutes) ? "" : entry.slotDurationMinutes}
                    onChange={(e) => handleSlotDurationChange(entry.day, e.target.value === '' ? NaN : Number(e.target.value))}
                    className={`w-24 pr-9 bg-input border-input text-foreground text-center ${!entry.isEnabled ? 'opacity-50' : ''}`}
                    disabled={editingSlot !== entry.day || !entry.isEnabled || savingSlot !== null}
                    min="15"
                    max="240"
                    step="15"
                  />
                  <div className="pointer-events-none absolute right-2 text-muted-foreground">
                    <span className="text-xs text-muted-foreground">min</span>
                  </div>
                </div>
              </div>
              
              {/* Edit/Save Buttons */}
              <div className="flex items-center space-x-2 shrink-0">
                {editingSlot === entry.day ? (
                  <>
                    <Button variant="soft-success"
                      type="button"
                      size="sm"
                      onClick={() => handleSaveSlot(entry.day)}
                      disabled={savingSlot === entry.day}>
                      {savingSlot === entry.day ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <>
                          <Save className="h-4 w-4 mr-1" />
                          Save
                        </>
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleCancelEdit}
                      disabled={savingSlot === entry.day}
                      className="border-border text-muted-foreground hover:bg-muted/10 hover:border-border"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleEditSlot(entry.day)}
                    disabled={editingSlot !== null || !isOwnerSession}
                    className="text-muted-foreground hover:text-foreground hover:bg-muted p-2"
                  >
                    <Edit className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </CardContent>
  </Card>
)}

{page === "GST Setup" && (
  <Card className="account-panel overflow-hidden">
    <CardHeader className="pb-4">
      <CardTitle className="account-section-title flex items-center gap-2">GST Setup</CardTitle>
      <CardDescription className="account-description">
        Configure taxation profile for your cafe billing and transaction transparency.
      </CardDescription>
    </CardHeader>
    <CardContent className="space-y-4">
      {gstMessage && (
        <div className="rounded-md border border-border bg-primary/10 px-3 py-2 text-xs text-primary">
          {gstMessage}
        </div>
      )}

      {loadingGst ? (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <label className="flex items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                checked={gstProfile.gst_registered}
                onChange={(e) => setGstProfile((p) => ({ ...p, gst_registered: e.target.checked }))}
              />
              GST Registered
            </label>
            <label className="flex items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                checked={gstProfile.gst_enabled}
                onChange={(e) => setGstProfile((p) => ({ ...p, gst_enabled: e.target.checked }))}
              />
              Enable GST in Billing
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Input
              value={gstProfile.gstin}
              onChange={(e) => setGstProfile((p) => ({ ...p, gstin: e.target.value.toUpperCase() }))}
              className="border-border bg-card text-foreground"
              placeholder="GSTIN"
            />
            <Input
              value={gstProfile.legal_name}
              onChange={(e) => setGstProfile((p) => ({ ...p, legal_name: e.target.value }))}
              className="border-border bg-card text-foreground"
              placeholder="Legal Name"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <Input
              type="number"
              min={0}
              max={28}
              value={gstProfile.gst_rate}
              onChange={(e) => setGstProfile((p) => ({ ...p, gst_rate: Number(e.target.value || 0) }))}
              className="border-border bg-card text-foreground"
              placeholder="GST %"
            />
            <Input
              value={gstProfile.state_code}
              onChange={(e) =>
                setGstProfile((p) => ({ ...p, state_code: e.target.value.replace(/\D/g, "").slice(0, 2) }))
              }
              className="border-border bg-card text-foreground"
              placeholder="Cafe State Code"
            />
            <Input
              value={gstProfile.place_of_supply_state_code}
              onChange={(e) =>
                setGstProfile((p) => ({
                  ...p,
                  place_of_supply_state_code: e.target.value.replace(/\D/g, "").slice(0, 2),
                }))
              }
              className="border-border bg-card text-foreground"
              placeholder="Place of Supply"
            />
          </div>

          {/* GST is always inside the price now; tax_inclusive is kept as saved for older readers. */}
          <p className="text-sm text-muted-foreground">
            Prices include GST. Enter every price with GST already in it; bills and reports show the GST inside it.
          </p>

          <Button variant="soft-info"
            type="button"
            onClick={saveGstProfile}
            disabled={savingGst}>
            {savingGst ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save GST Setup
          </Button>
        </>
      )}
    </CardContent>
  </Card>
)}

                

            

              {page === "Verified Documents" && (
                <Card className="account-panel overflow-hidden">
                  <CardHeader className="pb-4">
                    <CardTitle className="account-section-title flex items-center gap-2">Verified Documents</CardTitle>
                    <CardDescription className="account-description">
                      Manage and preview your uploaded business documents
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-4">
                      {Array.isArray((data as any)?.documentAlerts) && (data as any).documentAlerts.length > 0 && (
                        <div className="space-y-2">
                          {(data as any).documentAlerts.map((alert: any, idx: number) => {
                            const isVerified = String(alert?.type || "").toLowerCase() === "verified";
                            return (
                              <div
                                key={`doc-alert-${idx}`}
                                className={cn(
                                  "rounded-lg border p-3 text-sm",
                                  isVerified
                                    ? "border-emerald-400/40 bg-emerald-500/10 text-emerald-100"
                                    : "border-red-400/40 bg-red-500/10 text-red-100"
                                )}
                              >
                                {alert?.message || "Document status updated."}
                              </div>
                            );
                          })}
                        </div>
                      )}
                      {documentActionMessage && (
                        <div className="rounded-lg border border-primary/40 bg-primary/10 p-3 text-sm text-foreground">
                          {documentActionMessage}
                        </div>
                      )}
                      {normalizedVerifiedDocuments && normalizedVerifiedDocuments.length > 0 ? (
                        normalizedVerifiedDocuments.map((doc: any) => (
                          <div
                            key={doc.id || doc.document_type || doc.name}
                            className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-4 rounded-lg border border-border hover:bg-muted/20 transition-colors duration-200"
                          >
                            <div className="flex items-center space-x-4 mb-3 sm:mb-0">
                              <FileText
                                className={cn(
                                  "h-5 w-5",
                                  doc.status === "verified"
                                    ? "text-emerald-500"
                                    : doc.status === "rejected"
                                    ? "text-red-500"
                                    : doc.status === "missing"
                                    ? "text-muted-foreground"
                                    : "text-amber-500"
                                )}
                              />
                              <div>
                                <button
                                  onClick={() => void handleDocumentPreview(doc)}
                                  className="font-medium text-primary hover:text-primary/80 hover:underline cursor-pointer text-left disabled:opacity-50 disabled:cursor-not-allowed"
                                  disabled={!doc.id || !doc.documentUrl}
                                  type="button"
                                >
                                  {doc.name}
                                </button>
                                <div className="text-sm text-muted-foreground">
                                  <p>Status: <span className={cn(
                                    "font-medium",
                                    doc.status === "verified" ? "text-emerald-600" :
                                    doc.status === "rejected" ? "text-red-600" : "text-amber-600"
                                    ,
                                    doc.status === "missing" && "text-muted-foreground"
                                  )}>{doc.status === "missing" ? "Missing" : doc.status}</span></p>
                                  {doc.uploadedAt && (
                                    <p>Uploaded: {new Date(doc.uploadedAt).toLocaleDateString()}</p>
                                  )}
                                  <p>{doc.hint}</p>
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center space-x-2 mt-3 sm:mt-0">
                              <Badge
                                variant={
                                  doc.status === "verified"
                                    ? "default"
                                    : doc.status === "rejected"
                                    ? "destructive"
                                    : "secondary"
                                }
                                className={cn(
                                  doc.status === "verified" && "bg-emerald-500/20 text-emerald-400",
                                  doc.status === "rejected" && "bg-red-500/20 text-red-400",
                                  doc.status === "pending" && "bg-amber-500/20 text-amber-400",
                                  doc.status === "missing" && "bg-muted/20 text-muted-foreground"
                                )}
                              >
                                {doc.status === "missing" ? "missing" : doc.status}
                              </Badge>
                              {doc.id && doc.documentUrl && (
                                <>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => void handleDocumentPreview(doc)}
                                    type="button"
                                    className="border-border text-foreground hover:bg-muted hover:text-foreground"
                                  >
                                    <FileText className="mr-1 h-4 w-4" />
                                    Preview
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => void downloadDocument(doc)}
                                    type="button"
                                    className="text-muted-foreground hover:text-foreground hover:bg-muted"
                                  >
                                    <Download className="mr-1 h-4 w-4" />
                                    Download
                                  </Button>
                                </>
                              )}
                              {doc.id && (
                                <>
                                  <input
                                    id={`doc-replace-${doc.id}`}
                                    type="file"
                                    className="hidden"
                                    accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx"
                                    onChange={(e) => {
                                      const selected = e.target.files?.[0] || null;
                                      void handleReplaceDocument(Number(doc.id), selected);
                                      e.currentTarget.value = "";
                                    }}
                                  />
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    type="button"
                                    disabled={uploadingDocumentId === Number(doc.id)}
                                    className="border-border text-foreground hover:bg-muted hover:text-foreground"
                                    onClick={() => {
                                      const inputEl = document.getElementById(`doc-replace-${doc.id}`) as HTMLInputElement | null;
                                      inputEl?.click();
                                    }}
                                  >
                                    {uploadingDocumentId === Number(doc.id) ? (
                                      <>
                                        <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                                        Updating
                                      </>
                                    ) : (
                                      <>Update</>
                                    )}
                                  </Button>
                                </>
                              )}
                              {!doc.id && doc.status === "missing" && (
                                <>
                                  <input
                                    id={`doc-upload-${doc.document_type}`}
                                    type="file"
                                    className="hidden"
                                    accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx"
                                    onChange={(e) => {
                                      const selected = e.target.files?.[0] || null;
                                      void handleUploadMissingDocument(String(doc.document_type || ""), selected);
                                      e.currentTarget.value = "";
                                    }}
                                  />
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    type="button"
                                    disabled={uploadingDocumentType === String(doc.document_type || "")}
                                    className="border-border text-foreground hover:bg-muted hover:text-foreground"
                                    onClick={() => {
                                      const inputEl = document.getElementById(`doc-upload-${doc.document_type}`) as HTMLInputElement | null;
                                      inputEl?.click();
                                    }}
                                  >
                                    {uploadingDocumentType === String(doc.document_type || "") ? (
                                      <>
                                        <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                                        Uploading
                                      </>
                                    ) : (
                                      <>Upload</>
                                    )}
                                  </Button>
                                </>
                              )}
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="text-center py-8">
                          <FileText className="mx-auto h-12 w-12 text-muted-foreground" />
                          <h3 className="mt-2 text-sm font-medium text-foreground">No documents uploaded</h3>
                          <p className="mt-1 text-sm text-muted-foreground">
                            Upload each missing document using the Upload button.
                          </p>
                        </div>
                      )}
                      <p className="text-xs text-muted-foreground">
                        Only these 4 onboarding documents are supported. Missing items are shown above.
                      </p>
                    </div>
                  </CardContent>
                </Card>
              )}



{/* BANK DETAILS PAGE */}
{page === "Bank Details" && (
  <>
    {/* FIRST CARD - BANK TRANSFER DETAILS */}
    <Card className="content-card account-panel mb-6 overflow-hidden">
      <CardHeader className="pb-4">
        <CardTitle className="account-section-title flex items-center gap-2">
          <CreditCard className="icon-lg text-muted-foreground" />
          Bank Details
        </CardTitle>
        <CardDescription className="account-description">
          Manage payout destination details (Bank + UPI).
        </CardDescription>
      </CardHeader>
      <CardContent className="content-card-padding">
        {loadingBank ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="icon-xl animate-spin text-primary" />
            <span className="body-text-muted ml-2">Loading payment details…</span>
          </div>
        ) : editingBank ? (
          // EDIT FORM
          <div className="space-y-4">
            <div className="rounded-lg border border-border bg-muted/20 p-3 text-xs text-muted-foreground">
              Add bank account details and optional UPI in one place.
            </div>

            {true ? (
              // BANK ACCOUNT FIELDS
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label className="form-label">Account Holder Name *</Label>
                  <Input
                    value={bankForm.accountHolderName || ''}
                    onChange={(e) => handleBankFormChange('accountHolderName', e.target.value)}
                    placeholder="Enter account holder name"
                    className="input-field"
                    required
                  />
                </div>
                <div>
                  <Label className="form-label">Bank Name *</Label>
                  <Input
                    value={bankForm.bankName || ''}
                    onChange={(e) => handleBankFormChange('bankName', e.target.value)}
                    placeholder="Enter bank name"
                    className="input-field"
                    required
                  />
                </div>
                <div>
                  <Label className="form-label">Account Number *</Label>
                  <Input
                    value={bankForm.accountNumber || ''}
                    onChange={(e) => handleBankFormChange('accountNumber', e.target.value)}
                    placeholder="Enter account number"
                    className="input-field"
                    required
                  />
                </div>
                <div>
                  <Label className="form-label">IFSC Code *</Label>
                  <Input
                    value={bankForm.ifscCode || ''}
                    onChange={(e) => handleBankFormChange('ifscCode', e.target.value.toUpperCase())}
                    placeholder="Enter IFSC code"
                    maxLength={11}
                    className="input-field"
                    required
                  />
                  <p className="body-text-small mt-1">
                    11-character IFSC code (e.g., SBIN0000123)
                  </p>
                </div>
                <div className="md:col-span-2">
                  <Label className="form-label">UPI ID (Optional)</Label>
                  <Input
                    value={bankForm.upiId || ''}
                    onChange={(e) => handleBankFormChange('upiId', e.target.value)}
                    placeholder="Enter UPI ID (optional)"
                    className="input-field"
                  />
                  <p className="body-text-small mt-1">
                    You can also add UPI ID as backup payment method
                  </p>
                </div>
              </div>
            ) : null}
            
            <div className="flex flex-col sm:flex-row gap-3">
              <Button 
                type="button"
                onClick={handleSaveBankDetails} 
                disabled={savingBank}
                className="btn-primary"
              >
                {savingBank ? (
                  <>
                    <Loader2 className="icon-md animate-spin mr-2" />
                    Saving…
                  </>
                ) : (
                  <>
                    <Save className="icon-md mr-2" />
                    Save Details
                  </>
                )}
              </Button>
              <Button 
                type="button"
                variant="outline" 
                onClick={() => setEditingBank(false)}
                disabled={savingBank}
                className="btn-secondary"
              >
                <X className="icon-md mr-2" />
                Cancel
              </Button>
            </div>
          </div>
        ) : bankDetails ? (
          // DISPLAY MODE
          <div className="space-y-4">
            <div className="flex items-center gap-2 mb-4 flex-wrap">
              <Badge variant="outline" className="badge-text">
                {bankDetails.upiId && !bankDetails.accountNumber 
                  ? 'UPI Payment' 
                  : bankDetails.accountNumber && !bankDetails.upiId
                  ? 'Bank Account'
                  : bankDetails.accountNumber && bankDetails.upiId
                  ? 'Bank Account + UPI'
                  : 'Payment Details'
                }
              </Badge>
              <Badge className={`badge-text ${
                bankDetails.verificationStatus === 'VERIFIED' 
                  ? 'bg-emerald-500/20 text-emerald-400' 
                  : bankDetails.verificationStatus === 'REJECTED'
                  ? 'bg-red-500/20 text-red-400'
                  : 'bg-amber-500/20 text-amber-400'
              }`}>
                {bankDetails.verificationStatus || 'PENDING'}
              </Badge>
            </div>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Show bank details only if account number exists */}
              {bankDetails.accountNumber && (
                <>
                  <div>
                    <Label className="form-label-small">Account Holder Name</Label>
                    <p className="body-text font-medium break-words">{bankDetails.accountHolderName}</p>
                  </div>
                  <div>
                    <Label className="form-label-small">Bank Name</Label>
                    <p className="body-text font-medium break-words">{bankDetails.bankName}</p>
                  </div>
                  <div>
                    <Label className="form-label-small">Account Number</Label>
                    <p className="body-text font-medium break-words">{bankDetails.accountNumber}</p>
                  </div>
                  <div>
                    <Label className="form-label-small">IFSC Code</Label>
                    <p className="body-text font-medium break-words">{bankDetails.ifscCode}</p>
                  </div>
                </>
              )}
              
              {/* Always show UPI if available */}
              {bankDetails.upiId && (
                <div className={bankDetails.accountNumber ? "" : "sm:col-span-2"}>
                  <Label className="form-label-small">UPI ID</Label>
                  <p className="body-text font-medium break-words">{bankDetails.upiId}</p>
                </div>
              )}
              
              {/* Show message if no data available */}
              {!bankDetails.accountNumber && !bankDetails.upiId && (
                <div className="sm:col-span-2 text-center py-4">
                  <p className="body-text-muted">No payment details available</p>
                </div>
              )}
            </div>
            
            <div className="flex flex-col sm:flex-row gap-3">
              <Button 
                type="button"
                onClick={() => setEditingBank(true)}
                className="btn-primary"
              >
                <Edit className="icon-md mr-2" />
                Edit Bank Details
              </Button>
              {bankDetails.verificationStatus === 'PENDING' && (
                <Button variant="soft-warning" 
                  type="button"
                  
                  disabled>
                  <Clock className="icon-md mr-2" />
                  Verification Pending
                </Button>
              )}
            </div>
          </div>
        ) : (
          // NO BANK DETAILS
          <div className="text-center py-8">
            <CreditCard className="mx-auto icon-xl text-muted-foreground mb-4" />
            <h3 className="section-title mb-2">No Bank Details Found</h3>
            <p className="body-text-muted mb-4">Add bank/UPI details to receive payouts</p>
            <Button 
              type="button"
              onClick={() => setEditingBank(true)}
              className="btn-primary"
            >
              <CreditCard className="icon-md mr-2" />
              Add Bank Details
            </Button>
          </div>
        )}

      </CardContent>
    </Card>

    <Card className="content-card account-panel mb-6 overflow-hidden">
      <CardHeader className="pb-4">
        <CardTitle className="account-section-title flex items-center gap-2">
          <Calendar className="icon-lg text-muted-foreground" />
          Bank Details History
        </CardTitle>
        <CardDescription className="account-description">
          Track who changed bank/UPI details and verification status updates.
        </CardDescription>
      </CardHeader>
      <CardContent className="content-card-padding">
        {loadingBankHistory ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="icon-xl animate-spin text-primary" />
            <span className="body-text-muted ml-2">Loading history…</span>
          </div>
        ) : bankDetailsHistory.length ? (
          <div className="dashboard-table-shell">
            <div className="dashboard-table-wrap">
              <table className="dashboard-table min-w-[1040px] max-md:min-w-[760px] border-collapse">
                <thead>
                  <tr className="table-header">
                    <th className="table-cell table-header-text text-left whitespace-nowrap">Changed At</th>
                    <th className="table-cell table-header-text text-left whitespace-nowrap">Changed By</th>
                    <th className="table-cell table-header-text text-left whitespace-nowrap">Mode</th>
                    <th className="table-cell table-header-text text-left whitespace-nowrap">Bank / UPI</th>
                    <th className="table-cell table-header-text text-left whitespace-nowrap">Verification</th>
                    <th className="table-cell table-header-text text-left whitespace-nowrap">Verified By</th>
                    <th className="table-cell table-header-text text-left whitespace-nowrap">Verified At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {bankDetailsHistory.map((row: any) => (
                    <tr key={row.id} className="table-row">
                      <td className="table-cell table-cell-text whitespace-nowrap">
                        {row.changed_at ? new Date(row.changed_at).toLocaleString("en-IN") : "-"}
                      </td>
                      <td className="table-cell table-cell-text whitespace-nowrap">
                        {row.changed_by_name || row.changed_by_staff_id || "System"}
                      </td>
                      <td className="table-cell table-cell-text whitespace-nowrap uppercase">
                        {row.payment_mode || "-"}
                      </td>
                      <td className="table-cell table-cell-text">
                        <div>{row.account_number_masked || "-"}</div>
                        <div className="text-xs text-muted-foreground">{row.upi_id_masked || "-"}</div>
                      </td>
                      <td className="table-cell table-cell-text whitespace-nowrap">
                        {row.verification_status || (row.is_verified ? "VERIFIED" : "PENDING")}
                      </td>
                      <td className="table-cell table-cell-text whitespace-nowrap">
                        {row.verified_by_name || "-"}
                      </td>
                      <td className="table-cell table-cell-text whitespace-nowrap">
                        {row.verified_at ? new Date(row.verified_at).toLocaleString("en-IN") : "-"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No bank detail history found yet.</p>
        )}
      </CardContent>
    </Card>
  </>
)}

{page === "Owner Security" && activeStaff?.role === "owner" && <OwnerSecuritySettings key={activeStaff.id} />}

{page === "Staff Activity" && can("transactions.view") && <CafeWalletWorkspace embedded view="activity" />}

{page === "Self QR & Wallet" && can("account.manage") && <CafeWalletWorkspace embedded view="settings" />}
{page === "Payment Methods" && (<><Card className="payment-methods-panel content-card shadow-lg">
      <CardHeader>
        <CardTitle className="account-section-title flex items-center gap-2">
          <Settings className="icon-lg" />
          Payment Methods
        </CardTitle>
        <CardDescription className="account-description">
          Choose how customers can pay for bookings at your cafe.
        </CardDescription>
      </CardHeader>
      <CardContent className="content-card-padding">
        {/* Success/Error Messages */}
        {paymentMethodSuccess && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-4 flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-emerald-300"
          >
            <span className="body-text-small font-medium flex-1 break-words">{paymentMethodSuccess}</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={clearPaymentMethodMessages}
              className="ml-auto h-6 w-6 p-0 text-emerald-400 hover:text-emerald-300 flex-shrink-0"
            >
              <X className="icon-xs" />
            </Button>
          </motion.div>
        )}

        {paymentMethodError && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="dashboard-error-banner mb-4 flex items-center gap-2"
          >
            <span className="body-text-small font-medium flex-1 break-words">{paymentMethodError}</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={clearPaymentMethodMessages}
              className="ml-auto h-6 w-6 p-0 text-red-400 hover:text-red-300 flex-shrink-0"
            >
              <X className="icon-xs" />
            </Button>
          </motion.div>
        )}

        {/* Loading State */}
        {loadingPaymentMethods ? (
          <div className="flex items-center justify-center py-12">
            <div className="flex flex-col items-center gap-3">
              <Loader2 className="icon-xl animate-spin text-primary" />
              <span className="body-text-small">Loading payment methods…</span>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">Payment methods this cafe accepts. Cafe Wallet and Hash Wallet are separate balances.</p>
            {/* Available Payment Methods */}
            {Array.isArray(paymentMethods) && paymentMethods.length > 0 ? (
              <>
                {/* Header Info */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between p-3 bg-muted/30 rounded-lg border border-border gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="w-2 h-2 bg-primary rounded-full flex-shrink-0"></div>
                    <span className="body-text font-medium">
                      Booking payment methods ({paymentMethods.length})
                    </span>
                  </div>
                  <Badge variant="outline" className="badge-text w-fit">
                    {paymentMethods.filter(m => m.is_enabled).length} Active
                  </Badge>
                </div>
                
                {/* Payment Method List */}
                <div className="space-y-3">
                  {paymentMethods.map((method, index) => {
                    const normalizedName = normalizePaymentMethodName(method.method_name);
                    const isAutoManaged = Boolean(method.is_auto_managed);
                    return (
                    <motion.div
                      key={method.pay_method_id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: index * 0.1 }}
                      className="group"
                    >
                      <div className={cn(
                        "grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_180px] items-center p-4 rounded-lg border transition-all duration-200 hover:shadow-md gap-3 sm:gap-4",
                        method.is_enabled 
                          ? "border-primary/50 bg-primary/5" 
                          : "border-border bg-muted/20 hover:border-primary/30"
                      )}>
                        {/* Method Info */}
                        <div className="flex items-start sm:items-center space-x-4 min-w-0 w-full">
                          <div className="flex-shrink-0">
                            {normalizedName === 'pay_at_cafe' ? (
                              <div className={cn(
                                "w-12 h-12 rounded-lg flex items-center justify-center border transition-colors",
                                method.is_enabled 
                                  ? "bg-primary/30 border-primary/50" 
                                  : "bg-primary/10 border-border"
                              )}>
                                <Coffee className={cn(
                                  "icon-lg transition-colors",
                                  method.is_enabled ? "text-primary" : "text-primary"
                                )} />
                              </div>
                            ) : normalizedName === "cafe_specific_pass" ? (
                              <div className={cn(
                                "w-12 h-12 rounded-lg flex items-center justify-center border transition-colors",
                                method.is_enabled 
                                  ? "bg-emerald-500/30 border-emerald-500/50" 
                                  : "bg-emerald-500/10 border-emerald-500/20"
                              )}>
                                <Wallet className={cn(
                                  "icon-lg transition-colors",
                                  method.is_enabled ? "text-emerald-500" : "text-emerald-300"
                                )} />
                              </div>
                            ) : (
                              <div className={cn(
                                "w-12 h-12 rounded-lg flex items-center justify-center border transition-colors",
                                method.is_enabled 
                                  ? "bg-purple-500/30 border-purple-500/50" 
                                  : "bg-purple-500/10 border-purple-500/20"
                              )}>
                                <CreditCard className={cn(
                                  "icon-lg transition-colors",
                                  method.is_enabled ? "text-purple-600" : "text-purple-400"
                                )} />
                              </div>
                            )}
                          </div>
                          
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1 flex-wrap">
                              <h4 className="body-text font-semibold break-words">
                                {method.display_name}
                              </h4>
                              {method.is_enabled && (
                                <Badge 
                                  variant="default"
                                  className="bg-emerald-500/20 text-emerald-500 border-emerald-500/30 badge-text"
                                >
                                  Active
                                </Badge>
                              )}
                            </div>
                            <p className="body-text-small break-words">
                              {method.description}
                            </p>
                            
                            {/* Show registration info */}
                            <div className="mt-2 flex items-center gap-1 body-text-small flex-wrap">
                              <div className={cn(
                                "w-1 h-1 rounded-full flex-shrink-0",
                                method.is_enabled ? "bg-emerald-500" : "bg-muted"
                              )}></div>
                              <span className={cn(
                                method.is_enabled ? "text-emerald-600" : "text-muted-foreground"
                              )}>
                                {isAutoManaged
                                  ? (method.is_enabled ? "Auto-enabled (active cafe pass found)" : "Auto-disabled (no active cafe pass)")
                                  : (method.is_enabled ? "Accepted at your cafe" : "Currently disabled")}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Toggle Switch */}
                        <div className="flex items-center justify-between sm:justify-end space-x-3 sm:space-x-4 w-full sm:w-[180px] sm:ml-auto">
                          {/* Status Text */}
                          <div className="text-left sm:text-right min-w-[88px] flex-1 sm:flex-initial">
                            {isAutoManaged ? (
                              <span className="body-text-small text-muted-foreground font-semibold tracking-wide">AUTO</span>
                            ) : togglingMethod === method.pay_method_id ? (
                              <span className="body-text-small text-primary font-medium">
                                {method.is_enabled ? 'Removing…' : 'Adding…'}
                              </span>
                            ) : (
                              <span className={cn(
                                "body-text-small font-semibold",
                                method.is_enabled ? "text-emerald-500" : "text-muted-foreground"
                              )}>
                                {method.is_enabled ? 'ACTIVE' : 'INACTIVE'}
                              </span>
                            )}
                          </div>
                          
                          {/* Toggle Switch */}
                          <div className="flex-shrink-0">
                            <ToggleSwitch
                              enabled={method.is_enabled}
                              onToggle={() => handleTogglePaymentMethod(method.pay_method_id, method.is_enabled)}
                              disabled={isAutoManaged || (togglingMethod !== null && togglingMethod !== method.pay_method_id)}
                              loading={togglingMethod === method.pay_method_id}
                              size="default"
                            />
                          </div>
                        </div>
                      </div>
                    </motion.div>
                    );
                  })}
                </div>
                
                {/* Summary Footer */}
                <div className="mt-6 p-4 bg-muted/30 rounded-lg border border-border">
                  <div className="flex flex-col sm:flex-row items-start gap-3">
                    <div className="w-5 h-5 bg-primary/20 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5">
                      <div className="w-2 h-2 bg-primary rounded-full"></div>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <span className="body-text font-medium">Registration Status</span>
                        <Badge 
                          variant={paymentMethods.filter(m => m.is_enabled).length > 0 ? "default" : "secondary"}
                          className={cn(
                            "badge-text",
                            paymentMethods.filter(m => m.is_enabled).length > 0 
                              ? "bg-emerald-500/20 text-emerald-500 border-emerald-500/30" 
                              : "bg-amber-500/20 text-amber-600 border-amber-500/30"
                          )}
                        >
                          {paymentMethods.filter(m => m.is_enabled).length > 0 ? 'Ready' : 'Setup Required'}
                        </Badge>
                      </div>
                      <div className="body-text-small break-words">
                        {paymentMethods.filter(m => m.is_enabled).length === 0 ? (
                          <span className="text-amber-600">Register at least one payment method to accept payments.</span>
                        ) : (
                          <>
                            <span className="text-emerald-600">Registered methods: </span>
                            <span className="font-medium">
                              {paymentMethods.filter(m => m.is_enabled).map(m => m.display_name).join(', ')}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div className="text-center py-12">
                <div className="w-16 h-16 bg-muted/50 rounded-full flex items-center justify-center mx-auto mb-4">
                  <Settings className="icon-xl text-muted-foreground" />
                </div>
                <h3 className="section-title mb-2">No Payment Methods Available</h3>
                <p className="body-text-muted mb-6 max-w-sm mx-auto">
                  No payment methods are available in the system. Please contact support.
                </p>
                <Button 
                  type="button"
                  onClick={fetchPaymentMethods}
                  disabled={loadingPaymentMethods}
                  className="btn-primary"
                >
                  {loadingPaymentMethods ? (
                    <>
                      <Loader2 className="icon-md mr-2 animate-spin" />
                      Refreshing…
                    </>
                  ) : (
                    <>
                      <Settings className="icon-md mr-2" />
                      Refresh
                    </>
                  )}
                </Button>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card></>)}


{/* ==================== PAYOUT HISTORY PAGE ==================== */}
{page === "Payout History" && (
  <Card className="content-card account-panel overflow-hidden">
    <CardHeader className="pb-4">
      <CardTitle className="account-section-title flex items-center gap-2">
        <DollarSign className="icon-lg text-muted-foreground" />
        Payout History
      </CardTitle>
      <CardDescription className="account-description">
        View your payout transaction history
      </CardDescription>
    </CardHeader>
    <CardContent className="content-card-padding">
      {loadingPayouts ? (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="icon-xl animate-spin text-primary" />
          <span className="body-text-muted ml-2">Loading payout history…</span>
        </div>
      ) : Array.isArray(payouts) && payouts.length > 0 ? (
        <div className="space-y-4">
          <div className="dashboard-table-shell">
            <div className="dashboard-table-wrap">
            <table className="dashboard-table min-w-[800px] max-md:min-w-[700px] border-collapse">
              <thead>
                <tr className="table-header">
                  <th className="table-cell table-header-text text-left whitespace-nowrap">Date</th>
                  <th className="table-cell table-header-text text-left whitespace-nowrap">Amount</th>
                  <th className="table-cell table-header-text text-left whitespace-nowrap">Mode</th>
                  <th className="table-cell table-header-text text-left whitespace-nowrap">UTR Number</th>
                  <th className="table-cell table-header-text text-left whitespace-nowrap">Status</th>
                  <th className="table-cell table-header-text text-left whitespace-nowrap">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {payouts.map((payout, index) => (
                  <tr
                    key={payout?.id || index}
                    className="table-row"
                  >
                    <td className="table-cell table-cell-text whitespace-nowrap">
                      {payout?.payoutDate
                        ? new Date(payout.payoutDate).toLocaleDateString("en-IN")
                        : "-"}
                    </td>
                    <td className="table-cell table-cell-text font-medium whitespace-nowrap">
                      <FontAwesomeIcon icon={faIndianRupeeSign} className="w-3 h-3 mr-1" />
                      {payout?.amount ? parseFloat(payout.amount).toFixed(2) : "0.00"}
                    </td>
                    <td className="table-cell table-cell-text whitespace-nowrap">
                      <Badge variant="outline" className="badge-text">
                        {payout?.transferMode || "NA"}
                      </Badge>
                    </td>
                    <td className="table-cell table-cell-text whitespace-nowrap">
                      {payout?.utrNumber || "-"}
                    </td>
                    <td className="table-cell whitespace-nowrap">
                      <Badge
                        className={cn(
                          "badge-text",
                          payout?.status === "SUCCESS"
                            ? "bg-emerald-500/20 text-emerald-400"
                            : payout?.status === "FAILED"
                            ? "bg-red-500/20 text-red-400"
                            : "bg-amber-500/20 text-amber-400"
                        )}
                      >
                        {payout?.status || "PENDING"}
                      </Badge>
                    </td>
                    <td className="table-cell table-cell-text max-w-[200px] truncate">
                      {payout?.remarks || "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>

          {/* Mobile scroll indicator */}
          <div className="block sm:hidden text-center body-text-small text-muted-foreground border-t border-border pt-3">
            ← Scroll horizontally to view all columns →
          </div>

          {/* Pagination */}
          {payoutTotalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-4 flex-wrap">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPayoutPage(Math.max(1, payoutPage - 1))}
                disabled={payoutPage === 1}
                className="btn-secondary"
              >
                Previous
              </Button>
              <span className="body-text-small text-muted-foreground px-3">
                Page {payoutPage} of {payoutTotalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPayoutPage(Math.min(payoutTotalPages, payoutPage + 1))}
                disabled={payoutPage >= payoutTotalPages}
                className="btn-secondary"
              >
                Next
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className="text-center py-12">
          <DollarSign className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
          <h3 className="section-title mb-2">No Payout History</h3>
          <p className="body-text-muted">Your payout transactions will appear here</p>
        </div>
      )}
    </CardContent>
  </Card>
)}

{page === "Notification Preferences" && (
  <Tabs value={notificationTab} onValueChange={setNotificationTab} className="mb-4">
    <TabsList>
      <TabsTrigger value="whatsapp">WhatsApp messages</TabsTrigger>
      <TabsTrigger value="alerts">Dashboard alerts</TabsTrigger>
    </TabsList>
  </Tabs>
)}
{page === "Notification Preferences" && notificationTab === "whatsapp" && <WhatsAppSettings />}
{page === "Notification Preferences" && notificationTab === "alerts" && (
  <Card className="content-card account-panel overflow-hidden">
    <CardHeader className="pb-4">
      <CardTitle className="account-section-title flex items-center gap-2">
        <BellRing className="icon-lg text-muted-foreground" />
        Booking Notifications
      </CardTitle>
      <CardDescription className="account-description">
        Control app booking alerts shown in your dashboard.
      </CardDescription>
    </CardHeader>
    <CardContent className="space-y-4">
      {loadingNotificationPrefs ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading notification settings…
        </div>
      ) : (
        <>
          {[
            { key: "app_booking_notifications_enabled", label: "Receive all app booking notifications" },
            { key: "pay_at_cafe_enabled", label: "Pay at Cafe notifications" },
            { key: "hash_wallet_enabled", label: "Hash Wallet notifications" },
            { key: "payment_gateway_enabled", label: "Payment Gateway notifications" },
            { key: "pass_enabled", label: "Pass booking notifications" },
          ].map((item) => (
            <div key={item.key} className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
              <p className="text-sm text-foreground">{item.label}</p>
              <ToggleSwitch
                enabled={Boolean((notificationPrefs as any)[item.key])}
                loading={savingNotificationPrefs}
                onToggle={() => {
                  const enabled = !Boolean((notificationPrefs as any)[item.key]);
                  const next = { ...notificationPrefs, [item.key]: enabled } as any;
                  if (item.key === "app_booking_notifications_enabled" && !enabled) {
                    next.pay_at_cafe_enabled = false;
                    next.hash_wallet_enabled = false;
                    next.payment_gateway_enabled = false;
                    next.pass_enabled = false;
                  }
                  setNotificationPrefs(next);
                  saveNotificationPreferences(next);
                }}
              />
            </div>
          ))}
          <div className="my-3 border-t border-border" />
          <div className="space-y-3">
            <div>
              <p className="text-sm font-medium text-foreground">Pay at Cafe Automation</p>
              <p className="text-xs text-muted-foreground">
                Choose automatic handling for pending pay-at-cafe requests.
              </p>
            </div>
            {loadingPayAtCafeAutomation ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading auto settings…
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
                  <p className="text-sm text-foreground">Auto Accept</p>
                  <ToggleSwitch
                    enabled={Boolean(payAtCafeAutomation.auto_accept_enabled)}
                    loading={savingPayAtCafeAutomation}
                    onToggle={() => {
                      const next = {
                        ...payAtCafeAutomation,
                        auto_accept_enabled: !payAtCafeAutomation.auto_accept_enabled,
                        auto_reject_enabled: payAtCafeAutomation.auto_accept_enabled ? payAtCafeAutomation.auto_reject_enabled : false,
                      };
                      setPayAtCafeAutomation(next);
                      savePayAtCafeAutomation(next);
                    }}
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
                  <div>
                    <p className="text-sm text-foreground">Auto Reject</p>
                    <p className="text-xs text-muted-foreground">
                      Reject pending requests after timeout.
                    </p>
                  </div>
                  <ToggleSwitch
                    enabled={Boolean(payAtCafeAutomation.auto_reject_enabled)}
                    loading={savingPayAtCafeAutomation}
                    onToggle={() => {
                      const next = {
                        ...payAtCafeAutomation,
                        auto_reject_enabled: !payAtCafeAutomation.auto_reject_enabled,
                        auto_accept_enabled: payAtCafeAutomation.auto_reject_enabled ? payAtCafeAutomation.auto_accept_enabled : false,
                      };
                      setPayAtCafeAutomation(next);
                      savePayAtCafeAutomation(next);
                    }}
                  />
                </div>
                <div className="flex items-center gap-3 rounded-lg border border-border px-3 py-2">
                  <Label className="text-sm text-foreground">Auto Reject Timeout (minutes)</Label>
                  <Input
                    type="number"
                    min={1}
                    max={240}
                    value={payAtCafeAutomation.auto_reject_after_minutes}
                    onChange={(e) => {
                      const timeout = Math.max(1, Math.min(240, Number(e.target.value || 15)));
                      const next = { ...payAtCafeAutomation, auto_reject_after_minutes: timeout };
                      setPayAtCafeAutomation(next);
                    }}
                    onBlur={() => savePayAtCafeAutomation(payAtCafeAutomation)}
                    className="h-8 w-24"
                  />
                </div>
              </>
            )}
          </div>
        </>
      )}
    </CardContent>
  </Card>
)}

{page === "Subscription Details" && (
  <Card className="content-card account-panel overflow-hidden">
    <CardHeader className="pb-4">
      <CardTitle className="account-section-title flex items-center gap-2">
        <Wallet className="icon-lg text-muted-foreground" />
        Subscription
      </CardTitle>
      <CardDescription className="account-description">
        Your plan, automatic monthly renewals, PC licences and invoices.
      </CardDescription>
    </CardHeader>
    <CardContent>
      <SubscriptionManager embedded />
    </CardContent>
  </Card>
)}

{page === "Settlement Report" && (
  <Card className="content-card account-panel overflow-hidden">
    <CardHeader className="pb-4">
      <CardTitle className="account-section-title flex items-center gap-2">
        <Calendar className="icon-lg text-muted-foreground" />
        Date-wise Settlement
      </CardTitle>
      <CardDescription className="account-description">
        What Hash collected for you, the app fee, payouts sent and what is still pending, by day.
      </CardDescription>
    </CardHeader>
    <CardContent className="space-y-4">
      <SettlementSummaryPanel vendorId={vendorId} />
    </CardContent>
  </Card>
)}






                {/* Action Buttons */}
              {/**<div className="flex justify-end space-x-4">
                <Button variant="outline" className="border-border text-foreground hover:bg-muted hover:text-foreground">Cancel</Button>
                <Button type="submit" className="bg-primary hover:bg-primary/90 text-primary-foreground">Save Changes</Button>
              </div> **/}
            </div>
          </motion.div>
        </div>
      </div>
      <DocumentPreviewModal />
      <UpdatingOverlay visible={savingSlot !== null} />

 {otpLoading && (
  <div className="fixed inset-0 flex items-center justify-center z-50 bg-black/60 backdrop-blur-sm">
    <div className="w-20 h-20 border-4 border-t-transparent animate-spin rounded-full border-t-2 border-b-2 border-emerald-500"></div>
  </div>
)}



      
{!isOwnerSession && (
  <OTPVerificationModal
    isOpen={otpModalOpen}
    onClose={() => {
      setOtpModalOpen(false);
      setPendingPage(null);
    }}
    onVerifySuccess={handleOTPVerifySuccess}
    vendorId={vendorId}
    pageType={getRestrictedPageType(pendingPage || "Payout History")}
    pageName={pendingPage}
  />
)}

   

    </div>

  
  );
}
