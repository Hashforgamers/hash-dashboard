import { buttonVariants } from "@/components/ui/button";
import React, { useState, useEffect } from "react";
import { motion } from "framer-motion";
import {
  X,
  Plus,
  Minus,
  ShoppingCart,
  Package,
  IndianRupee,
  ChefHat,
  Loader2
} from "lucide-react";
import { DASHBOARD_URL } from "../../src/config/env";
import { wholeRupees } from "@/lib/money";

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

interface MealSelectorProps {
  vendorId: number;
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (meals: SelectedMeal[]) => void;
  initialSelectedMeals?: SelectedMeal[];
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

// ✅ Optimized Image component with caching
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
      <div className={`slot-booking-modal-soft flex items-center justify-center ${className}`}>
        <ChefHat className="text-emerald-500" size={32} />
      </div>
    );
  }

  return (
    <div className={`relative ${className}`}>
      {!loaded && (
        <div className="slot-booking-modal-soft absolute inset-0 flex items-center justify-center">
          <Loader2 className="animate-spin text-emerald-500" size={24} />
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

const MealSelector: React.FC<MealSelectorProps> = ({
  vendorId,
  isOpen,
  onClose,
  onConfirm,
  initialSelectedMeals = [],
}) => {
  const [categories, setCategories] = useState<MealCategory[]>([]);
  const [selectedMeals, setSelectedMeals] = useState<SelectedMeal[]>(
    initialSelectedMeals
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>("");
  const [selectedCategory, setSelectedCategory] = useState<number | null>(null);

  useEffect(() => {
    if (isOpen && vendorId) {
      fetchMeals();
    }
  }, [isOpen, vendorId]);

  useEffect(() => {
    setSelectedMeals(initialSelectedMeals);
  }, [initialSelectedMeals]);

  async function fetchMeals() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(
        `${DASHBOARD_URL}/api/vendor/${vendorId}/extra-services`
      );
      const data = await response.json();
      console.log(data);
      if (data.success) {
        setCategories(data.categories || []);
        if (data.categories && data.categories.length > 0) {
          setSelectedCategory(data.categories[0].id);
        }
      } else {
        setError("failed to load meals");
        console.log(error);
      }
    } catch (err) {
      console.error(err);
      setError("Error loading meals");
    }
    setLoading(false);
  }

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

  const clearSelection = () => setSelectedMeals([]);

  const handleConfirm = () => {
    onConfirm(selectedMeals);
    onClose();
  };

  const getTotalCost = () => selectedMeals.reduce((sum, meal) => sum + meal.total, 0);
  const getTotalItems = () => selectedMeals.reduce((sum, meal) => sum + meal.quantity, 0);

  if (!isOpen) return null;

  return (
    <motion.div
      key="overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-60 backdrop-blur-sm p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <motion.div
        key="modal"
          data-compact-dialog="meals"
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        className="meal-selector-modal relative w-full max-w-3xl overflow-hidden rounded-xl border shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ✅ Compact Header */}
        <div className="compact-dialog-header meal-selector-header flex items-center justify-between p-4">
          <div className="flex items-center gap-3"> {/* ✅ gap-3 instead of gap-4 */}
            <div className="slot-booking-modal-accent rounded-lg p-2">
              <ChefHat size={20} /> {/* ✅ size 20 instead of 28 */}
            </div>
            <div>
              <h2 className="text-sm font-semibold text-zinc-800 dark:text-white">
                Add Meals & Extras
              </h2>

            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="slot-booking-modal-close rounded-lg p-2"
              onClick={onClose}
              aria-label="Close"
            >
              <X size={20} /> {/* ✅ size 20 instead of 24 */}
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="compact-dialog-body"> {/* ✅ Adjusted height calculation */}
          {/* ✅ Compact Sidebar */}
          <aside className="compact-meal-sidebar meal-selector-sidebar w-56 overflow-auto p-3">
            <h3 className="mb-3 text-xs font-semibold uppercase text-zinc-700 dark:text-zinc-300">
              Categories
            </h3>
            {categories.length === 0 && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">No categories</p>
            )}
            <ul>
              {categories.map((category) => (
                <li key={category.id} className="mb-1.5"> {/* ✅ mb-1.5 instead of mb-2 */}
                  <button
                    type="button"
                    className={`block w-full rounded-lg p-2 text-left transition-colors duration-200 ${
                      selectedCategory === category.id
                        ? "meal-selector-category-active"
                        : "meal-selector-category"
                    }`}
                    onClick={() => setSelectedCategory(category.id)}
                  >
                    <div className="flex justify-between">
                      <span className="text-sm font-medium">{category.name}</span> {/* ✅ text-sm */}
                      <span className="meal-selector-badge rounded-full px-1.5 py-0.5 text-xs font-semibold">
                        {category.menu_count}
                      </span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          </aside>

          {/* ✅ Compact Main content */}
          <section className="meal-selector-content min-w-0 flex-1 overflow-auto p-3">
            {loading && (
              <div className="flex flex-col items-center justify-center space-y-3 h-32"> {/* ✅ h-32 for fixed height */}
                <Loader2 size={36} className="animate-spin text-emerald-600" /> {/* ✅ size 36 instead of 48 */}
                <p className="text-emerald-800 dark:text-emerald-400 text-sm">Loading meals…</p> {/* ✅ text-sm */}
              </div>
            )}
            {error && !loading && (
              <div className="flex flex-col items-center justify-center gap-4 text-red-600 h-32">
                <Package size={48} /> {/* ✅ size 48 instead of 64 */}
                <p className="text-sm">{error}</p> {/* ✅ text-sm */}
                <button
                  type="button"
                  onClick={fetchMeals}
                  className={buttonVariants({ variant: "success" })}
                >
                  Retry
                </button>
              </div>
            )}
            {!loading && !error && categories.length === 0 && (
              <div className="flex flex-col items-center justify-center gap-4 text-zinc-400 h-32">
                <ChefHat size={48} /> {/* ✅ size 48 instead of 64 */}
                <p className="text-sm">No meals available</p> {/* ✅ text-sm */}
              </div>
            )}

            {/* ✅ Compact Grid Layout */}
            {!loading &&
              !error &&
              categories.length > 0 &&
              selectedCategory && (
                <div className="compact-meal-grid"> {/* ✅ Grid layout with gap-4 */}
                  {categories
                    .find((c) => c.id === selectedCategory)
                    ?.menus?.map((item) => {
                      const quantity = getMealQuantity(item.id);

                      return (
                        <motion.div
                          key={item.id}
                          layout
                          className={`meal-selector-item flex items-center gap-2.5 rounded-lg border p-2.5 ${
                            quantity > 0
                              ? "meal-selector-item-active"
                              : ""
                          }`} /* ✅ Removed max-w-md, removed mb-6 */
                        >
                          {/* ✅ Smaller Image Container */}
                          <div className="compact-meal-image relative shrink-0 overflow-hidden rounded-md"> {/* ✅ h-32 instead of h-48 */}
                            {item.images.length > 0 ? (
                              <CachedImage
                                src={item.images[0].image_url}
                                alt={item.name}
                                className="h-full w-full"
                              />
                            ) : (
                              <div className="slot-booking-modal-soft flex h-full w-full items-center justify-center">
                                <ChefHat className="text-emerald-500" size={32} /> {/* ✅ size 32 instead of 64 */}
                              </div>
                            )}
                          </div>

                          {/* ✅ Compact Card Content */}
                          <div className="min-w-0 flex-1">
                            <h3 className="mb-1 line-clamp-1 text-sm font-semibold text-zinc-800 dark:text-white">
                              {item.name}
                            </h3>
                            {item.description && (
                              <p className="mb-1 line-clamp-1 text-xs text-zinc-500 dark:text-zinc-400">
                                {item.description}
                              </p>
                            )}

                            {/* ✅ Compact Price and Controls */}
                            <div className="flex items-center justify-between">
                              <div className="flex items-center space-x-1 text-emerald-600 dark:text-emerald-300">
                                <IndianRupee size={16} /> {/* ✅ size 16 instead of 20 */}
                                <span className="text-sm font-semibold">{item.price}</span> {/* ✅ text-lg instead of text-xl */}
                              </div>
                              <div className="flex items-center space-x-2"> {/* ✅ space-x-2 instead of space-x-3 */}
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateMealQuantity(item, quantity - 1,
                                      categories.find(c => c.id === selectedCategory)?.name || ""
                                    )
                                  }
                                  aria-label={`Remove one ${item.name}`}
                                  disabled={quantity === 0}
                                  className="slot-booking-modal-secondary flex h-8 w-8 items-center justify-center rounded-md disabled:opacity-40 disabled:cursor-not-allowed transition-colors" /* ✅ h-7 w-7 instead of h-8 w-8 */
                                >
                                  <Minus size={12} /> {/* ✅ size 12 instead of 16 */}
                                </button>
                                <span className="min-w-[20px] text-center text-sm font-semibold text-zinc-800 dark:text-white">
                                  {quantity}
                                </span>
                                <button
                                  type="button"
                                  aria-label={`Add one ${item.name}`}
                                  onClick={() =>
                                    updateMealQuantity(item, quantity + 1,
                                      categories.find(c => c.id === selectedCategory)?.name || ""
                                    )
                                  }
                                  className="slot-booking-modal-secondary flex h-8 w-8 items-center justify-center rounded-md transition-colors" /* ✅ h-7 w-7 */
                                >
                                  <Plus size={12} /> {/* ✅ size 12 */}
                                </button>
                              </div>
                            </div>

                          </div>
                        </motion.div>
                      );
                    })}
                </div>
              )}
          </section>
        </div>

        {/* ✅ Compact Footer */}
        <div className="compact-dialog-footer meal-selector-footer">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  {getTotalItems()} item{getTotalItems() !== 1 ? 's' : ''} selected
                </p>
                <div className="flex items-center gap-1">
                  <IndianRupee className="h-4 w-4 text-emerald-600 dark:text-emerald-300" />
                  <span className="text-sm font-semibold text-emerald-600 dark:text-emerald-300">
                    {wholeRupees(getTotalCost()).toLocaleString("en-IN")}
                  </span>
                </div>
              </div>

              {selectedMeals.length > 0 && (
                <button
                  type="button"
                  onClick={clearSelection}
                  className="text-xs text-red-300 hover:text-red-200 underline"
                >
                  Clear All
                </button>
              )}
            </div>

            <div className="flex gap-2"> {/* ✅ gap-2 instead of gap-3 */}
              <button
                type="button"
                onClick={onClose}
                className="slot-booking-modal-secondary rounded-lg px-4 py-2 text-sm font-medium"
              >
                Cancel
              </button>

              <button

                type="button"
                onClick={handleConfirm}
                className="ui-action-primary flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors" /* ✅ text-sm */
              >
                <ShoppingCart className="w-4 h-4" /> {/* ✅ w-4 h-4 */}
                Apply
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};

export default MealSelector;
