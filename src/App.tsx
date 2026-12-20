import React, { useState, useEffect, useCallback } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { CartProvider } from './contexts/CartContext';
import { WishlistProvider } from './contexts/WishlistContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { CartDrawer } from './components/CartDrawer';
import { HomePage } from './pages/HomePage';
import { ShopPage } from './pages/ShopPage';
import { CategoriesPage } from './pages/CategoriesPage';
import { ArtisansPage } from './pages/ArtisansPage';
import { ArtisanStorefrontPage } from './pages/ArtisanStorefrontPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { CartPage } from './pages/CartPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { OrderSuccessPage } from './pages/OrderSuccessPage';
import { AccountPage } from './pages/AccountPage';
import { SellerDashboardPage } from './pages/SellerDashboardPage';
import { ManagementDashboardPage } from './pages/ManagementDashboardPage';
import { AdminPortalPage } from './pages/AdminPortalPage';
import { AboutPage } from './pages/AboutPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { Product } from './types';
import { apiRequest } from './services/api';
import { ShieldAlert, Store, Lock, ArrowRight } from 'lucide-react';

interface ParsedLocation {
  route: string;
  productId: string | null;
  artisanId: string | null;
  orderId: string | null;
  category: string;
  search: string;
}

const KNOWN_STATIC_ROUTES: Record<string, string> = {
  '': 'home',
  '/': 'home',
  '/home': 'home',
  '/shop': 'shop',
  '/categories': 'categories',
  '/artisans': 'artisans',
  '/cart': 'cart',
  '/checkout': 'checkout',
  '/account': 'account',
  '/seller': 'seller',
  '/management': 'management',
  '/admin': 'admin',
  '/about': 'about',
  '/login': 'login',
  '/register': 'register',
  '/forgot-password': 'forgot-password',
  '/reset-password': 'reset-password',
  '/order-success': 'order-success',
};

function getAppBasePath(): string {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
  return base === '' ? '' : base;
}

function parseCurrentLocation(): ParsedLocation {
  const base = getAppBasePath();
  let pathname = window.location.pathname || '/';
  if (base && pathname.startsWith(base)) {
    pathname = pathname.slice(base.length) || '/';
  }
  const cleanPath = pathname.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(window.location.search);
  const hash = window.location.hash || '';

  // Hash recovery links from Supabase Auth
  if (hash.includes('reset-password') || hash.includes('type=recovery')) {
    return { route: 'reset-password', productId: null, artisanId: null, orderId: null, category: '', search: '' };
  }
  if (hash === '#login') {
    return { route: 'login', productId: null, artisanId: null, orderId: null, category: '', search: '' };
  }
  if (hash === '#register') {
    return { route: 'register', productId: null, artisanId: null, orderId: null, category: '', search: '' };
  }
  if (hash === '#forgot-password') {
    return { route: 'forgot-password', productId: null, artisanId: null, orderId: null, category: '', search: '' };
  }

  const productMatch = cleanPath.match(/^\/products?\/([^/]+)$/);
  if (productMatch) {
    return {
      route: 'product-detail',
      productId: decodeURIComponent(productMatch[1]),
      artisanId: null,
      orderId: null,
      category: '',
      search: '',
    };
  }

  const artisanMatch = cleanPath.match(/^\/artisans?\/([^/]+)$/);
  if (artisanMatch) {
    return {
      route: 'artisan-detail',
      productId: null,
      artisanId: decodeURIComponent(artisanMatch[1]),
      orderId: null,
      category: '',
      search: '',
    };
  }

  const orderMatch = cleanPath.match(/^\/order-success\/([^/]+)$/);
  if (orderMatch) {
    return {
      route: 'order-success',
      productId: null,
      artisanId: null,
      orderId: decodeURIComponent(orderMatch[1]),
      category: '',
      search: '',
    };
  }

  const mapped = KNOWN_STATIC_ROUTES[cleanPath] || 'home';
  return {
    route: mapped,
    productId: null,
    artisanId: null,
    orderId: null,
    category: params.get('category') || params.get('category_id') || '',
    search: params.get('search') || '',
  };
}

function buildUrlForRoute(route: string, query?: string): string {
  const base = getAppBasePath();
  const cleanRoute = route.startsWith('/') ? route.slice(1) : route;
  const path = cleanRoute === '' || cleanRoute === 'home' ? '/' : `/${cleanRoute}`;
  const fullPath = `${base}${path}`;
  return query ? `${fullPath}?${query}` : fullPath;
}

function MainApp() {
  const { user } = useAuth();

  // Initialize state directly from URL so direct links and page refreshes work seamlessly
  const initialLoc = parseCurrentLocation();
  const [currentRoute, setCurrentRoute] = useState<string>(initialLoc.route);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(initialLoc.productId);
  const [loadingRouteProduct, setLoadingRouteProduct] = useState<boolean>(
    Boolean(initialLoc.route === 'product-detail' && initialLoc.productId)
  );
  const [selectedArtisanId, setSelectedArtisanId] = useState<string | null>(initialLoc.artisanId);
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>(initialLoc.category);
  const [searchQuery, setSearchQuery] = useState<string>(initialLoc.search);
  const [isCartDrawerOpen, setIsCartDrawerOpen] = useState<boolean>(false);

  // Checkout State
  const [checkoutCoupon, setCheckoutCoupon] = useState<string | undefined>();
  const [lastCompletedOrder, setLastCompletedOrder] = useState<{ id: string; orderNumber: string } | null>(() => {
    if (initialLoc.orderId) {
      return { id: initialLoc.orderId, orderNumber: initialLoc.orderId };
    }
    try {
      const saved = sessionStorage.getItem('craftora_last_order');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const pushUrl = useCallback((routePath: string, query?: string, replace = false) => {
    const nextUrl = buildUrlForRoute(routePath, query);
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    if (nextUrl !== currentUrl) {
      if (replace) {
        window.history.replaceState({}, '', nextUrl);
      } else {
        window.history.pushState({}, '', nextUrl);
      }
    }
  }, []);

  // Hydrate product when visiting /products/:id directly or refreshing
  useEffect(() => {
    if (currentRoute !== 'product-detail' || !selectedProductId) return;
    if (selectedProduct && (selectedProduct.id === selectedProductId || selectedProduct.slug === selectedProductId)) {
      setLoadingRouteProduct(false);
      return;
    }

    let cancelled = false;
    setLoadingRouteProduct(true);
    apiRequest(`/products/${encodeURIComponent(selectedProductId)}`)
      .then((res) => {
        if (cancelled) return;
        if (res.success && res.data?.product) {
          setSelectedProduct(res.data.product);
        } else {
          setSelectedProduct(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingRouteProduct(false);
      });

    return () => {
      cancelled = true;
    };
  }, [currentRoute, selectedProductId, selectedProduct]);

  // Listen to browser Back/Forward and hash auth recovery changes
  useEffect(() => {
    const syncFromUrl = () => {
      const loc = parseCurrentLocation();
      setCurrentRoute(loc.route);
      if (loc.productId) {
        setSelectedProductId(loc.productId);
      }
      if (loc.artisanId) {
        setSelectedArtisanId(loc.artisanId);
      }
      if (loc.orderId) {
        setLastCompletedOrder((prev) => prev || { id: loc.orderId!, orderNumber: loc.orderId! });
      }
      if (loc.route === 'shop') {
        setSelectedCategoryFilter(loc.category);
        setSearchQuery(loc.search);
      }
    };

    window.addEventListener('popstate', syncFromUrl);
    window.addEventListener('hashchange', syncFromUrl);
    return () => {
      window.removeEventListener('popstate', syncFromUrl);
      window.removeEventListener('hashchange', syncFromUrl);
    };
  }, []);

  const navigateTo = useCallback(
    (rawRoute: string) => {
      // Handle routes with inline query strings like "shop?search=clay"
      const [baseRoute, queryPart] = rawRoute.split('?');
      const cleanRoute = baseRoute.replace(/^\/+/, '') || 'home';

      if (cleanRoute === 'shop') {
        const params = new URLSearchParams(queryPart || '');
        const nextCat = params.get('category') || params.get('category_id') || '';
        const nextSearch = params.get('search') || '';
        setSelectedCategoryFilter(nextCat);
        setSearchQuery(nextSearch);
        setCurrentRoute('shop');
        pushUrl('shop', queryPart || undefined);
      } else {
        setCurrentRoute(cleanRoute);
        pushUrl(cleanRoute, queryPart || undefined);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [pushUrl]
  );

  const handleSelectProduct = useCallback(
    (product: Product) => {
      setSelectedProduct(product);
      setSelectedProductId(product.id);
      setCurrentRoute('product-detail');
      pushUrl(`products/${encodeURIComponent(product.id)}`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [pushUrl]
  );

  const handleSelectArtisan = useCallback(
    (artisanId: string) => {
      setSelectedArtisanId(artisanId);
      setCurrentRoute('artisan-detail');
      pushUrl(`artisans/${encodeURIComponent(artisanId)}`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [pushUrl]
  );

  const handleSelectCategory = useCallback(
    (catId: string) => {
      setSelectedCategoryFilter(catId);
      setSearchQuery('');
      setCurrentRoute('shop');
      pushUrl('shop', `category=${encodeURIComponent(catId)}`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [pushUrl]
  );

  const handleSearchSubmit = useCallback(
    (query: string) => {
      setSearchQuery(query);
      setSelectedCategoryFilter('');
      setCurrentRoute('shop');
      pushUrl('shop', query ? `search=${encodeURIComponent(query)}` : undefined);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [pushUrl]
  );

  const handleProceedToCheckout = useCallback(
    (coupon?: string) => {
      setCheckoutCoupon(coupon);
      setIsCartDrawerOpen(false);
      navigateTo('checkout');
    },
    [navigateTo]
  );

  const handleOrderSuccess = useCallback(
    (orderId: string, orderNumber: string) => {
      const data = { id: orderId, orderNumber };
      setLastCompletedOrder(data);
      try {
        sessionStorage.setItem('craftora_last_order', JSON.stringify(data));
      } catch {
        // ignore storage errors
      }
      setCurrentRoute('order-success');
      pushUrl(`order-success/${encodeURIComponent(orderId)}`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [pushUrl]
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF7F2] text-[#29231F] selection:bg-[#7A4B35]/20 selection:text-[#7A4B35]">
      {/* Top Navigation */}
      <Navbar
        currentRoute={currentRoute}
        onNavigate={(route) => navigateTo(route)}
        onOpenCart={() => setIsCartDrawerOpen(true)}
        onSearch={handleSearchSubmit}
      />

      {/* Main Content Area */}
      <main className="flex-1">
        {currentRoute === 'home' && (
          <HomePage
            onNavigate={navigateTo}
            onSelectProduct={handleSelectProduct}
            onSelectCategory={handleSelectCategory}
            onSelectArtisan={handleSelectArtisan}
          />
        )}

        {currentRoute === 'shop' && (
          <ShopPage
            initialCategory={selectedCategoryFilter}
            initialSearch={searchQuery}
            onSelectProduct={handleSelectProduct}
          />
        )}

        {currentRoute === 'categories' && (
          <CategoriesPage onSelectCategory={handleSelectCategory} />
        )}

        {currentRoute === 'artisans' && (
          <ArtisansPage
            onSelectArtisan={handleSelectArtisan}
            onNavigate={navigateTo}
          />
        )}

        {currentRoute === 'artisan-detail' && selectedArtisanId && (
          <ArtisanStorefrontPage
            artisanId={selectedArtisanId}
            onBack={() => navigateTo('artisans')}
            onSelectProduct={handleSelectProduct}
          />
        )}

        {currentRoute === 'product-detail' && (
          loadingRouteProduct ? (
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
                <div className="lg:col-span-7 aspect-square rounded-3xl bg-neutral-200/70 animate-pulse" />
                <div className="lg:col-span-5 space-y-4">
                  <div className="h-8 bg-neutral-200/70 rounded-xl w-3/4 animate-pulse" />
                  <div className="h-12 bg-neutral-200/70 rounded-xl w-1/2 animate-pulse" />
                  <div className="h-32 bg-neutral-200/70 rounded-2xl animate-pulse" />
                </div>
              </div>
            </div>
          ) : selectedProduct ? (
            <ProductDetailPage
              product={selectedProduct}
              onBack={() => navigateTo('shop')}
              onSelectArtisan={handleSelectArtisan}
              onCheckoutDirect={() => navigateTo('checkout')}
            />
          ) : (
            <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
              <h1 className="font-display text-2xl font-bold text-[#29231F]">Product Not Found</h1>
              <p className="text-sm text-[#29231F]/70">
                This handcrafted item may have moved or sold out. Explore our active catalog below.
              </p>
              <button
                onClick={() => navigateTo('shop')}
                className="bg-[#7A4B35] hover:bg-[#B77948] text-white px-6 py-3 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                Browse All Products
              </button>
            </div>
          )
        )}

        {currentRoute === 'cart' && (
          <CartPage
            onProceedToCheckout={handleProceedToCheckout}
            onExplore={() => navigateTo('shop')}
          />
        )}

        {currentRoute === 'checkout' && (
          <CheckoutPage
            initialCoupon={checkoutCoupon}
            onBackToCart={() => navigateTo('cart')}
            onOrderSuccess={handleOrderSuccess}
          />
        )}

        {currentRoute === 'order-success' && (
          lastCompletedOrder ? (
            <OrderSuccessPage
              orderId={lastCompletedOrder.id}
              orderNumber={lastCompletedOrder.orderNumber}
              onNavigateToAccount={() => navigateTo('account')}
              onContinueShopping={() => navigateTo('shop')}
            />
          ) : (
            <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
              <h1 className="font-display text-2xl font-bold text-[#29231F]">No Recent Order Found</h1>
              <p className="text-sm text-[#29231F]/70">
                Check your account orders to view past receipts and delivery updates.
              </p>
              <button
                onClick={() => navigateTo('account')}
                className="bg-[#7A4B35] hover:bg-[#B77948] text-white px-6 py-3 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                View My Orders
              </button>
            </div>
          )
        )}

        {/* Customer Profile & Orders Portal */}
        {currentRoute === 'account' && (
          <AccountPage
            initialTab="orders"
            onExploreProducts={() => navigateTo('shop')}
            onNavigate={navigateTo}
          />
        )}

        {/* Genuine Auth Routes */}
        {currentRoute === 'login' && <LoginPage onNavigate={navigateTo} />}
        {currentRoute === 'register' && <RegisterPage onNavigate={navigateTo} />}
        {currentRoute === 'forgot-password' && <ForgotPasswordPage onNavigate={navigateTo} />}
        {currentRoute === 'reset-password' && <ResetPasswordPage onNavigate={navigateTo} />}

        {/* Protected Seller / Artisan Studio Portal */}
        {currentRoute === 'seller' && (
          <>
            {!user ? (
              <div className="max-w-md mx-auto my-16 p-8 bg-white rounded-3xl border border-[#D9B99B]/50 text-center space-y-4 shadow-sm">
                <div className="w-14 h-14 rounded-2xl bg-[#FAF7F2] border border-[#D9B99B]/40 text-[#7A4B35] flex items-center justify-center mx-auto">
                  <Store size={26} />
                </div>
                <h2 className="font-display text-2xl font-bold text-[#29231F]">Artisan Studio Access</h2>
                <p className="text-xs text-[#29231F]/70">
                  Please sign in with your verified artisan seller account to manage your craft catalog, studio orders, and fulfillment.
                </p>
                <div className="flex gap-3 pt-2">
                  <button
                    onClick={() => navigateTo('login')}
                    className="flex-1 py-2.5 bg-[#7A4B35] hover:bg-[#633B29] text-white text-xs font-semibold rounded-xl transition cursor-pointer"
                  >
                    Sign In
                  </button>
                  <button
                    onClick={() => navigateTo('register')}
                    className="flex-1 py-2.5 bg-white border border-[#D9B99B]/60 text-[#7A4B35] text-xs font-semibold rounded-xl transition cursor-pointer"
                  >
                    Register as Artisan
                  </button>
                </div>
              </div>
            ) : user.role !== 'seller' && user.role !== 'admin' ? (
              <div className="max-w-lg mx-auto my-16 p-8 bg-white rounded-3xl border border-amber-200 text-center space-y-4 shadow-sm">
                <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center mx-auto">
                  <ShieldAlert size={26} />
                </div>
                <h2 className="font-display text-2xl font-bold text-[#29231F]">Artisan Studio Application Required</h2>
                <p className="text-xs text-[#29231F]/70 leading-relaxed">
                  You are signed in as <strong>{user.full_name}</strong> with <strong>Customer</strong> privileges. Artisan seller studios require verified approval from marketplace administration.
                </p>
                <div className="pt-2 flex flex-col sm:flex-row gap-3 justify-center">
                  <button
                    onClick={() => navigateTo('account')}
                    className="px-5 py-2.5 bg-[#7A4B35] hover:bg-[#633B29] text-white text-xs font-semibold rounded-xl transition cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <span>Submit Artisan Application in Account</span>
                    <ArrowRight size={14} />
                  </button>
                  <button
                    onClick={() => navigateTo('shop')}
                    className="px-5 py-2.5 bg-white border border-[#D9B99B]/60 text-[#29231F] text-xs font-semibold rounded-xl transition cursor-pointer"
                  >
                    Browse Marketplace
                  </button>
                </div>
              </div>
            ) : (
              <SellerDashboardPage />
            )}
          </>
        )}

        {/* Protected Management (MGT) Portal */}
        {currentRoute === 'management' && (
          <>
            {!user ? (
              <div className="max-w-md mx-auto my-16 p-8 bg-white rounded-3xl border border-[#D9B99B]/50 text-center space-y-4 shadow-sm">
                <div className="w-14 h-14 rounded-2xl bg-blue-50 border border-blue-200 text-blue-900 flex items-center justify-center mx-auto">
                  <Lock size={26} />
                </div>
                <h2 className="font-display text-2xl font-bold text-[#29231F]">Management Portal</h2>
                <p className="text-xs text-[#29231F]/70">
                  Authentication required. Please sign in with management lead credentials to review marketplace operational metrics.
                </p>
                <button
                  onClick={() => navigateTo('login')}
                  className="w-full py-2.5 bg-blue-900 hover:bg-blue-950 text-white text-xs font-semibold rounded-xl transition cursor-pointer"
                >
                  Sign In to Management Portal
                </button>
              </div>
            ) : user.role !== 'management' && user.role !== 'admin' ? (
              <div className="max-w-md mx-auto my-16 p-8 bg-white rounded-3xl border border-rose-200 text-center space-y-4 shadow-sm">
                <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center justify-center mx-auto">
                  <ShieldAlert size={26} />
                </div>
                <h2 className="font-display text-2xl font-bold text-rose-950">Access Restricted</h2>
                <p className="text-xs text-rose-800/90 leading-relaxed">
                  This portal is reserved for Management (MGT) department leads. Your current role is <strong>{user.role}</strong>.
                </p>
                <button
                  onClick={() => navigateTo('home')}
                  className="px-5 py-2.5 bg-[#FAF7F2] border border-[#D9B99B]/60 text-[#29231F] text-xs font-semibold rounded-xl transition cursor-pointer"
                >
                  Return to Home
                </button>
              </div>
            ) : (
              <ManagementDashboardPage />
            )}
          </>
        )}

        {/* Protected System Admin (ET) Portal */}
        {currentRoute === 'admin' && (
          <>
            {!user ? (
              <div className="max-w-md mx-auto my-16 p-8 bg-white rounded-3xl border border-[#D9B99B]/50 text-center space-y-4 shadow-sm">
                <div className="w-14 h-14 rounded-2xl bg-purple-50 border border-purple-200 text-purple-900 flex items-center justify-center mx-auto">
                  <Lock size={26} />
                </div>
                <h2 className="font-display text-2xl font-bold text-[#29231F]">System Admin Access</h2>
                <p className="text-xs text-[#29231F]/70">
                  Administrator sign-in required to access system settings, artisan approvals, and role management.
                </p>
                <button
                  onClick={() => navigateTo('login')}
                  className="w-full py-2.5 bg-purple-900 hover:bg-purple-950 text-white text-xs font-semibold rounded-xl transition cursor-pointer"
                >
                  Sign In as Administrator
                </button>
              </div>
            ) : user.role !== 'admin' ? (
              <div className="max-w-md mx-auto my-16 p-8 bg-white rounded-3xl border border-rose-200 text-center space-y-4 shadow-sm">
                <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center justify-center mx-auto">
                  <ShieldAlert size={26} />
                </div>
                <h2 className="font-display text-2xl font-bold text-rose-950">Administrator Access Restricted</h2>
                <p className="text-xs text-rose-800/90 leading-relaxed">
                  Engineering & Tech (ET) administration portal requires verified <strong>Admin</strong> privileges.
                </p>
                <button
                  onClick={() => navigateTo('home')}
                  className="px-5 py-2.5 bg-[#FAF7F2] border border-[#D9B99B]/60 text-[#29231F] text-xs font-semibold rounded-xl transition cursor-pointer"
                >
                  Return to Home
                </button>
              </div>
            ) : (
              <AdminPortalPage />
            )}
          </>
        )}

        {currentRoute === 'about' && <AboutPage onNavigate={navigateTo} />}
      </main>

      {/* Cart Drawer */}
      <CartDrawer
        isOpen={isCartDrawerOpen}
        onClose={() => setIsCartDrawerOpen(false)}
        onProceedToCheckout={() => {
          setIsCartDrawerOpen(false);
          navigateTo('checkout');
        }}
        onViewCartPage={() => {
          setIsCartDrawerOpen(false);
          navigateTo('cart');
        }}
      />

      {/* Global Craftora Footer */}
      <Footer onNavigate={navigateTo} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <CartProvider>
          <WishlistProvider>
            <MainApp />
          </WishlistProvider>
        </CartProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
