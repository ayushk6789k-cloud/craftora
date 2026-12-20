import { supabase } from '../lib/supabase';
import {
  fallbackProducts,
  fallbackCategories,
  fallbackStores,
  fallbackReviews,
} from '../data/fallbackCatalog';
import { CartItem, Product, Category, SellerStore } from '../types';
import { DEFAULT_IMAGES } from '../utils/images';

// Same-origin '/api' works on both AI Studio preview and Vercel deployments.
// Can be overridden via VITE_API_BASE_URL for external API hosting.
const RAW_BASE = import.meta.env.VITE_API_BASE_URL;
const API_BASE = (RAW_BASE !== undefined && RAW_BASE.trim() !== '' ? RAW_BASE.trim() : '/api').replace(/\/$/, '');

const REQUEST_TIMEOUT_MS = 6000;
const LOCAL_CART_KEY = 'craftora_local_cart';
const LOCAL_WISHLIST_KEY = 'craftora_local_wishlist';

export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

function normalizeProduct(p: any): Product {
  const selling = Number(p.selling_price ?? p.price ?? 64900);
  const base = Number(p.base_price ?? selling);
  const cost = Number(p.cost_price ?? Math.round(selling * 0.4));
  const stock = Number(p.stock_quantity ?? 10);
  const threshold = Number(p.low_stock_threshold ?? 3);
  const avgRating = Number(p.average_rating ?? 4.8);
  const reviewCount = Number(p.review_count ?? 0);

  const images =
    Array.isArray(p.images) && p.images.length > 0
      ? p.images
      : [
          {
            id: `img-${p.id}`,
            product_id: p.id,
            image_url: DEFAULT_IMAGES.product,
            alt_text: p.name || 'Craftora Handcrafted Item',
            is_primary: true,
            display_order: 1,
          },
        ];

  return {
    ...p,
    selling_price: Number.isFinite(selling) ? selling : 64900,
    base_price: Number.isFinite(base) ? base : selling,
    cost_price: Number.isFinite(cost) ? cost : 25000,
    stock_quantity: Number.isFinite(stock) ? stock : 0,
    low_stock_threshold: Number.isFinite(threshold) ? threshold : 3,
    average_rating: Number.isFinite(avgRating) ? avgRating : 0,
    review_count: Number.isFinite(reviewCount) ? reviewCount : 0,
    short_description: p.short_description || (p.description ? String(p.description).slice(0, 120) : p.name || ''),
    description: p.description || p.short_description || p.name || '',
    material: p.material || (Array.isArray(p.materials) ? p.materials[0] : 'Handcrafted Artisan Medium'),
    color: p.color || 'Natural Artisan Finish',
    images,
  } as Product;
}

function getLocalCartItems(): CartItem[] {
  try {
    const raw = localStorage.getItem(LOCAL_CART_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalCartItems(items: CartItem[]) {
  try {
    localStorage.setItem(LOCAL_CART_KEY, JSON.stringify(items));
  } catch {
    // ignore quota errors
  }
}

function buildCartResponse(items: CartItem[]) {
  const itemCount = items.reduce((sum, it) => sum + (Number(it.quantity) || 0), 0);
  const subtotal = items.reduce((sum, it) => sum + (Number(it.total_price) || 0), 0);
  return {
    items,
    item_count: itemCount,
    subtotal,
    total: subtotal,
  };
}

function getLocalWishlistIds(): string[] {
  try {
    const raw = localStorage.getItem(LOCAL_WISHLIST_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalWishlistIds(ids: string[]) {
  try {
    localStorage.setItem(LOCAL_WISHLIST_KEY, JSON.stringify(Array.from(new Set(ids))));
  } catch {
    // ignore quota errors
  }
}

function filterAndSortProducts(list: Product[], queryString: string): Product[] {
  const params = new URLSearchParams(queryString);
  const categoryId = params.get('category_id') || params.get('category') || '';
  const search = (params.get('search') || '').toLowerCase().trim();
  const material = (params.get('material') || '').toLowerCase().trim();
  const sellerId = params.get('seller_id') || '';
  const maxPriceParam = params.get('max_price');
  const minPriceParam = params.get('min_price');
  const inStock = params.get('in_stock') === 'true';
  const sort = params.get('sort') || 'newest';
  const limitParam = parseInt(params.get('limit') || '', 10);

  let items = [...list];

  if (categoryId) {
    items = items.filter(
      (p) => p.category_id === categoryId || p.category?.slug === categoryId || p.category?.id === categoryId
    );
  }
  if (sellerId) {
    items = items.filter((p) => p.seller_id === sellerId || p.seller?.id === sellerId);
  }
  if (search) {
    items = items.filter(
      (p) =>
        p.name.toLowerCase().includes(search) ||
        p.short_description.toLowerCase().includes(search) ||
        p.description.toLowerCase().includes(search) ||
        p.material.toLowerCase().includes(search) ||
        (p.handmade_technique && p.handmade_technique.toLowerCase().includes(search))
    );
  }
  if (material) {
    items = items.filter((p) => p.material.toLowerCase().includes(material));
  }
  if (minPriceParam) {
    const minVal = Number(minPriceParam);
    // Support both paise (>= 5000) and rupees
    const minPaise = minVal >= 10000 ? minVal : minVal * 100;
    items = items.filter((p) => p.selling_price >= minPaise);
  }
  if (maxPriceParam) {
    const maxVal = Number(maxPriceParam);
    const maxPaise = maxVal >= 10000 ? maxVal : maxVal * 100;
    items = items.filter((p) => p.selling_price <= maxPaise);
  }
  if (inStock) {
    items = items.filter((p) => p.stock_quantity > 0);
  }

  switch (sort) {
    case 'price_asc':
      items.sort((a, b) => a.selling_price - b.selling_price);
      break;
    case 'price_desc':
      items.sort((a, b) => b.selling_price - a.selling_price);
      break;
    case 'rating':
      items.sort((a, b) => b.average_rating - a.average_rating);
      break;
    case 'popular':
      items.sort((a, b) => b.review_count - a.review_count);
      break;
    default:
      break;
  }

  if (Number.isFinite(limitParam) && limitParam > 0) {
    items = items.slice(0, limitParam);
  }

  return items;
}

const FALLBACK_COUPONS: Record<string, { type: 'percentage' | 'fixed_amount'; value: number; min: number; max?: number }> = {
  CRAFT10: { type: 'percentage', value: 10, min: 50000, max: 20000 },
  WELCOME10: { type: 'percentage', value: 10, min: 30000, max: 20000 },
  CAMPUS20: { type: 'percentage', value: 20, min: 80000, max: 35000 },
  STUDENT200: { type: 'fixed_amount', value: 20000, min: 99900 },
  FESTIVE15: { type: 'percentage', value: 15, min: 120000, max: 35000 },
};

export async function apiRequest<T = any>(
  endpoint: string,
  options: RequestInit = {}
): Promise<ApiResponse<T>> {
  const token = localStorage.getItem('craftora_token');
  let sessionId = localStorage.getItem('craftora_session_id');

  if (!sessionId) {
    sessionId = 'sess_' + Math.random().toString(36).substring(2, 15);
    localStorage.setItem('craftora_session_id', sessionId);
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-session-id': sessionId,
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const finalUrl =
    API_BASE === '/api' && cleanEndpoint.startsWith('/api/')
      ? cleanEndpoint
      : `${API_BASE}${cleanEndpoint}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(finalUrl, {
      ...options,
      headers,
      signal: options.signal || controller.signal,
    });
    clearTimeout(timer);

    if (res.ok) {
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        return (await res.json()) as ApiResponse<T>;
      }
      // Static hosts (e.g. GitHub Pages) return index.html (200 text/html) for /api/*
      return await handleFallbackRequest<T>(cleanEndpoint, options);
    }

    // Preserve real client auth/permission errors from an active backend
    if (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 409) {
      try {
        const errJson = await res.json();
        return {
          success: false,
          error: errJson?.error || `Request failed (${res.status})`,
        };
      } catch {
        // Fall through if non-JSON error
      }
    }

    // Serverless/network 404 or 5xx -> graceful client-side catalog fallback
    return await handleFallbackRequest<T>(cleanEndpoint, options);
  } catch {
    clearTimeout(timer);
    return await handleFallbackRequest<T>(cleanEndpoint, options);
  }
}

async function fetchAllCatalogProducts(): Promise<Product[]> {
  if (supabase) {
    try {
      const queryPromise = supabase
        .from('products')
        .select('*, images:product_images(*), category:categories(*), seller:seller_stores(*)')
        .eq('status', 'active');

      const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 3500));
      const result: any = await Promise.race([queryPromise, timeoutPromise]);

      if (result?.data && result.data.length > 0) {
        return result.data.map(normalizeProduct);
      }
    } catch {
      // Fallback to verified local catalog below
    }
  }
  return fallbackProducts.map(normalizeProduct);
}

async function fetchAllCategories(): Promise<Category[]> {
  if (supabase) {
    try {
      const queryPromise = supabase
        .from('categories')
        .select('*')
        .order('display_order', { ascending: true });
      const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 3500));
      const result: any = await Promise.race([queryPromise, timeoutPromise]);

      if (result?.data && result.data.length > 0) {
        return result.data as Category[];
      }
    } catch {
      // Fallback to verified categories
    }
  }
  return fallbackCategories;
}

async function fetchAllStores(): Promise<SellerStore[]> {
  if (supabase) {
    try {
      const queryPromise = supabase.from('seller_stores').select('*');
      const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 3500));
      const result: any = await Promise.race([queryPromise, timeoutPromise]);

      if (result?.data && result.data.length > 0) {
        return result.data as SellerStore[];
      }
    } catch {
      // Fallback to verified stores
    }
  }
  return fallbackStores;
}

async function handleFallbackRequest<T>(
  cleanEndpoint: string,
  options: RequestInit
): Promise<ApiResponse<T>> {
  try {
    const method = (options.method || 'GET').toUpperCase();
    const [rawPath, queryString = ''] = cleanEndpoint.replace(/^\/api/, '').split('?');
    const path = rawPath.replace(/\/+$/, '') || '/';

    // 1. PRODUCTS (/products and /products/:idOrSlug)
    const productDetailMatch = path.match(/^\/products\/([^/]+)$/);
    if (productDetailMatch && method === 'GET') {
      const idOrSlug = decodeURIComponent(productDetailMatch[1]);
      const all = await fetchAllCatalogProducts();
      const found = all.find((p) => p.id === idOrSlug || p.slug === idOrSlug);
      if (!found) {
        return { success: false, error: 'Product not found' };
      }
      const reviews = fallbackReviews.filter((r) => r.product_id === found.id);
      return {
        success: true,
        data: { product: found, reviews } as unknown as T,
      };
    }

    if (path === '/products' && method === 'GET') {
      const all = await fetchAllCatalogProducts();
      const filtered = filterAndSortProducts(all, queryString);
      return {
        success: true,
        data: {
          products: filtered,
          total: filtered.length,
          pagination: {
            total: filtered.length,
            page: 1,
            limit: filtered.length || 12,
            totalPages: 1,
          },
        } as unknown as T,
      };
    }

    // 2. CATEGORIES (/categories and /categories/:slug)
    const catDetailMatch = path.match(/^\/categories\/([^/]+)$/);
    if (catDetailMatch && method === 'GET') {
      const slugOrId = decodeURIComponent(catDetailMatch[1]);
      const cats = await fetchAllCategories();
      const category = cats.find((c) => c.slug === slugOrId || c.id === slugOrId);
      if (!category) return { success: false, error: 'Category not found' };
      const all = await fetchAllCatalogProducts();
      const products = all.filter((p) => p.category_id === category.id);
      return {
        success: true,
        data: { category, products } as unknown as T,
      };
    }

    if (path === '/categories' && method === 'GET') {
      const cats = await fetchAllCategories();
      return {
        success: true,
        data: { categories: cats } as unknown as T,
      };
    }

    // 3. STORES (/stores and /stores/:idOrSlug)
    const storeDetailMatch = path.match(/^\/stores\/([^/]+)$/);
    if (storeDetailMatch && method === 'GET') {
      const idOrSlug = decodeURIComponent(storeDetailMatch[1]);
      const stores = await fetchAllStores();
      const store = stores.find((s) => s.id === idOrSlug || s.slug === idOrSlug);
      if (!store) return { success: false, error: 'Artisan studio not found' };
      const all = await fetchAllCatalogProducts();
      const products = all.filter((p) => p.seller_id === store.id || p.seller?.id === store.id);
      return {
        success: true,
        data: { store, products } as unknown as T,
      };
    }

    if (path === '/stores' && method === 'GET') {
      const stores = await fetchAllStores();
      return {
        success: true,
        data: { stores } as unknown as T,
      };
    }

    // 4. CART (localStorage fallback with full add/update/remove support)
    if (path === '/cart' && method === 'GET') {
      const items = getLocalCartItems();
      return {
        success: true,
        data: buildCartResponse(items) as unknown as T,
      };
    }

    if (path === '/cart/items' && method === 'POST') {
      const body = options.body ? JSON.parse(String(options.body)) : {};
      const productId = body.product_id;
      const quantity = Math.max(1, Number(body.quantity) || 1);
      const catalog = await fetchAllCatalogProducts();
      const product = catalog.find((p) => p.id === productId);
      if (!product) {
        return { success: false, error: 'Product not found' };
      }

      const items = getLocalCartItems();
      const existing = items.find((i) => i.product_id === productId);
      if (existing) {
        const nextQty = Math.min(product.stock_quantity || 99, existing.quantity + quantity);
        existing.quantity = nextQty;
        existing.unit_price = product.selling_price;
        existing.total_price = nextQty * product.selling_price;
        existing.product = product;
      } else {
        items.push({
          id: `local_${productId}`,
          cart_id: 'local_cart',
          product_id: productId,
          quantity: Math.min(product.stock_quantity || 99, quantity),
          product,
          unit_price: product.selling_price,
          total_price: Math.min(product.stock_quantity || 99, quantity) * product.selling_price,
          is_available: product.stock_quantity > 0,
        });
      }
      saveLocalCartItems(items);
      return {
        success: true,
        message: 'Added to bag!',
        data: buildCartResponse(items) as unknown as T,
      };
    }

    const cartItemMatch = path.match(/^\/cart\/items\/([^/]+)$/);
    if (cartItemMatch) {
      const itemId = decodeURIComponent(cartItemMatch[1]);
      let items = getLocalCartItems();

      if (method === 'PATCH') {
        const body = options.body ? JSON.parse(String(options.body)) : {};
        const qty = Number(body.quantity) || 0;
        if (qty <= 0) {
          items = items.filter((i) => i.id !== itemId);
        } else {
          items = items.map((i) => {
            if (i.id !== itemId) return i;
            const capped = i.product?.stock_quantity ? Math.min(i.product.stock_quantity, qty) : qty;
            return {
              ...i,
              quantity: capped,
              total_price: capped * i.unit_price,
            };
          });
        }
        saveLocalCartItems(items);
        return { success: true, data: buildCartResponse(items) as unknown as T };
      }

      if (method === 'DELETE') {
        items = items.filter((i) => i.id !== itemId);
        saveLocalCartItems(items);
        return { success: true, data: buildCartResponse(items) as unknown as T };
      }
    }

    // 5. WISHLIST (localStorage fallback)
    if (path === '/wishlist' && method === 'GET') {
      const ids = getLocalWishlistIds();
      const catalog = await fetchAllCatalogProducts();
      const wishlist = ids
        .map((id) => {
          const prod = catalog.find((p) => p.id === id);
          return prod ? { product_id: id, product: prod } : null;
        })
        .filter(Boolean);
      return {
        success: true,
        data: { wishlist } as unknown as T,
      };
    }

    if (path === '/wishlist' && method === 'POST') {
      const body = options.body ? JSON.parse(String(options.body)) : {};
      const ids = getLocalWishlistIds();
      if (body.product_id && !ids.includes(body.product_id)) {
        ids.push(body.product_id);
        saveLocalWishlistIds(ids);
      }
      return { success: true, data: { product_id: body.product_id } as unknown as T };
    }

    const wishlistDeleteMatch = path.match(/^\/wishlist\/([^/]+)$/);
    if (wishlistDeleteMatch && method === 'DELETE') {
      const id = decodeURIComponent(wishlistDeleteMatch[1]);
      saveLocalWishlistIds(getLocalWishlistIds().filter((x) => x !== id));
      return { success: true };
    }

    // 6. ORDER CALCULATION & COUPONS (local fallback for cart/checkout summary)
    if (path === '/orders/calculate' && method === 'POST') {
      const body = options.body ? JSON.parse(String(options.body)) : {};
      const reqItems: Array<{ product_id: string; quantity: number }> = body.items || [];
      const couponCode = (body.coupon_code || '').trim().toUpperCase();
      const catalog = await fetchAllCatalogProducts();

      const subtotal = reqItems.reduce((sum, it) => {
        const prod = catalog.find((p) => p.id === it.product_id);
        return sum + (prod ? prod.selling_price * (Number(it.quantity) || 1) : 0);
      }, 0);

      let discountAmount = 0;
      let appliedCoupon: any = null;
      if (couponCode && FALLBACK_COUPONS[couponCode]) {
        const c = FALLBACK_COUPONS[couponCode];
        if (subtotal >= c.min) {
          discountAmount =
            c.type === 'percentage'
              ? Math.min(c.max || Infinity, Math.round((subtotal * c.value) / 100))
              : Math.min(subtotal, c.value);
          appliedCoupon = { code: couponCode, discount_type: c.type, discount_value: c.value };
        }
      }

      const shippingAmount = subtotal >= 99900 || subtotal === 0 ? 0 : 7900;
      const totalAmount = Math.max(0, subtotal - discountAmount + shippingAmount);

      return {
        success: true,
        data: {
          subtotal,
          discount_amount: discountAmount,
          shipping_amount: shippingAmount,
          total_amount: totalAmount,
          applied_coupon: appliedCoupon,
        } as unknown as T,
      };
    }

    return {
      success: false,
      error: 'This action requires a live backend connection.',
    };
  } catch (fallbackErr: any) {
    return {
      success: false,
      error: fallbackErr?.message || 'Client fallback error',
    };
  }
}
