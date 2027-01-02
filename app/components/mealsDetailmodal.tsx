import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";
// components/MealDetailsModal.tsx - Complete responsive version
import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import Link from '@/components/ui/app-link';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  X, ChefHat, Loader2, Plus, Minus, Search,
  Save, UtensilsCrossed, Eye, PlusCircle, AlertTriangle,
  CheckCircle2, Users, User, Phone, Undo2
} from 'lucide-react';
import { BOOKING_URL, DASHBOARD_URL } from '@/src/config/env';
import { DEMO_MODE } from '@/lib/demo';
import { creditAuthHeaders } from '@/lib/credit-auth';
import {
  applyLineReturn, demoAddedLines, demoReturns, mergeLineReturns, newReturnKey, refundFor,
  remainingOf, saveDemoAddedLines, saveDemoReturn,
} from '@/lib/meal-return';
import MealReturnDialog, { type ReturnChoice } from './meal-return-dialog';
import { useVisitBreakdown } from "./dashboard/visit-breakdown"
import { SectionSkeleton } from "@/components/ui/section-skeleton"

/** Account settings section that renders the cafe payment settings (Self QR & Wallet). */
const PAYMENT_SETTINGS_HREF = '/account?section=self-qr-wallet';

const isSeparateFoodCheckout = (data: { code?: unknown; message?: unknown }) =>
  data?.code === 'separate_food_checkout' ||
  (typeof data?.message === 'string' && /separate (store checkout|food vendor)/i.test(data.message));

interface MealDetail {
  id: number;
  menu_item_name: string;
  category_name: string;
  quantity: number;
  unit_price: number;
  total_price: number;
  /** Handed back after ordering; quantity/total_price are what was kept. */
  returned_quantity?: number;
  menu_item_id?: number;
}

interface MealImage {
  id: number;
  image_url: string;
  public_id: string;
}

interface MealItem {
  id: number;
  name: string;
  price: number;
  description: string;
  is_active: boolean;
  images: MealImage[];
  /** null / missing = stock not tracked for this item */
  stock_quantity?: number | null;
  is_low_stock?: boolean;
}

interface MealCategory {
  id: number;
  name: string;
  description: string;
  is_active: boolean;
  menu_count: number;
  menus: MealItem[];
}

interface SelectedMeal {
  menu_item_id: number;
  name: string;
  price: number;
  quantity: number;
  total: number;
  category: string;
}

interface SquadDetails {
  enabled?: boolean;
  player_count?: number;
  playerCount?: number;
  member_console_map?: Array<{
    member_position?: number;
    member_user_id?: number | null;
    member_name?: string;
    console_id?: number;
    console_label?: string;
  }>;
  member_meal_ledger?: Array<{
    added_at?: string;
    member_position?: number;
    member_user_id?: number | null;
    member_name?: string;
    meals_total?: number;
    meals?: Array<{
      name?: string;
      quantity?: number;
      total_price?: number;
    }>;
  }>;
}

interface SquadMember {
  id?: number;
  member_user_id?: number | null;
  member_position?: number;
  name_snapshot?: string;
  phone_snapshot?: string;
  name?: string;
  phone?: string;
  is_captain?: boolean;
}

interface TargetMember {
  member_user_id?: number | null;
  member_position?: number;
  name?: string;
}

interface MealDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  bookingId: string;
  customerName: string;
  initialMode?: 'view' | 'add';
  hasExistingMeals?: boolean;
  vendorId?: string;
  targetMember?: TargetMember | null;
  /** Station code shown next to the gamer's name (e.g. "PC 03"). */
  stationLabel?: string;
}

// ✅ Image caching utility
const imageCache = new Map<string, HTMLImageElement>();

const preloadImage = (src: string): Promise<HTMLImageElement> => {
  return new Promise((resolve, reject) => {
    if (imageCache.has(src)) {
      resolve(imageCache.get(src)!);
      return;
    }

    const img = new Image();
    img.onload = () => {
      imageCache.set(src, img);
      resolve(img);
    };
    img.onerror = reject;
    img.src = src;
  });
};

// ✅ Optimized Image component with responsive sizing
const CachedImage: React.FC<{
  src: string;
  alt: string;
  className?: string;
}> = ({ src, alt, className }) => {
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    preloadImage(src)
      .then(() => setLoaded(true))
      .catch(() => setError(true));
  }, [src]);

  if (error) {
    return (
      <div className={`flex items-center justify-center bg-muted/40 ${className}`}>
        <ChefHat className="text-muted-foreground/60 w-6 h-6 sm:w-8 sm:h-8" />
      </div>
    );
  }

  return (
    <div className={`relative ${className}`}>
      {!loaded && (
        <div className="absolute inset-0 flex items-center justify-center bg-muted/40">
          <Loader2 className="animate-spin text-muted-foreground/60 w-4 h-4 sm:w-6 sm:h-6" />
        </div>
      )}
      <img
        className={`h-full w-full object-cover transition-opacity duration-300 ${
          loaded ? "opacity-100" : "opacity-0"
        }`}
        src={src}
        alt={alt}
        loading="lazy"
      />
    </div>
  );
};

const MealDetailsModal: React.FC<MealDetailsModalProps> = ({
  isOpen,
  onClose,
  bookingId,
  customerName,
  initialMode = 'view',
  hasExistingMeals = false,
  vendorId,
  targetMember = null,
  stationLabel,
}) => {
  // State for existing meals
  const [mealDetails, setMealDetails] = useState<MealDetail[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [squadDetails, setSquadDetails] = useState<SquadDetails | null>(null);
  const [squadMembers, setSquadMembers] = useState<SquadMember[]>([]);
  const [activeTargetMember, setActiveTargetMember] = useState<TargetMember | null>(targetMember);
  
  // State for adding new meals
  const [mode, setMode] = useState<'view' | 'add'>(initialMode);
  const [categories, setCategories] = useState<MealCategory[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<number | null>(null);
  const [selectedMeals, setSelectedMeals] = useState<SelectedMeal[]>([]);
  const [isLoadingMenu, setIsLoadingMenu] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [menuError, setMenuError] = useState('');
  // Set when the cafe's food is paid to a separate vendor, so staff can't bill it.
  const [foodVendorBlocked, setFoodVendorBlocked] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [menuSearch, setMenuSearch] = useState('');
  // Returning part of an order (e.g. 1 of 5 Coke).
  const [returnLine, setReturnLine] = useState<MealDetail | null>(null);
  const [returnBusy, setReturnBusy] = useState(false);
  const [returnError, setReturnError] = useState('');
  const [returnKey, setReturnKey] = useState(newReturnKey);

  // Reset state when modal opens
  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setSelectedMeals([]);
      setMenuSearch('');
      setError('');
      setMenuError('');
      setFoodVendorBlocked(false);
      setSuccessMessage('');
      setSquadDetails(null);
      setSquadMembers([]);
      setActiveTargetMember(targetMember);
      
      if (bookingId) {
        fetchMealDetails();
      }
    }
  }, [isOpen, bookingId, initialMode]);

  useEffect(() => {
    setActiveTargetMember(targetMember);
  }, [targetMember]);

  // Fetch menu items when switching to add mode
  useEffect(() => {
    if (isOpen && mode === 'add' && vendorId) {
      fetchAvailableMenuItems();
    }
  }, [isOpen, mode, vendorId]);

  // Clear success message after 3 seconds
  useEffect(() => {
    if (successMessage) {
      const timer = setTimeout(() => setSuccessMessage(''), 3000);
      return () => clearTimeout(timer);
    }
  }, [successMessage]);

  // Updated fetchMealDetails function
  const fetchMealDetails = async () => {
    setLoading(true);
    setError('');
    try {
      
      let response;
      
      // Try the new booking details endpoint
      try {
        response = await fetch(`${DASHBOARD_URL}/api/booking/${bookingId}/details`);
      } catch {
        // Fallback to dashboard URL if booking URL fails  
        response = await fetch(`${DASHBOARD_URL}/api/booking/${bookingId}/details`);
      }
      
      const contentType = response.headers.get('content-type');
      if (!contentType || !contentType.includes('application/json')) {
        throw new Error('Server returned HTML instead of JSON - endpoint may not exist');
      }
      
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || `HTTP ${response.status}: ${response.statusText}`);
      }
      
      const data = await response.json();

      if (data.success && data.booking) {
        setSquadDetails((data.booking.squad_details || null) as SquadDetails | null);
        setSquadMembers(Array.isArray(data.booking.squad_members) ? data.booking.squad_members : []);
      } else {
        setSquadDetails(null);
        setSquadMembers([]);
      }
      
      let lines: MealDetail[] = data.success && data.booking && Array.isArray(data.booking.extra_services)
        ? data.booking.extra_services : [];
      if (DEMO_MODE && bookingId) {
        // Demo writes are not saved on the server: show this tab's added and returned meals.
        lines = mergeLineReturns([...lines, ...demoAddedLines<MealDetail>(bookingId)], demoReturns('booking', bookingId));
      }
      setMealDetails(lines);
    } catch (err) {
      console.error('❌ Error fetching meal details:', err);
      setError(err instanceof Error ? err.message : 'Failed to load meal details');
    } finally {
      setLoading(false);
    }
  };

  // Fetch available menu items
  const fetchAvailableMenuItems = async () => {
    if (!vendorId) {
      setMenuError('Vendor ID not available');
      return;
    }
    
    setIsLoadingMenu(true);
    setMenuError('');
    setFoodVendorBlocked(false);
    
    try {
      
      const response = await fetch(`${DASHBOARD_URL}/api/vendor/${vendorId}/extra-services`);
      
      if (!response.ok) {
        throw new Error(`Failed to fetch menu: HTTP ${response.status}`);
      }
      
      const data = await response.json();
      
      if (data.success && Array.isArray(data.categories)) {
        const activeCategories = data.categories.filter(cat => cat.is_active && cat.menus?.length > 0);
        setCategories(activeCategories);
        
        // Set first category as selected
        if (activeCategories.length > 0) {
          setSelectedCategory(activeCategories[0].id);
        }
      } else {
        console.warn('⚠️ Unexpected API response structure:', data);
        setCategories([]);
      }
    } catch (err) {
      console.error('❌ Error fetching menu items:', err);
      setMenuError(err instanceof Error ? err.message : 'Failed to load menu items');
    } finally {
      setIsLoadingMenu(false);
    }
  };

  // Update meal quantity
  const updateMealQuantity = (
    item: MealItem,
    newQuantity: number,
    categoryName: string
  ) => {
    if (newQuantity <= 0) {
      setSelectedMeals((prev) =>
        prev.filter((meal) => meal.menu_item_id !== item.id)
      );
    } else {
      setSelectedMeals((prev) => {
        const index = prev.findIndex((meal) => meal.menu_item_id === item.id);
        const updatedMeal: SelectedMeal = {
          menu_item_id: item.id,
          name: item.name,
          price: item.price,
          quantity: newQuantity,
          total: item.price * newQuantity,
          category: categoryName,
        };
        if (index >= 0) {
          const copy = [...prev];
          copy[index] = updatedMeal;
          return copy;
        }
        return [...prev, updatedMeal];
      });
    }
  };

  const getMealQuantity = (itemId: number): number =>
    selectedMeals.find((meal) => meal.menu_item_id === itemId)?.quantity || 0;

  // Updated handleSubmitAdditionalMeals function
  const handleSubmitAdditionalMeals = async () => {
    if (selectedMeals.length === 0) return;

    setIsSubmitting(true);
    setFoodVendorBlocked(false);
    try {
      
      const response = await fetch(`${BOOKING_URL}/api/booking/${bookingId}/add-meals`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          settle_on_release: true,
          // Food for the whole table is shared by everyone playing.
          for_everyone: isSquadBooking && !activeTargetMember,
          squad_member: activeTargetMember
            ? {
                member_user_id: activeTargetMember.member_user_id ?? null,
                member_position: activeTargetMember.member_position ?? null,
                name: activeTargetMember.name || null,
              }
            : null,
          meals: selectedMeals.map(meal => ({
            menu_item_id: meal.menu_item_id,
            quantity: meal.quantity
          }))
        })
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        if (isSeparateFoodCheckout(errorData)) {
          setMenuError('');
          setFoodVendorBlocked(true);
          return;
        }
        throw new Error(errorData.message || `HTTP ${response.status}: ${response.statusText}`);
      }

      const result = await response.json();
      
      if (result.success) {
        if (result.demo && bookingId) {
          saveDemoAddedLines<MealDetail>(bookingId, selectedMeals.map((meal, index) => ({
            id: -(Date.now() % 1_000_000_000) - index,
            menu_item_id: meal.menu_item_id,
            menu_item_name: meal.name,
            category_name: meal.category,
            quantity: meal.quantity,
            unit_price: meal.price,
            total_price: meal.total,
            returned_quantity: 0,
          })));
        }
        // Success - refresh existing meals and switch back to view mode
        await fetchMealDetails();
        setSelectedMeals([]);
        setMode('view');
        setSuccessMessage(`Successfully added ${result.added_meals?.length || selectedMeals.length} meals!`);
        
        // Emit refresh event for dashboard
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('refresh-dashboard'));
        }
        
      } else {
        throw new Error(result.message || 'Failed to add meals');
      }
    } catch (error) {
      console.error('❌ Error adding meals:', error);
      setMenuError(error instanceof Error ? error.message : 'Failed to add meals');
    } finally {
      setIsSubmitting(false);
    }
  };

  const openReturn = (meal: MealDetail) => {
    setReturnError('');
    setReturnKey(newReturnKey());
    setReturnLine(meal);
  };

  const handleReturn = async (choice: ReturnChoice, quantity: number, reason: string, restock: boolean) => {
    if (!returnLine || !bookingId || returnBusy) return;
    setReturnBusy(true);
    setReturnError('');
    const amount = refundFor(choice.unitPrice, quantity);
    try {
      const response = await fetch(`${BOOKING_URL}/api/vendor/${vendorId}/bookings/${bookingId}/meals/return`, {
        method: 'POST',
        headers: creditAuthHeaders(),
        body: JSON.stringify({
          items: [{ booking_extra_service_id: choice.key, quantity }],
          reason: reason || undefined,
          restock,
          idempotency_key: returnKey,
        }),
      });
      const data = await response.json().catch(() => null);
      if (response.status === 404 && !data?.error) throw new Error('Returns are not switched on for this cafe yet. Ask Hash support to update the booking service.');
      if (!response.ok || !data?.success) throw new Error(data?.error || data?.message || 'Could not return the item. The bill was not changed.');
      if (data.demo) {
        saveDemoReturn('booking', bookingId, choice.key, quantity);
        setMealDetails((lines) => applyLineReturn(lines, choice.key, quantity));
        setSuccessMessage(`Demo: ${quantity}× ${choice.name} returned, ₹${amount} off the bill. Not saved.`);
      } else {
        await fetchMealDetails();
        const refunded = Number(data.refunded || 0);
        const mode = String(data.refund_mode || '').toUpperCase();
        setSuccessMessage(refunded > 0
          ? `${quantity}× ${choice.name} returned. Give back ₹${refunded}${mode ? ` by ${mode === 'CASH' ? 'cash' : mode}` : ''}.`
          : `${quantity}× ${choice.name} returned. ₹${Number(data.bill_reduced || amount)} off the bill.`);
      }
      setReturnLine(null);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('refresh-dashboard'));
      }
    } catch (err) {
      setReturnError(err instanceof Error ? err.message : 'Could not return the item.');
    } finally {
      setReturnBusy(false);
    }
  };

  const getTotalMealCost = () => 
    mealDetails.reduce((sum, meal) => sum + meal.total_price, 0);

  const getTotalItems = () => 
    mealDetails.reduce((sum, meal) => sum + meal.quantity, 0);

  const totalNewMealsPrice = selectedMeals.reduce((sum, meal) => sum + meal.total, 0);
  // A player who already checked out is not offered more food.
  const visit = useVisitBreakdown(isOpen ? Number(vendorId) || null : null, [bookingId]);
  const totalNewItems = selectedMeals.reduce((sum, meal) => sum + meal.quantity, 0);
  const squadPlayerCount = Number(
    squadDetails?.player_count ?? squadDetails?.playerCount ?? (squadMembers.length > 0 ? squadMembers.length : 1)
  );
  const isSquadBooking = Boolean((squadDetails?.enabled ?? false) || squadPlayerCount > 1 || squadMembers.length > 1);
  // Everyone who can be picked; null is the whole table, shared equally.
  const mealPlayers: (TargetMember | null)[] = [null, ...Array.from({ length: Math.max(squadPlayerCount, ...squadMembers.map((m) => Number(m.member_position) || 1)) }, (_, i) => {
    const member = squadMembers.find((m) => Number(m.member_position) === i + 1);
    return { member_position: i + 1, member_user_id: member?.member_user_id ?? null, name: member?.name_snapshot || member?.name || (i === 0 ? customerName : `Player ${i + 1}`) };
  }).filter((player) => !visit?.players.some((one) => one.position === player.member_position && one.left_early))];
  const memberMealSummary = useMemo(() => {
    const ledger = Array.isArray(squadDetails?.member_meal_ledger) ? squadDetails.member_meal_ledger : [];
    const bucket = new Map<string, {
      member_name: string;
      member_position: number;
      total: number;
      meals: Map<string, { name: string; quantity: number; total: number }>;
    }>();

    for (const entry of ledger) {
      const memberPosition = Number(entry?.member_position || 0);
      const memberName = String(entry?.member_name || `Player ${memberPosition || ""}`).trim();
      const memberKey = `${memberPosition || 0}-${memberName.toLowerCase()}`;
      if (!bucket.has(memberKey)) {
        bucket.set(memberKey, {
          member_name: memberName || `Player ${memberPosition || ""}`,
          member_position: memberPosition,
          total: 0,
          meals: new Map(),
        });
      }
      const row = bucket.get(memberKey)!;
      row.total += Number(entry?.meals_total || 0);

      const meals = Array.isArray(entry?.meals) ? entry.meals : [];
      for (const meal of meals) {
        const mealName = String(meal?.name || "Item").trim();
        const mealKey = mealName.toLowerCase();
        if (!row.meals.has(mealKey)) {
          row.meals.set(mealKey, { name: mealName, quantity: 0, total: 0 });
        }
        const mealRow = row.meals.get(mealKey)!;
        mealRow.quantity += Number(meal?.quantity || 0);
        mealRow.total += Number(meal?.total_price || 0);
      }
    }

    return Array.from(bucket.values())
      .map((row) => ({
        ...row,
        meals: Array.from(row.meals.values()),
      }))
      .sort((a, b) => (a.member_position || 9999) - (b.member_position || 9999));
  }, [squadDetails?.member_meal_ledger]);

  const mealToMemberLabels = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const member of memberMealSummary) {
      for (const meal of member.meals) {
        const mealKey = String(meal.name || "").trim().toLowerCase();
        if (!mealKey) continue;
        if (!map[mealKey]) map[mealKey] = [];
        map[mealKey].push(`${member.member_name} x${meal.quantity}`);
      }
    }
    return map;
  }, [memberMealSummary]);

  const attributedMealTotal = memberMealSummary.reduce((sum, member) => sum + Number(member.total || 0), 0);
  const unattributedMealTotal = Math.max(0, Number(getTotalMealCost()) - Number(attributedMealTotal));
  const memberConsoleMap = Array.isArray(squadDetails?.member_console_map) ? squadDetails.member_console_map : [];


  if (!isOpen) return null;

  const activeCategory = categories.find((c) => c.id === selectedCategory) || null;
  const search = menuSearch.trim().toLowerCase();
  // Searching looks across every category; otherwise show the picked one.
  const visibleItems: Array<{ item: MealItem; categoryName: string }> = search
    ? categories.flatMap((c) => (c.menus || [])
        .filter((m) => `${m.name} ${m.description || ''}`.toLowerCase().includes(search))
        .map((m) => ({ item: m, categoryName: c.name })))
    : (activeCategory?.menus || []).map((m) => ({ item: m, categoryName: activeCategory?.name || '' }));
  const selectedInCategory = (cat: MealCategory) =>
    selectedMeals.filter((meal) => (cat.menus || []).some((m) => m.id === meal.menu_item_id)).reduce((s, m) => s + m.quantity, 0);
  const targetLabel = activeTargetMember ? (activeTargetMember.name || `Player ${activeTargetMember.member_position || ""}`) : '';
  const showModeToggle = hasExistingMeals || mealDetails.length > 0;

  // Portal to <body> so the dialog always sits above the app shell (sidebar / top bar),
  // whichever container opened it.
  const portal = (node: React.ReactNode) => (typeof document === 'undefined' ? node : createPortal(node, document.body));

  return portal(
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[1200] flex items-end justify-center bg-black/60 p-0 backdrop-blur-sm sm:items-center sm:p-4"
        onClick={(e) => e.target === e.currentTarget && onClose()}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.98, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: 12 }}
          transition={{ duration: 0.16 }}
          role="dialog"
          aria-modal="true"
          aria-label={mode === 'view' ? 'Meal details' : 'Add more meals'}
          className="meal-selector-modal workspace-ui dashboard-typography relative flex h-[100dvh] w-full flex-col overflow-hidden rounded-none sm:h-[min(720px,calc(100dvh-32px))] sm:max-w-5xl sm:rounded-xl"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <header className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-3 sm:px-5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-border bg-muted/50 text-muted-foreground">
              <UtensilsCrossed className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="t-section-title truncate text-foreground">{mode === 'view' ? 'Meal details' : 'Add more meals'}</h2>
              <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                <span className="inline-flex min-w-0 items-center gap-1 text-xs"><User className="h-3 w-3 shrink-0" /><span className="truncate text-xs font-medium text-foreground">{customerName}</span></span>
                {stationLabel && <span className="dash-chip bg-muted text-foreground">{stationLabel}</span>}
                {targetLabel && <span className="dash-chip bg-primary/10 text-primary">For {targetLabel}</span>}
                {bookingId && <span className="text-xs tabular-nums">#{bookingId}</span>}
              </p>
            </div>

            {successMessage && (
              <span className="hidden items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-300 md:inline-flex">
                <CheckCircle2 className="h-3.5 w-3.5" /><span className="text-xs">{successMessage}</span>
              </span>
            )}

            {showModeToggle && (
              <div className="inline-flex items-center rounded-lg border border-border bg-muted/40 p-1" role="radiogroup" aria-label="Meal view">
                {([['view', Eye, 'Ordered'], ['add', PlusCircle, 'Add']] as const).map(([key, Icon, label]) => (
                  <button key={key} type="button" role="radio" aria-checked={mode === key} onClick={() => setMode(key)}
                    className={cn("inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors",
                      mode === key ? "bg-primary/15 text-primary ring-1 ring-inset ring-primary/40" : "text-muted-foreground hover:text-foreground")}>
                    <Icon className="h-3.5 w-3.5" /><span className="hidden text-xs sm:inline">{label}</span>
                  </button>
                ))}
              </div>
            )}

            <button type="button" onClick={onClose} aria-label="Close"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
              <X className="h-4 w-4" />
            </button>
          </header>

          {/* Body: only this area scrolls */}
          <div className="flex min-h-0 flex-1 overflow-hidden">
            {mode === 'view' ? (
              <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
                {!loading && !error && isSquadBooking && (
                  <section className="mb-4 rounded-xl border border-border bg-muted/20 p-3">
                    <div className="mb-2 flex items-center gap-2">
                      <Users className="h-4 w-4 text-muted-foreground" />
                      <span className="text-sm font-medium text-foreground">Squad booking</span>
                      <span className="dash-chip bg-muted text-foreground">{squadPlayerCount} players</span>
                    </div>
                    {squadMembers.length > 0 && (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {squadMembers
                          .sort((a, b) => (a.member_position || 0) - (b.member_position || 0))
                          .map((member) => {
                            const mappedConsole = memberConsoleMap.find((entry) => Number(entry?.member_position || 0) === Number(member.member_position || 0));
                            const consoleLabel = String(mappedConsole?.console_label || "").trim();
                            return (
                              <div
                                key={`${member.id || member.member_position || 0}-${member.phone_snapshot || member.name_snapshot || ''}`}
                                className="rounded-lg border border-border bg-card px-3 py-2"
                              >
                                <div className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                                  <User className="h-3.5 w-3.5 text-muted-foreground" />
                                  <span className="truncate text-sm">{member.name_snapshot || `Player ${member.member_position || ''}`}</span>
                                  {member.is_captain && <span className="dash-chip bg-primary/10 text-primary">Captain</span>}
                                  {consoleLabel && <span className="dash-chip ml-auto bg-muted text-foreground">{consoleLabel}</span>}
                                </div>
                                {member.phone_snapshot && (
                                  <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                                    <Phone className="h-3 w-3" />
                                    <span className="text-xs tabular-nums">{member.phone_snapshot}</span>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                      </div>
                    )}
                    {memberMealSummary.length > 0 && (
                      <div className="mt-3 rounded-lg border border-border bg-card p-3">
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <span className="t-label">Who was served what</span>
                          <span className="text-xs tabular-nums text-muted-foreground">Attributed ₹{attributedMealTotal.toFixed(2)}</span>
                        </div>
                        <div className="space-y-2">
                          {memberMealSummary.map((entry, idx) => (
                            <div key={`ledger-summary-${idx}`} className="rounded-md bg-muted/30 px-2.5 py-2 text-xs">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-medium text-foreground">{entry.member_name || `Player ${entry.member_position || ""}`}</span>
                                <span className="text-xs font-semibold tabular-nums text-foreground">₹{Number(entry.total || 0).toFixed(2)}</span>
                              </div>
                              <div className="mt-1 space-y-0.5 text-muted-foreground">
                                {(entry.meals || []).map((meal, mealIdx) => (
                                  <div key={`ledger-summary-${idx}-meal-${mealIdx}`} className="flex items-center justify-between">
                                    <span className="text-xs">{meal.name || "Item"} × {Number(meal.quantity || 0)}</span>
                                    <span className="text-xs tabular-nums">₹{Number(meal.total || 0).toFixed(2)}</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                        {unattributedMealTotal > 0.01 && (
                          <p className="mt-2 rounded-md bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-300">
                            For everyone: ₹{unattributedMealTotal.toFixed(2)}, shared by the players
                          </p>
                        )}
                      </div>
                    )}
                  </section>
                )}

                {loading && (
                  <SectionSkeleton variant="list" rows={3} label="Loading meal details" />
                )}

                {error && (
                  <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
                    <AlertTriangle className="h-5 w-5 text-red-300" />
                    <p className="max-w-sm text-sm text-red-200">{error}</p>
                    <button onClick={fetchMealDetails} className={cn(buttonVariants({ variant: "outline" }), "h-8")}>Retry</button>
                  </div>
                )}

                {!loading && !error && mealDetails.length === 0 && (
                  <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
                    <span className="mb-1 grid h-11 w-11 place-items-center rounded-xl border border-border bg-muted/50 text-muted-foreground"><UtensilsCrossed className="h-5 w-5" /></span>
                    <p className="t-body-strong text-foreground">No meals ordered yet</p>
                    <p className="text-xs text-muted-foreground">Add food or drinks and they go on this session’s bill.</p>
                    <button onClick={() => setMode('add')} className={cn(buttonVariants(), "ui-action-primary mt-2 h-9 gap-1.5 px-4")}>
                      <Plus className="h-4 w-4" />Add meals
                    </button>
                  </div>
                )}

                {!loading && !error && mealDetails.length > 0 && (
                  <section className="overflow-hidden rounded-xl border border-border">
                    <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
                      <span className="text-xs text-muted-foreground">{getTotalItems()} items ordered</span>
                    </div>
                    <ul>
                      {mealDetails.map((meal, index) => (
                        <li key={meal.id || index} className={cn("flex items-center gap-3 border-b border-border px-4 py-2.5 last:border-0", Number(meal.quantity) <= 0 && "opacity-60")}>
                          <div className="min-w-0 flex-1">
                            <p className="flex min-w-0 items-center gap-2 text-sm font-medium text-foreground">
                              <span className={cn("truncate", Number(meal.quantity) <= 0 && "line-through")}>{meal.menu_item_name}</span>
                              {Number(meal.returned_quantity || 0) > 0 && (
                                <span className="dash-chip shrink-0 bg-amber-500/10 text-amber-300">Returned {Number(meal.returned_quantity)}</span>
                              )}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {meal.category_name}
                              {isSquadBooking && <> · {(mealToMemberLabels[String(meal.menu_item_name || "").trim().toLowerCase()] || []).join(", ") || "For everyone"}</>}
                            </p>
                          </div>
                          <span className="text-xs tabular-nums text-muted-foreground">₹{meal.unit_price} × {meal.quantity}</span>
                          <span className="w-20 text-right text-sm font-semibold tabular-nums text-foreground">₹{meal.total_price}</span>
                          {vendorId && bookingId && remainingOf(meal) > 0 ? (
                            <button type="button" onClick={() => openReturn(meal)}
                              aria-label={`Return ${meal.menu_item_name}`} title="Return some of this item"
                              className={cn(buttonVariants({ variant: "outline" }), "h-7 gap-1 px-2 text-xs")}>
                              <Undo2 className="h-3.5 w-3.5" /><span className="hidden text-xs sm:inline">Return</span>
                            </button>
                          ) : <span className="w-7 sm:w-[74px]" aria-hidden />}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            ) : (
              <>
                {/* Category rail (desktop) */}
                <aside className="hidden w-52 shrink-0 flex-col overflow-y-auto border-r border-border p-3 sm:flex" aria-label="Categories">
                  <p className="t-label mb-2 px-2">Categories</p>
                  {isLoadingMenu && <SectionSkeleton variant="lines" rows={4} label="Loading categories" />}
                  {categories.length === 0 && !isLoadingMenu && <p className="px-2 text-xs text-muted-foreground">No categories</p>}
                  <ul className="space-y-0.5">
                    {categories.map((category) => {
                      const active = !search && selectedCategory === category.id;
                      const picked = selectedInCategory(category);
                      return (
                        <li key={category.id}>
                          <button type="button" onClick={() => { setSelectedCategory(category.id); setMenuSearch(''); }}
                            aria-current={active ? 'true' : undefined}
                            className={cn("flex h-9 w-full items-center gap-2 rounded-lg px-2.5 text-left text-sm transition-colors",
                              active ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted/50 hover:text-foreground")}>
                            <span className="min-w-0 flex-1 truncate text-sm font-medium">{category.name}</span>
                            {picked > 0 && <span className="dash-chip bg-primary/15 text-primary">{picked}</span>}
                            <span className="text-xs tabular-nums text-muted-foreground">{category.menu_count ?? category.menus?.length ?? 0}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </aside>

                <section className="flex min-h-0 min-w-0 flex-1 flex-col">
                  <div className="shrink-0 space-y-2 border-b border-border px-4 py-3">
                    {isSquadBooking && (
                      <div className="flex flex-wrap items-center gap-1.5 pb-1" role="radiogroup" aria-label="Who is it for?">
                        <span className="mr-1 text-sm font-medium text-foreground">Who is it for?</span>
                        {mealPlayers.map((player) => {
                          const on = player ? Number(activeTargetMember?.member_position) === player.member_position : !activeTargetMember;
                          return (
                            <button key={player?.member_position ?? 'all'} type="button" role="radio" aria-checked={on} disabled={isSubmitting}
                              onClick={() => setActiveTargetMember(player)}
                              className={cn("h-9 max-w-[11rem] truncate rounded-lg border px-3 text-sm font-medium transition-colors",
                                on ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:border-primary/60 hover:text-foreground")}>
                              {player ? player.name : 'Everyone'}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <div className="relative">
                      <Search data-search-icon aria-hidden />
                      <input data-search-input type="search" value={menuSearch} onChange={(e) => setMenuSearch(e.target.value)}
                        placeholder="Search the menu" aria-label="Search the menu"
                        className="w-full border border-transparent bg-[var(--ws-fill)] text-foreground" />
                    </div>
                    {/* Category chips (mobile) */}
                    {categories.length > 0 && (
                      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 sm:hidden">
                        {categories.map((category) => (
                          <button key={category.id} type="button" onClick={() => { setSelectedCategory(category.id); setMenuSearch(''); }}
                            className={cn("h-8 shrink-0 rounded-full border px-3 text-xs font-medium",
                              !search && selectedCategory === category.id ? "border-primary/40 bg-primary/15 text-primary" : "border-border text-muted-foreground")}>
                            {category.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="min-h-0 flex-1 overflow-y-auto p-4">
                    {isLoadingMenu && (
                      <SectionSkeleton variant="cards" rows={6} label="Loading menu" />
                    )}

                    {foodVendorBlocked && (
                      <div role="status" className="mb-3 flex gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-3">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="text-sm font-medium text-foreground">Food is paid to a separate vendor at this cafe</p>
                          <p className="text-xs text-muted-foreground">
                            Payment settings say a separate food vendor collects for food, so staff can&apos;t add it to the gamer&apos;s gaming bill.
                            To bill food here, set Food payment collection to &ldquo;Cafe collects payment&rdquo;.
                          </p>
                          <Link href={PAYMENT_SETTINGS_HREF} onClick={onClose} className={cn(buttonVariants({ variant: "outline" }), "mt-1 h-8")}>Open payment settings</Link>
                        </div>
                      </div>
                    )}

                    {menuError && (
                      <div className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-2">
                        <AlertTriangle className="h-4 w-4 shrink-0 text-red-300" />
                        <p className="min-w-0 flex-1 text-sm text-red-200">{menuError}</p>
                        <button onClick={fetchAvailableMenuItems} className={cn(buttonVariants({ variant: "outline" }), "h-8")}>Retry</button>
                      </div>
                    )}

                    {!isLoadingMenu && !menuError && categories.length === 0 && (
                      <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
                        <span className="mb-1 grid h-11 w-11 place-items-center rounded-xl border border-border bg-muted/50 text-muted-foreground"><UtensilsCrossed className="h-5 w-5" /></span>
                        <p className="t-body-strong text-foreground">No menu items available</p>
                        <p className="text-xs text-muted-foreground">Add items under Food &amp; Extras to sell them here.</p>
                      </div>
                    )}

                    {!isLoadingMenu && categories.length > 0 && visibleItems.length === 0 && (
                      <p className="py-12 text-center text-sm text-muted-foreground">{search ? `Nothing matches “${menuSearch.trim()}”.` : 'No items in this category.'}</p>
                    )}

                    {!isLoadingMenu && categories.length > 0 && visibleItems.length > 0 && (
                      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
                        {visibleItems.map(({ item, categoryName }) => {
                          const quantity = getMealQuantity(item.id);
                          const outOfStock = item.stock_quantity != null && Number(item.stock_quantity) <= 0;
                          const low = !outOfStock && Boolean(item.is_low_stock);
                          return (
                            <article
                              key={item.id}
                              className={cn("flex min-w-0 flex-col overflow-hidden rounded-xl border bg-muted/20 transition-colors",
                                quantity > 0 ? "border-primary/50 bg-primary/[0.06]" : "border-border hover:border-white/10",
                                outOfStock && "opacity-60")}
                            >
                              <div className="relative aspect-[4/3] w-full overflow-hidden bg-muted/40">
                                {item.images?.length > 0 ? (
                                  <CachedImage src={item.images[0].image_url} alt={item.name} className={cn("h-full w-full", outOfStock && "grayscale")} />
                                ) : (
                                  <div className="flex h-full w-full items-center justify-center text-muted-foreground/50"><ChefHat className="h-6 w-6" /></div>
                                )}
                                {outOfStock && <span className="dash-chip absolute left-2 top-2 bg-black/70 text-red-300">Out of stock</span>}
                                {low && <span className="dash-chip absolute left-2 top-2 bg-black/70 text-amber-300">Low · {item.stock_quantity} left</span>}
                              </div>
                              <div className="flex flex-1 flex-col p-3">
                                <p className="truncate text-sm font-medium text-foreground" title={item.name}>{item.name}</p>
                                {search && <p className="truncate text-xs text-muted-foreground">{categoryName}</p>}
                                <p className="mt-0.5 line-clamp-2 min-h-[32px] text-xs text-muted-foreground">{item.description || ' '}</p>
                                <div className="mt-auto flex items-center justify-between gap-2 pt-2.5">
                                  <span className="text-sm font-semibold tabular-nums text-foreground">₹{item.price}</span>
                                  {quantity > 0 ? (
                                    <div className="inline-flex h-8 items-center rounded-lg border border-primary/40 bg-primary/10" role="group" aria-label={`${item.name} quantity`}>
                                      <button type="button" onClick={() => updateMealQuantity(item, quantity - 1, categoryName)} aria-label={`Remove one ${item.name}`}
                                        className="grid h-full w-8 place-items-center rounded-l-lg text-foreground hover:bg-primary/15">
                                        <Minus className="h-3.5 w-3.5" />
                                      </button>
                                      <span className="min-w-[20px] text-center text-sm font-semibold tabular-nums text-primary" aria-live="polite">{quantity}</span>
                                      <button type="button" onClick={() => updateMealQuantity(item, quantity + 1, categoryName)} aria-label={`Add one more ${item.name}`}
                                        className="grid h-full w-8 place-items-center rounded-r-lg text-foreground hover:bg-primary/15">
                                        <Plus className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  ) : (
                                    <button type="button" disabled={outOfStock} onClick={() => updateMealQuantity(item, 1, categoryName)}
                                      aria-label={outOfStock ? `${item.name} is out of stock` : `Add ${item.name}`}
                                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-muted/40 px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60">
                                      {outOfStock ? <span className="text-xs">Unavailable</span> : <><Plus className="h-3.5 w-3.5" /><span className="text-xs">Add</span></>}
                                    </button>
                                  )}
                                </div>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </section>
              </>
            )}
          </div>

          {/* Sticky footer */}
          {mode === 'add' ? (
            <footer className="flex shrink-0 flex-wrap items-center gap-3 border-t border-border bg-card px-4 py-3 sm:px-5">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground">
                  {totalNewItems > 0 ? `${totalNewItems} item${totalNewItems !== 1 ? 's' : ''} selected` : 'Nothing selected yet'}
                  {totalNewItems > 0 && (
                    <button type="button" onClick={() => setSelectedMeals([])} className="ml-2 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">Clear</button>
                  )}
                </p>
                <p className="t-num-lg text-foreground">₹{totalNewMealsPrice}</p>
              </div>
              <button type="button" onClick={onClose} className={cn(buttonVariants({ variant: "ghost" }), "h-10 px-4")}>Cancel</button>
              <button
                type="button"
                onClick={handleSubmitAdditionalMeals}
                disabled={isSubmitting || selectedMeals.length === 0}
                className={cn(buttonVariants(), "ui-action-primary h-10 min-w-[180px] gap-2 px-5")}
              >
                {isSubmitting ? (
                  <><Loader2 className="h-4 w-4 animate-spin" />Adding to bill…</>
                ) : (
                  <><Save className="h-4 w-4" />{selectedMeals.length > 0 ? `Add ₹${totalNewMealsPrice}${targetLabel ? ` for ${targetLabel}` : ' to bill'}` : 'Add to bill'}</>
                )}
              </button>
            </footer>
          ) : (!loading && !error && mealDetails.length > 0) ? (
            <footer className="flex shrink-0 items-center gap-3 border-t border-border bg-card px-4 py-3 sm:px-5">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground">Meals total</p>
                <p className="t-num-lg text-foreground">₹{getTotalMealCost()}</p>
              </div>
              <button type="button" onClick={() => setMode('add')} className={cn(buttonVariants(), "ui-action-primary h-10 gap-2 px-5")}>
                <Plus className="h-4 w-4" />Add more meals
              </button>
            </footer>
          ) : null}
          <MealReturnDialog
            open={Boolean(returnLine)}
            choices={returnLine ? [{
              key: Number(returnLine.id),
              name: returnLine.menu_item_name,
              unitPrice: Number(returnLine.unit_price || 0),
              remaining: remainingOf(returnLine),
            }] : []}
            refundOf={(choice, quantity) => refundFor(choice.unitPrice, quantity)}
            note="Unpaid: it comes off this session's bill. Already paid: give the amount back. Items go back into stock."
            busy={returnBusy}
            error={returnError}
            onClose={() => setReturnLine(null)}
            onConfirm={handleReturn}
          />
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};

export default MealDetailsModal;
