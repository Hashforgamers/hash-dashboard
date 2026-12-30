"use client"
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";
import { useActionFeedback } from "../hooks/use-action-feedback";
import React, { useEffect, useRef, useState } from "react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { motion } from "framer-motion"
import {
  Plus, Trash2, Loader2, UtensilsCrossed, Coffee, CupSoda, Cookie,
  LayoutGrid, List, IndianRupee, FolderPlus, MoreHorizontal, Package, Layers, AlertTriangle, ImageOff, Pencil,
} from 'lucide-react'
import Image from "next/image"
import { cafeIdFromToken } from "@/lib/cafe-id"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { PageHeader } from "./page-header"
import { SmartInsights } from "@/app/components/smart-insights"
import { EmptyState, GhostIconButton, Pill, SearchField, Segmented, StatChip, formatInr } from "./catalog/catalog-ui"
import { DASHBOARD_URL } from "@/src/config/env"
import { useModuleCache } from "@/app/hooks/useModuleCache"
import { useIsMobile } from "@/components/ui/use-mobile"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { readEnumParam, updateSearchParams } from "@/lib/deeplink"
import { SectionSkeleton } from "@/components/ui/section-skeleton"
import { HashLoader } from "@/components/ui/hash-loader"
import { FieldError } from "@/components/ui/field-error"
import { MenuPhotoPicker } from "./menu-photo-picker"
import type { MenuPhoto } from "@/lib/menu-photos"
import { amountError, intError, lengthError, nameError } from "@/lib/validation"

/* ------------------------------------------------------------------ */
/*                         TYPE DEFINITIONS                            */
/* ------------------------------------------------------------------ */
interface ExtraServiceMenu {
  id: number
  name: string
  description: string
  price: number
  image?: string | null
  is_active: boolean
  stock_quantity?: number | null
  stock_unit?: string
  low_stock_threshold?: number
  is_low_stock?: boolean
}

interface ExtraServiceCategory {
  id: number
  name: string
  description: string
  items: ExtraServiceMenu[]
  /** Switched off or deleted: not on sale, and can be put back. */
  hidden: ExtraServiceMenu[]
}

interface CategoryForm {
  name: string
  description: string
}

interface MenuItemForm {
  name: string
  description: string
  price: string
  stock_quantity: string
  stock_unit: string
  low_stock_threshold: string
  imageFile?: File | null
  /** A suggested photo picked instead of a file. */
  photo?: MenuPhoto | null
  is_active: boolean
}

/* ------------------------------------------------------------------ */
/*                              CONFIG                                 */
/* ------------------------------------------------------------------ */
const API_BASE = `${DASHBOARD_URL}/api`

const getCategoryIcon = (categoryName: string) => {
  const name = categoryName.toLowerCase()
  if (name.includes('drink') || name.includes('beverage') || name.includes('juice') || name.includes('shake')) return CupSoda
  if (name.includes('coffee') || name.includes('tea')) return Coffee
  if (name.includes('snack') || name.includes('chips') || name.includes('dessert')) return Cookie
  return UtensilsCrossed
}

/** null stock means the cafe does not track stock for the item. */
type StockState = "untracked" | "out" | "low" | "in"
const stockState = (item: ExtraServiceMenu): StockState => {
  if (item.stock_quantity == null) return "untracked"
  if (item.stock_quantity <= 0) return "out"
  return item.is_low_stock ? "low" : "in"
}

/** Stock pill + quick "update inventory" button. */
function StockControl({ item, onAdjust }: { item: ExtraServiceMenu; onAdjust: () => void }) {
  const state = stockState(item)
  const unit = item.stock_unit || "units"
  const tone = {
    out: "text-red-300", low: "text-amber-300", in: "text-foreground", untracked: "text-muted-foreground",
  }[state]
  const dot = { out: "bg-red-400", low: "bg-amber-400", in: "bg-emerald-400", untracked: "bg-muted-foreground/60" }[state]
  return (
    <div className={cn("inline-flex h-8 items-center overflow-hidden rounded-lg border bg-muted/30",
      state === "out" ? "border-red-500/30" : state === "low" ? "border-amber-500/30" : "border-border")}>
      <span className={cn("flex items-center gap-1.5 whitespace-nowrap pl-2.5 pr-2 text-xs font-medium tabular-nums", tone)}>
        <span aria-hidden className={cn("h-1.5 w-1.5 shrink-0 rounded-full", dot)} />
        {state === "untracked" ? <span className="text-xs">Not tracked</span>
          : state === "out" ? <span className="text-xs">Out of stock</span>
          : <span className="text-xs">{item.stock_quantity} {unit}{state === "low" && <span className="ml-1.5 text-xs font-semibold">· Low</span>}</span>}
      </span>
      <button type="button" onClick={onAdjust} aria-label={`Update inventory for ${item.name}`} title="Update inventory"
        className="grid h-full w-8 place-items-center border-l border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50">
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}

/** Active / Inactive pill that toggles the item's status. */
function StatusToggle({ item, busy, onToggle }: { item: ExtraServiceMenu; busy: boolean; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle} disabled={busy}
      title={item.is_active ? "Click to take off the menu (moves to Hidden items)" : "Click to put back on the menu"}
      aria-pressed={item.is_active}
      className={cn("inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60",
        item.is_active ? "bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20" : "bg-muted text-muted-foreground hover:text-foreground")}>
      {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <span aria-hidden className={cn("h-1.5 w-1.5 rounded-full", item.is_active ? "bg-emerald-400" : "bg-muted-foreground/60")} />}
      <span className="text-xs">{item.is_active ? "Active" : "Inactive"}</span>
    </button>
  )
}

/** Item photo, or a quiet placeholder when the item has none. */
function ItemImage({ src, name, sizes, small }: { src?: string | null; name: string; sizes: string; small?: boolean }) {
  if (!src) {
    return (
      <div className="flex h-full w-full items-center justify-center text-muted-foreground/50">
        {small ? <UtensilsCrossed className="h-4 w-4" /> : <ImageOff className="h-6 w-6" />}
      </div>
    )
  }
  return <Image alt={name} src={src} fill sizes={sizes} className="object-cover" />
}

/* ------------------------------------------------------------------ */
/*                           COMPONENT                                 */
/* ------------------------------------------------------------------ */
export default function ManageExtraServices() {
  const [catalogSearch, setCatalogSearch] = useState("")
  const { error: actionError, reportError, confirmAction, feedback } = useActionFeedback();
  const [isClient, setIsClient] = useState(false)
  const [categories, setCategories] = useState<ExtraServiceCategory[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [vendorId, setVendorId] = useState<number | null>(null)
  const isMobile = useIsMobile()
  const pathname = usePathname()
  const router = useRouter()
  const searchParams = useSearchParams()
  const [deepLinkReady, setDeepLinkReady] = useState(false)

  const cacheKey = vendorId ? `extras:${vendorId}` : "extras:0"

  const transformCategories = (payload: any): ExtraServiceCategory[] => {
    const categoriesData = payload?.categories || payload
    if (!Array.isArray(categoriesData)) return []
    return categoriesData.map((cat: any, index: number) => {
      if (!cat || typeof cat !== 'object') return null
      const toItems = (menus: any): ExtraServiceMenu[] => Array.isArray(menus)
        ? menus.map((menu: any) => {
            if (!menu || typeof menu !== 'object') return null
            let imageUrl: string | null = null
            if (Array.isArray(menu.images) && menu.images.length > 0) {
              imageUrl = menu.images[0]?.image_url || null
            }
            return {
              id: menu.id || 0,
              name: menu.name || 'Untitled Item',
              description: menu.description || '',
              price: menu.price || 0,
              image: imageUrl,
              is_active: menu.is_active !== false,
              stock_quantity: typeof menu.stock_quantity === "number" ? menu.stock_quantity : null,
              stock_unit: menu.stock_unit || "units",
              low_stock_threshold: typeof menu.low_stock_threshold === "number" ? menu.low_stock_threshold : 0,
              is_low_stock: Boolean(menu.is_low_stock),
            }
          }).filter(Boolean) as ExtraServiceMenu[]
        : []
      return {
        id: cat.id || index + 1,
        name: cat.name || `Category ${index + 1}`,
        description: cat.description || '',
        items: toItems(cat.menus),
        hidden: toItems(cat.hidden_menus),
      }
    }).filter(Boolean) as ExtraServiceCategory[]
  }

  const fetcher = async () => {
    if (!vendorId) return []
    const res = await fetch(`${API_BASE}/vendor/${vendorId}/extra-services?include_hidden=1`)
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`)
    const data = await res.json()
    if (data?.success === false) throw new Error(data?.message || 'API request failed')
    return transformCategories(data)
  }

  const { data: cachedCategories, loading: cacheLoading, refresh } = useModuleCache<ExtraServiceCategory[]>(
    cacheKey,
    fetcher,
    120000, undefined, Boolean(vendorId)
  )

  // ✅ View mode per category: { [categoryId]: 'grid' | 'table' }
  const [viewModes, setViewModes] = useState<Record<number, 'grid' | 'table'>>({})
  const [defaultViewMode, setDefaultViewMode] = useState<'grid' | 'table'>('table')

  // ✅ Per-item delete loading
  const [deletingItemId, setDeletingItemId] = useState<number | null>(null)
  const [deletingCategoryId, setDeletingCategoryId] = useState<number | null>(null)
  const [togglingItemId, setTogglingItemId] = useState<number | null>(null)

  /* Category form */
  const [showCategoryDlg, setShowCategoryDlg] = useState(false)
  const [categoryForm, setCategoryForm] = useState<CategoryForm>({ name: "", description: "" })
  const [categoryLoading, setCategoryLoading] = useState(false)

  /* Menu item form */
  const [showMenuDlg, setShowMenuDlg] = useState(false)
  const [menuForm, setMenuForm] = useState<MenuItemForm>({
    name: "",
    description: "",
    price: "",
    stock_quantity: "",
    stock_unit: "units",
    low_stock_threshold: "0",
    imageFile: undefined,
    photo: null,
    is_active: true,
  })
  const [activeCategoryId, setActiveCategoryId] = useState<number | null>(null)
  const [menuLoading, setMenuLoading] = useState(false)
  /** The item being edited; null while the menu dialog is creating a new item. */
  const [editingItem, setEditingItem] = useState<ExtraServiceMenu | null>(null)
  const [removeImage, setRemoveImage] = useState(false)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const [showInventoryDlg, setShowInventoryDlg] = useState(false)
  const [inventoryLoading, setInventoryLoading] = useState(false)
  const [inventoryCategoryId, setInventoryCategoryId] = useState<number | null>(null)
  const [inventoryMenuId, setInventoryMenuId] = useState<number | null>(null)
  const [inventoryItemName, setInventoryItemName] = useState("")
  const [inventoryMode, setInventoryMode] = useState<"set" | "increment" | "decrement">("increment")
  const [inventoryQuantity, setInventoryQuantity] = useState("0")
  const [inventoryUnit, setInventoryUnit] = useState("units")
  const [inventoryThreshold, setInventoryThreshold] = useState("0")

  /* ---------------------------------------------------------------
     HELPERS
  --------------------------------------------------------------- */
  const getViewMode = (catId: number): 'grid' | 'table' =>
    viewModes[catId] ?? defaultViewMode

  const setViewMode = (catId: number, mode: 'grid' | 'table') => {
    setDefaultViewMode(mode)
    setViewModes(prev => ({ ...prev, [catId]: mode }))
  }

  const openMenuDialogForCategory = (categoryId: number) => {
    setActiveCategoryId(categoryId)
    setEditingItem(null)
    setRemoveImage(false)
    setMenuForm({
      name: "",
      description: "",
      price: "",
      stock_quantity: "",
      stock_unit: "units",
      low_stock_threshold: "0",
      imageFile: undefined,
      photo: null,
      is_active: true,
    })
    setShowMenuDlg(true)
  }

  const openEditMenuDialog = (categoryId: number, item: ExtraServiceMenu) => {
    setActiveCategoryId(categoryId)
    setEditingItem(item)
    setRemoveImage(false)
    setMenuForm({
      name: item.name,
      description: item.description || "",
      price: String(item.price ?? ""),
      stock_quantity: item.stock_quantity == null ? "" : String(item.stock_quantity),
      stock_unit: item.stock_unit || "units",
      low_stock_threshold: String(item.low_stock_threshold ?? 0),
      imageFile: undefined,
      photo: null,
      is_active: item.is_active,
    })
    setShowMenuDlg(true)
  }

  const fetchCategories = async (force = false) => {
    if (!vendorId) return
    try {
      setLoading(true)
      setError(null)
      const next = await refresh(force)
      if (Array.isArray(next)) {
        setCategories(next)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch categories')
      setCategories([])
    } finally {
      setLoading(false)
    }
  }

  /* ---------------------------------------------------------------
     CRUD
  --------------------------------------------------------------- */
  const createCategory = async () => {
    if (categoryInvalid || !vendorId) return
    try {
      setCategoryLoading(true)
      const res = await fetch(`${API_BASE}/vendor/${vendorId}/extra-services/category`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: categoryForm.name.trim().replace(/\s+/g, " "), description: categoryForm.description.trim() }),
      })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`)
      setShowCategoryDlg(false)
      setCategoryForm({ name: "", description: "" })
      await fetchCategories(true)
    } catch (err) {
      reportError(err instanceof Error ? err.message : 'Failed to create category')
    } finally {
      setCategoryLoading(false)
    }
  }

  const deleteCategory = async (categoryId: number) => {
    if (!vendorId || !(await confirmAction({ title: `Delete "${categories.find(c => c.id === categoryId)?.name || "category"}"?`, description: "This deletes the category and all menu items inside it. This action cannot be undone.", action: "Delete category and items" }))) return
    setDeletingCategoryId(categoryId)
    try {
      const res = await fetch(`${API_BASE}/vendor/${vendorId}/extra-services/category/${categoryId}`, { method: "DELETE" })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`)
      await fetchCategories(true)
    } catch (err) {
      reportError(err instanceof Error ? err.message : 'Failed to delete category')
    } finally {
      setDeletingCategoryId(null)
    }
  }

  // Inline checks for the category and menu item dialogs; Save stays disabled while any fails.
  const categoryErrors = {
    name: categoryForm.name.trim() ? nameError(categoryForm.name, { label: "Name", max: 50 }) : null,
    description: lengthError(categoryForm.description, { label: "Description", max: 200 }),
  }
  const menuErrors = {
    name: menuForm.name.trim() ? nameError(menuForm.name, { label: "Name", max: 80 }) : null,
    description: lengthError(menuForm.description, { label: "Description", max: 500 }),
    price: menuForm.price.trim() ? amountError(menuForm.price, { label: "Price", max: 100000 }) : null,
    stock_quantity: intError(menuForm.stock_quantity, { label: "Stock", min: 0, max: 100000, required: false }),
    stock_unit: lengthError(menuForm.stock_unit, { label: "Unit", max: 32 }),
    low_stock_threshold: intError(menuForm.low_stock_threshold, { label: "Low stock alert", min: 0, max: 100000, required: false }),
  }
  const categoryInvalid = !categoryForm.name.trim() || Object.values(categoryErrors).some(Boolean)
  const menuInvalid = !menuForm.name.trim() || !menuForm.price.trim() || Object.values(menuErrors).some(Boolean)

  const createMenuItem = async () => {
    if (menuInvalid || activeCategoryId == null || !vendorId) return
    try {
      setMenuLoading(true)
      const form = new FormData()
      form.append("name", menuForm.name.trim())
      form.append("price", menuForm.price.trim())
      form.append("description", menuForm.description.trim())
      if (menuForm.stock_quantity.trim() !== "") {
        form.append("stock_quantity", menuForm.stock_quantity.trim())
      }
      form.append("stock_unit", menuForm.stock_unit.trim() || "units")
      form.append("low_stock_threshold", menuForm.low_stock_threshold.trim() || "0")
      if (menuForm.imageFile) form.append("image", menuForm.imageFile)
      else if (menuForm.photo) form.append("photo_url", menuForm.photo.url)
      const res = await fetch(
        `${API_BASE}/vendor/${vendorId}/extra-services/category/${activeCategoryId}/menu`,
        { method: "POST", body: form }
      )
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
      setShowMenuDlg(false)
      setMenuForm({
        name: "",
        description: "",
        price: "",
        stock_quantity: "",
        stock_unit: "units",
        low_stock_threshold: "0",
        imageFile: undefined,
        photo: null,
        is_active: true,
      })
      await fetchCategories(true)
      if (data.image_error) reportError(data.image_error)
    } catch (err) {
      reportError(err instanceof Error ? err.message : 'Failed to create menu item')
    } finally {
      setMenuLoading(false)
    }
  }

  const updateMenuItem = async () => {
    if (!editingItem || menuInvalid || activeCategoryId == null || !vendorId) return
    const price = Number(menuForm.price)
    if (!Number.isFinite(price) || price < 0) {
      reportError("Price must be a non-negative number")
      return
    }
    const stockText = menuForm.stock_quantity.trim()
    const originalStock = editingItem.stock_quantity == null ? "" : String(editingItem.stock_quantity)
    if (stockText !== "" && (!Number.isInteger(Number(stockText)) || Number(stockText) < 0)) {
      reportError("Stock must be a whole number of 0 or more")
      return
    }
    const threshold = Number(menuForm.low_stock_threshold || 0)
    if (!Number.isInteger(threshold) || threshold < 0) {
      reportError("Low stock alert must be a whole number of 0 or more")
      return
    }
    try {
      setMenuLoading(true)
      const form = new FormData()
      form.append("name", menuForm.name.trim())
      form.append("price", menuForm.price.trim())
      form.append("description", menuForm.description.trim())
      form.append("stock_unit", menuForm.stock_unit.trim() || "units")
      form.append("low_stock_threshold", String(threshold))
      // Send stock only when it was changed here, so sales made while the dialog was open are not overwritten.
      if (stockText !== "" && stockText !== originalStock) form.append("stock_quantity", stockText)
      if (menuForm.imageFile) form.append("image", menuForm.imageFile)
      else if (menuForm.photo) form.append("photo_url", menuForm.photo.url)
      else if (removeImage) form.append("remove_image", "true")
      const res = await fetch(
        `${API_BASE}/vendor/${vendorId}/extra-services/category/${activeCategoryId}/menu/${editingItem.id}`,
        { method: "PUT", body: form }
      )
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data?.success === false) {
        throw new Error(data?.error || data?.message || `HTTP ${res.status}`)
      }
      setShowMenuDlg(false)
      setEditingItem(null)
      setRemoveImage(false)
      await fetchCategories(true)
    } catch (err) {
      reportError(err instanceof Error ? err.message : "Failed to update menu item")
    } finally {
      setMenuLoading(false)
    }
  }

  const deleteMenuItem = async (categoryId: number, menuId: number) => {
    if (!vendorId || !(await confirmAction({ title: `Delete "${categories.find(c => c.id === categoryId)?.items.find(i => i.id === menuId)?.name || "menu item"}"?`, description: "This takes the item off the cafe menu. You can put it back from Hidden items.", action: "Delete item" }))) return
    setDeletingItemId(menuId)
    try {
      const res = await fetch(
        `${API_BASE}/vendor/${vendorId}/extra-services/category/${categoryId}/menu/${menuId}`,
        { method: "DELETE" }
      )
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`)
      await fetchCategories(true)
    } catch (err) {
      reportError(err instanceof Error ? err.message : 'Failed to delete menu item')
    } finally {
      setDeletingItemId(null)
    }
  }

  const toggleMenuItemStatus = async (categoryId: number, item: ExtraServiceMenu) => {
    if (!vendorId) return
    setTogglingItemId(item.id)
    try {
      const res = await fetch(
        `${API_BASE}/vendor/${vendorId}/extra-services/category/${categoryId}/menu/${item.id}/status`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ is_active: !item.is_active }),
        }
      )
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data?.success === false) {
        throw new Error(data?.error || data?.message || `HTTP ${res.status}`)
      }
      await fetchCategories(true)
    } catch (err) {
      reportError(err instanceof Error ? err.message : "Failed to toggle status")
    } finally {
      setTogglingItemId(null)
    }
  }

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    setMenuForm(prev => ({ ...prev, imageFile: file, photo: file ? null : prev.photo }))
    if (file) setRemoveImage(false)
  }

  const handlePhotoSelect = (photo: MenuPhoto | null) => {
    setMenuForm(prev => ({ ...prev, photo, imageFile: photo ? undefined : prev.imageFile }))
    if (photo) {
      setRemoveImage(false)
      if (imageInputRef.current) imageInputRef.current.value = ""
    }
  }

  const openInventoryDialog = (categoryId: number, item: ExtraServiceMenu) => {
    setInventoryCategoryId(categoryId)
    setInventoryMenuId(item.id)
    setInventoryItemName(item.name)
    setInventoryMode("increment")
    setInventoryQuantity("0")
    setInventoryUnit(item.stock_unit || "units")
    setInventoryThreshold(String(item.low_stock_threshold ?? 0))
    setShowInventoryDlg(true)
  }

  const updateInventory = async () => {
    if (!vendorId || inventoryCategoryId == null || inventoryMenuId == null) return
    try {
      setInventoryLoading(true)
      const qty = Number(inventoryQuantity)
      if (!Number.isFinite(qty) || qty < 0) {
        reportError("Quantity must be a non-negative number")
        return
      }
      const threshold = Number(inventoryThreshold || 0)
      if (!Number.isFinite(threshold) || threshold < 0) {
        reportError("Low stock threshold must be a non-negative number")
        return
      }

      const res = await fetch(
        `${API_BASE}/vendor/${vendorId}/extra-services/category/${inventoryCategoryId}/menu/${inventoryMenuId}/inventory`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: inventoryMode,
            quantity: Math.floor(qty),
            stock_unit: inventoryUnit.trim() || "units",
            low_stock_threshold: Math.floor(threshold),
          }),
        }
      )
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data?.success === false) {
        throw new Error(data?.error || data?.message || `HTTP ${res.status}`)
      }
      setShowInventoryDlg(false)
      await fetchCategories(true)
    } catch (err) {
      reportError(err instanceof Error ? err.message : "Failed to update inventory")
    } finally {
      setInventoryLoading(false)
    }
  }

  /* ---------------------------------------------------------------
     EFFECTS
  --------------------------------------------------------------- */
  useEffect(() => { setIsClient(true) }, [])

  useEffect(() => {
    if (!isClient) return
    const linkedMode = readEnumParam(searchParams, "extra_mode", ["grid", "table"], "table")
    setDefaultViewMode(linkedMode)
    setDeepLinkReady(true)
  }, [isClient])

  useEffect(() => {
    if (!isClient) return
    try {
      const token = localStorage.getItem("jwtToken")
      if (!token) { setError('No authentication token found'); return }
      const cafeId = cafeIdFromToken(token)
      if (!cafeId) throw new Error('Invalid token structure')
      setVendorId(cafeId)
    } catch (error) {
      setError('Invalid authentication token')
    }
  }, [isClient])

  useEffect(() => {
    if (!vendorId || !isClient) return
    if (cachedCategories && cachedCategories.length > 0) {
      setCategories(cachedCategories)
      return
    }
    fetchCategories()
  }, [vendorId, isClient, cachedCategories])

  useEffect(() => {
    if (!isClient || !deepLinkReady) return
    const desiredMode = isMobile ? "grid" : defaultViewMode
    const next = updateSearchParams(searchParams, { extra_mode: desiredMode })
    const currentQuery = searchParams.toString()
    const nextQuery = next.toString()
    if (currentQuery === nextQuery) return
    router.replace(nextQuery ? `${pathname}?${nextQuery}` : pathname, { scroll: false })
  }, [isClient, deepLinkReady, isMobile, defaultViewMode, pathname, router, searchParams])

  const totalItems = categories.reduce((sum, cat) => sum + cat.items.length, 0)
  const allItems = categories.flatMap(cat => cat.items)
  const lowCount = allItems.filter(item => stockState(item) === "low").length
  const outCount = allItems.filter(item => stockState(item) === "out").length
  const search = catalogSearch.trim().toLowerCase()
  const matchesSearch = (item: ExtraServiceMenu) => `${item.name} ${item.description || ""}`.toLowerCase().includes(search)
  const visibleCategories = categories.map(category => ({
    ...category,
    items: category.name.toLowerCase().includes(search) ? category.items : category.items.filter(matchesSearch),
    hidden: category.name.toLowerCase().includes(search) ? category.hidden : category.hidden.filter(matchesSearch),
  })).filter(category => !search || category.items.length > 0 || category.hidden.length > 0 || category.name.toLowerCase().includes(search))
  const primaryButtonClass =
    buttonVariants()
  const secondaryButtonClass =
    buttonVariants({ variant: "outline" })

  /* ---------------------------------------------------------------
     SSR GUARD
  --------------------------------------------------------------- */
  if (!isClient) {
    return (
      <HashLoader label="Loading Food & Extras…" />
    )
  }

  const ready = Boolean(vendorId) && !loading && !error

  /* ---------------------------------------------------------------
     RENDER
  --------------------------------------------------------------- */
  return (
    <>
      {feedback}
      <PageHeader
        title="Food & Extras"
        description="Menu, prices and stock for the snacks and drinks you sell at the desk."
        actions={
          <Button type="button" className="ui-action-primary h-9 gap-1.5 px-4" onClick={() => setShowCategoryDlg(true)} disabled={loading || !vendorId}>
            <FolderPlus className="h-4 w-4" />New category
          </Button>
        }
        toolbar={
          <>
            <SearchField className="w-full sm:w-[320px]" value={catalogSearch} onChange={setCatalogSearch}
              label="Search service catalog" placeholder="Search items or categories" />
            {ready && categories.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 sm:ml-auto" aria-label="Catalog summary">
                <StatChip icon={Package} value={totalItems} label={totalItems === 1 ? "item" : "items"} />
                <StatChip icon={Layers} value={categories.length} label={categories.length === 1 ? "category" : "categories"} />
                <StatChip value={lowCount} label="low stock" tone={lowCount > 0 ? "warning" : "neutral"} />
                <StatChip value={outCount} label="out of stock" tone={outCount > 0 ? "danger" : "neutral"} />
              </div>
            )}
          </>
        }
      />
      <SmartInsights page="manage-extraservice" className="mb-3" />

      <div className="feature-page-content feature-page-content-scroll">
        <div className="dashboard-module dashboard-typography flex w-full flex-col gap-3 pb-2">
          {error && (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-3">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-300" />
              <p className="min-w-0 flex-1 text-sm text-red-200">{error}</p>
              <button
                className={cn(secondaryButtonClass, "h-8")}
                onClick={() => { setError(null); if (vendorId) fetchCategories(true) }}
                disabled={!vendorId}
              >
                Try again
              </button>
            </div>
          )}

          {!vendorId && !error && (
            <SectionSkeleton variant="cards" rows={4} label="Loading your cafe" />
          )}

          {vendorId && (
            loading ? (
              <SectionSkeleton variant="cards" rows={4} label="Loading menu" />
            ) : !Array.isArray(categories) || categories.length === 0 ? (
              !error && (
                <section className="gaming-panel rounded-xl border border-dashed border-border">
                  <EmptyState icon={UtensilsCrossed} title="No menu yet"
                    text="Create a category such as Snacks or Drinks, then add the items you sell with their price and opening stock."
                    action={<Button type="button" className="ui-action-primary h-9 gap-1.5 px-4" onClick={() => setShowCategoryDlg(true)}><FolderPlus className="h-4 w-4" />Create first category</Button>} />
                </section>
              )
            ) : (
              <>
                {visibleCategories.length === 0 && (
                  <section className="gaming-panel rounded-xl border border-border" role="status">
                    <EmptyState icon={UtensilsCrossed} title="No matching items" text={`Nothing in the menu matches “${catalogSearch.trim()}”.`}
                      action={<Button type="button" variant="secondary" className="h-8" onClick={() => setCatalogSearch("")}>Clear search</Button>} />
                  </section>
                )}
                {visibleCategories.map((cat, i) => {
                  if (!cat?.id) return null
                  const mode = getViewMode(cat.id)
                  const resolvedMode: 'grid' | 'table' = isMobile ? 'grid' : mode
                  const isDeletingCat = deletingCategoryId === cat.id
                  const CatIcon = getCategoryIcon(cat.name)
                  const catLow = cat.items.filter(item => stockState(item) === "low").length
                  const catOut = cat.items.filter(item => stockState(item) === "out").length

                  return (
                    <motion.section
                      key={cat.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.03 * i, duration: 0.2 }}
                      className="gaming-panel overflow-hidden rounded-xl border border-border"
                      aria-label={cat.name}
                    >
                      <header className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-border bg-muted/50 text-muted-foreground">
                          <CatIcon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="t-section-title truncate text-foreground">{cat.name}</h2>
                            <span className="dash-chip bg-muted text-foreground">{cat.items.length}</span>
                            {catOut > 0 && <Pill tone="danger" dot>{catOut} out</Pill>}
                            {catLow > 0 && <Pill tone="warning" dot>{catLow} low</Pill>}
                          </div>
                          {cat.description && <p className="mt-0.5 truncate text-xs text-muted-foreground">{cat.description}</p>}
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <Button type="button" variant="secondary" className="h-8 gap-1.5 px-3" onClick={() => openMenuDialogForCategory(cat.id)} title={`Add item in ${cat.name}`}>
                            <Plus className="h-4 w-4" />Add item
                          </Button>
                          {!isMobile && (
                            <Segmented size="sm" iconOnly label={`${cat.name} view`} value={mode} onChange={next => setViewMode(cat.id, next)}
                              options={[{ value: "table", label: "Table view", icon: List }, { value: "grid", label: "Grid view", icon: LayoutGrid }]} />
                          )}
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <GhostIconButton label={`${cat.name} actions`} disabled={isDeletingCat}>
                                {isDeletingCat ? <Loader2 className="animate-spin" /> : <MoreHorizontal />}
                              </GhostIconButton>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-48">
                              <DropdownMenuItem onSelect={() => openMenuDialogForCategory(cat.id)}>
                                <Plus className="h-4 w-4" />Add item
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem className="text-red-400 focus:bg-red-500/10 focus:text-red-300" onSelect={() => deleteCategory(cat.id)}>
                                <Trash2 className="h-4 w-4" />Delete category
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </header>

                      {cat.items.length === 0 ? (
                        <EmptyState icon={UtensilsCrossed} title="No items in this category" text="Add the first item with its price and opening stock."
                          action={<Button type="button" variant="secondary" className="h-8 gap-1.5" onClick={() => openMenuDialogForCategory(cat.id)}><Plus className="h-4 w-4" />Add item</Button>} />
                      ) : resolvedMode === 'grid' ? (
                        <div className="grid auto-rows-fr grid-cols-1 gap-3 p-4 min-[420px]:grid-cols-2 md:grid-cols-[repeat(auto-fill,minmax(210px,1fr))]">
                          {cat.items.map(item => {
                            if (!item?.id) return null
                            const isDeleting = deletingItemId === item.id
                            return (
                              <article key={item.id} className={cn("flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-muted/20 transition-colors hover:border-white/10", !item.is_active && "opacity-70")}>
                                <div className="relative aspect-[4/3] w-full bg-muted/40">
                                  <ItemImage src={item.image} name={item.name} sizes="(max-width: 640px) 50vw, 240px" />
                                  <GhostIconButton label={`Edit ${item.name}`}
                                    onClick={() => openEditMenuDialog(cat.id, item)}
                                    className="absolute right-11 top-2 h-7 w-7 bg-black/50 text-white/80 backdrop-blur hover:bg-black/70 hover:text-white">
                                    <Pencil />
                                  </GhostIconButton>
                                  <GhostIconButton danger label={`Delete ${item.name}`} disabled={isDeleting}
                                    onClick={() => deleteMenuItem(cat.id, item.id)}
                                    className="absolute right-2 top-2 h-7 w-7 bg-black/50 text-white/80 backdrop-blur hover:bg-red-500/80 hover:text-white">
                                    {isDeleting ? <Loader2 className="animate-spin" /> : <Trash2 />}
                                  </GhostIconButton>
                                </div>
                                <div className="flex flex-1 flex-col gap-1 p-3">
                                  <div className="flex items-start justify-between gap-2">
                                    <p className="min-w-0 truncate text-sm font-medium text-foreground">{item.name}</p>
                                    <StatusToggle item={item} busy={togglingItemId === item.id} onToggle={() => toggleMenuItemStatus(cat.id, item)} />
                                  </div>
                                  <p className="line-clamp-2 min-h-[32px] text-xs text-muted-foreground">{item.description || "No description"}</p>
                                  <div className="mt-auto flex items-center justify-between gap-2 pt-2">
                                    <span className="text-sm font-semibold tabular-nums text-foreground">{formatInr(item.price)}</span>
                                    <StockControl item={item} onAdjust={() => openInventoryDialog(cat.id, item)} />
                                  </div>
                                </div>
                              </article>
                            )
                          })}
                          <button
                            type="button"
                            onClick={() => openMenuDialogForCategory(cat.id)}
                            className="flex min-h-[200px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border text-sm text-muted-foreground transition-colors hover:bg-muted/30 hover:text-foreground"
                          >
                            <Plus className="h-5 w-5" />
                            <span className="text-sm">Add item</span>
                          </button>
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full min-w-[720px] border-collapse text-left">
                            <thead>
                              <tr className="border-b border-border">
                                <th className="px-4 py-2.5 text-xs font-medium text-muted-foreground">Item</th>
                                <th className="w-[110px] px-4 py-2.5 text-right text-xs font-medium text-muted-foreground">Price</th>
                                <th className="w-[200px] px-4 py-2.5 text-xs font-medium text-muted-foreground">Inventory</th>
                                <th className="w-[120px] px-4 py-2.5 text-xs font-medium text-muted-foreground">Status</th>
                                <th className="w-[96px] px-4 py-2.5"><span className="sr-only">Actions</span></th>
                              </tr>
                            </thead>
                            <tbody>
                              {cat.items.map(item => {
                                if (!item?.id) return null
                                const isDeleting = deletingItemId === item.id
                                return (
                                  <tr key={item.id} className="border-b border-border transition-colors last:border-0 hover:bg-muted/30">
                                    <td className="px-4 py-2.5">
                                      <div className="flex min-w-0 items-center gap-3">
                                        <div className={cn("relative h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-border bg-muted/40", !item.is_active && "opacity-60")}>
                                          <ItemImage src={item.image} name={item.name} sizes="44px" small />
                                        </div>
                                        <div className="min-w-0">
                                          <p className={cn("truncate text-sm font-medium", item.is_active ? "text-foreground" : "text-muted-foreground")}>{item.name}</p>
                                          <p className="line-clamp-1 max-w-[480px] text-xs text-muted-foreground">{item.description || "No description"}</p>
                                        </div>
                                      </div>
                                    </td>
                                    <td className="px-4 py-2.5 text-right text-sm font-semibold tabular-nums text-foreground">{formatInr(item.price)}</td>
                                    <td className="px-4 py-2.5"><StockControl item={item} onAdjust={() => openInventoryDialog(cat.id, item)} /></td>
                                    <td className="px-4 py-2.5"><StatusToggle item={item} busy={togglingItemId === item.id} onToggle={() => toggleMenuItemStatus(cat.id, item)} /></td>
                                    <td className="whitespace-nowrap px-4 py-2.5 text-right">
                                      <GhostIconButton label={`Edit ${item.name}`} onClick={() => openEditMenuDialog(cat.id, item)}>
                                        <Pencil />
                                      </GhostIconButton>
                                      <GhostIconButton danger label={`Delete ${item.name}`} disabled={isDeleting} onClick={() => deleteMenuItem(cat.id, item.id)}>
                                        {isDeleting ? <Loader2 className="animate-spin" /> : <Trash2 />}
                                      </GhostIconButton>
                                    </td>
                                  </tr>
                                )
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {cat.hidden.length > 0 && (
                        <details key={search ? "search" : "all"} open={Boolean(search)} className="border-t border-border">
                          <summary className="cursor-pointer px-4 py-3 text-xs font-medium text-muted-foreground hover:text-foreground">
                            Hidden items ({cat.hidden.length}) · switched off or deleted, not on sale
                          </summary>
                          <ul className="px-4 pb-3">
                            {cat.hidden.map(item => (
                              <li key={item.id} className="flex items-center gap-3 py-2">
                                <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-border bg-muted/40 opacity-60">
                                  <ItemImage src={item.image} name={item.name} sizes="36px" small />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-sm font-medium text-muted-foreground">{item.name}</p>
                                  <p className="text-xs text-muted-foreground">
                                    {formatInr(item.price)}{item.stock_quantity != null && ` · ${item.stock_quantity} ${item.stock_unit || "units"}`}
                                  </p>
                                </div>
                                <Button type="button" variant="secondary" className="h-8 shrink-0 gap-1.5 px-3" disabled={togglingItemId === item.id}
                                  aria-label={`Put ${item.name} back on the menu`} onClick={() => toggleMenuItemStatus(cat.id, item)}>
                                  {togglingItemId === item.id && <Loader2 className="h-4 w-4 animate-spin" />}Put back
                                </Button>
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </motion.section>
                  )
                })}
              </>
            )
          )}
        </div>
      </div>

      {/* ✅ Category Dialog */}
      <Dialog open={showCategoryDlg} onOpenChange={setShowCategoryDlg}>
        <DialogContent className="ui-dialog-surface w-[95vw] rounded-lg shadow-xl sm:max-w-[425px]">
          {actionError && <p role="alert" className="text-sm text-red-300">{actionError}</p>}
          <DialogHeader>
            <DialogTitle className="ui-dialog-title flex items-center gap-2 font-semibold">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-muted/60">
                <FolderPlus className="h-4 w-4 text-muted-foreground" />
              </span>
              New category
            </DialogTitle>
            <DialogDescription className="ui-dialog-subtle text-sm">
              Enter a name and description for your new category.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Name *</label>
              <Input
                value={categoryForm.name}
                onChange={e => setCategoryForm({ ...categoryForm, name: e.target.value })}
                placeholder="e.g. Food, Drinks, Snacks"
                maxLength={50}
                disabled={categoryLoading}
                aria-invalid={Boolean(categoryErrors.name) || undefined}
                className="ui-input-surface focus-visible:ring-primary/60"
              />
              <FieldError message={categoryErrors.name} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Description</label>
              <Input
                value={categoryForm.description}
                onChange={e => setCategoryForm({ ...categoryForm, description: e.target.value })}
                placeholder="Optional description"
                maxLength={200}
                disabled={categoryLoading}
                className="ui-input-surface focus-visible:ring-primary/60"
              />
              <FieldError message={categoryErrors.description} />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <button onClick={() => setShowCategoryDlg(false)} disabled={categoryLoading} className={`${secondaryButtonClass} flex-1`}>
              Cancel
            </button>
            <button
              onClick={createCategory}
              disabled={categoryLoading || categoryInvalid}
              className={`${primaryButtonClass} flex-1`}
            >
              {categoryLoading ? <><Loader2 className="icon-md animate-spin" /> Creating…</> : 'Create category'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ✅ Menu Item Dialog */}
      <Dialog open={showMenuDlg} onOpenChange={open => { setShowMenuDlg(open); if (!open) { setEditingItem(null); setRemoveImage(false) } }}>
        <DialogContent className="ui-dialog-surface w-[95vw] rounded-lg shadow-xl sm:max-w-[500px]">
          {actionError && <p role="alert" className="text-sm text-red-300">{actionError}</p>}
          <DialogHeader>
            <DialogTitle className="ui-dialog-title flex items-center gap-2 font-semibold">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-muted/60">
                {editingItem ? <Pencil className="h-4 w-4 text-muted-foreground" /> : <UtensilsCrossed className="h-4 w-4 text-muted-foreground" />}
              </span>
              {editingItem ? "Edit menu item" : "New menu item"}
            </DialogTitle>
            <DialogDescription className="ui-dialog-subtle text-sm">
              {editingItem ? "Change the name, price, description, stock settings or image." : "Add a new item to your category."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2 max-h-[60vh] overflow-y-auto pr-1">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Name *</label>
              <Input
                value={menuForm.name}
                onChange={e => setMenuForm({ ...menuForm, name: e.target.value })}
                placeholder="e.g. Burger, Coffee"
                maxLength={80}
                disabled={menuLoading}
                aria-invalid={Boolean(menuErrors.name) || undefined}
                className="ui-input-surface focus-visible:ring-primary/60"
              />
              <FieldError message={menuErrors.name} />
              {vendorId && !menuErrors.name && (
                <MenuPhotoPicker
                  vendorId={vendorId}
                  name={menuForm.name}
                  selected={menuForm.photo ?? null}
                  onSelect={handlePhotoSelect}
                  disabled={menuLoading}
                />
              )}
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Description</label>
              <Textarea
                value={menuForm.description}
                onChange={e => setMenuForm({ ...menuForm, description: e.target.value })}
                placeholder="Optional description"
                disabled={menuLoading}
                rows={3}
                maxLength={500}
                className="ui-input-surface resize-none focus-visible:ring-primary/60"
              />
              <FieldError message={menuErrors.description} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Price (₹) *</label>
              <div className="relative">
                <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 icon-md text-muted-foreground" />
                <Input
                  type="number"
                  value={menuForm.price}
                  onChange={e => setMenuForm({ ...menuForm, price: e.target.value })}
                  placeholder="0"
                  min="0"
                  max="100000"
                  step="0.01"
                  disabled={menuLoading}
                  aria-invalid={Boolean(menuErrors.price) || undefined}
                  className="ui-input-surface pl-9 focus-visible:ring-primary/60"
                />
              </div>
              <FieldError message={menuErrors.price} />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">{editingItem ? "Stock on hand" : "Opening Stock"}</label>
                <Input
                  type="number"
                  value={menuForm.stock_quantity}
                  onChange={e => setMenuForm({ ...menuForm, stock_quantity: e.target.value })}
                  placeholder="0"
                  min="0"
                  step="1"
                  disabled={menuLoading}
                  aria-invalid={Boolean(menuErrors.stock_quantity) || undefined}
                  className="ui-input-surface focus-visible:ring-primary/60"
                />
                <FieldError message={menuErrors.stock_quantity} />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Unit</label>
                <Input
                  value={menuForm.stock_unit}
                  onChange={e => setMenuForm({ ...menuForm, stock_unit: e.target.value })}
                  placeholder="units"
                  maxLength={32}
                  disabled={menuLoading}
                  className="ui-input-surface focus-visible:ring-primary/60"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Low Stock Alert</label>
                <Input
                  type="number"
                  value={menuForm.low_stock_threshold}
                  onChange={e => setMenuForm({ ...menuForm, low_stock_threshold: e.target.value })}
                  placeholder="0"
                  min="0"
                  step="1"
                  disabled={menuLoading}
                  aria-invalid={Boolean(menuErrors.low_stock_threshold) || undefined}
                  className="ui-input-surface focus-visible:ring-primary/60"
                />
                <FieldError message={menuErrors.low_stock_threshold} />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">{editingItem?.image ? "Replace image (optional)" : "Image (optional)"}</label>
              {editingItem?.image && !menuForm.imageFile && !menuForm.photo && (
                <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/30 p-2">
                  <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-md bg-muted/40">
                    {removeImage
                      ? <div className="grid h-full w-full place-items-center text-muted-foreground"><ImageOff className="h-4 w-4" /></div>
                      : <Image src={editingItem.image} alt={editingItem.name} fill sizes="48px" className="object-cover" />}
                  </div>
                  <p className="min-w-0 flex-1 text-xs text-muted-foreground">
                    {removeImage ? "The image will be removed when you save." : "Current image"}
                  </p>
                  <Button type="button" variant="ghost" className="h-8 px-2 text-xs" disabled={menuLoading} onClick={() => setRemoveImage(v => !v)}>
                    {removeImage ? "Keep image" : "Remove image"}
                  </Button>
                </div>
              )}
              {menuForm.photo && (
                <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/30 p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={menuForm.photo.thumb_url} alt="" referrerPolicy="no-referrer" className="h-12 w-12 shrink-0 rounded-md bg-white object-contain" />
                  <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">Selected: {menuForm.photo.title}</p>
                  <Button type="button" variant="ghost" className="h-8 px-2 text-xs" disabled={menuLoading} onClick={() => handlePhotoSelect(null)}>
                    Clear
                  </Button>
                </div>
              )}
              <Input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                onChange={handleImageSelect}
                disabled={menuLoading}
                className="ui-input-surface file:border-0 file:bg-transparent file:font-medium text-foreground file:text-primary"
              />
              {menuForm.imageFile && (
                <p className="body-text-muted text-xs mt-1">
                  {menuForm.imageFile.name} ({(menuForm.imageFile.size / 1024).toFixed(1)} KB)
                </p>
              )}
            </div>
          </div>
          <DialogFooter className="gap-2">
            <button onClick={() => setShowMenuDlg(false)} disabled={menuLoading} className={`${secondaryButtonClass} flex-1`}>
              Cancel
            </button>
            <button
              onClick={editingItem ? updateMenuItem : createMenuItem}
              disabled={menuLoading || menuInvalid}
              className={`${primaryButtonClass} flex-1`}
            >
              {menuLoading
                ? <><Loader2 className="icon-md animate-spin" /> {editingItem ? "Saving…" : "Creating…"}</>
                : (editingItem ? "Save changes" : "Create item")}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showInventoryDlg} onOpenChange={setShowInventoryDlg}>
        <DialogContent className="ui-dialog-surface w-[95vw] rounded-lg shadow-xl sm:max-w-[430px]">
          {actionError && <p role="alert" className="text-sm text-red-300">{actionError}</p>}
          <DialogHeader>
            <DialogTitle className="ui-dialog-title font-semibold">Update inventory</DialogTitle>
            <DialogDescription className="ui-dialog-subtle text-sm">
              {inventoryItemName || "Menu item"}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Mode</label>
              <Select value={inventoryMode} onValueChange={(value: "set" | "increment" | "decrement") => setInventoryMode(value)}>
                <SelectTrigger className="ui-input-surface focus-visible:ring-primary/60">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="set">Set exact stock</SelectItem>
                  <SelectItem value="increment">Add stock</SelectItem>
                  <SelectItem value="decrement">Reduce stock</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Quantity</label>
                <Input
                  type="number"
                  min="0"
                  step="1"
                  aria-label="Stock quantity"
                  value={inventoryQuantity}
                  onChange={(e) => setInventoryQuantity(e.target.value)}
                  className="ui-input-surface focus-visible:ring-primary/60"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-foreground">Unit</label>
                <Input
                  value={inventoryUnit}
                  maxLength={32}
                  onChange={(e) => setInventoryUnit(e.target.value)}
                  className="ui-input-surface focus-visible:ring-primary/60"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">Low Stock Alert</label>
              <Input
                type="number"
                min="0"
                step="1"
                aria-label="Low stock threshold"
                value={inventoryThreshold}
                onChange={(e) => setInventoryThreshold(e.target.value)}
                className="ui-input-surface focus-visible:ring-primary/60"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <button className={`${secondaryButtonClass} flex-1`} onClick={() => setShowInventoryDlg(false)} disabled={inventoryLoading}>
              Cancel
            </button>
            <button className={`${primaryButtonClass} flex-1`} onClick={updateInventory} disabled={inventoryLoading}>
              {inventoryLoading ? <><Loader2 className="icon-md animate-spin" /> Saving…</> : "Save"}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
