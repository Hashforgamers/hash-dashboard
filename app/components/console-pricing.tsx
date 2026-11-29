"use client";
import { buttonVariants } from "@/components/ui/button";

import DeskRateEditor from "./desk-rate-card";
import { creditAuthHeaders } from "@/lib/credit-auth";
import { useActionFeedback } from "../hooks/use-action-feedback";
import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Monitor,
  Check,
  Plus,
  Loader2,
  Minus,
  Save,
  Users,
  AlertTriangle,
} from "lucide-react";
import { BOOKING_URL, DASHBOARD_URL } from "@/src/config/env";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useModuleCache } from "@/app/hooks/useModuleCache";
import { useDashboardData } from "@/app/context/DashboardDataContext";
import {
  normalizeConsoleSlug,
  resolveConsoleColor,
  resolveConsoleIcon,
  type ConsoleCatalogItem,
} from "./console-catalog";
import {
  DEFAULT_CONSOLE_TYPES,
  controllerPreviewQuantities,
  defaultControllerPricing,
  squadGroupLabelByConsoleType,
  squadRuleDefaults,
} from "./console-pricing/constants";
import { OfferFormModal } from "./console-pricing/offer-form-modal";
import { OffersSection } from "./console-pricing/offers-section";
import { ConsolePricingTabNav } from "./console-pricing/tab-nav";
import type {
  AvailableGame,
  ConsoleType,
  ControllerPricingState,
  ControllerTier,
  CreditFormState,
  MonthlyCreditAccount,
  MonthlyCreditLedgerEntry,
  OfferFormState,
  PricingOffer,
  PricingState,
  PricingTab,
  SquadPricingState,
  VendorTaxProfile,
  VendorUser,
} from "./console-pricing/types";
import {
  discountToFinalTotalAmount,
  finalTotalAmountToDiscount,
  getConsoleDisplayName,
  normalizePricingState,
  normalizeSquadPricing,
  parseCurrencyInput,
  readPricingValue,
  round2,
  squadRowKey,
  toBackendPricingKey,
} from "./console-pricing/utils";

export default function ConsolePricing() {
  const { reportError, confirmAction, feedback } = useActionFeedback();
  const renderCountRef = useRef(0);
  const cacheSyncRunsRef = useRef(0);
  const priceStateSetCountRef = useRef(0);
  const lastPriceSetAtRef = useRef<string>("");
  const [debugEnabled, setDebugEnabled] = useState(false);

  renderCountRef.current += 1;

  const { vendorId: contextVendorId } = useDashboardData();
  const [catalogVendorId, setCatalogVendorId] = useState<number | null>(null);
  const [pricesVendorId, setPricesVendorId] = useState<number | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [consoleTypes, setConsoleTypes] = useState<ConsoleType[]>(DEFAULT_CONSOLE_TYPES);
  const [prices, setPrices] = useState<PricingState>(() => {
    const initialPrices: PricingState = {};
    DEFAULT_CONSOLE_TYPES.forEach((c) => {
      initialPrices[c.type] = { value: 0, isValid: true, hasChanged: false };
    });
    return initialPrices;
  });

  const [isLoading, setIsLoading] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [vendorId, setVendorId] = useState<number | null>(null);
  const [pricingDevice, setPricingDevice] = useState("");
  const [activeTab, setActiveTab] = useState<PricingTab>("default");
  const [viewMode, setViewMode] = useState<"grid" | "table">("table");
  const [offers, setOffers] = useState<PricingOffer[]>([]);
  const [availableGames, setAvailableGames] = useState<AvailableGame[]>([]);
  const [isLoadingOffers, setIsLoadingOffers] = useState(false);
  const [showOfferForm, setShowOfferForm] = useState(false);
  const [editingOffer, setEditingOffer] = useState<PricingOffer | null>(null);

  // ✅ Separate loading states for create and update
  const [isCreatingOffer, setIsCreatingOffer] = useState(false);
  const [isUpdatingOffer, setIsUpdatingOffer] = useState(false);
  const [deletingOfferId, setDeletingOfferId] = useState<number | null>(null);
  const [controllerPricing, setControllerPricing] = useState<ControllerPricingState>(defaultControllerPricing);
  const [isLoadingControllerPricing, setIsLoadingControllerPricing] = useState(false);
  const [isSavingControllerPricing, setIsSavingControllerPricing] = useState(false);
  const [controllerPricingError, setControllerPricingError] = useState<string | null>(null);
  const [controllerPricingChanged, setControllerPricingChanged] = useState(false);
  const [activeControllerConsole, setActiveControllerConsole] = useState<string>("");
  const [squadPlayerLimits, setSquadPlayerLimits] = useState<Record<string, number>>({});
  const [squadPricing, setSquadPricing] = useState<SquadPricingState>(squadRuleDefaults);
  const [isLoadingSquadPricing, setIsLoadingSquadPricing] = useState(false);
  const [isSavingSquadPricing, setIsSavingSquadPricing] = useState(false);
  const [squadPricingChanged, setSquadPricingChanged] = useState(false);
  const [squadPricingError, setSquadPricingError] = useState<string | null>(null);
  const [squadFinalDraft, setSquadFinalDraft] = useState<Record<string, string>>({});
  const [squadRuleWarnings, setSquadRuleWarnings] = useState<Record<string, string>>({});
  const [taxProfile, setTaxProfile] = useState<VendorTaxProfile>({
    vendor_id: 0,
    gst_registered: false,
    gst_enabled: false,
    gst_rate: 18,
    tax_inclusive: false,
    gstin: "",
    legal_name: "",
    state_code: "",
    place_of_supply_state_code: "",
  });
  const [isLoadingTaxProfile, setIsLoadingTaxProfile] = useState(false);
  const [isSavingTaxProfile, setIsSavingTaxProfile] = useState(false);
  const [taxProfileError, setTaxProfileError] = useState<string | null>(null);

  const [vendorUsers, setVendorUsers] = useState<VendorUser[]>([]);
  const [monthlyCreditAccounts, setMonthlyCreditAccounts] = useState<MonthlyCreditAccount[]>([]);
  const [isLoadingCredit, setIsLoadingCredit] = useState(false);
  const [isSavingCredit, setIsSavingCredit] = useState(false);
  const [creditError, setCreditError] = useState<string | null>(null);
  const [creditForm, setCreditForm] = useState<CreditFormState>({
    user_id: "",
    credit_limit: "",
    billing_cycle_day: "1",
    grace_days: "5",
    is_active: true,
    notes: "",
  });
  const [statementUserId, setStatementUserId] = useState<number | null>(null);
  const [statementRows, setStatementRows] = useState<MonthlyCreditLedgerEntry[]>([]);
  const [isLoadingStatement, setIsLoadingStatement] = useState(false);

  const [offerForm, setOfferForm] = useState<OfferFormState>({
    available_game_id: "",
    offered_price: "",
    start_date: "",
    start_time: "",
    end_date: "",
    end_time: "",
    offer_name: "",
    offer_description: "",
  });

  const validatePrice = (value: number) => Number.isInteger(value) && value >= 0 && value <= 10000;
  const buildPricingStateFromIncoming = (incoming: PricingState, types: ConsoleType[]): PricingState => {
    const next: PricingState = { ...incoming };
    types.forEach((consoleType) => {
      if (!next[consoleType.type]) {
        next[consoleType.type] = { value: 0, isValid: true, hasChanged: false };
      } else {
        next[consoleType.type] = {
          value: Number(next[consoleType.type].value || 0),
          isValid: true,
          hasChanged: false,
        };
      }
    });
    return next;
  };
  const mergePricingState = (prev: PricingState, incoming: PricingState, types: ConsoleType[]): PricingState => {
    const next = { ...prev };
    Object.entries(incoming).forEach(([key, value]) => {
      // Preserve local unsaved edits from being overwritten by cache sync.
      if (prev[key]?.hasChanged) return;
      next[key] = value;
    });
    types.forEach((consoleType) => {
      if (!next[consoleType.type]) {
        next[consoleType.type] = { value: 0, isValid: true, hasChanged: false };
      }
    });
    return next;
  };
  const isPricingStateEqual = (a: PricingState, b: PricingState) => {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const key of keys) {
      const left = a[key];
      const right = b[key];
      if (!left && !right) continue;
      if (!left || !right) return false;
      if (
        Number(left.value) !== Number(right.value) ||
        Boolean(left.isValid) !== Boolean(right.isValid) ||
        Boolean(left.hasChanged) !== Boolean(right.hasChanged)
      ) {
        return false;
      }
    }
    return true;
  };

  const basePricingKey = vendorId ? `pricing_base:${vendorId}` : "pricing_base:0";
  const offersKey = vendorId ? `pricing_offers:${vendorId}` : "pricing_offers:0";
  const controllerKey = vendorId ? `pricing_controller:${vendorId}` : "pricing_controller:0";
  const squadKey = vendorId ? `pricing_squad:${vendorId}` : "pricing_squad:0";
  const taxKey = vendorId ? `pricing_tax:${vendorId}` : "pricing_tax:0";
  const gamesKey = vendorId ? `pricing_games:${vendorId}` : "pricing_games:0";
  const pricingVersionKey = vendorId ? `pricing:${vendorId}` : "pricing:0";

  const { data: cachedBasePricing, error: basePricingError, refresh: refreshBasePricingCache } = useModuleCache<PricingState>(
    basePricingKey,
    async () => {
      if (!vendorId) return {};
      const res = await fetch(`${DASHBOARD_URL}/api/vendor/${vendorId}/console-pricing`, { headers: creditAuthHeaders() });
      if (!res.ok) throw new Error("Failed");
      const data = await res.json();
      const pricingPayload = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
      const dynamicTypes = new Set<string>([
        ...consoleTypes.map((consoleType) => normalizeConsoleSlug(consoleType.type)),
        ...Object.keys(pricingPayload).map((key) => normalizeConsoleSlug(key)),
      ]);
      const newPrices: PricingState = {};
      dynamicTypes.forEach((type) => {
        if (!type) return;
        newPrices[type] = { value: readPricingValue(pricingPayload, type), isValid: true, hasChanged: false };
      });
      return newPrices;
    },
    120000,
    pricingVersionKey, Boolean(vendorId)
  );

  const { data: cachedOffers, refresh: refreshOffersCache } = useModuleCache<PricingOffer[]>(
    offersKey,
    async () => {
      if (!vendorId) return [];
      const res = await fetch(`${DASHBOARD_URL}/api/vendor/${vendorId}/pricing-offers`, { headers: creditAuthHeaders() });
      if (!res.ok) throw new Error("Failed");
      const data = await res.json();
      return Array.isArray(data?.offers) ? data.offers : [];
    },
    120000,
    pricingVersionKey, Boolean(vendorId && activeTab === "offers")
  );

  const { data: cachedControllerPricing, refresh: refreshControllerCache } = useModuleCache<ControllerPricingState>(
    controllerKey,
    async () => {
      if (!vendorId) return defaultControllerPricing;
      const res = await fetch(`${DASHBOARD_URL}/api/vendor/${vendorId}/controller-pricing`, { headers: creditAuthHeaders() });
      if (!res.ok) throw new Error("Failed to fetch controller pricing");
      const data = await res.json();
      const pricingData = data?.pricing || {};
      const next: ControllerPricingState = {};
      Object.entries(pricingData as Record<string, any>).forEach(([rawType, item]) => {
        const consoleType = normalizeConsoleSlug(rawType);
        if (!consoleType) return;
        next[consoleType] = {
          base_price: Number(item?.base_price ?? 0),
          charge_mode: item?.charge_mode === "per_hour" ? "per_hour" : "per_session",
          tiers: Array.isArray(item?.tiers)
            ? item.tiers.map((tier: any) => ({
                id: String(tier?.id ?? `${consoleType}-tier-${Date.now()}-${Math.random()}`),
                quantity: Number(tier?.quantity ?? 2),
                total_price: Number(tier?.total_price ?? 0),
              }))
            : [],
        };
      });
      return next;
    },
    120000,
    pricingVersionKey, Boolean(vendorId && activeTab === "controllers")
  );

  const { data: cachedSquadPricing, refresh: refreshSquadCache } = useModuleCache<SquadPricingState>(
    squadKey,
    async () => {
      if (!vendorId) return squadRuleDefaults;
      const res = await fetch(`${DASHBOARD_URL}/api/vendor/${vendorId}/squad-pricing-rules`, { headers: creditAuthHeaders() });
      if (!res.ok) throw new Error("Failed to fetch squad pricing rules");
      const data = await res.json();
      return Array.isArray(data?.rules) ? data.rules : data;
    },
    120000,
    pricingVersionKey, Boolean(vendorId && activeTab === "squad")
  );

  const { data: cachedTaxProfile, refresh: refreshTaxCache } = useModuleCache<VendorTaxProfile>(
    taxKey,
    async () => {
      if (!vendorId) return taxProfile;
      const res = await fetch(`${DASHBOARD_URL}/api/vendor/${vendorId}/tax-profile`, { headers: creditAuthHeaders() });
      const data = await res.json();
      if (!res.ok) throw new Error("Failed to fetch tax profile");
      return data?.profile || data;
    },
    120000,
    pricingVersionKey, Boolean(vendorId && activeTab === "gst")
  );

  const { data: cachedAvailableGames, refresh: refreshGamesCache } = useModuleCache<AvailableGame[]>(
    gamesKey,
    async () => {
      if (!vendorId) return [];
      const res = await fetch(`${DASHBOARD_URL}/api/vendor/${vendorId}/available-games`, { headers: creditAuthHeaders() });
      if (!res.ok) throw new Error("Failed");
      const data = await res.json();
      return Array.isArray(data)
        ? data
        : data.games || data.available_games || data.data || [];
    },
    120000,
    pricingVersionKey, Boolean(vendorId && activeTab === "offers")
  );

  useEffect(() => {
    setVendorId(contextVendorId);
  }, [contextVendorId]);

  useEffect(() => {
    if (!vendorId) return;
    let mounted = true;
    setCatalogError(null);
    setCatalogVendorId(null);

    const loadConsoleTypes = async () => {
      try {
        const [catalogRes, gamesRes] = await Promise.all([
          fetch(`${DASHBOARD_URL}/api/console-types?vendor_id=${vendorId}`, { headers: creditAuthHeaders() }),
          fetch(`${DASHBOARD_URL}/api/vendor/${vendorId}/available-games`, { headers: creditAuthHeaders() }),
        ]);

        if (!catalogRes.ok || !gamesRes.ok) throw new Error("Unable to load console types.");
        const catalogJson = await catalogRes.json();
        const gamesJson = await gamesRes.json();
        const catalogItems = Array.isArray(catalogJson?.console_types)
          ? (catalogJson.console_types as ConsoleCatalogItem[])
          : [];
        const availableGameItems = Array.isArray(gamesJson)
          ? gamesJson
          : gamesJson?.games || gamesJson?.available_games || gamesJson?.data || [];

        const dynamicTypes = new Map<string, ConsoleType>();
        const addType = (rawSlug: unknown, rawName?: unknown, rawIcon?: unknown) => {
          const slug = normalizeConsoleSlug(String(rawSlug || ""));
          if (!slug || dynamicTypes.has(slug)) return;
          const displayName = getConsoleDisplayName(slug, typeof rawName === "string" ? rawName : undefined);
          dynamicTypes.set(slug, {
            type: slug,
            name: displayName,
            icon: resolveConsoleIcon(typeof rawIcon === "string" ? rawIcon : undefined, slug),
            color: "bg-primary/10",
            iconColor: resolveConsoleColor(slug),
            description: `${displayName} systems`,
          });
        };

        catalogItems
          .filter((item) => item?.is_active !== false && availableGameItems.some((game: any) => normalizeConsoleSlug(game.platform_type || game.game_name) === normalizeConsoleSlug(item.slug)))
          .forEach((item) => addType(item.slug, item.display_name, item.icon));

        availableGameItems.forEach((game: any) => {
          addType(game?.platform_type || game?.game_name, game?.display_name || game?.game_name);
        });

        if (!mounted) return;
        const mergedTypes = Array.from(dynamicTypes.values());
        setConsoleTypes(mergedTypes);
        setAvailableGames(availableGameItems);
        setPricingDevice(current => mergedTypes.some(item=>item.type === current) ? current : mergedTypes[0]?.type || "");
        setCatalogVendorId(vendorId);
        setPrices((prev) => {
          const next = { ...prev };
          mergedTypes.forEach((consoleType) => {
            if (!next[consoleType.type]) {
              next[consoleType.type] = { value: 0, isValid: true, hasChanged: false };
            }
          });
          return next;
        });
      } catch {
        if (mounted) setCatalogError("Unable to load console pricing.");
      }
    };

    loadConsoleTypes();

    return () => {
      mounted = false;
    };
  }, [vendorId, catalogAttempt]);

  useEffect(() => {
    const enabled = new URLSearchParams(window.location.search).get("debugPricing") === "1";
    setDebugEnabled(enabled);
    if (enabled) {
      console.info("[console-pricing-debug] enabled (via ?debugPricing=1)");
    }
  }, []);

  useEffect(() => {
    if (!debugEnabled) return;
    const snapshot = {
      renders: renderCountRef.current,
      cacheSyncRuns: cacheSyncRunsRef.current,
      priceStateSets: priceStateSetCountRef.current,
      lastPriceSetAt: lastPriceSetAtRef.current || "-",
      activeTab,
      showOfferForm,
      vendorId,
    };
    (window as any).__consolePricingDebug = snapshot;
    console.debug("[console-pricing-debug] render", snapshot);
  });

  useEffect(() => {
    if (!vendorId) return;
    cacheSyncRunsRef.current += 1;
    if (debugEnabled) {
      console.debug("[console-pricing-debug] base-pricing sync start", {
        run: cacheSyncRunsRef.current,
        hasCached: Boolean(cachedBasePricing && Object.keys(cachedBasePricing).length > 0),
      });
    }
    if (cachedBasePricing) {
      const normalizedCached = normalizePricingState(cachedBasePricing);
      setPrices((prev) => {
        const next = mergePricingState(prev, normalizedCached, consoleTypes);
        const changed = !isPricingStateEqual(prev, next);
        if (changed) {
          priceStateSetCountRef.current += 1;
          lastPriceSetAtRef.current = new Date().toISOString();
          if (debugEnabled) {
            console.debug("[console-pricing-debug] setPrices from cache", {
              count: priceStateSetCountRef.current,
              at: lastPriceSetAtRef.current,
            });
          }
        }
        return changed ? next : prev;
      });
      setPricesVendorId(vendorId);
      return;
    }

  }, [vendorId, cachedBasePricing, consoleTypes, refreshBasePricingCache, debugEnabled]);

  useEffect(() => {
    if (vendorId && activeTab === "offers") {
      if (cachedOffers) {
        setOffers(cachedOffers);
      } else {
        fetchOffers();
      }
      if (cachedAvailableGames) {
        setAvailableGames(cachedAvailableGames);
      } else {
        fetchAvailableGames();
      }
    }
  }, [vendorId, activeTab, cachedOffers, cachedAvailableGames]);

  useEffect(() => {
    if (!vendorId || activeTab !== "controllers") return;
    if (cachedControllerPricing) {
      setControllerPricing(cachedControllerPricing);
      const keys = Object.keys(cachedControllerPricing);
      if (keys.length > 0 && !keys.includes(activeControllerConsole)) {
        setActiveControllerConsole(keys[0]);
      }
      return;
    }
    fetchControllerPricing();
  }, [vendorId, activeTab, cachedControllerPricing, activeControllerConsole]);

  useEffect(() => {
    if (!vendorId || activeTab !== "squad") return;
    if (cachedSquadPricing) {
      setSquadPricing(normalizeSquadPricing(cachedSquadPricing));
      setSquadPlayerLimits(cachedSquadPricing.max_players || {});
      return;
    }
    fetchSquadPricingRules();
  }, [vendorId, activeTab, cachedSquadPricing]);

  useEffect(() => {
    if (!vendorId || activeTab !== "gst") return;
    if (cachedTaxProfile) {
      setTaxProfile(cachedTaxProfile);
      return;
    }
    fetchTaxProfile();
  }, [vendorId, activeTab, cachedTaxProfile]);

  useEffect(() => {
    if (!vendorId || activeTab !== "credit") return;
    fetchVendorUsers();
    fetchMonthlyCreditAccounts();
  }, [vendorId, activeTab]);

  useEffect(() => {
    if (activeTab !== "offers" && showOfferForm) {
      setShowOfferForm(false);
      resetOfferForm();
    }
  }, [activeTab, showOfferForm]);

  const fetchControllerPricing = async () => {
    if (!vendorId) return;
    setIsLoadingControllerPricing(true);
    setControllerPricingError(null);
    try {
      const data = await refreshControllerCache(true);
      if (data) {
        setControllerPricing(data);
        const keys = Object.keys(data);
        if (keys.length > 0 && !keys.includes(activeControllerConsole)) {
          setActiveControllerConsole(keys[0]);
        }
      }
      setControllerPricingChanged(false);
    } catch (error) {
      console.error("Failed to load controller pricing", error);
      setControllerPricingError("Unable to load controller pricing from server.");
    } finally {
      setIsLoadingControllerPricing(false);
    }
  };

  const fetchSquadPricingRules = async () => {
    if (!vendorId) return;
    setIsLoadingSquadPricing(true);
    setSquadPricingError(null);
    try {
      const data = await refreshSquadCache(true);
      setSquadPricing(normalizeSquadPricing(data));
      setSquadPlayerLimits(data.max_players || {});
      setSquadFinalDraft({});
      setSquadRuleWarnings({});
      setSquadPricingChanged(false);
    } catch (error) {
      console.error("Failed to load squad pricing rules", error);
      setSquadPricingError("Unable to load squad pricing rules.");
    } finally {
      setIsLoadingSquadPricing(false);
    }
  };

  const fetchOffers = async () => {
    if (!vendorId) return;
    setIsLoadingOffers(true);
    try {
      const data = await refreshOffersCache(true);
      setOffers(data || []);
    } catch (error) {
      console.error("Error:", error);
      setOffers([]);
    } finally {
      setIsLoadingOffers(false);
    }
  };

  const fetchTaxProfile = async () => {
    if (!vendorId) return;
    setIsLoadingTaxProfile(true);
    setTaxProfileError(null);
    try {
      const profile = await refreshTaxCache(true);
      const safeProfile = profile || {};
      setTaxProfile({
        vendor_id: vendorId,
        gst_registered: Boolean(safeProfile.gst_registered),
        gst_enabled: Boolean(safeProfile.gst_enabled),
        gst_rate: Number(safeProfile.gst_rate ?? 18),
        tax_inclusive: Boolean(safeProfile.tax_inclusive),
        gstin: safeProfile.gstin || "",
        legal_name: safeProfile.legal_name || "",
        state_code: safeProfile.state_code || "",
        place_of_supply_state_code: safeProfile.place_of_supply_state_code || "",
      });
    } catch (error) {
      console.error("Failed to fetch GST profile", error);
      setTaxProfileError("Unable to load GST setup.");
    } finally {
      setIsLoadingTaxProfile(false);
    }
  };

  const saveTaxProfile = async () => {
    if (!vendorId) return;
    setIsSavingTaxProfile(true);
    setTaxProfileError(null);
    try {
      const res = await fetch(`${DASHBOARD_URL}/api/vendor/${vendorId}/tax-profile`, {
        method: "PUT",
        headers: creditAuthHeaders(),
        body: JSON.stringify({
          gst_registered: taxProfile.gst_registered,
          gst_enabled: taxProfile.gst_enabled,
          gst_rate: Number(taxProfile.gst_rate || 0),
          tax_inclusive: taxProfile.tax_inclusive,
          gstin: taxProfile.gstin || null,
          legal_name: taxProfile.legal_name || null,
          state_code: taxProfile.state_code || null,
          place_of_supply_state_code: taxProfile.place_of_supply_state_code || null,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) throw new Error(data?.message || "Failed to save GST setup");
      showToast("GST setup saved successfully.");
      fetchTaxProfile();
    } catch (error) {
      console.error("Failed to save GST setup", error);
      setTaxProfileError(error instanceof Error ? error.message : "Unable to save GST setup.");
    } finally {
      setIsSavingTaxProfile(false);
    }
  };

  const fetchVendorUsers = async () => {
    if (!vendorId) return;
    try {
      const res = await fetch(`${BOOKING_URL}/api/vendor/${vendorId}/users`);
      if (!res.ok) throw new Error("Failed to fetch users");
      const data = await res.json();
      setVendorUsers(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Failed to fetch users", error);
      setVendorUsers([]);
    }
  };

  const fetchMonthlyCreditAccounts = async () => {
    if (!vendorId) return;
    setIsLoadingCredit(true);
    setCreditError(null);
    try {
      const res = await fetch(`${BOOKING_URL}/api/vendor/${vendorId}/monthly-credit/accounts`, { headers: creditAuthHeaders() });
      if (!res.ok) throw new Error("Failed to fetch accounts");
      const data = await res.json();
      setMonthlyCreditAccounts(Array.isArray(data?.accounts) ? data.accounts : []);
    } catch (error) {
      console.error("Failed to fetch monthly credit accounts", error);
      setCreditError("Unable to load monthly credit accounts.");
      setMonthlyCreditAccounts([]);
    } finally {
      setIsLoadingCredit(false);
    }
  };

  const saveMonthlyCreditAccount = async () => {
    if (!vendorId) return;
    if (!creditForm.user_id) {
      setCreditError("Select a known player first.");
      return;
    }

    if (!(await confirmAction({ title: "Save credit limit?", description: `Set this gamer's credit limit to ₹${Number(creditForm.credit_limit || 0).toFixed(2)}.`, action: "Save limit" }))) return;
    setIsSavingCredit(true);
    setCreditError(null);
    try {
      const res = await fetch(`${BOOKING_URL}/api/vendor/${vendorId}/monthly-credit/accounts`, {
        method: "PUT",
        headers: creditAuthHeaders(),
        body: JSON.stringify({
          confirmed: true,
          user_id: Number(creditForm.user_id),
          credit_limit: Number(creditForm.credit_limit || 0),
          billing_cycle_day: Number(creditForm.billing_cycle_day || 1),
          grace_days: Number(creditForm.grace_days || 5),
          is_active: Boolean(creditForm.is_active),
          notes: creditForm.notes || "",
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) throw new Error(data?.message || "Failed to save account");
      showToast("Known player credit account saved.");
      fetchMonthlyCreditAccounts();
    } catch (error) {
      console.error("Failed to save monthly credit account", error);
      setCreditError(error instanceof Error ? error.message : "Unable to save credit account.");
    } finally {
      setIsSavingCredit(false);
    }
  };

  const fetchCreditStatement = async (userId: number) => {
    if (!vendorId) return;
    setStatementUserId(userId);
    setIsLoadingStatement(true);
    try {
      const res = await fetch(`${BOOKING_URL}/api/vendor/${vendorId}/monthly-credit/statement/${userId}`, { headers: creditAuthHeaders() });
      const data = await res.json();
      if (!res.ok || !data?.success) throw new Error(data?.message || "Failed to fetch statement");
      setStatementRows(Array.isArray(data?.entries) ? data.entries : []);
    } catch (error) {
      console.error("Failed to fetch monthly credit statement", error);
      setStatementRows([]);
    } finally {
      setIsLoadingStatement(false);
    }
  };

  const fetchAvailableGames = async () => {
    if (!vendorId) return;
    try {
      const gamesArray = await refreshGamesCache(true);
      if (gamesArray) setAvailableGames(gamesArray);
    } catch (error) {
      setAvailableGames([]);
    }
  };

  const showToast = (message: string) => {
    setSuccessMessage(message);
    setShowSuccess(true);
    setTimeout(() => setShowSuccess(false), 3000);
  };

  const handlePriceChange = (consoleType: string, inputValue: string) => {
    const numericValue = parseCurrencyInput(inputValue);
    const isValid = /^\d+$/.test(inputValue.replace(/[₹,\s]/g, "")) && validatePrice(numericValue);
    setPrices((prev) => ({
      ...prev,
      [consoleType]: { value: numericValue, isValid, hasChanged: true },
    }));
    if (isValid) {
      setErrors((prev) => { const n = { ...prev }; delete n[consoleType]; return n; });
    } else {
      setErrors((prev) => ({ ...prev, [consoleType]: "Use a whole-rupee slot price between ₹0 and ₹10,000" }));
    }
  };

  const handleSave = async () => {
    if (Object.values(errors).length > 0 || Object.values(prices).some((p) => !p.isValid)) return;
    setIsLoading(true);
    try {
      const payload = consoleTypes.reduce((acc, consoleType) => {
        const normalizedKey = normalizeConsoleSlug(consoleType.type);
        const payloadKey = toBackendPricingKey(normalizedKey);
        const value = prices[normalizedKey]?.value ?? prices[consoleType.type]?.value ?? 0;
        acc[payloadKey] = value;
        return acc;
      }, {} as Record<string, number>);
      const response = await fetch(`${DASHBOARD_URL}/api/vendor/${vendorId}/console-pricing`, {
        method: "POST",
        headers: creditAuthHeaders(),
        body: JSON.stringify(payload),
      });
      const saved = await response.json();
      if (!response.ok) throw new Error(saved.error || saved.message || "Unable to save pricing");
      showToast("Pricing updated successfully!");
      await refreshBasePricingCache(true);
      setPrices((prev) => {
        const n = { ...prev };
        Object.keys(n).forEach((k) => (n[k].hasChanged = false));
        return n;
      });
    } catch (error) {
      reportError(error instanceof Error ? error.message : "Error saving changes.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetDefaultPricing = async () => {
    if (!vendorId) return;
    setIsLoading(true);
    try {
      const fresh = await refreshBasePricingCache(true);
      const normalized = normalizePricingState((fresh || {}) as PricingState);
      setPrices(buildPricingStateFromIncoming(normalized, consoleTypes));
      setErrors({});
      showToast("Default pricing reset to latest saved values.");
    } catch (error) {
      console.error("Failed to reset default pricing", error);
      reportError("Unable to reset pricing.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleCreateOffer = async () => {
    if (!vendorId) return;
    setIsCreatingOffer(true); // ✅ loader on
    try {
      const response = await fetch(`${DASHBOARD_URL}/api/vendor/${vendorId}/pricing-offers`, {
        method: "POST",
        headers: creditAuthHeaders(),
        body: JSON.stringify({
          available_game_id: parseInt(offerForm.available_game_id),
          offered_price: parseFloat(offerForm.offered_price),
          start_date: offerForm.start_date,
          start_time: offerForm.start_time,
          end_date: offerForm.end_date,
          end_time: offerForm.end_time,
          offer_name: offerForm.offer_name,
          offer_description: offerForm.offer_description || null,
        }),
      });
      if (!response.ok) throw new Error("Failed");
      showToast("Offer created successfully!");
      setShowOfferForm(false);
      resetOfferForm();
      fetchOffers();
    } catch (error: any) {
      reportError(error.message || "Error creating offer");
    } finally {
      setIsCreatingOffer(false); // ✅ loader off
    }
  };

  const handleUpdateOffer = async () => {
    if (!vendorId || !editingOffer) return;
    setIsUpdatingOffer(true); // ✅ loader on
    try {
      const response = await fetch(
        `${DASHBOARD_URL}/api/vendor/${vendorId}/pricing-offers/${editingOffer.id}`,
        {
          method: "PUT",
          headers: creditAuthHeaders(),
          body: JSON.stringify({
            offered_price: parseFloat(offerForm.offered_price),
            start_date: offerForm.start_date,
            start_time: offerForm.start_time,
            end_date: offerForm.end_date,
            end_time: offerForm.end_time,
            offer_name: offerForm.offer_name,
            offer_description: offerForm.offer_description || null,
          }),
        }
      );
      if (!response.ok) throw new Error("Failed");
      showToast("Offer updated successfully!");
      setShowOfferForm(false);
      resetOfferForm();
      fetchOffers();
    } catch (error) {
      reportError("Error updating offer");
    } finally {
      setIsUpdatingOffer(false); // ✅ loader off
    }
  };

  const handleDeleteOffer = async (id: number) => {
    if (!vendorId || !(await confirmAction({ title: `Delete "${offers.find(o => o.id === id)?.name || "pricing offer"}"?`, description: "This removes the promotion from the pricing configuration. New bookings will no longer use this offer.", action: "Delete offer" }))) return;
    setDeletingOfferId(id); // ✅ loader on for this specific row
    try {
      const response = await fetch(`${DASHBOARD_URL}/api/vendor/${vendorId}/pricing-offers/${id}`, {
        method: "DELETE",
        headers: creditAuthHeaders(),
      });
      if (!response.ok) throw new Error("Unable to delete offer. Please retry.");
      showToast("Offer deleted!");
      fetchOffers();
    } catch (error) {
      reportError("Error deleting offer");
    } finally {
      setDeletingOfferId(null); // ✅ loader off
    }
  };

  const handleEditOffer = (offer: PricingOffer) => {
    setEditingOffer(offer);
    setOfferForm({
      available_game_id: offer.available_game_id.toString(),
      offered_price: offer.offered_price.toString(),
      start_date: offer.start_date,
      start_time: offer.start_time,
      end_date: offer.end_date,
      end_time: offer.end_time,
      offer_name: offer.offer_name,
      offer_description: offer.offer_description || "",
    });
    setShowOfferForm(true);
  };

  const resetOfferForm = () => {
    setOfferForm({
      available_game_id: "",
      offered_price: "",
      start_date: "",
      start_time: "",
      end_date: "",
      end_time: "",
      offer_name: "",
      offer_description: "",
    });
    setEditingOffer(null);
  };

  const getConsoleIcon = (type: string) =>
    consoleTypes.find((c) => normalizeConsoleSlug(c.type) === normalizeConsoleSlug(type))?.icon ||
    resolveConsoleIcon(undefined, type) ||
    Monitor;

  const updateControllerBasePrice = (consoleType: string, value: string) => {
    const nextValue = value.trim() === "" ? 0 : Number(value);
    setControllerPricing((prev) => ({
      ...prev,
      [consoleType]: {
        ...(prev[consoleType] || { base_price: 0, tiers: [] }),
        base_price: nextValue,
      },
    }));
    setControllerPricingChanged(true);
  };

  const addControllerTier = (consoleType: string) => {
    setControllerPricing((prev) => {
      const current = prev[consoleType] || { base_price: 0, tiers: [] };
      const nextQty = Math.max(2, ...current.tiers.map((t) => t.quantity + 1));
      const newTier: ControllerTier = {
        id: `${consoleType}-tier-${Date.now()}`,
        quantity: nextQty,
        total_price: current.base_price * nextQty,
      };
      return {
        ...prev,
        [consoleType]: {
          ...current,
          tiers: [...current.tiers, newTier],
        },
      };
    });
    setControllerPricingChanged(true);
  };

  const updateControllerTier = (
    consoleType: string,
    tierId: string,
    field: "quantity" | "total_price",
    value: string
  ) => {
    const nextValue = value.trim() === "" ? 0 : Number(value);
    setControllerPricing((prev) => {
      const current = prev[consoleType] || { base_price: 0, tiers: [] };
      return {
        ...prev,
        [consoleType]: {
          ...current,
          tiers: current.tiers.map((tier) =>
            tier.id === tierId
              ? {
                  ...tier,
                  [field]: nextValue,
                }
              : tier
          ),
        },
      };
    });
    setControllerPricingChanged(true);
  };

  const removeControllerTier = (consoleType: string, tierId: string) => {
    setControllerPricing((prev) => {
      const current = prev[consoleType] || { base_price: 0, tiers: [] };
      return {
        ...prev,
        [consoleType]: {
          ...current,
          tiers: current.tiers.filter((tier) => tier.id !== tierId),
        },
      };
    });
    setControllerPricingChanged(true);
  };

  const setControllerChargeMode = (consoleType: string, mode: "per_session" | "per_hour") => {
    setControllerPricing((prev) => ({
      ...prev,
      [consoleType]: { ...(prev[consoleType] || { base_price: 0, tiers: [] }), charge_mode: mode },
    }));
    setControllerPricingChanged(true);
  };

  const calculateControllerTotal = (consoleType: string, quantity: number) => {
    const config = controllerPricing[consoleType];
    if (!config || quantity <= 0) return 0;

    const base = config.base_price;
    const tiers = config.tiers.filter((tier) => tier.quantity > 0).sort((a, b) => a.quantity - b.quantity);
    const dp = Array(quantity + 1).fill(Number.POSITIVE_INFINITY);
    dp[0] = 0;

    for (let i = 1; i <= quantity; i += 1) {
      dp[i] = Math.min(dp[i], dp[i - 1] + base);
      for (const tier of tiers) {
        if (tier.quantity <= i) {
          dp[i] = Math.min(dp[i], dp[i - tier.quantity] + tier.total_price);
        }
      }
    }

    return Number.isFinite(dp[quantity]) ? dp[quantity] : quantity * base;
  };

  const saveControllerPricing = async () => {
    if (!vendorId) return;
    setIsSavingControllerPricing(true);
    setControllerPricingError(null);

    const invalid = controllerConsoleTabs.some(c => {
      const config = controllerPricing[c.type];
      return !config || !Number.isFinite(config.base_price) || config.base_price < 0 ||
        config.tiers.some(t => !Number.isInteger(t.quantity) || t.quantity < 2 || t.quantity > 64 || !Number.isFinite(t.total_price) || t.total_price < 0) ||
        new Set(config.tiers.map(t => t.quantity)).size !== config.tiers.length;
    });
    if (invalid) {setControllerPricingError('Use valid prices and unique whole controller quantities from 2 to 64.');setIsSavingControllerPricing(false);return;}
    const pricingPayload = controllerConsoleTabs.reduce(
      (acc, consoleType) => {
        const config = controllerPricing[consoleType.type] || { base_price: 0, tiers: [] };
        const normalizedTiers = config.tiers
          .map((tier) => ({
            quantity: Number(tier.quantity),
            total_price: Math.max(0, Number(tier.total_price || 0)),
          }))
          .filter((tier, index, arr) => arr.findIndex((t) => t.quantity === tier.quantity) === index)
          .sort((a, b) => a.quantity - b.quantity);

        acc[consoleType.type] = {
          base_price: Math.max(0, Number(config.base_price || 0)),
          tiers: normalizedTiers,
          charge_mode: config.charge_mode || "per_session",
        };
        return acc;
      },
      {} as Record<string, { base_price: number; tiers: Array<{ quantity: number; total_price: number }>; charge_mode: string }>
    );

    try {
      const response = await fetch(`${DASHBOARD_URL}/api/vendor/${vendorId}/controller-pricing`, {
        method: "PUT",
        headers: creditAuthHeaders(),
        body: JSON.stringify({ pricing: pricingPayload }),
      });
      const data = await response.json();
      if (!response.ok || !data?.success) {
        const backendMessage =
          data?.message || (Array.isArray(data?.errors) ? data.errors.join(", ") : "Unable to save");
        throw new Error(backendMessage);
      }

      showToast("Controller pricing saved successfully.");
      setControllerPricingChanged(false);
      fetchControllerPricing();
    } catch (error) {
      console.error("Failed to save controller pricing", error);
      setControllerPricingError(error instanceof Error ? error.message : "Unable to save controller pricing.");
    } finally {
      setIsSavingControllerPricing(false);
    }
  };

  const updateSquadRule = (group: string, playerCount: number, value: string) => {
    const parsed = Math.max(0, Math.min(90, Number(value) || 0));
    const rowKey = squadRowKey(group, playerCount);
    setSquadPricing((prev) => ({
      ...prev,
      [group]: {
        ...(prev[group] || {}),
        [String(playerCount)]: parsed,
      },
    }));
    setSquadFinalDraft((prev) => {
      const next = { ...prev };
      delete next[rowKey];
      return next;
    });
    setSquadRuleWarnings((prev) => {
      const next = { ...prev };
      delete next[rowKey];
      return next;
    });
    setSquadPricingChanged(true);
  };

  const updateSquadRuleByFinalAmount = (group: string, playerCount: number, value: string, basePrice: number) => {
    const rowKey = squadRowKey(group, playerCount);
    setSquadFinalDraft((prev) => ({ ...prev, [rowKey]: value }));

    const parsed = Number(value);
    const maxTotal = round2(Math.max(0, basePrice * playerCount));
    if (!Number.isNaN(parsed) && parsed > maxTotal) {
      setSquadRuleWarnings((prev) => ({
        ...prev,
        [rowKey]: `Discounted price is more than base price. Max allowed is ₹${maxTotal}.`,
      }));
    } else {
      setSquadRuleWarnings((prev) => {
        const next = { ...prev };
        delete next[rowKey];
        return next;
      });
    }
  };

  const checkAndApplySquadFinalAmount = (group: string, playerCount: number, basePrice: number) => {
    const rowKey = squadRowKey(group, playerCount);
    const maxTotal = round2(Math.max(0, basePrice * playerCount));
    const draftValue = squadFinalDraft[rowKey];
    const parsed = Number(draftValue);
    const safeFinalTotal = Number.isNaN(parsed) ? maxTotal : Math.max(0, parsed);

    if (safeFinalTotal > maxTotal) {
      // Too high final amount means negative discount; enforce minimum discount = 0%.
      setSquadPricing((prev) => ({
        ...prev,
        [group]: {
          ...(prev[group] || {}),
          [String(playerCount)]: 0,
        },
      }));
      setSquadFinalDraft((prev) => ({ ...prev, [rowKey]: String(maxTotal) }));
      setSquadRuleWarnings((prev) => ({
        ...prev,
        [rowKey]: `Discounted price is more than base price. Auto-set to minimum discount (0%).`,
      }));
      setSquadPricingChanged(true);
      return;
    }

    const discount = finalTotalAmountToDiscount(basePrice, safeFinalTotal, playerCount);
    setSquadPricing((prev) => ({
      ...prev,
      [group]: {
        ...(prev[group] || {}),
        [String(playerCount)]: discount,
      },
    }));
    setSquadFinalDraft((prev) => ({
      ...prev,
      [rowKey]: String(round2(safeFinalTotal)),
    }));
    setSquadRuleWarnings((prev) => {
      const next = { ...prev };
      delete next[rowKey];
      return next;
    });
    setSquadPricingChanged(true);
  };

  const changeSquadRulePlayerCount = (group: string, oldPlayerCount: number, nextValue: string) => {
    const maxPlayers = squadPlayerLimits[group] || 2;
    const parsed = Math.max(2, Math.min(maxPlayers, Math.round(Number(nextValue) || oldPlayerCount)));
    setSquadPricing((prev) => {
      const current = { ...(prev[group] || {}) };
      const oldKey = String(oldPlayerCount);
      const newKey = String(parsed);
      const oldDiscount = Number(current[oldKey] ?? 0);
      delete current[oldKey];
      if (current[newKey] === undefined) {
        current[newKey] = oldDiscount;
      } else {
        current[newKey] = Math.max(0, Math.min(90, Number(current[newKey] || 0)));
      }
      return { ...prev, [group]: current };
    });
    const oldKey = squadRowKey(group, oldPlayerCount);
    const newKey = squadRowKey(group, parsed);
    setSquadFinalDraft((prev) => {
      const next = { ...prev };
      if (prev[oldKey] !== undefined && next[newKey] === undefined) {
        next[newKey] = prev[oldKey];
      }
      delete next[oldKey];
      return next;
    });
    setSquadRuleWarnings((prev) => {
      const next = { ...prev };
      if (prev[oldKey] && !next[newKey]) {
        next[newKey] = prev[oldKey];
      }
      delete next[oldKey];
      return next;
    });
    setSquadPricingChanged(true);
  };

  const removeSquadRule = (group: string, playerCount: number) => {
    setSquadPricing((prev) => {
      const current = { ...(prev[group] || {}) };
      delete current[String(playerCount)];
      return { ...prev, [group]: current };
    });
    const rowKey = squadRowKey(group, playerCount);
    setSquadFinalDraft((prev) => {
      const next = { ...prev };
      delete next[rowKey];
      return next;
    });
    setSquadRuleWarnings((prev) => {
      const next = { ...prev };
      delete next[rowKey];
      return next;
    });
    setSquadPricingChanged(true);
  };

  const addSquadRule = (group: string) => {
    const maxPlayers = squadPlayerLimits[group] || 2;
    setSquadPricing((prev) => {
      const current = { ...(prev[group] || {}) };
      let nextPlayerCount: number | null = null;
      for (let p = 2; p <= maxPlayers; p += 1) {
        if (current[String(p)] === undefined) {
          nextPlayerCount = p;
          break;
        }
      }
      if (nextPlayerCount === null) return prev;
      current[String(nextPlayerCount)] = 0;
      return { ...prev, [group]: current };
    });
    setSquadPricingChanged(true);
  };

  const saveSquadPricingRules = async () => {
    if (!vendorId) return;
    setIsSavingSquadPricing(true);
    setSquadPricingError(null);
    try {
      const pricingPayload = Object.entries(squadPricing).reduce((acc, [group, rules]) => {
        acc[group] = {};
        Object.entries(rules || {}).forEach(([players, discount]) => {
          const discountPercent = round2(Math.max(0, Math.min(90, Number(discount) || 0)));
          acc[group][players] = {
            discount_percent: discountPercent,
          };
        });
        return acc;
      }, {} as Record<string, Record<string, { discount_percent: number }>>);

      const response = await fetch(`${DASHBOARD_URL}/api/vendor/${vendorId}/squad-pricing-rules`, {
        method: "PUT",
        headers: creditAuthHeaders(),
        body: JSON.stringify({ pricing: pricingPayload }),
      });
      const data = await response.json();
      if (!response.ok || !data?.success) {
        const backendMessage =
          data?.message || (Array.isArray(data?.errors) ? data.errors.join(", ") : "Unable to save");
        throw new Error(backendMessage);
      }
      showToast("Squad pricing rules saved.");
      setSquadPricingChanged(false);
      fetchSquadPricingRules();
    } catch (error) {
      console.error("Failed to save squad pricing rules", error);
      setSquadPricingError(error instanceof Error ? error.message : "Unable to save squad pricing rules.");
    } finally {
      setIsSavingSquadPricing(false);
    }
  };

  const canSave =
    Boolean(vendorId) &&
    Object.values(prices).some((p) => p.hasChanged) &&
    Object.values(errors).length === 0;
  const primaryButtonClass =
    buttonVariants();
  const secondaryButtonClass =
    buttonVariants({ variant: "outline" });
  const destructiveIconButtonClass =
    buttonVariants({ variant: "soft-danger", size: "icon-sm" });
  const iconButtonClass =
    buttonVariants({ variant: "soft-success", size: "icon-sm" });
  const tabButtonBaseClass =
    "inline-flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-primary";
  const activeTabButtonClass =
    "shadow-sm bg-muted text-primary";
  const inactiveTabButtonClass =
    "text-muted-foreground hover:text-foreground";
  const pricingCardClass =
    "grid grid-cols-[minmax(0,1fr)_140px] items-center gap-x-4 gap-y-1 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_180px]";
  const inputSurfaceClass =
    "dashboard-module-input focus-visible:ring-primary/60 text-foreground placeholder:text-muted-foreground";
  const selectSurfaceClass =
    "dashboard-module-input h-10 w-full rounded-md px-3 text-sm outline-none focus:ring-2 focus:ring-primary/60 text-foreground";
  const summaryCardClass = "dashboard-module-surface rounded-lg p-3";
  const squadOverview = (() => {
    const groups = Object.keys(squadPricing || {});
    const allRules = groups.flatMap((group) =>
      Object.entries(squadPricing[group] || {})
        .filter(([players, discount]) => Number.isFinite(Number(players)) && Number.isFinite(Number(discount)))
        .map(([, discount]) => Number(discount || 0))
    );
    const slabCount = allRules.length;
    const avgDiscount = slabCount > 0 ? round2(allRules.reduce((a, b) => a + b, 0) / slabCount) : 0;
    const highestDiscount = slabCount > 0 ? round2(Math.max(...allRules)) : 0;
    return {
      consoleCount: groups.length || 0,
      slabCount,
      avgDiscount,
      highestDiscount,
    };
  })();
  const controllerConsoleTabs: ConsoleType[] = Object.keys(controllerPricing)
    .map((rawType) => {
      const normalizedType = normalizeConsoleSlug(rawType);
      const known = consoleTypes.find((console) => normalizeConsoleSlug(console.type) === normalizedType);
      if (known) return known;
      const displayName = getConsoleDisplayName(normalizedType);
      return {
        type: normalizedType,
        name: displayName,
        icon: resolveConsoleIcon(undefined, normalizedType),
        color: "bg-primary/10",
        iconColor: resolveConsoleColor(normalizedType),
        description: `${displayName} systems`,
      } as ConsoleType;
    })
    .filter((item, idx, arr) => item?.type && arr.findIndex((a) => a.type === item.type) === idx);
  const activeControllerConfigType = controllerConsoleTabs.some((c) => c.type === activeControllerConsole)
    ? activeControllerConsole
    : controllerConsoleTabs[0]?.type || "";
  const editedConsoleCount = consoleTypes.filter((console) => prices[console.type]?.hasChanged).length;

  return (
    <div className="console-pricing-page dashboard-module dashboard-typography relative flex h-full min-h-0 flex-col gap-3 overflow-y-auto overflow-x-hidden px-1 pb-2 sm:px-2">
      {feedback}
      {debugEnabled && (
        <div className="pointer-events-none fixed left-20 top-3 z-[30060] rounded-md border border-primary/40 bg-card px-2 py-1 text-xs text-foreground">
          r:{renderCountRef.current} sync:{cacheSyncRunsRef.current} set:{priceStateSetCountRef.current}
        </div>
      )}

      {/* ✅ Success Toast */}
      <AnimatePresence>
        {showSuccess && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="fixed top-4 right-4 z-50 flex items-center gap-2 bg-emerald-600 text-white px-4 py-3 rounded-lg shadow-xl font-medium text-sm"
          >
            <Check className="w-4 h-4" />
            <span>{successMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <ConsolePricingTabNav
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        tabButtonBaseClass={tabButtonBaseClass}
        activeTabButtonClass={activeTabButtonClass}
        inactiveTabButtonClass={inactiveTabButtonClass}
      />

      {/* ✅ Default Pricing Tab */}
      {activeTab === "default" && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="min-h-0 flex-1 overflow-y-auto pr-1"
        >
          {catalogError || basePricingError ? (
            <div role="alert" className="flex items-center gap-3 rounded-lg border px-3 py-3 text-sm border-border">
              <span>Unable to load console pricing.</span>
              <button className={secondaryButtonClass} onClick={() => {
                setCatalogAttempt((attempt) => attempt + 1);
                void refreshBasePricingCache(true).catch(() => undefined);
              }}>Retry</button>
            </div>
          ) : !vendorId || vendorId !== contextVendorId || catalogVendorId !== vendorId || pricesVendorId !== vendorId ? (
            <div role="status" className="flex items-center gap-2 px-3 py-4 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading pricing…
            </div>
          ) : consoleTypes.length === 0 ? (
            <p className="px-3 py-4 text-sm text-muted-foreground">No consoles configured.</p>
          ) : (<>
          <div className="mb-3 flex flex-wrap gap-2" aria-label="Choose device pricing">
            {consoleTypes.map(console=><button key={console.type} type="button" aria-pressed={(pricingDevice || consoleTypes[0]?.type) === console.type} onClick={()=>setPricingDevice(console.type)} className={`rounded-lg border px-4 py-2 text-sm ${(pricingDevice || consoleTypes[0]?.type) === console.type ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground"}`}>{console.name}</button>)}
          </div>
          <div className="mb-3 grid gap-3">
            {consoleTypes.filter(console=>console.type === (pricingDevice || consoleTypes[0]?.type)).map((console) => (
              <DeskRateEditor key={`${contextVendorId}-${console.type}`} vendor={contextVendorId} title={console.name}
                games={availableGames.filter(game=>normalizeConsoleSlug(game.platform_type || game.game_name) === normalizeConsoleSlug(console.type))}
                baseRate={<div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="flex items-center gap-3 text-sm">Price per slot (₹)
                    <Input aria-label={`${console.name} price per slot in rupees`} aria-invalid={Boolean(errors[console.type])} type="number" min={0} max={10000} step={1} inputMode="numeric" value={String(prices[console.type]?.value ?? "")} onChange={e=>handlePriceChange(console.type,e.target.value)} className={`${inputSurfaceClass} h-9 w-32 text-right tabular-nums`} />
                  </label>
                  {prices[console.type]?.hasChanged && <span className="text-xs text-amber-500">Unsaved slot rate</span>}
                  {errors[console.type] && <p className="text-xs text-destructive">{errors[console.type]}</p>}
                </div>} />
            ))}
          </div>

          <div className="sticky bottom-2 z-10">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2 border-border bg-card">
              <p className="text-xs text-muted-foreground">
                {editedConsoleCount > 0
                  ? `${editedConsoleCount} console${editedConsoleCount > 1 ? "s" : ""} edited`
                  : "No unsaved changes"}
              </p>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleResetDefaultPricing}
                  disabled={isLoading || editedConsoleCount === 0}
                  className={secondaryButtonClass}
                >
                  Reset
                </button>
                <button
                  onClick={handleSave}
                  disabled={!canSave || isLoading}
                  className={primaryButtonClass}
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="icon-md animate-spin" />
                      Saving…
                    </>
                  ) : (
                    <>
                      <Check className="icon-md" />
                      Save slot rates
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
          </>)}
        </motion.div>
      )}

      {activeTab === "offers" && (
        <OffersSection
          offers={offers}
          viewMode={viewMode}
          setViewMode={setViewMode}
          setShowOfferForm={setShowOfferForm}
          isLoadingOffers={isLoadingOffers}
          deletingOfferId={deletingOfferId}
          getConsoleIcon={getConsoleIcon}
          onEditOffer={handleEditOffer}
          onDeleteOffer={handleDeleteOffer}
          primaryButtonClass={primaryButtonClass}
          secondaryButtonClass={secondaryButtonClass}
          iconButtonClass={iconButtonClass}
          destructiveIconButtonClass={destructiveIconButtonClass}
        />
      )}

      {activeTab === "controllers" && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="flex flex-1 min-h-0 flex-col gap-3 overflow-hidden"
        >
          <div className="shrink-0">
            <h2 className="text-sm font-semibold text-foreground sm:text-base">Extra Controller Pricing</h2>
            {controllerPricingError && (
              <p className="mt-2 text-xs font-medium text-red-300">{controllerPricingError}</p>
            )}
          </div>

          {isLoadingControllerPricing ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 text-muted-foreground">
              <Loader2 className="w-10 h-10 animate-spin text-primary" />
              <p className="body-text-muted">Loading controller pricing…</p>
            </div>
          ) : (
          <div className="min-h-0 flex-1 overflow-y-auto pr-1 space-y-3">
            {controllerConsoleTabs.length === 0 ? (
              <div className="dashboard-module-surface rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
                No controller-enabled console type found yet. Set controller policy in console catalog/inventory and refresh.
              </div>
            ) : null}
            <div className="dashboard-module-tab-group inline-flex items-center gap-2 rounded-lg p-1">
              {controllerConsoleTabs.map((console) => {
                const isActive = activeControllerConfigType === console.type;
                const Icon = console.icon;
                return (
                  <button
                    key={`controller-tab-${console.type}`}
                    type="button"
                    onClick={() => setActiveControllerConsole(console.type)}
                    className={`inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                      isActive
                        ? "dashboard-module-tab-active bg-primary/12 text-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {console.name}
                  </button>
                );
              })}
            </div>

            {(() => {
              const console = controllerConsoleTabs.find((row) => row.type === activeControllerConfigType);
              if (!console) return null;
              const Icon = console.icon;
              const config = controllerPricing[console.type] || { base_price: 0, tiers: [] };
              const sortedTiers = [...config.tiers].sort((a, b) => a.quantity - b.quantity);
              return (
                <Card key={console.type} className="dashboard-module-surface rounded-lg">
                  <CardHeader className="border-b border-border pb-3">
                    <div className="flex items-center gap-2">
                      <Icon className="icon-md text-primary" />
                      <span className="card-title">{console.name}</span>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-3 p-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5 sm:col-span-2">
                        <span className="table-header-text">Charge extra controllers</span>
                        <div className="flex flex-wrap items-center gap-3">
                          <div className="inline-flex rounded-lg border border-border bg-muted/30 p-1" role="radiogroup" aria-label="Charge extra controllers">
                            {([["per_session", "Per session (flat)"], ["per_hour", "Per hour"]] as const).map(([mode, label]) => {
                              const active = (config.charge_mode || "per_session") === mode;
                              return (
                                <button key={mode} type="button" role="radio" aria-checked={active} onClick={() => setControllerChargeMode(console.type, mode)}
                                  className={`h-8 rounded-md px-3 text-sm font-medium transition-colors ${active ? "bg-primary/15 text-primary ring-1 ring-inset ring-primary/40" : "text-muted-foreground hover:text-foreground"}`}>
                                  {label}
                                </button>
                              );
                            })}
                          </div>
                          <p className="body-text-muted text-xs">
                            {(config.charge_mode || "per_session") === "per_hour"
                              ? `₹${config.base_price} per controller per hour, in 30-minute blocks (30 min = ₹${Math.round(config.base_price / 2 * 100) / 100}). Tier offers apply to the hourly price.`
                              : `₹${config.base_price} per controller for the whole session, however long it is.`}
                          </p>
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <label className="table-header-text">Base Price (1 Controller){(config.charge_mode || "per_session") === "per_hour" ? " per hour" : ""}</label>
                        <Input
                          type="number"
                          min={0}
                          value={config.base_price}
                          onChange={(e) => updateControllerBasePrice(console.type, e.target.value)}
                          className={inputSurfaceClass}
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h3 className="table-header-text">Tier Offers</h3>
                        <button
                          onClick={() => addControllerTier(console.type)}
                          className={secondaryButtonClass}
                        >
                          <Plus className="icon-md" />
                          Add Tier
                        </button>
                      </div>

                      {sortedTiers.length === 0 ? (
                        <p className="body-text-muted">No tier offers added.</p>
                      ) : (
                        <div className="space-y-2">
                          {sortedTiers.map((tier) => (
                            <div
                              key={tier.id}
                              className="dashboard-module-surface grid grid-cols-1 gap-2 rounded-lg p-3 sm:grid-cols-[1fr_1fr_auto]"
                            >
                              <div className="space-y-1">
                                <label className="table-header-text">Quantity</label>
                                <Input
                                  type="number"
                                  min={2}
                                  value={tier.quantity}
                                  onChange={(e) =>
                                    updateControllerTier(console.type, tier.id, "quantity", e.target.value)
                                  }
                                  className={inputSurfaceClass}
                                />
                              </div>
                              <div className="space-y-1">
                                <label className="table-header-text">Tier Total (₹)</label>
                                <Input
                                  type="number"
                                  min={0}
                                  value={tier.total_price}
                                  onChange={(e) =>
                                    updateControllerTier(console.type, tier.id, "total_price", e.target.value)
                                  }
                                  className={inputSurfaceClass}
                                />
                              </div>
                              <button
                                onClick={() => removeControllerTier(console.type, tier.id)}
                                className={`${destructiveIconButtonClass} self-end`}
                                title="Remove tier"
                              >
                                <Minus className="icon-md" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="dashboard-module-surface rounded-lg p-3">
                      <p className="table-header-text mb-2">Pricing Preview{(config.charge_mode || "per_session") === "per_hour" ? " · per hour of the session" : " · per session"}</p>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {controllerPreviewQuantities.map((qty) => (
                          <div key={`${console.type}-${qty}`} className="dashboard-module-card rounded-md p-2">
                            <p className="body-text-muted">{qty} controller{qty > 1 ? "s" : ""}</p>
                            {(config.charge_mode || "per_session") === "per_hour" ? (
                              <>
                                <p className="stat-value text-foreground">₹{calculateControllerTotal(console.type, qty)}<span className="text-xs font-normal text-muted-foreground"> / hour</span></p>
                                <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">1h ₹{calculateControllerTotal(console.type, qty)} · 2h ₹{calculateControllerTotal(console.type, qty) * 2}</p>
                              </>
                            ) : (
                              <p className="stat-value text-foreground">₹{calculateControllerTotal(console.type, qty)}<span className="text-xs font-normal text-muted-foreground"> / session</span></p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })()}

          </div>
          )}

          <div className="shrink-0">
            <button
              onClick={saveControllerPricing}
              disabled={isSavingControllerPricing || !controllerPricingChanged}
              className={primaryButtonClass}
            >
              {isSavingControllerPricing ? (
                <>
                  <Loader2 className="icon-md animate-spin" />
                  Saving…
                </>
              ) : (
                <>
                  <Save className="icon-md" />
                  Save Controller Pricing
                </>
              )}
            </button>
          </div>
        </motion.div>
      )}

      {activeTab === "squad" && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="flex flex-1 min-h-0 flex-col gap-3 overflow-hidden"
        >
          <div className="shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground sm:text-base">
                  <Users className="icon-md text-primary" />
                  Squad pricing
                </h2>
              </div>

            </div>
            {squadPricingError && (
              <p className="mt-2 text-xs font-medium text-red-300">{squadPricingError}</p>
            )}
          </div>

          <div className="grid shrink-0 grid-cols-2 gap-3 sm:grid-cols-4">
            <div className={summaryCardClass}>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Consoles</p>
              <p className="text-lg font-semibold text-foreground">{squadOverview.consoleCount}</p>
            </div>
            <div className={summaryCardClass}>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Slabs</p>
              <p className="text-lg font-semibold text-foreground">{squadOverview.slabCount}</p>
            </div>
            <div className={summaryCardClass}>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Avg Discount</p>
              <p className="text-lg font-semibold text-foreground">{squadOverview.avgDiscount}%</p>
            </div>
            <div className={summaryCardClass}>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Top Discount</p>
              <p className="text-lg font-semibold text-foreground">{squadOverview.highestDiscount}%</p>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto pr-1">
            {isLoadingSquadPricing ? (
              <div className="dashboard-module-surface flex h-full items-center justify-center rounded-lg p-4 text-muted-foreground">
                <Loader2 className="mr-2 h-5 w-5 animate-spin text-primary" />
                Loading squad rules…
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {consoleTypes.filter((console) => Object.hasOwn(squadPricing, squadGroupLabelByConsoleType[console.type] || console.type)).map((console) => {
                  const group = squadGroupLabelByConsoleType[console.type] || console.type;
                  if (!group) return null;
                  const maxPlayers = squadPlayerLimits[group] || 2;
                  const basePrice = Number(prices?.[console.type]?.value || 0);
                  const rules = Object.entries(squadPricing?.[group] || {})
                    .map(([players, discount]) => ({ players: Number(players), discount: Number(discount || 0) }))
                    .filter((row) => Number.isFinite(row.players))
                    .sort((a, b) => a.players - b.players);
                  const canAddMore = rules.length < Math.max(0, maxPlayers - 1);
                  const topDiscount = rules.length ? Math.max(...rules.map((r) => r.discount)) : 0;
                  const Icon = console.icon;

                  return (
                    <Card key={`squad-${console.type}`} className="dashboard-module-surface overflow-hidden rounded-lg">
                      <CardHeader className="border-b border-border pb-3 bg-card">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <div className="rounded-md p-2 bg-muted text-muted-foreground">
                              <Icon className="icon-md text-primary" />
                            </div>
                            <div>
                              <p className="card-title">{console.name}</p>
                              <p className="text-xs text-muted-foreground">Base ₹{basePrice} per player</p>
                            </div>
                          </div>
                          <button
                            onClick={() => addSquadRule(group)}
                            disabled={!canAddMore}
                            className={secondaryButtonClass}
                          >
                            <Plus className="icon-md" />
                            Add Slab
                          </button>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-2 text-xs">
                          <span className="rounded-full border px-2 py-1 border-border bg-primary/10 text-primary">
                            {rules.length} slabs
                          </span>
                          <span className="rounded-full border px-2 py-1 border-emerald-400/20 bg-emerald-500/10 text-emerald-200">
                            max {maxPlayers} players
                          </span>
                          <span className="rounded-full border px-2 py-1 border-purple-400/20 bg-purple-500/10 text-purple-200">
                            top {round2(topDiscount)}%
                          </span>
                        </div>
                      </CardHeader>

                      <CardContent className="space-y-3 p-4">
                        {rules.length === 0 ? (
                          <div className="dashboard-module-card rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
                            No squad slabs configured for {console.name}.
                          </div>
                        ) : (
                          <>
                            <div className="hidden px-1 md:grid md:grid-cols-[110px_120px_180px_1fr_auto] md:gap-2">
                              <span className="table-header-text">Players</span>
                              <span className="table-header-text">Discount</span>
                              <span className="table-header-text">Final Total</span>
                              <span className="table-header-text">Live Preview</span>
                              <span className="table-header-text">Action</span>
                            </div>

                            {rules.map((rule) => {
                              const discountAmount = Number(((basePrice * rule.discount) / 100).toFixed(2));
                              const finalUnitAmount = Number((basePrice - discountAmount).toFixed(2));
                              const finalTotalAmount = Number((finalUnitAmount * rule.players).toFixed(2));
                              const rowKey = squadRowKey(group, rule.players);
                              const maxTotal = Number((basePrice * rule.players).toFixed(2));
                              const finalDraftValue =
                                squadFinalDraft[rowKey] !== undefined
                                  ? squadFinalDraft[rowKey]
                                  : String(finalTotalAmount);
                              const draftNumeric = Number(finalDraftValue);
                              const isDraftHigherThanBase =
                                !Number.isNaN(draftNumeric) && draftNumeric > maxTotal;
                              const warningText =
                                squadRuleWarnings[rowKey] ||
                                (isDraftHigherThanBase
                                  ? `Discounted price is more than base price. Max allowed is ₹${maxTotal}.`
                                  : "");

                              return (
                                <div
                                  key={`${group}-${rule.players}`}
                                  className="dashboard-module-card rounded-lg p-3"
                                >
                                  <div className="grid grid-cols-1 gap-2 md:grid-cols-[110px_120px_180px_1fr_auto]">
                                    <div className="flex items-center gap-2">
                                      <Input
                                        type="number"
                                        min={2}
                                        max={maxPlayers}
                                        value={rule.players}
                                        onChange={(e) => changeSquadRulePlayerCount(group, rule.players, e.target.value)}
                                        className={`${inputSurfaceClass} h-8`}
                                      />
                                    </div>

                                    <div className="flex items-center gap-2">
                                      <Input
                                        type="number"
                                        min={0}
                                        max={90}
                                        value={rule.discount}
                                        onChange={(e) => updateSquadRule(group, rule.players, e.target.value)}
                                        className={`${inputSurfaceClass} h-8`}
                                      />
                                      <span className="text-xs text-muted-foreground">%</span>
                                    </div>

                                    <div className="flex items-center gap-2">
                                      <Input
                                        type="number"
                                        min={0}
                                        max={basePrice > 0 ? basePrice * rule.players : undefined}
                                        value={finalDraftValue}
                                        onChange={(e) => updateSquadRuleByFinalAmount(group, rule.players, e.target.value, basePrice)}
                                        className={`${inputSurfaceClass} h-8`}
                                      />
                                      <button
                                        type="button"
                                        onClick={() => checkAndApplySquadFinalAmount(group, rule.players, basePrice)}
                                        className={buttonVariants({ variant: "soft-info", size: "sm" })}
                                      >
                                        Check
                                      </button>
                                    </div>

                                    <div className="dashboard-module-surface flex items-center justify-between rounded-md px-2 py-1.5 text-xs">
                                      <span
                                        className={`text-muted-foreground ${warningText ? "inline-flex items-center gap-1 text-amber-300" : ""}`}
                                        title={warningText || undefined}
                                      >
                                        {warningText ? <AlertTriangle className="h-3.5 w-3.5" /> : null}
                                        {warningText ? "Review" : "OK"}
                                      </span>
                                      <span className="text-foreground">
                                        Unit ₹{finalUnitAmount} x {rule.players} = ₹{finalTotalAmount}
                                      </span>
                                    </div>

                                    <button
                                      onClick={() => removeSquadRule(group, rule.players)}
                                      className={destructiveIconButtonClass}
                                      title="Remove discount for this player count"
                                    >
                                      <Minus className="icon-md" />
                                    </button>
                                  </div>
                                  {warningText && (
                                    <p className="mt-1.5 text-xs text-amber-300">{warningText}</p>
                                  )}
                                </div>
                              );
                            })}
                          </>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>

          <div className="shrink-0">
            <button
              onClick={saveSquadPricingRules}
              disabled={isSavingSquadPricing || !squadPricingChanged}
              className={primaryButtonClass}
            >
              {isSavingSquadPricing ? (
                <>
                  <Loader2 className="icon-md animate-spin" />
                  Saving Squad Rules…
                </>
              ) : (
                <>
                  <Users className="icon-md" />
                  Save Squad Pricing
                </>
              )}
            </button>
          </div>
        </motion.div>
      )}

      {activeTab === "gst" && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="flex flex-1 min-h-0 flex-col gap-3 overflow-hidden"
        >
          <div className="shrink-0">
            <h2 className="section-title">GST & Tax Setup</h2>
            <p className="body-text-muted mt-1">
              Define your gaming cafe GST profile once. Transactions will use this setup for CGST/SGST/IGST calculations.
            </p>
            {taxProfileError && <p className="mt-2 text-xs font-medium text-red-300">{taxProfileError}</p>}
          </div>

          {isLoadingTaxProfile ? (
            <div className="flex-1 flex items-center justify-center">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
            </div>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto pr-1">
              <Card className="dashboard-module-surface rounded-lg">
                <CardContent className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
                  <label className="flex items-center gap-2 text-sm text-foreground">
                    <input
                      type="checkbox"
                      checked={taxProfile.gst_registered}
                      onChange={(e) => setTaxProfile((prev) => ({ ...prev, gst_registered: e.target.checked }))}
                    />
                    GST Registered
                  </label>
                  <label className="flex items-center gap-2 text-sm text-foreground">
                    <input
                      type="checkbox"
                      checked={taxProfile.gst_enabled}
                      onChange={(e) => setTaxProfile((prev) => ({ ...prev, gst_enabled: e.target.checked }))}
                    />
                    Enable GST in Billing
                  </label>

                  <div className="space-y-1.5">
                    <label className="table-header-text">GSTIN</label>
                    <Input
                      value={taxProfile.gstin || ""}
                      onChange={(e) => setTaxProfile((prev) => ({ ...prev, gstin: e.target.value.toUpperCase() }))}
                      className={inputSurfaceClass}
                      placeholder="29ABCDE1234F1Z5"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="table-header-text">Legal Name</label>
                    <Input
                      value={taxProfile.legal_name || ""}
                      onChange={(e) => setTaxProfile((prev) => ({ ...prev, legal_name: e.target.value }))}
                      className={inputSurfaceClass}
                      placeholder="Gaming Cafe Pvt Ltd"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="table-header-text">GST Rate (%)</label>
                    <Input
                      type="number"
                      min={0}
                      max={28}
                      value={taxProfile.gst_rate}
                      onChange={(e) =>
                        setTaxProfile((prev) => ({ ...prev, gst_rate: Math.max(0, Number(e.target.value || 0)) }))
                      }
                      className={inputSurfaceClass}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="table-header-text">Cafe State Code</label>
                    <Input
                      value={taxProfile.state_code || ""}
                      onChange={(e) =>
                        setTaxProfile((prev) => ({ ...prev, state_code: e.target.value.replace(/\D/g, "").slice(0, 2) }))
                      }
                      className={inputSurfaceClass}
                      placeholder="29"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="table-header-text">Place of Supply State Code</label>
                    <Input
                      value={taxProfile.place_of_supply_state_code || ""}
                      onChange={(e) =>
                        setTaxProfile((prev) => ({
                          ...prev,
                          place_of_supply_state_code: e.target.value.replace(/\D/g, "").slice(0, 2),
                        }))
                      }
                      className={inputSurfaceClass}
                      placeholder="29"
                    />
                  </div>

                  {/* GST is always inside the price now; tax_inclusive is kept as saved for older readers. */}
                  <p className="text-sm text-muted-foreground sm:col-span-2">
                    Prices include GST. Enter every console, rate card, food and extra-time price with GST already in it.
                    Gamers pay that price on every channel; bills and reports show the GST inside it.
                  </p>
                </CardContent>
              </Card>

              <div className="mt-4">
                <button onClick={saveTaxProfile} disabled={isSavingTaxProfile} className={primaryButtonClass}>
                  {isSavingTaxProfile ? (
                    <>
                      <Loader2 className="icon-md animate-spin" />
                      Saving GST…
                    </>
                  ) : (
                    <>
                      <Save className="icon-md" />
                      Save GST Setup
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </motion.div>
      )}

      {activeTab === "credit" && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="flex flex-1 min-h-0 flex-col gap-3 overflow-hidden"
        >
          <div className="shrink-0">
            <h2 className="section-title">Known Player Monthly Credit</h2>
            <p className="body-text-muted mt-1">
              Allow trusted players to play now and settle at month-end. Configure user credit limit and billing cycle.
            </p>
            {creditError && <p className="mt-2 text-xs font-medium text-red-300">{creditError}</p>}
          </div>

          <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-hidden xl:grid-cols-2">
            <Card className="dashboard-module-surface min-h-0 rounded-lg">
              <CardHeader className="border-b border-border pb-3">
                <h3 className="card-title">Create / Update Credit Account</h3>
              </CardHeader>
              <CardContent className="space-y-3 p-4">
                <div className="space-y-1.5">
                  <label className="table-header-text">Known Player</label>
                  <select
                    value={creditForm.user_id}
                    onChange={(e) => setCreditForm((prev) => ({ ...prev, user_id: e.target.value }))}
                    className={selectSurfaceClass}
                  >
                    <option value="">Select player</option>
                    {vendorUsers.map((user) => (
                      <option key={user.id} value={String(user.id)}>
                        {user.name} {user.phone ? `(${user.phone})` : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className="table-header-text">Credit Limit (₹)</label>
                    <Input
                      type="number"
                      min={0}
                      value={creditForm.credit_limit}
                      onChange={(e) => setCreditForm((prev) => ({ ...prev, credit_limit: e.target.value }))}
                      className={inputSurfaceClass}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="table-header-text">Billing Day (1-28)</label>
                    <Input
                      type="number"
                      min={1}
                      max={28}
                      value={creditForm.billing_cycle_day}
                      onChange={(e) => setCreditForm((prev) => ({ ...prev, billing_cycle_day: e.target.value }))}
                      className={inputSurfaceClass}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className="table-header-text">Grace Days</label>
                    <Input
                      type="number"
                      min={0}
                      value={creditForm.grace_days}
                      onChange={(e) => setCreditForm((prev) => ({ ...prev, grace_days: e.target.value }))}
                      className={inputSurfaceClass}
                    />
                  </div>
                  <label className="flex items-center gap-2 text-sm text-foreground">
                    <input
                      type="checkbox"
                      checked={creditForm.is_active}
                      onChange={(e) => setCreditForm((prev) => ({ ...prev, is_active: e.target.checked }))}
                    />
                    Account Active
                  </label>
                </div>

                <div className="space-y-1.5">
                  <label className="table-header-text">Notes</label>
                  <Input
                    value={creditForm.notes}
                    onChange={(e) => setCreditForm((prev) => ({ ...prev, notes: e.target.value }))}
                    className={inputSurfaceClass}
                    placeholder="Trusted player, settles every month-end"
                  />
                </div>

                <button onClick={saveMonthlyCreditAccount} disabled={isSavingCredit} className={primaryButtonClass}>
                  {isSavingCredit ? (
                    <>
                      <Loader2 className="icon-md animate-spin" />
                      Saving…
                    </>
                  ) : (
                    <>
                      <Save className="icon-md" />
                      Save Credit Account
                    </>
                  )}
                </button>
              </CardContent>
            </Card>

            <Card className="dashboard-module-surface min-h-0 rounded-lg">
              <CardHeader className="border-b border-border pb-3">
                <h3 className="card-title">Configured Accounts</h3>
              </CardHeader>
              <CardContent className="min-h-0 space-y-3 overflow-y-auto p-4">
                {isLoadingCredit ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="w-6 h-6 animate-spin text-primary" />
                  </div>
                ) : monthlyCreditAccounts.length === 0 ? (
                  <p className="body-text-muted">No monthly credit account configured yet.</p>
                ) : (
                  <div className="space-y-2">
                    {monthlyCreditAccounts.map((account) => {
                      const user = vendorUsers.find((u) => u.id === account.user_id);
                      return (
                        <div key={account.id} className="dashboard-module-card rounded-lg p-3">
                          <div className="flex items-center justify-between">
                            <div>
                              <p className="text-sm font-semibold text-foreground">{user?.name || `User #${account.user_id}`}</p>
                              <p className="text-xs text-muted-foreground">
                                Limit ₹{account.credit_limit} • Outstanding ₹{account.outstanding_amount}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                Cycle Day {account.billing_cycle_day} • Grace {account.grace_days} days
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className={`text-xs font-semibold ${account.is_active ? "text-emerald-300" : "text-red-300"}`}>
                                {account.is_active ? "Active" : "Inactive"}
                              </span>
                              <button
                                onClick={() => fetchCreditStatement(account.user_id)}
                                className={secondaryButtonClass}
                              >
                                View Statement
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {statementUserId && (
                  <div className="dashboard-module-surface rounded-lg p-3">
                    <h4 className="text-sm font-semibold text-foreground">Statement for User #{statementUserId}</h4>
                    {isLoadingStatement ? (
                      <div className="py-4">
                        <Loader2 className="w-5 h-5 animate-spin text-primary" />
                      </div>
                    ) : statementRows.length === 0 ? (
                      <p className="body-text-muted mt-2">No ledger entries.</p>
                    ) : (
                      <div className="mt-2 max-h-56 overflow-y-auto space-y-1">
                        {statementRows.map((row) => (
                          <div key={row.id} className="dashboard-module-card flex items-center justify-between rounded px-2 py-1 text-xs">
                            <span className="text-muted-foreground">{row.entry_type}</span>
                            <span className="text-foreground">₹{Number(row.amount || 0).toFixed(2)}</span>
                            <span className="text-muted-foreground">{row.booked_date || "-"}</span>
                            <span className="text-muted-foreground">Due: {row.due_date || "-"}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </motion.div>
      )}

      {activeTab === "offers" && showOfferForm && (
        <OfferFormModal
          showOfferForm={showOfferForm}
          editingOffer={editingOffer}
          offerForm={offerForm}
          setOfferForm={setOfferForm}
          availableGames={availableGames}
          setShowOfferForm={setShowOfferForm}
          onResetOfferForm={resetOfferForm}
          onSubmit={editingOffer ? handleUpdateOffer : handleCreateOffer}
          isCreatingOffer={isCreatingOffer}
          isUpdatingOffer={isUpdatingOffer}
          inputSurfaceClass={inputSurfaceClass}
          selectSurfaceClass={selectSurfaceClass}
          primaryButtonClass={primaryButtonClass}
          secondaryButtonClass={secondaryButtonClass}
        />
      )}
    </div>
  );
}
