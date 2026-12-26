"use client";
import { HashLoader } from "@/components/ui/hash-loader";
import { buttonVariants } from "@/components/ui/button-variants";

import DeskRateEditor, { useDeskCards } from "./desk-rate-card";
import { offerPreset, apiErrorText, bundleSaving, controllerProblems, discountForGroupTotal, squadProblem, squadRows } from "@/lib/pricing-setup";
import { controllerBundleTotal } from "@/lib/controller-charge";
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
} from "lucide-react";
import { BOOKING_URL, DASHBOARD_URL } from "@/src/config/env";
import { SMART_ACTION_EVENT } from "@/lib/smart-actions";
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
  squadRuleDefaults,
} from "./console-pricing/constants";
import { OfferFormModal } from "./console-pricing/offer-form-modal";
import { AppOfferSection } from "./console-pricing/app-offer-section";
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
  getConsoleDisplayName,
  normalizePricingState,
  normalizeSquadPricing,
  parseCurrencyInput,
  readPricingValue,
  round2,
  squadRowKey,
  toBackendPricingKey,
} from "./console-pricing/utils";
import { SectionSkeleton } from "@/components/ui/section-skeleton"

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
  const [deskRevision, setDeskRevision] = useState(0);
  const { cards: deskCards, loading: deskCardsLoading } = useDeskCards(contextVendorId ?? null, deskRevision);
  // Slot length the app and kiosk sell (null when days differ), so a rate card can set the same price there.
  const [slotMinutes, setSlotMinutes] = useState<number | null>(null);
  useEffect(() => {
    if (!contextVendorId) return;
    const abort = new AbortController();
    fetch(`${DASHBOARD_URL}/api/vendor/${contextVendorId}/dashboard`, { headers: creditAuthHeaders(), signal: abort.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const days = Array.isArray(d?.operatingHours) ? d.operatingHours : [];
        const lengths = new Set<number>(days.filter((day: any) => day?.isEnabled !== false).map((day: any) => Number(day?.slotDurationMinutes)).filter((n: number) => n > 0));
        if (!abort.signal.aborted) setSlotMinutes(lengths.size === 1 ? [...lengths][0] : null);
      })
      .catch(() => undefined);
    return () => abort.abort();
  }, [contextVendorId]);
  const [activeTab, setActiveTab] = useState<PricingTab>("default");
  const [viewMode, setViewMode] = useState<"grid" | "table">("grid");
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
  // Starts empty: showing made-up defaults before the server answers looked like saved settings.
  const [squadPricing, setSquadPricing] = useState<SquadPricingState>({});
  const [isLoadingSquadPricing, setIsLoadingSquadPricing] = useState(false);
  const [isSavingSquadPricing, setIsSavingSquadPricing] = useState(false);
  const [squadPricingChanged, setSquadPricingChanged] = useState(false);
  const [squadPricingError, setSquadPricingError] = useState<string | null>(null);
  const [squadTotalDraft, setSquadTotalDraft] = useState<Record<string, string>>({});
  const [squadBasePrices, setSquadBasePrices] = useState<Record<string, number>>({});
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
      // Deleted offers are only switched off on the server; hide them here so "Delete" visibly removes them.
      const res = await fetch(`${DASHBOARD_URL}/api/vendor/${vendorId}/pricing-offers?active_only=true`, { headers: creditAuthHeaders() });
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
      setSquadPlayerLimits((cachedSquadPricing as any).max_players || {});
      setSquadBasePrices((cachedSquadPricing as any).base_prices || {});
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
      setSquadPlayerLimits((data as any)?.max_players || {});
      setSquadBasePrices((data as any)?.base_prices || {});
      setSquadTotalDraft({});
      setSquadPricingChanged(false);
    } catch (error) {
      console.error("Failed to load squad pricing rules", error);
      setSquadPricingError("Unable to load squad pricing rules.");
    } finally {
      setIsLoadingSquadPricing(false);
    }
  };

  // Offers/passes created from a Smart tip on this page show up straight away.
  const fetchOffersRef = useRef<() => unknown>(() => undefined);
  useEffect(() => {
    const onCreated = (e: Event) => {
      if ((e as CustomEvent<{ type: string }>).detail?.type === "offer") fetchOffersRef.current();
    };
    window.addEventListener(SMART_ACTION_EVENT, onCreated);
    return () => window.removeEventListener(SMART_ACTION_EVENT, onCreated);
  }, []);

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

  // One device's app/kiosk slot price, set from a standard rate card so all channels charge the same.
  const saveSlotPrice = async (consoleType: string, price: number) => {
    // Only this device: the server updates just the keys it is sent, so other unsaved edits stay put.
    const payload = { [toBackendPricingKey(normalizeConsoleSlug(consoleType))]: price };
    const response = await fetch(`${DASHBOARD_URL}/api/vendor/${vendorId}/console-pricing`, { method: "POST", headers: creditAuthHeaders(), body: JSON.stringify(payload) });
    const saved = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(apiErrorText(saved, "The rate card was saved, but the app price could not be updated."));
    await refreshBasePricingCache(true);
    setPrices((prev) => ({ ...prev, [consoleType]: { value: price, isValid: true, hasChanged: false } }));
    showToast(`App and kiosk price is now ₹${price} per slot.`);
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
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result?.success === false) throw new Error(apiErrorText(result, "Could not create the offer."));
      showToast("Offer created.");
      setShowOfferForm(false);
      resetOfferForm();
      fetchOffers();
    } catch (error: any) {
      reportError(error?.message || "Could not create the offer.");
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
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result?.success === false) throw new Error(apiErrorText(result, "Could not save the offer."));
      showToast("Offer saved.");
      setShowOfferForm(false);
      resetOfferForm();
      fetchOffers();
    } catch (error) {
      reportError(error instanceof Error ? error.message : "Could not save the offer.");
    } finally {
      setIsUpdatingOffer(false); // ✅ loader off
    }
  };

  const handleDeleteOffer = async (id: number) => {
    if (!vendorId || !(await confirmAction({ title: `Delete "${offers.find(o => o.id === id)?.offer_name || "this offer"}"?`, description: "The offer stops now. New bookings pay the normal price. Bookings already made keep their price.", action: "Delete offer" }))) return;
    setDeletingOfferId(id); // ✅ loader on for this specific row
    try {
      const response = await fetch(`${DASHBOARD_URL}/api/vendor/${vendorId}/pricing-offers/${id}`, {
        method: "DELETE",
        headers: creditAuthHeaders(),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result?.success === false) throw new Error(apiErrorText(result, "Could not delete the offer. Please retry."));
      showToast("Offer deleted.");
      fetchOffers();
    } catch (error) {
      reportError(error instanceof Error ? error.message : "Could not delete the offer.");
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
      start_time: String(offer.start_time || "").slice(0, 5),
      end_date: offer.end_date,
      end_time: String(offer.end_time || "").slice(0, 5),
      offer_name: offer.offer_name,
      offer_description: offer.offer_description || "",
    });
    setShowOfferForm(true);
  };

  // New offers start filled in: the device being looked at, ~20% off, from now until the end of next week.
  const openNewOffer = (open: boolean) => {
    if (!open) { setShowOfferForm(false); return; }
    const deviceGame = availableGames.find((game) => normalizeConsoleSlug(game.platform_type || game.game_name) === normalizeConsoleSlug(pricingDevice)) || availableGames[0];
    const base = Number(deviceGame?.single_slot_price || 0);
    setEditingOffer(null);
    setOfferForm({
      available_game_id: deviceGame ? String(deviceGame.id) : "",
      offered_price: base > 0 ? String(Math.max(1, Math.round(base * 0.8))) : "",
      ...offerPreset("week"),
      offer_name: "",
      offer_description: "",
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
        total_price: Math.round(current.base_price * nextQty * 0.9),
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
    if (invalid) {setControllerPricingError(controllerConsoleTabs.flatMap(c => controllerProblems(controllerPricing[c.type] || { base_price: 0, tiers: [] }).map(p => `${c.name}: ${p}`)).join(" ") || 'Check the controller prices.');setIsSavingControllerPricing(false);return;}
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
      if (!response.ok || !data?.success) throw new Error(apiErrorText(data, "Could not save controller prices."));

      showToast("Controller prices saved.");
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
    const parsed = Math.max(0, Math.min(90, round2(Number(value) || 0)));
    setSquadPricing((prev) => ({
      ...prev,
      [group]: { ...(prev[group] || {}), [String(playerCount)]: parsed },
    }));
    setSquadTotalDraft((prev) => {
      const next = { ...prev };
      delete next[squadRowKey(group, playerCount)];
      return next;
    });
    setSquadPricingChanged(true);
  };

  const SUGGESTED_SQUAD: Record<number, number> = { 2: 0, 3: 3, 4: 5, 5: 8, 6: 10, 7: 12, 8: 15, 9: 18, 10: 20 };
  const fillSquad = (group: string, maxPlayers: number, kind: "suggested" | "none") => {
    const rules: Record<string, number> = {};
    let last = 0;
    for (let p = 2; p <= maxPlayers; p += 1) {
      last = kind === "none" ? 0 : SUGGESTED_SQUAD[p] ?? Math.min(50, last + 2);
      rules[String(p)] = last;
    }
    setSquadPricing((prev) => ({ ...prev, [group]: rules }));
    setSquadTotalDraft({});
    setSquadPricingChanged(true);
  };

  const saveSquadPricingRules = async () => {
    if (!vendorId) return;
    for (const [group, rules] of Object.entries(squadPricing)) {
      const keys = Object.keys(rules || {}).map(Number).filter(Number.isFinite);
      const problem = squadProblem(squadRows(0, rules || {}, Math.max(2, Number(squadPlayerLimits[group] || 0), ...keys)));
      if (problem) { setSquadPricingError(problem.text); return; }
    }
    setIsSavingSquadPricing(true);
    setSquadPricingError(null);
    try {
      const pricingPayload = Object.entries(squadPricing).reduce((acc, [group, rules]) => {
        acc[group] = {};
        const keys = Object.keys(rules || {}).map(Number).filter(Number.isFinite);
        const maxPlayers = Math.max(2, Number(squadPlayerLimits[group] || 0), ...keys);
        // Every size is sent, so a size left blank is saved as 0% instead of silently missing.
        const filled: Record<string, number> = {};
        for (let p = 2; p <= maxPlayers; p += 1) filled[String(p)] = Number(rules?.[String(p)] ?? 0);
        Object.entries(filled).forEach(([players, discount]) => {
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
      if (!response.ok || !data?.success) throw new Error(apiErrorText(data, "Could not save group discounts."));
      showToast("Group discounts saved.");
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
  const inputSurfaceClass =
    "dashboard-module-input focus-visible:ring-primary/60 text-foreground placeholder:text-muted-foreground";
  const selectSurfaceClass =
    "dashboard-module-input h-10 w-full rounded-md px-3 text-sm outline-none focus:ring-2 focus:ring-primary/60 text-foreground";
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
  const deskSummary = (consoleType: string) => {
    const gameIds = availableGames
      .filter((game) => normalizeConsoleSlug(game.platform_type || game.game_name) === normalizeConsoleSlug(consoleType))
      .map((game) => game.id);
    const cards = deskCards.filter((card) => gameIds.includes(card.game_id) && !card.archived);
    const usingCards = cards.length > 0 && (cards[0].pricing_mode ?? "slot") === "variants";
    if (deskCardsLoading) return <span className="text-muted-foreground">…</span>;
    if (!usingCards) return <span className="text-muted-foreground">Same as slot price</span>;
    const on = cards.filter((card) => card.is_active);
    const gameCards = on.filter((card) => card.definition.game_variant).length;
    return (
      <span className="text-foreground">
        {on.length} rate card{on.length === 1 ? "" : "s"}
        {gameCards ? <span className="text-muted-foreground"> · {gameCards} game-only</span> : null}
      </span>
    );
  };

  fetchOffersRef.current = fetchOffers;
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
            <SectionSkeleton variant="table" rows={4} className="px-3 py-4" label="Loading pricing" />
          ) : consoleTypes.length === 0 ? (
            <p className="px-3 py-4 text-sm text-muted-foreground">No consoles configured.</p>
          ) : (<>
          <p className="mb-3 rounded-lg border border-border bg-card px-3 py-2 text-xs text-muted-foreground">
            This is the price gamers see in the <b className="text-foreground">app</b> and <b className="text-foreground">kiosk</b>, and staff charge it at the <b className="text-foreground">desk</b> too. Need different desk prices for a bigger TV, a private room or one game? Use <b className="text-foreground">Desk rate cards</b>.
          </p>
          <div className="mb-3 overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[560px] text-sm" aria-label="Prices for every device">
              <thead className="bg-muted/30 text-left text-xs text-muted-foreground">
                <tr><th className="px-3 py-2 font-medium">Device</th><th className="px-3 py-2 font-medium">Price per slot</th><th className="px-3 py-2 font-medium">At the desk</th><th className="px-3 py-2" /></tr>
              </thead>
              <tbody className="divide-y divide-border">
                {consoleTypes.map((console) => {
                  const Icon = console.icon;
                  const desk = deskSummary(console.type);
                  return (
                    <tr key={console.type}>
                      <td className="px-3 py-2"><span className="flex items-center gap-2 font-medium text-foreground"><Icon className="h-4 w-4 text-primary" />{console.name}</span></td>
                      <td className="px-3 py-2">
                        <label className="flex items-center gap-1.5">
                          <span className="text-muted-foreground">₹</span>
                          <Input aria-label={`${console.name} price per slot in rupees`} aria-invalid={Boolean(errors[console.type])} type="number" min={0} max={10000} step={1} inputMode="numeric" value={String(prices[console.type]?.value ?? "")} onChange={e=>handlePriceChange(console.type,e.target.value)} className={`${inputSurfaceClass} h-9 w-28 text-right tabular-nums ${prices[console.type]?.hasChanged ? "border-amber-500/70" : ""}`} />
                          <span className="text-xs text-muted-foreground">/ slot</span>
                        </label>
                        {errors[console.type] && <p className="mt-1 text-xs text-destructive">{errors[console.type]}</p>}
                      </td>
                      <td className="px-3 py-2 text-xs">{desk}</td>
                      <td className="px-3 py-2 text-right">
                        <button type="button" onClick={() => { setPricingDevice(console.type); setActiveTab("desk"); }} className={buttonVariants({ variant: "outline", size: "sm" })}>Desk rate cards</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="sticky bottom-2 z-10">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2 border-border bg-card">
              <p className="text-xs text-muted-foreground">
                {editedConsoleCount > 0
                  ? `${editedConsoleCount} console${editedConsoleCount > 1 ? "s" : ""} edited`
                  : "Prices are saved"}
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
                      Save prices
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
          </>)}
        </motion.div>
      )}

      {activeTab === "desk" && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1"
        >
          {consoleTypes.length === 0 ? (
            <p className="px-3 py-4 text-sm text-muted-foreground">No consoles configured.</p>
          ) : (<>
          <div className="space-y-1">
            <p className="px-1 text-xs font-medium text-muted-foreground">Choose a device</p>
            <div role="tablist" aria-label="Device" className="dashboard-module-tab-group inline-flex max-w-full flex-wrap items-center gap-1 rounded-lg bg-card p-1">
              {consoleTypes.map((console) => {
                const Icon = console.icon;
                const isSelected = (pricingDevice || consoleTypes[0]?.type) === console.type;
                return (
                  <button key={console.type} type="button" role="tab" aria-selected={isSelected} onClick={() => setPricingDevice(console.type)}
                    className={`${tabButtonBaseClass} ${isSelected ? activeTabButtonClass : inactiveTabButtonClass}`}>
                    <Icon className="icon-md" />{console.name}
                    <span className="ml-1 text-[11px] font-normal text-muted-foreground">{deskSummary(console.type)}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="grid gap-3">
            {consoleTypes.filter(console=>console.type === (pricingDevice || consoleTypes[0]?.type)).map((console) => (
              <DeskRateEditor key={`${contextVendorId}-${console.type}`} vendor={contextVendorId} title={console.name}
                slotPrice={Number(prices[console.type]?.value ?? 0)}
                slotMinutes={slotMinutes}
                onSyncAppPrice={(price) => saveSlotPrice(console.type, price)}
                onChanged={() => setDeskRevision((n) => n + 1)}
                games={availableGames.filter(game=>normalizeConsoleSlug(game.platform_type || game.game_name) === normalizeConsoleSlug(console.type))} />
            ))}
          </div>

          </>)}
        </motion.div>
      )}

      {activeTab === "offers" && vendorId && <AppOfferSection vendorId={vendorId} />}

      {activeTab === "offers" && (
        <OffersSection
          offers={offers}
          viewMode={viewMode}
          setViewMode={setViewMode}
          setShowOfferForm={openNewOffer}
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
          {isLoadingControllerPricing ? (
            <HashLoader className="flex-1" label="Loading controller prices…" />
          ) : (
          <div className="min-h-0 flex-1 overflow-y-auto pr-1 space-y-3">
            <p className="text-xs text-muted-foreground">The first controller comes with the console. Set what each extra one costs, and optional bundle deals (for example 3 controllers for ₹100). The bill always uses the cheapest mix.</p>
            {controllerConsoleTabs.length === 0 && (
              <div className="dashboard-module-surface rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
                None of your devices take extra controllers yet. Turn on controllers for a console type in Console Management, then come back here.
              </div>
            )}
            {controllerConsoleTabs.map((console) => {
              const Icon = console.icon;
              const config = controllerPricing[console.type] || { base_price: 0, tiers: [] };
              const perHour = (config.charge_mode || "per_session") === "per_hour";
              const problems = controllerProblems(config);
              const unit = perHour ? "/ hour" : "/ booking";
              return (
                <Card key={console.type} className="dashboard-module-surface rounded-lg">
                  <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                    <span className="flex items-center gap-2"><Icon className="icon-md text-primary" /><span className="card-title">{console.name}</span></span>
                    <span className="text-xs text-muted-foreground">{config.base_price > 0 ? `₹${config.base_price} per extra controller ${perHour ? "per hour" : "per booking"}` : "Extra controllers are free"}</span>
                  </CardHeader>
                  <CardContent className="space-y-4 p-4">
                    <div className="flex flex-wrap items-end gap-4">
                      <label className="space-y-1.5">
                        <span className="table-header-text block">Price for 1 extra controller</span>
                        <span className="flex items-center gap-1.5"><span className="text-muted-foreground">₹</span>
                          <Input aria-label={`${console.name} price for one extra controller`} type="number" min={0} inputMode="numeric" value={config.base_price} onChange={(e) => updateControllerBasePrice(console.type, e.target.value)} className={`${inputSurfaceClass} h-9 w-28 text-right tabular-nums`} />
                        </span>
                      </label>
                      <div className="space-y-1.5">
                        <span className="table-header-text block">Charge it</span>
                        <div className="inline-flex rounded-lg border border-border bg-muted/30 p-1" role="radiogroup" aria-label={`${console.name}: charge extra controllers`}>
                          {([["per_session", "Once per booking"], ["per_hour", "Every hour"]] as const).map(([mode, label]) => {
                            const active = (config.charge_mode || "per_session") === mode;
                            return (
                              <button key={mode} type="button" role="radio" aria-checked={active} onClick={() => setControllerChargeMode(console.type, mode)}
                                className={`h-8 rounded-md px-3 text-sm font-medium transition-colors ${active ? "bg-primary/15 text-primary ring-1 ring-inset ring-primary/40" : "text-muted-foreground hover:text-foreground"}`}>
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <p className="pb-2 text-xs text-muted-foreground">{perHour ? `Billed in half hours: 30 min = ₹${Math.round((config.base_price / 2) * 100) / 100}.` : "One charge, however long they play."}</p>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="table-header-text">Bundle deals (optional)</span>
                        <button onClick={() => addControllerTier(console.type)} className={buttonVariants({ variant: "outline", size: "sm" })}>
                          <Plus className="icon-md" /> Add bundle
                        </button>
                      </div>
                      {config.tiers.length === 0 ? (
                        <p className="text-xs text-muted-foreground">No bundles. Every extra controller costs ₹{config.base_price}.</p>
                      ) : (
                        <div className="space-y-2">
                          {[...config.tiers].sort((x, y) => x.quantity - y.quantity).map((tier) => {
                            const saving = bundleSaving(config.base_price, tier.quantity, tier.total_price);
                            return (
                              <div key={tier.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                                <Input aria-label="Controllers in bundle" type="number" min={2} max={64} value={tier.quantity} onChange={(e) => updateControllerTier(console.type, tier.id, "quantity", e.target.value)} className={`${inputSurfaceClass} h-8 w-16 text-right tabular-nums`} />
                                <span className="text-muted-foreground">extra controllers for ₹</span>
                                <Input aria-label="Bundle price" type="number" min={0} value={tier.total_price} onChange={(e) => updateControllerTier(console.type, tier.id, "total_price", e.target.value)} className={`${inputSurfaceClass} h-8 w-24 text-right tabular-nums`} />
                                <span className={`text-xs ${saving > 0 ? "text-emerald-300" : "text-amber-300"}`}>{saving > 0 ? `saves ₹${saving}` : saving < 0 ? `costs ₹${-saving} more than single controllers` : "same as single controllers"}</span>
                                <button onClick={() => removeControllerTier(console.type, tier.id)} className={`${destructiveIconButtonClass} ml-auto`} title="Remove bundle" aria-label="Remove bundle">
                                  <Minus className="icon-md" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="rounded-lg bg-muted/30 p-3">
                      <p className="table-header-text mb-2">What gamers pay</p>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {controllerPreviewQuantities.map((qty) => (
                          <div key={`${console.type}-${qty}`} className="rounded-md border border-border bg-card px-2 py-1.5">
                            <p className="text-xs text-muted-foreground">{qty + 1} players ({qty} extra)</p>
                            <p className="font-semibold tabular-nums text-foreground">₹{controllerBundleTotal(config.base_price, config.tiers, qty)}<span className="text-xs font-normal text-muted-foreground"> {unit}</span></p>
                          </div>
                        ))}
                      </div>
                    </div>
                    {problems.length > 0 && <p role="alert" className="text-xs text-amber-300">{problems.join(" ")}</p>}
                  </CardContent>
                </Card>
              );
            })}
            {controllerPricingError && <p role="alert" className="text-sm font-medium text-red-300">{controllerPricingError}</p>}
          </div>
          )}

          {controllerConsoleTabs.length > 0 && (
            <div className="sticky bottom-2 z-10 shrink-0">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2 border-border bg-card">
                <p className="text-xs text-muted-foreground">{controllerPricingChanged ? "You have unsaved changes" : "Controller prices are saved"}</p>
                <button onClick={saveControllerPricing} disabled={isSavingControllerPricing || !controllerPricingChanged} className={primaryButtonClass}>
                  {isSavingControllerPricing ? (<><Loader2 className="icon-md animate-spin" /> Saving…</>) : (<><Save className="icon-md" /> Save controller prices</>)}
                </button>
              </div>
            </div>
          )}
        </motion.div>
      )}

      {activeTab === "squad" && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="flex flex-1 min-h-0 flex-col gap-3 overflow-hidden"
        >
          <div className="min-h-0 flex-1 overflow-y-auto pr-1 space-y-3">
            <p className="text-xs text-muted-foreground">When friends book several stations together, each player pays less. Set the % off for each group size, or type what the whole group should pay. Bigger groups must get the same or more off.</p>
            {isLoadingSquadPricing ? (
              <SectionSkeleton variant="panel" rows={2} label="Loading group discounts" />
            ) : Object.keys(squadPricing).length === 0 ? (
              <div className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">None of your devices are set up for group bookings yet.</div>
            ) : (
              Object.keys(squadPricing).map((group) => {
                const known = consoleTypes.find((c) => normalizeConsoleSlug(c.type) === normalizeConsoleSlug(group));
                const name = known?.name || getConsoleDisplayName(normalizeConsoleSlug(group));
                const Icon = known?.icon || resolveConsoleIcon(undefined, group) || Monitor;
                const base = Number(squadBasePrices[group] ?? prices[known?.type || group]?.value ?? 0);
                const keys = Object.keys(squadPricing[group] || {}).map(Number).filter(Number.isFinite);
                const maxPlayers = Math.max(2, Number(squadPlayerLimits[group] || 0), ...keys);
                const rows = squadRows(base, squadPricing[group] || {}, maxPlayers);
                const problem = squadProblem(rows);
                return (
                  <Card key={`squad-${group}`} className="dashboard-module-surface overflow-hidden rounded-lg">
                    <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                      <span className="flex items-center gap-2"><Icon className="icon-md text-primary" /><span className="card-title">{name}</span><span className="text-xs text-muted-foreground">₹{base} per player normally</span></span>
                      <span className="flex gap-2">
                        <button type="button" className={buttonVariants({ variant: "outline", size: "sm" })} onClick={() => fillSquad(group, maxPlayers, "suggested")}>Use suggested</button>
                        <button type="button" className={buttonVariants({ variant: "outline", size: "sm" })} onClick={() => fillSquad(group, maxPlayers, "none")}>No discount</button>
                      </span>
                    </CardHeader>
                    <CardContent className="p-0">
                      <table className="w-full text-sm" aria-label={`${name} group discounts`}>
                        <thead className="bg-muted/30 text-left text-xs text-muted-foreground">
                          <tr><th className="px-4 py-2 font-medium">Group size</th><th className="px-4 py-2 font-medium">% off</th><th className="px-4 py-2 font-medium">Each player pays</th><th className="px-4 py-2 font-medium">Whole group pays</th></tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {rows.map((row) => {
                            const key = squadRowKey(group, row.players);
                            const bad = problem?.players === row.players;
                            return (
                              <tr key={key} className={bad ? "bg-amber-500/10" : undefined}>
                                <td className="px-4 py-2 font-medium text-foreground">{row.players} players</td>
                                <td className="px-4 py-2">
                                  <span className="flex items-center gap-1">
                                    <Input aria-label={`${name} ${row.players} players percent off`} type="number" min={0} max={90} step={1} value={row.discount} onChange={(e) => updateSquadRule(group, row.players, e.target.value)} className={`${inputSurfaceClass} h-8 w-20 text-right tabular-nums ${bad ? "border-amber-500/70" : ""}`} />
                                    <span className="text-xs text-muted-foreground">%</span>
                                  </span>
                                </td>
                                <td className="px-4 py-2 tabular-nums text-foreground">₹{row.perPlayer}{row.discount > 0 && <span className="ml-1 text-xs text-muted-foreground line-through">₹{base}</span>}</td>
                                <td className="px-4 py-2">
                                  <span className="flex items-center gap-1"><span className="text-muted-foreground">₹</span>
                                    <Input aria-label={`${name} ${row.players} players group total`} type="number" min={0} max={row.fullTotal || undefined} disabled={!base}
                                      value={squadTotalDraft[key] ?? String(row.total)}
                                      onChange={(e) => setSquadTotalDraft((d) => ({ ...d, [key]: e.target.value }))}
                                      onBlur={() => { const raw = squadTotalDraft[key]; if (raw === undefined) return; updateSquadRule(group, row.players, String(discountForGroupTotal(base, row.players, Number(raw)))); }}
                                      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                                      className={`${inputSurfaceClass} h-8 w-24 text-right tabular-nums`} />
                                    {row.discount > 0 && <span className="text-xs text-emerald-300">saves ₹{Math.round((row.fullTotal - row.total) * 100) / 100}</span>}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                      {problem && <p role="alert" className="px-4 py-2 text-xs text-amber-300">{problem.text}</p>}
                    </CardContent>
                  </Card>
                );
              })
            )}
            {squadPricingError && <p role="alert" className="text-sm font-medium text-red-300">{squadPricingError}</p>}
          </div>

          {Object.keys(squadPricing).length > 0 && (
            <div className="sticky bottom-2 z-10 shrink-0">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2 border-border bg-card">
                <p className="text-xs text-muted-foreground">{squadPricingChanged ? "You have unsaved changes" : "Group discounts are saved"}</p>
                <button onClick={saveSquadPricingRules} disabled={isSavingSquadPricing || !squadPricingChanged} className={primaryButtonClass}>
                  {isSavingSquadPricing ? (<><Loader2 className="icon-md animate-spin" /> Saving…</>) : (<><Users className="icon-md" /> Save group discounts</>)}
                </button>
              </div>
            </div>
          )}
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
            <SectionSkeleton variant="panel" rows={4} className="flex-1" label="Loading tax profile" />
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
                  <SectionSkeleton variant="list" rows={3} label="Loading credit accounts" />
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
                      <SectionSkeleton variant="lines" rows={4} className="py-4" label="Loading statement" />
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
