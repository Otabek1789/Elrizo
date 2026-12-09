import { INITIAL_PROMO_CODES } from '../data/promoCodes';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { ActivePage, CartItem, Order, Product, PromoCode, User, Review, CashbackTransaction, InfoModalTopic, UserCard, DebtorRecord, ProductQuestion, AppNotification } from '../types';
import { PRODUCTS } from '../data/mockData';
import { INITIAL_REVIEWS } from '../data/mockReviews';
import { searchProducts } from '../utils/searchHelper';
import { 
  saveOrderToSupabase, 
  checkSupabaseConnection, 
  authenticateWithSupabase, 
  signOutFromSupabase, 
  isAdminUser,
  fetchOrdersFromSupabase,
  updateOrderStatusInSupabase,
  deleteOrderFromSupabase,
  fetchProductsFromSupabase,
  saveProductToSupabase,
  updateProductInSupabase,
  deleteProductFromSupabase,
  seedInitialProductsToSupabase,
  fetchUserProfileFromSupabase,
  saveUserProfileToSupabase,
  fetchReviewsFromSupabase,
  saveReviewToSupabase,
  deleteReviewFromSupabase,
  fetchPromoCodesFromSupabase,
  fetchAllPromoCodesAdmin,
  savePromoCodeToServer,
  deletePromoCodeFromServer,
  fetchMyCashbackHistory,
  setupSupabaseRealtime,
  fetchServerSession
} from '../lib/supabase';
import { sendOrderNotificationToTelegram } from '../utils/telegramBot';
import { Language, Theme, TranslationKey, getTranslation } from '../utils/translations';

interface ToastNotification {
  id: string;
  message: string;
  type: 'success' | 'info' | 'warning' | 'error';
}

interface StoreState {
  // Navigation & Page State
  activePage: ActivePage;
  selectedProductId: string | null;
  selectedCategorySlug: string | null;
  setActivePage: (page: ActivePage) => void;
  navigateToProduct: (productId: string) => void;
  navigateToCategory: (categorySlug: string | null) => void;

  // Search State
  searchQuery: string;
  setSearchQuery: (query: string) => void;

  // Products Data
  products: Product[];
  filteredProducts: () => Product[];
  addProduct: (product: Product) => Promise<void>;
  updateProduct: (productId: string, updates: Partial<Product>) => Promise<void>;
  deleteProduct: (productId: string) => Promise<void>;
  fetchProductsFromCloud: () => Promise<void>;

  // Cart State (Persisted in localStorage)
  cart: CartItem[];
  isCartOpen: boolean;
  openCart: () => void;
  closeCart: () => void;
  addToCart: (product: Product, months?: 3 | 6 | 12 | 24, purchaseType?: 'full' | 'installment', quantity?: number) => void;
  removeFromCart: (productId: string) => void;
  updateQuantity: (productId: string, quantity: number) => void;
  clearCart: () => void;
  getCartTotal: () => number;
  getCartMonthlyTotal: () => number;
  getCartItemsCount: () => number;

  // Favorites State (Persisted in localStorage)
  favorites: string[]; // product IDs
  toggleFavorite: (productId: string) => void;
  isFavorite: (productId: string) => boolean;

  // Orders & BNPL Applications (Persisted in localStorage & synced with Supabase)
  orders: Order[];
  /** opts: SMS tasdiqlash tokeni (nasiya) yoki Telegram Mini App imzosi — server ularsiz buyurtmani qabul qilmaydi */
  addOrder: (order: Order, opts?: { phoneVerification?: string; tgInitData?: string }) => Promise<void>;
  updateOrderStatus: (orderId: string, status: Order['status']) => void;
  deleteOrder: (orderId: string) => void;
  clearAllOrders: () => void;

  // User & Auth State (Persisted in localStorage)
  user: User | null;
  isAuthOpen: boolean;
  openAuth: () => void;
  closeAuth: () => void;
  isLoginRequiredModalOpen: boolean;
  openLoginRequiredModal: () => void;
  closeLoginRequiredModal: () => void;
  loginWithEmail: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  logoutUser: () => void;
  /** Keshbek balansi/tarixi va mijozning buyurtmalarini serverdan yangilash (har qanday kirish usulidan keyin) */
  syncAccountFromServer: () => Promise<void>;
  updateUserProfile: (updates: Partial<User>) => void;

  // Supabase Status
  supabaseConnected: boolean;
  initSupabaseCheck: () => Promise<void>;

  // Global Calculator Modal
  calculatorProduct: Product | null;
  isCalculatorOpen: boolean;
  openCalculator: (product: Product) => void;
  closeCalculator: () => void;

  // Selected City & Region
  selectedCity: string;
  setSelectedCity: (city: string) => void;
  isCityModalOpen: boolean;
  openCityModal: () => void;
  closeCityModal: () => void;

  // Theme & Language (Light/Dark mode & UZ/RU)
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: TranslationKey) => string;

  // Toast notifications
  toasts: ToastNotification[];
  addToast: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  removeToast: (id: string) => void;

  // Promo codes (WELCOME10, ELRIZO15, etc.)
  promoCodes: PromoCode[];
  appliedPromoCode: PromoCode | null;
  usedPromoCodes: string[]; // Brauzer / qurilma bo'yicha ishlatilgan promokodlar
  promoUsageByUser: Record<string, string[]>; // Telefon raqami yoki User ID bo'yicha ishlatilgan promokodlar
  applyPromoCode: (code: string, phoneOrId?: string) => { success: boolean; message?: string };
  isPromoCodeUsedByUser: (code: string, phoneOrId?: string) => boolean;
  removePromoCode: () => void;
  addPromoCode: (promo: PromoCode) => void;
  togglePromoCode: (id: string) => void;
  deletePromoCode: (id: string) => void;
  getDiscountAmount: () => number;
  getFinalTotal: () => number;
  getFinalMonthlyTotal: () => number;

  // Product Comparison (Taqqoslash)
  comparisonList: string[]; // product IDs
  addToComparison: (productId: string) => void;
  removeFromComparison: (productId: string) => void;
  clearComparison: () => void;
  isComparisonModalOpen: boolean;
  openComparisonModal: () => void;
  closeComparisonModal: () => void;

  // Real Customer Reviews (Sharhlar)
  reviews: Record<string, Review[]>;
  addReview: (productId: string, review: { userName: string; rating: number; comment: string; images?: string[] }) => void;
  deleteReviewAdmin: (productId: string, reviewId: string) => void;

  // Stock Management (Omborxona)
  updateProductStock: (productId: string, newStock: number) => void;

  // User Cards & Auto-Debit
  userCards: UserCard[];
  addUserCard: (card: Omit<UserCard, 'id'>) => void;
  removeUserCard: (cardId: string) => void;
  toggleCardAutoDebit: (cardId: string) => void;

  // Abandoned Cart Modal
  isAbandonedCartOpen: boolean;
  openAbandonedCart: () => void;
  closeAbandonedCart: () => void;

  // Debtors & Billing Management (Admin Panel)
  debtorsList: DebtorRecord[];
  markDebtorPaid: (debtorId: string) => void;
  updateDebtorSmsSent: (debtorId: string) => void;
  processAutoDebitBatch: () => number;

  // Referral Tracking
  referredByCode: string | null;
  setReferredByCode: (code: string | null) => void;

  // Info & Trust Modals (Oferta, Rekvizitlar, Nasiya qoidalari, FAQ va h.k.)
  infoModalTopic: InfoModalTopic | null;
  openInfoModal: (topic: InfoModalTopic) => void;
  closeInfoModal: () => void;

  // Order Tracking (Buyurtmani kuzatish)
  isOrderTrackingOpen: boolean;
  openOrderTracking: () => void;
  closeOrderTracking: () => void;

  // Nakapitelniy Karta (Cashback Loyalty Program)
  cashbackTransactions: CashbackTransaction[];
  addCashback: (amount: number, description: string, orderId?: string) => void;
  spendCashback: (amount: number, description: string, orderId?: string) => boolean;
  useCashbackInCheckout: boolean;
  setUseCashbackInCheckout: (val: boolean) => void;
  toggleUseCashbackInCheckout: () => void;
  getCashbackDiscount: () => number;
  isCashbackCardModalOpen: boolean;
  openCashbackCardModal: () => void;
  closeCashbackCardModal: () => void;

  // Cloud Sync / Skeleton Loading State
  isCloudSyncing: boolean;

  // Recently Viewed & Search History (#3)
  recentlyViewedIds: string[];
  addRecentlyViewed: (productId: string) => void;
  recentSearches: string[];
  addSearchHistory: (query: string) => void;
  removeSearchHistory: (query: string) => void;
  clearSearchHistory: () => void;

  // Product Q&A (#5)
  questions: Record<string, ProductQuestion[]>;
  addProductQuestion: (productId: string, userName: string, question: string) => void;
  answerProductQuestion: (productId: string, questionId: string, answer: string) => void;
  deleteProductQuestion: (productId: string, questionId: string) => void;

  // Notifications Center (#6)
  notifications: AppNotification[];
  addNotification: (notif: Omit<AppNotification, 'id' | 'read' | 'createdAt'>) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  clearNotifications: () => void;
}

/** expiresAt (ISO sana) o'tgan bo'lsa true. Noto'g'ri sana — muddatsiz deb hisoblanadi */
const isPromoExpired = (promo: PromoCode): boolean => {
  if (!promo.expiresAt) return false;
  const ts = new Date(promo.expiresAt).getTime();
  return Number.isFinite(ts) && ts < Date.now();
};

/** Oy qo'shish: 31-yanvar + 1 oy => 28/29-fevral (3-mart emas) */
const addMonthsClamped = (base: Date, monthsToAdd: number): Date => {
  const d = new Date(base);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + monthsToAdd);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, lastDay));
  return d;
};

export { INITIAL_PROMO_CODES };

export const INITIAL_DEBTORS: DebtorRecord[] = [
  {
    id: 'debt-1',
    orderId: 'ord-101',
    contractNumber: 'ELR-849201',
    customerName: 'Otabek Mirzayev',
    customerPhone: '+998 90 123-45-67',
    productTitle: 'iPhone 16 Pro Max 256GB',
    monthlyAmount: 1450000,
    dueDate: '24.11.2026',
    daysOverdue: 3,
    status: 'overdue',
    autoDebitStatus: 'active',
  },
  {
    id: 'debt-2',
    orderId: 'ord-102',
    contractNumber: 'ELR-731904',
    customerName: 'Dilshod Karimov',
    customerPhone: '+998 93 456-78-90',
    productTitle: 'Samsung Galaxy S24 Ultra',
    monthlyAmount: 1320000,
    dueDate: '27.11.2026',
    daysOverdue: 0,
    status: 'due_today',
    autoDebitStatus: 'active',
  },
  {
    id: 'debt-3',
    orderId: 'ord-103',
    contractNumber: 'ELR-582190',
    customerName: 'Ziyoda Rahimova',
    customerPhone: '+998 97 888-12-34',
    productTitle: 'Dyson Airwrap Complete Long',
    monthlyAmount: 650000,
    dueDate: '22.11.2026',
    daysOverdue: 5,
    status: 'overdue',
    autoDebitStatus: 'failed',
  },
  {
    id: 'debt-4',
    orderId: 'ord-104',
    contractNumber: 'ELR-912443',
    customerName: 'Bobur Aliyev',
    customerPhone: '+998 99 711-22-33',
    productTitle: 'Sony PlayStation 5 Slim 1TB',
    monthlyAmount: 780000,
    dueDate: '02.12.2026',
    daysOverdue: -5,
    status: 'upcoming',
    autoDebitStatus: 'active',
  },
  {
    id: 'debt-5',
    orderId: 'ord-105',
    contractNumber: 'ELR-441209',
    customerName: 'Shaxnoza Umarova',
    customerPhone: '+998 90 999-00-11',
    productTitle: 'Artel Grand Inverter Sovutgich',
    monthlyAmount: 520000,
    dueDate: '19.11.2026',
    daysOverdue: 8,
    status: 'overdue',
    autoDebitStatus: 'disabled',
  },
  {
    id: 'debt-6',
    orderId: 'ord-106',
    contractNumber: 'ELR-632117',
    customerName: 'Jamshid Ergashev',
    customerPhone: '+998 91 333-44-55',
    productTitle: 'MacBook Air 13" M3 16/512GB',
    monthlyAmount: 1680000,
    dueDate: '27.11.2026',
    daysOverdue: 0,
    status: 'due_today',
    autoDebitStatus: 'active',
  },
];

const INITIAL_PRODUCT_QUESTIONS: Record<string, ProductQuestion[]> = {
  'prod-001': [
    {
      id: 'q-101',
      productId: 'prod-001',
      userName: 'Azizbek T.',
      question: "IMEI ro'yxatdan o'tganmi va 1 yillik rasmiy kafolat beriladimi?",
      answer: "Ha, barcha smartfonlar UzIMEI tizimidan rasman ro'yxatdan o'tgan va 12 oylik ELRIZO rasmiy kafolati bilan topshiriladi.",
      answeredBy: 'ELRIZO Mutaxassisi',
      answeredAt: '2026-11-22T10:15:00Z',
      createdAt: '2026-11-22T09:40:00Z',
    },
    {
      id: 'q-102',
      productId: 'prod-001',
      userName: 'Dilnoza M.',
      question: "0-0-12 muddatli to'lovga olish uchun boshlang'ich to'lov shartmi?",
      answer: "Yo'q, 0-0-12 dasturida boshlang'ich to'lov 0%, pasport/ID karta va skoringdan o'tish kifoya.",
      answeredBy: 'ELRIZO Mutaxassisi',
      answeredAt: '2026-11-24T14:20:00Z',
      createdAt: '2026-11-24T13:55:00Z',
    },
  ],
  'prod-002': [
    {
      id: 'q-201',
      productId: 'prod-002',
      userName: 'Javohir R.',
      question: 'S-Pen qalami komplekt ichida chiqadimi?',
      answer: "Albatta, Samsung Galaxy S24 Ultra korpusi ichida original S-Pen stylusi va USB-C kabeli mavjud.",
      answeredBy: 'ELRIZO Mutaxassisi',
      answeredAt: '2026-11-21T16:10:00Z',
      createdAt: '2026-11-21T15:00:00Z',
    },
  ],
};

const INITIAL_NOTIFICATIONS: AppNotification[] = [
  {
    id: 'notif-welcome',
    titleUz: "0-0-12 Halol Nasiya Dasturi",
    titleRu: "Программа рассрочки 0-0-12",
    bodyUz: "Boshlang'ich to'lovsiz 12 oygacha muddatli to'lov va har xariddan 1% keshbek!",
    bodyRu: "Рассрочка до 12 месяцев без первоначального взноса и 1% кешбэк с каждой покупки!",
    type: 'promo',
    read: false,
    createdAt: new Date(Date.now() - 3600 * 1000 * 3).toISOString(),
    link: '/catalog',
  },
  {
    id: 'notif-promo-10',
    titleUz: "WELCOME10 promokodi faol",
    titleRu: "Промокод WELCOME10 активен",
    bodyUz: "Birinchi buyurtmangizda WELCOME10 kodini kiriting va 10% chegirmaga ega bo'ling.",
    bodyRu: "Введите код WELCOME10 при оформлении заказа и получите скидку 10%.",
    type: 'promo',
    read: false,
    createdAt: new Date(Date.now() - 3600 * 1000 * 24).toISOString(),
    link: '/cart',
  },
  {
    id: 'notif-referral',
    titleUz: "Do'stingizni taklif qiling — 50 000 so'm oling",
    titleRu: "Пригласите друга — получите 50 000 сум",
    bodyUz: "Profilingizdagi referal havolani ulashing va har bir do'stingizning birinchi xaridi uchun bonus oling.",
    bodyRu: "Поделитесь реферальной ссылкой из профиля и получайте бонус за первый заказ друга.",
    type: 'cashback',
    read: true,
    createdAt: new Date(Date.now() - 3600 * 1000 * 48).toISOString(),
    link: '/profile',
  },
];

export const useStore = create<StoreState>()(
  persist(
    (set, get) => ({
      // Navigation
      activePage: 'home',
      selectedProductId: null,
      selectedCategorySlug: null,

      setActivePage: (page) => {
        set({ activePage: page });
        window.scrollTo(0, 0);
      },

      navigateToProduct: (productId) => {
        set({ selectedProductId: productId, activePage: 'product-detail' });
        window.scrollTo(0, 0);
      },

      navigateToCategory: (categorySlug) => {
        set({ selectedCategorySlug: categorySlug });
        window.scrollTo(0, 0);
      },

      // Search
      searchQuery: '',
      setSearchQuery: (query) => set({ searchQuery: query }),

      // Products
      products: PRODUCTS,
      filteredProducts: () => {
        const { products, searchQuery, selectedCategorySlug } = get();
        let result = products;

        if (searchQuery.trim()) {
          result = searchProducts(result, searchQuery);
          if (selectedCategorySlug) {
            const inCategory = result.filter(
              (p) =>
                p.categoryId.toLowerCase().includes(selectedCategorySlug.toLowerCase()) ||
                p.categoryName.toLowerCase().includes(selectedCategorySlug.toLowerCase())
            );
            if (inCategory.length > 0) {
              result = inCategory;
            }
          }
          return result;
        }

        if (selectedCategorySlug) {
          result = result.filter(
            (p) =>
              p.categoryId.toLowerCase().includes(selectedCategorySlug.toLowerCase()) ||
              p.categoryName.toLowerCase().includes(selectedCategorySlug.toLowerCase())
          );
        }

        return result;
      },

      addProduct: async (newProduct) => {
        set((state) => ({
          products: [newProduct, ...state.products],
        }));
        get().addToast(
          get().language === 'ru' ? 'Новый товар успешно добавлен' : "Yangi mahsulot muvaffaqiyatli qo'shildi",
          'success'
        );

        try {
          await saveProductToSupabase(newProduct);
        } catch (e) {
          console.warn("Supabase addProduct warning:", e);
        }
      },

      updateProduct: async (productId, updates) => {
        set((state) => ({
          products: state.products.map((p) =>
            p.id === productId ? { ...p, ...updates } : p
          ),
        }));
        get().addToast(
          get().language === 'ru' ? 'Товар успешно обновлён' : 'Mahsulot muvaffaqiyatli tahrirlandi',
          'success'
        );

        try {
          await updateProductInSupabase(productId, updates);
        } catch (e) {
          console.warn("Supabase updateProduct warning:", e);
        }
      },

      deleteProduct: async (productId) => {
        set((state) => ({
          products: state.products.filter((p) => p.id !== productId),
        }));
        get().addToast(
          get().language === 'ru' ? 'Товар удалён' : "Mahsulot o'chirildi",
          'info'
        );

        try {
          await deleteProductFromSupabase(productId);
        } catch (e) {
          console.warn("Supabase deleteProduct warning:", e);
        }
      },

      fetchProductsFromCloud: async () => {
        set({ isCloudSyncing: true });
        try {
          const cloudProducts = await fetchProductsFromSupabase();
          if (cloudProducts && cloudProducts.length > 0) {
            set({ products: cloudProducts });
          } else if (cloudProducts && cloudProducts.length === 0) {
            await seedInitialProductsToSupabase(get().products || PRODUCTS);
          }
        } catch (e) {
          console.warn("fetchProductsFromCloud error:", e);
        } finally {
          set({ isCloudSyncing: false });
        }
      },

      // Cart
      cart: [],
      isCartOpen: false,
      openCart: () => set({ isCartOpen: true }),
      closeCart: () => set({ isCartOpen: false }),

      addToCart: (product, months = 12, purchaseType = 'installment', quantity = 1) => {
        if (!get().user) {
          set({ isLoginRequiredModalOpen: true });
          return;
        }
        if (product.inStock === false || (typeof product.stockCount === 'number' && product.stockCount <= 0)) {
          get().addToast(get().t('outOfStockBtn'), 'warning');
          return;
        }

        set((state) => {
          const existingIndex = state.cart.findIndex((item) => item.product.id === product.id);
          let updatedCart: CartItem[];
          const addQty = typeof quantity === 'number' && quantity > 0 ? quantity : 1;

          if (existingIndex > -1) {
            // Mavjud elementni joyida o'zgartirmasdan yangi obyekt yaratamiz (aks holda
            // selector'lar o'zgarishni sezmay, komponentlar qayta chizilmaydi)
            updatedCart = state.cart.map((item, idx) =>
              idx === existingIndex
                ? { ...item, quantity: item.quantity + addQty, selectedInstallmentMonths: months, purchaseType }
                : item
            );
          } else {
            updatedCart = [
              ...state.cart,
              {
                product,
                quantity: addQty,
                selectedInstallmentMonths: months,
                purchaseType,
              },
            ];
          }

          const cleanTitle = product.title?.trim() || (get().language === 'ru' ? 'Товар' : 'Tovar');
          const displayTitle = cleanTitle.length > 32 ? `${cleanTitle.slice(0, 32)}...` : cleanTitle;
          get().addToast(
            get().language === 'ru' ? `«${displayTitle}» добавлен в корзину!` : `«${displayTitle}» savatchaga qo'shildi!`,
            'success'
          );
          return { cart: updatedCart, isCartOpen: false };
        });
      },

      removeFromCart: (productId) => {
        set((state) => ({
          cart: state.cart.filter((item) => item.product.id !== productId),
        }));
      },

      updateQuantity: (productId, quantity) => {
        if (quantity <= 0) {
          get().removeFromCart(productId);
          return;
        }
        set((state) => ({
          cart: state.cart.map((item) =>
            item.product.id === productId ? { ...item, quantity } : item
          ),
        }));
      },

      clearCart: () => set({ cart: [] }),

      getCartTotal: () => {
        const { cart } = get();
        return cart.reduce((total, item) => total + item.product.price * item.quantity, 0);
      },

      getCartMonthlyTotal: () => {
        const { cart } = get();
        return cart.reduce((total, item) => {
          const months = item.selectedInstallmentMonths || 12;
          const isZeroDown = item.product?.hasZeroDown !== false;
          const markupPercent = isZeroDown ? 0 : (months === 3 ? 0 : months === 6 ? 8 : months === 12 ? 16 : 24);
          const itemTotal = item.product.price * item.quantity * (1 + markupPercent / 100);
          return total + Math.round(itemTotal / months);
        }, 0);
      },

      getCartItemsCount: () => {
        const { cart } = get();
        return cart.reduce((sum, item) => sum + item.quantity, 0);
      },

      // Promo codes implementation
      promoCodes: INITIAL_PROMO_CODES,
      appliedPromoCode: null,
      usedPromoCodes: [],
      promoUsageByUser: {},

      isPromoCodeUsedByUser: (code: string, phoneOrId?: string) => {
        const cleanCode = (code || '').trim().toUpperCase();
        if (!cleanCode) return false;

        // 1. Ushbu qurilma/brauzerda biror buyurtmada ishlatilganmi?
        const usedDevice = get().usedPromoCodes || [];
        if (usedDevice.some((c) => c.toUpperCase() === cleanCode)) {
          return true;
        }

        // 2. Joriy tizimga kirgan foydalanuvchining shaxsiy hisobida ishlatilganmi?
        const currentUser = get().user;
        if (currentUser?.usedPromoCodes && currentUser.usedPromoCodes.some((c) => c.toUpperCase() === cleanCode)) {
          return true;
        }

        // 3. Telefon raqami yoki User ID bo'yicha xaritada bormi?
        const usageMap = get().promoUsageByUser || {};
        const checkKeys: string[] = [];
        if (currentUser?.id) checkKeys.push(currentUser.id);
        if (currentUser?.phone) {
          checkKeys.push(currentUser.phone);
          const digits = currentUser.phone.replace(/\D/g, '');
          if (digits) checkKeys.push(digits);
        }
        if (phoneOrId) {
          checkKeys.push(phoneOrId);
          const digits = phoneOrId.replace(/\D/g, '');
          if (digits) checkKeys.push(digits);
        }

        for (const k of checkKeys) {
          if (k && usageMap[k] && usageMap[k].some((c) => c.toUpperCase() === cleanCode)) {
            return true;
          }
        }

        // 4. Avvalgi rasmiylashtirilgan buyurtmalar tarixida ushbu shaxs/telefon bilan ishlatilganmi?
        const orders = get().orders || [];
        const targetDigits = (phoneOrId || currentUser?.phone || '').replace(/\D/g, '');
        const hasOrderWithPromo = orders.some((ord) => {
          if (!ord.appliedPromoCode) return false;
          if (ord.appliedPromoCode.trim().toUpperCase() !== cleanCode) return false;

          // Agar telefon raqami mos kelsa
          if (targetDigits) {
            const ordDigits = (ord.customerPhone || '').replace(/\D/g, '');
            if (ordDigits && (ordDigits === targetDigits || ordDigits.endsWith(targetDigits) || targetDigits.endsWith(ordDigits))) {
              return true;
            }
          }
          // Agar foydalanuvchi ismi mos kelsa
          if (currentUser?.fullName && ord.customerName && ord.customerName.trim().toLowerCase() === currentUser.fullName.trim().toLowerCase()) {
            return true;
          }
          return false;
        });

        if (hasOrderWithPromo) return true;

        return false;
      },

      applyPromoCode: (codeStr: string, phoneOrId?: string) => {
        const cleanCode = codeStr.trim().toUpperCase();
        if (!cleanCode) {
          const msg = get().t('promoNotFoundToast');
          get().addToast(msg, 'error');
          return { success: false, message: msg };
        }

        // 1. Shaxs tomonidan avval ishlatilganmi tekshirish (1 kishi faqat 1 marta ishlata oladi)
        if (get().isPromoCodeUsedByUser(cleanCode, phoneOrId)) {
          const msg = get().t('promoAlreadyUsedToast');
          get().addToast(msg, 'warning');
          return { success: false, message: msg };
        }

        const current = get().appliedPromoCode;
        if (current && current.code.toUpperCase() === cleanCode) {
          const msg = get().t('promoAlreadyAppliedToast');
          get().addToast(msg, 'warning');
          return { success: false, message: msg };
        }

        const promo = get().promoCodes.find(
          (p) => p.code.toUpperCase() === cleanCode && p.isActive
        );

        if (!promo || isPromoExpired(promo)) {
          const msg = get().t('promoNotFoundToast');
          get().addToast(msg, 'error');
          return { success: false, message: msg };
        }

        const total = get().getCartTotal();
        if (promo.minOrderAmount && total < promo.minOrderAmount) {
          const currency = get().language === 'ru' ? 'сум' : "so'm";
          const msg = `${get().t('promoMinOrderToast')} ${promo.minOrderAmount.toLocaleString('uz-UZ')} ${currency}`;
          get().addToast(msg, 'warning');
          return { success: false, message: msg };
        }

        set({ appliedPromoCode: promo });
        get().addToast(`${get().t('promoAppliedToast')} (${promo.code})`, 'success');
        return { success: true };
      },

      removePromoCode: () => {
        set({ appliedPromoCode: null });
        get().addToast(get().t('promoRemovedToast'), 'info');
      },

      addPromoCode: (promo: PromoCode) => {
        const ru = get().language === 'ru';
        // Bazaga yoziladi — shundagina mijozlar uni ishlata oladi va server chegirmani tan oladi
        savePromoCodeToServer(promo).then((res) => {
          if (!res.ok) {
            get().addToast(
              ru ? `Промокод не сохранён: ${res.error || 'ошибка'}` : `Promokod saqlanmadi: ${res.error || 'xatolik'}`,
              'error'
            );
            return;
          }
          set((state) => ({
            promoCodes: [promo, ...state.promoCodes.filter((p) => p.id !== promo.id)],
          }));
          get().addToast(
            ru ? `Промокод "${promo.code}" успешно добавлен!` : `Promokod "${promo.code}" muvaffaqiyatli qo'shildi!`,
            'success'
          );
        });
      },

      togglePromoCode: (id: string) => {
        const promo = get().promoCodes.find((p) => p.id === id);
        if (!promo) return;
        const updated = { ...promo, isActive: !promo.isActive };
        set((state) => ({ promoCodes: state.promoCodes.map((p) => (p.id === id ? updated : p)) }));
        savePromoCodeToServer(updated).then((res) => {
          if (res.ok) return;
          // Saqlanmadi — avvalgi holatga qaytarish
          set((state) => ({ promoCodes: state.promoCodes.map((p) => (p.id === id ? promo : p)) }));
          get().addToast(get().language === 'ru' ? 'Не удалось изменить промокод' : "Promokodni o'zgartirib bo'lmadi", 'error');
        });
      },

      deletePromoCode: (id: string) => {
        deletePromoCodeFromServer(id).then((ok) => {
          if (!ok) get().addToast(get().language === 'ru' ? 'Не удалось удалить промокод на сервере' : "Promokod serverdan o'chirilmadi", 'error');
        });
        set((state) => ({
          promoCodes: state.promoCodes.filter((p) => p.id !== id),
          appliedPromoCode: state.appliedPromoCode?.id === id ? null : state.appliedPromoCode,
        }));
        get().addToast(
          get().language === 'ru' ? 'Промокод удалён' : "Promokod o'chirildi",
          'info'
        );
      },

      getDiscountAmount: () => {
        const { appliedPromoCode } = get();
        const total = get().getCartTotal();
        if (!appliedPromoCode || total <= 0) return 0;
        // Promokod qo'llangandan keyin savat kamaytirilsa yoki muddati o'tsa — chegirma berilmaydi
        if (appliedPromoCode.minOrderAmount && total < appliedPromoCode.minOrderAmount) return 0;
        if (isPromoExpired(appliedPromoCode)) return 0;

        if (appliedPromoCode.discountType === 'percentage') {
          return Math.round(total * (appliedPromoCode.discountValue / 100));
        } else {
          return Math.min(appliedPromoCode.discountValue, total);
        }
      },

      getFinalTotal: () => {
        const total = get().getCartTotal();
        const discount = get().getDiscountAmount();
        const cashbackDiscount = get().getCashbackDiscount();
        return Math.max(0, total - discount - cashbackDiscount);
      },

      getFinalMonthlyTotal: () => {
        const baseMonthly = get().getCartMonthlyTotal();
        const baseTotal = get().getCartTotal();
        if (baseTotal <= 0) return 0;
        const finalTotal = get().getFinalTotal();
        const ratio = finalTotal / baseTotal;
        return Math.round(baseMonthly * ratio);
      },

      // Favorites
      favorites: [],
      toggleFavorite: (productId) => {
        if (!get().user) {
          set({ isLoginRequiredModalOpen: true });
          return;
        }

        set((state) => {
          const exists = state.favorites.includes(productId);
          const updated = exists
            ? state.favorites.filter((id) => id !== productId)
            : [...state.favorites, productId];

          const product = state.products.find((p) => p.id === productId);
          if (product) {
            get().addToast(
              exists
                ? (state.language === 'ru' ? 'Удалено из избранного' : "Sevimlilardan o'chirildi")
                : (state.language === 'ru' ? 'Добавлено в избранное' : "Sevimlilarga qo'shildi"),
              'info'
            );
          }
          return { favorites: updated };
        });
      },

      isFavorite: (productId) => {
        return get().favorites.includes(productId);
      },

      // Orders (Local Storage + Supabase sync)
      orders: [],
      addOrder: async (order: Order, opts?: { phoneVerification?: string; tgInitData?: string }) => {
        // Avval server: u summani qayta hisoblaydi va mos kelmasa buyurtmani rad etadi.
        // Rad etilsa — mahalliy holat (keshbek, promokod, qoldiq) o'zgartirilmaydi va xato tashlanadi.
        // Tarmoq/server xatosida esa avvalgidek buyurtma qurilmada saqlanadi.
        const saveResult = await saveOrderToSupabase({
          contractNumber: order.contractNumber,
          customerName: order.customerName,
          pinfl: order.pinfl || '',
          phone: order.customerPhone,
          city: 'Toshkent',
          address: order.deliveryAddress,
          totalPrice: order.totalPrice,
          monthlyPayment: order.monthlyPayment,
          paymentMode: order.paymentMode,
          installmentMonths: order.installmentMonths,
          items: order.items,
          scoringScore: order.scoringScore,
          status: order.status,
          promoCode: order.appliedPromoCode,
          discountAmount: order.discountAmount,
          cashbackEarned: order.cashbackEarned,
          cashbackSpent: order.cashbackSpent,
          phoneVerification: opts?.phoneVerification,
          tgInitData: opts?.tgInitData,
        }).catch((e) => {
          console.error('Supabase order sync error:', e);
          return { success: false as const, error: 'network_error', status: 0, details: null };
        });
        if (!saveResult.success && [400, 401, 409].includes(saveResult.status)) {
          const err: any = new Error(saveResult.error || 'order_rejected');
          err.orderRejected = true;
          err.code = saveResult.error;
          err.details = saveResult.details;
          throw err;
        }
        // Keshbek balansini faqat server o'zgartiradi — uning javobidagi yangi balans ishlatiladi
        const serverCashbackBalance = saveResult.success ? (saveResult as any).cashbackBalance ?? null : null;

        const promoCodeUsed = order.appliedPromoCode?.trim().toUpperCase();
        const isFirstOrder = get().orders.length === 0;
        const refCode = get().referredByCode;
        const earnedCashback = order.cashbackEarned ?? Math.round(order.totalPrice * 0.01);
        const spentCashback = order.cashbackSpent || 0;
        const stockUpdates: Array<{ id: string; stockCount: number; inStock: boolean }> = [];

        set((state) => {
          let updatedDevice = state.usedPromoCodes || [];
          let updatedMap = { ...(state.promoUsageByUser || {}) };
          let updatedUser = state.user ? { ...state.user } : null;
          let updatedPromos = state.promoCodes;

          if (promoCodeUsed) {
            if (!updatedDevice.map((c) => c.toUpperCase()).includes(promoCodeUsed)) {
              updatedDevice = [...updatedDevice, promoCodeUsed];
            }

            const phoneDigits = (order.customerPhone || '').replace(/\D/g, '');
            if (phoneDigits) {
              const currentList = updatedMap[phoneDigits] || [];
              if (!currentList.map((c) => c.toUpperCase()).includes(promoCodeUsed)) {
                updatedMap[phoneDigits] = [...currentList, promoCodeUsed];
              }
            }
            if (order.customerPhone) {
              const currentList = updatedMap[order.customerPhone] || [];
              if (!currentList.map((c) => c.toUpperCase()).includes(promoCodeUsed)) {
                updatedMap[order.customerPhone] = [...currentList, promoCodeUsed];
              }
            }
            if (state.user?.id) {
              const currentList = updatedMap[state.user.id] || [];
              if (!currentList.map((c) => c.toUpperCase()).includes(promoCodeUsed)) {
                updatedMap[state.user.id] = [...currentList, promoCodeUsed];
              }
            }

            if (updatedUser) {
              const existingCodes = updatedUser.usedPromoCodes || [];
              if (!existingCodes.map((c) => c.toUpperCase()).includes(promoCodeUsed)) {
                updatedUser = {
                  ...updatedUser,
                  usedPromoCodes: [...existingCodes, promoCodeUsed],
                };
              }
            }

            updatedPromos = state.promoCodes.map((p) =>
              p.code.toUpperCase() === promoCodeUsed
                ? { ...p, usageCount: (p.usageCount || 0) + 1 }
                : p
            );
          }

          // Deduct ordered quantities from stockCount
          const updatedProducts = state.products.map((p) => {
            const orderedItem = order.items.find((i) => i.productId === p.id);
            if (!orderedItem) return p;
            const currentStock = p.stockCount ?? 10;
            const nextStock = Math.max(0, currentStock - (orderedItem.quantity || 1));
            stockUpdates.push({ id: p.id, stockCount: nextStock, inStock: nextStock > 0 });
            return {
              ...p,
              stockCount: nextStock,
              inStock: nextStock > 0,
            };
          });

          // Update user cashback, scoring limit & referral
          let updatedTransactions = [...state.cashbackTransactions];
          if (updatedUser) {
            // Keshbek (yechish ham, 1% mukofot ham) serverda atomar hisoblanadi
            if (serverCashbackBalance !== null) {
              updatedUser.cashbackBalance = serverCashbackBalance;
            }

            if (order.paymentMode === 'installment') {
              updatedUser.scoringLimit = Math.max(updatedUser.scoringLimit || 0, 25000000);
              updatedUser.usedLimit = (updatedUser.usedLimit || 0) + order.totalPrice;
              if (order.pinfl) updatedUser.passportOrPinfl = order.pinfl;
            }
          }

          // Add real installment order to Admin Debtors schedule
          let updatedDebtors = state.debtorsList;
          if (order.paymentMode === 'installment') {
            const nextPay = addMonthsClamped(new Date(), 1);
            const dueFormatted = nextPay.toLocaleDateString('ru-RU');
            const newDebtor: DebtorRecord = {
              id: `debt-${Date.now()}`,
              orderId: order.id,
              contractNumber: order.contractNumber || order.id,
              customerName: order.customerName,
              customerPhone: order.customerPhone,
              productTitle: order.items[0]?.title || 'Nasiya buyurtmasi',
              monthlyAmount: order.monthlyPayment || Math.round(order.totalPrice / (order.installmentMonths || 12)),
              dueDate: dueFormatted,
              daysOverdue: -30,
              status: 'upcoming',
              autoDebitStatus: order.autoDebitEnabled ? 'active' : 'disabled',
            };
            updatedDebtors = [newDebtor, ...state.debtorsList];
          }

          return {
            orders: [{ ...order, cashbackEarned: earnedCashback, cashbackSpent: spentCashback }, ...state.orders],
            products: updatedProducts,
            usedPromoCodes: updatedDevice,
            promoUsageByUser: updatedMap,
            user: updatedUser,
            promoCodes: updatedPromos,
            appliedPromoCode: null,
            useCashbackInCheckout: false,
            cashbackTransactions: updatedTransactions,
            debtorsList: updatedDebtors,
            referredByCode: refCode && isFirstOrder ? null : state.referredByCode,
          };
        });

        // Ombor qoldig'i endi serverda (/api/orders POST) kamaytiriladi — brauzer tovarlarni o'zgartira olmaydi
        void stockUpdates;
        if (serverCashbackBalance !== null) {
          fetchMyCashbackHistory()
            .then((history) => { if (history) set({ cashbackTransactions: history }); })
            .catch(() => {});
        }
        const latestUser = get().user;
        if (latestUser?.email) {
          saveUserProfileToSupabase(latestUser).catch(() => {});
          try {
            localStorage.setItem(`elrizo_user_profile_${latestUser.email.toLowerCase().trim()}`, JSON.stringify(latestUser));
          } catch {}
        }

      // Telegram Bot orqali administratorga tezkor va to'liq hisobot yuborish
        get().addNotification({
          titleUz: `Buyurtma #${order.contractNumber || order.id} qabul qilindi`,
          titleRu: `Заказ #${order.contractNumber || order.id} принят`,
          bodyUz: `Buyurtmangiz rasmiylashtirildi. Holatini "Buyurtma kuzatuvi" yoki Profil orqali ko'rishingiz mumkin.`,
          bodyRu: `Ваш заказ оформлен. Статус можно отслеживать в профиле или по номеру договора.`,
          type: 'order',
          link: '/profile',
        });

        try {
          sendOrderNotificationToTelegram(order).catch((err) => {
            console.warn("Telegram bot send order notification warning:", err);
          });
        } catch (tgErr) {
          console.warn("Telegram bot trigger error:", tgErr);
        }

      },

      updateOrderStatus: (orderId, newStatus) => {
        const order = get().orders.find((o) => o.id === orderId);
        set((state) => ({
          orders: state.orders.map((o) =>
            o.id === orderId ? { ...o, status: newStatus } : o
          ),
        }));
        if (order?.contractNumber) {
          updateOrderStatusInSupabase(order.contractNumber, newStatus).catch(() => {});
        }
        get().addNotification({
          titleUz: `Buyurtma #${order?.contractNumber || orderId} holati yangilandi`,
          titleRu: `Статус заказа #${order?.contractNumber || orderId} обновлён`,
          bodyUz: `Yangi holat: ${newStatus}`,
          bodyRu: `Новый статус: ${newStatus}`,
          type: 'order',
          link: '/profile',
        });
        get().addToast(
          get().language === 'ru' ? `Статус заявки обновлён: ${newStatus}` : `Ariza holati yangilandi: ${newStatus}`,
          'info'
        );
      },

      deleteOrder: (orderId) => {
        const order = get().orders.find((o) => o.id === orderId);
        set((state) => ({
          orders: state.orders.filter((o) => o.id !== orderId),
        }));
        if (order?.contractNumber) {
          deleteOrderFromSupabase(order.contractNumber).catch(() => {});
        }
        get().addToast(
          get().language === 'ru' ? 'Заявка удалена' : "Ariza o'chirildi",
          'info'
        );
      },

      clearAllOrders: () => {
        set({ orders: [] });
        get().addToast(
          get().language === 'ru' ? 'История заказов очищена (0)' : "Barcha test buyurtmalar tozalandi (0 ta)",
          'info'
        );
      },

      // ── Debtors (Nasiya qaydlari) ──────────────────────────────────────────
      debtorsList: INITIAL_DEBTORS,
      markDebtorPaid: (debtorId: string) => {
        set((state) => ({
          debtorsList: state.debtorsList.map((d) =>
            d.id === debtorId ? { ...d, status: 'paid' as const } : d
          ),
        }));
        get().addToast(
          get().language === 'ru' ? 'Оплата подтверждена' : "To'lov qabul qilindi",
          'success'
        );
      },
      updateDebtorSmsSent: (debtorId: string) => {
        set((state) => ({
          debtorsList: state.debtorsList.map((d) =>
            d.id === debtorId ? { ...d, lastSmsDate: new Date().toISOString() } : d
          ),
        }));
      },
      processAutoDebitBatch: () => {
        const eligible = get().debtorsList.filter(
          (d) => d.status === 'due_today' && d.autoDebitStatus === 'active'
        );
        if (eligible.length === 0) return 0;
        set((state) => ({
          debtorsList: state.debtorsList.map((d) =>
            d.status === 'due_today' && d.autoDebitStatus === 'active'
              ? { ...d, status: 'paid' as const }
              : d
          ),
        }));
        return eligible.length;
      },

      // ── Referral ───────────────────────────────────────────────────────────
      referredByCode: null,
      setReferredByCode: (code: string | null) => set({ referredByCode: code }),

      // ── Cloud Sync / Skeleton Loading ──────────────────────────────────────
      isCloudSyncing: false,

      // ── Recently Viewed & Search History ───────────────────────────────────
      recentlyViewedIds: [],
      addRecentlyViewed: (productId: string) => {
        if (!productId) return;
        set((state) => {
          const filtered = state.recentlyViewedIds.filter((id) => id !== productId);
          return { recentlyViewedIds: [productId, ...filtered].slice(0, 10) };
        });
      },

      recentSearches: [],
      addSearchHistory: (query: string) => {
        const clean = query.trim();
        if (!clean || clean.length < 2) return;
        set((state) => {
          const filtered = state.recentSearches.filter(
            (q) => q.toLowerCase() !== clean.toLowerCase()
          );
          return { recentSearches: [clean, ...filtered].slice(0, 6) };
        });
      },
      removeSearchHistory: (query: string) => {
        set((state) => ({
          recentSearches: state.recentSearches.filter((q) => q !== query),
        }));
      },
      clearSearchHistory: () => set({ recentSearches: [] }),

      // ── Product Q&A ────────────────────────────────────────────────────────
      questions: INITIAL_PRODUCT_QUESTIONS,
      addProductQuestion: (productId: string, userName: string, question: string) => {
        const cleanQ = question.trim();
        if (!cleanQ) return;
        const newQ: ProductQuestion = {
          id: `q-${Date.now()}`,
          productId,
          userName: userName.trim() || 'Mijoz',
          question: cleanQ,
          createdAt: new Date().toISOString(),
        };
        set((state) => ({
          questions: {
            ...state.questions,
            [productId]: [newQ, ...(state.questions[productId] || [])],
          },
        }));
      },
      answerProductQuestion: (productId: string, questionId: string, answer: string) => {
        const cleanA = answer.trim();
        if (!cleanA) return;
        set((state) => ({
          questions: {
            ...state.questions,
            [productId]: (state.questions[productId] || []).map((q) =>
              q.id === questionId
                ? {
                    ...q,
                    answer: cleanA,
                    answeredBy: 'ELRIZO Mutaxassisi',
                    answeredAt: new Date().toISOString(),
                  }
                : q
            ),
          },
        }));
        get().addToast(
          get().language === 'ru' ? 'Ответ на вопрос сохранён' : 'Savolga javob saqlandi',
          'success'
        );
      },
      deleteProductQuestion: (productId: string, questionId: string) => {
        set((state) => ({
          questions: {
            ...state.questions,
            [productId]: (state.questions[productId] || []).filter((q) => q.id !== questionId),
          },
        }));
        get().addToast(
          get().language === 'ru' ? 'Вопрос удалён' : "Savol o'chirildi",
          'info'
        );
      },

      // ── Notifications Center ───────────────────────────────────────────────
      notifications: INITIAL_NOTIFICATIONS,
      addNotification: (notif) => {
        const item: AppNotification = {
          ...notif,
          id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          read: false,
          createdAt: new Date().toISOString(),
        };
        set((state) => ({
          notifications: [item, ...state.notifications].slice(0, 20),
        }));
      },
      markNotificationRead: (id: string) => {
        set((state) => ({
          notifications: state.notifications.map((n) =>
            n.id === id ? { ...n, read: true } : n
          ),
        }));
      },
      markAllNotificationsRead: () => {
        set((state) => ({
          notifications: state.notifications.map((n) => ({ ...n, read: true })),
        }));
      },
      clearNotifications: () => set({ notifications: [] }),

      // User & Auth (Email & Parol)
      user: null,
      isAuthOpen: false,
      openAuth: () => set({ isAuthOpen: true }),
      closeAuth: () => set({ isAuthOpen: false }),
      isLoginRequiredModalOpen: false,
      openLoginRequiredModal: () => set({ isLoginRequiredModalOpen: true }),
      closeLoginRequiredModal: () => set({ isLoginRequiredModalOpen: false }),

      loginWithEmail: async (email: string, password: string) => {
        const cleanEmail = email.trim().toLowerCase();
        const res = await authenticateWithSupabase(cleanEmail, password);

        if (res.success) {
          const isAdmin = res.isAdmin;

          // 1. Supabase bulutidan foydalanuvchi profilini yuklash
          let cloudProfile = await fetchUserProfileFromSupabase(cleanEmail);

          // 2. Agar bulutda hali yo'q bo'lsa, lokal keshdan tekshiramiz
          let savedProfile: Partial<User> | null = null;
          try {
            const raw = localStorage.getItem(`elrizo_user_profile_${cleanEmail}`);
            if (raw) savedProfile = JSON.parse(raw);
          } catch (e) {}

          const userObj: User = {
            id: cloudProfile?.id || res.user?.id || `usr-${Date.now()}`,
            fullName: cloudProfile?.fullName || savedProfile?.fullName || (isAdmin ? "Otabek Jo'rayev" : cleanEmail.split('@')[0]),
            email: cleanEmail,
            phone: cloudProfile?.phone || savedProfile?.phone || '+998 90 777 00 00',
            address: cloudProfile?.address || savedProfile?.address || '',
            city: cloudProfile?.city || savedProfile?.city || 'Toshkent',
            passportOrPinfl: cloudProfile?.passportOrPinfl || savedProfile?.passportOrPinfl || '',
            avatarUrl: cloudProfile?.avatarUrl || savedProfile?.avatarUrl || '',
            isVerified: true,
            scoringLimit: cloudProfile?.scoringLimit || 0,
            usedLimit: cloudProfile?.usedLimit || 0,
            isAdmin,
            role: isAdmin ? 'admin' : 'user',
            // Keshbek balansi faqat serverdan (brauzer uni o'zgartira olmaydi)
            cashbackBalance: cloudProfile?.cashbackBalance || 0,
            loyaltyCardNumber: undefined,
          };

          set({ user: userObj, isAuthOpen: false, cashbackTransactions: [] });
          fetchMyCashbackHistory()
            .then((history) => { if (history) set({ cashbackTransactions: history }); })
            .catch(() => {});
          if (!isAdmin) {
            fetchOrdersFromSupabase(true)
              .then((mine) => { if (mine.length > 0) set({ orders: mine }); })
              .catch(() => {});
          }

          // Supabase-ga profilni darhol saqlash / yangilash
          saveUserProfileToSupabase(userObj).catch(() => {});

          if (isAdmin) {
            get().addToast(
              get().language === 'ru'
                ? 'Добро пожаловать, Администратор! Админ-панель открыта'
                : "Xush kelibsiz Administrator Otabek Jo'rayev! Admin panel ochildi",
              'success'
            );
            set({ activePage: 'admin' });
          } else {
            get().addToast(
              get().language === 'ru' ? `Добро пожаловать, ${userObj.fullName}!` : `Xush kelibsiz, ${userObj.fullName}!`,
              'success'
            );
          }

          return { success: true };
        } else {
          get().addToast(
            res.error || (get().language === 'ru' ? 'Неверный email или пароль' : 'Email yoki parol xato'),
            'error'
          );
          return { success: false, error: res.error };
        }
      },

      syncAccountFromServer: async () => {
        const u = get().user;
        if (!u?.email) return;
        try {
          const [profile, history, mine] = await Promise.all([
            fetchUserProfileFromSupabase(u.email),
            fetchMyCashbackHistory(),
            u.isAdmin ? Promise.resolve([] as Order[]) : fetchOrdersFromSupabase(true),
          ]);
          // Shu orada boshqa foydalanuvchi kirgan bo'lsa — natijani tashlab yuboramiz
          if (get().user?.email !== u.email) return;
          const patch: Partial<StoreState> = {};
          if (profile) patch.user = { ...get().user!, cashbackBalance: profile.cashbackBalance };
          if (history) patch.cashbackTransactions = history;
          if (mine.length > 0) {
            const known = new Set(mine.map((o) => o.contractNumber));
            patch.orders = [...mine, ...get().orders.filter((o) => !known.has(o.contractNumber))];
          }
          if (Object.keys(patch).length > 0) set(patch);
        } catch (e) {
          console.warn('Hisob ma\'lumotlarini serverdan yangilab bo\'lmadi:', e);
        }
      },

      logoutUser: () => {
        if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
          try {
            localStorage.setItem('elrizo_user_logged_out', 'true');
            // Supabase auth kalitlarini tozalash
            const keysToRemove: string[] = [];
            for (let i = 0; i < localStorage.length; i++) {
              const k = localStorage.key(i);
              if (k && (k.startsWith('sb-') || k.includes('supabase.auth.token'))) {
                keysToRemove.push(k);
              }
            }
            keysToRemove.forEach((k) => localStorage.removeItem(k));
          } catch (e) {}
        }
        signOutFromSupabase();
        const wasAdmin = Boolean(get().user?.isAdmin);
        set({
          user: null,
          activePage: 'home',
          appliedPromoCode: null,
          useCashbackInCheckout: false,
          // Buyurtmalar (PINFL, telefon, manzil) va keshbek tarixi serverda saqlanadi va keyingi kirishda
          // tiklanadi — chiqishda ularni shu qurilmada keyingi foydalanuvchiga qoldirmaymiz
          orders: [],
          cashbackTransactions: [],
        });
        get().addToast(
          get().language === 'ru' ? 'Вы вышли из системы' : 'Tizimdan chiqildi',
          'info'
        );
      },

      updateUserProfile: (updates: Partial<User>) => {
        const currentUser = get().user;
        if (!currentUser) return;
        const updatedUser = { ...currentUser, ...updates };
        set({ user: updatedUser });

        // Supabase bulutli bazasiga to'g'ridan-to'g'ri saqlash
        saveUserProfileToSupabase(updatedUser).catch((e) => {
          console.warn("Supabase saveUserProfile error:", e);
        });

        // Alohida lokal zaxiraga ham ishonchli saqlash
        try {
          if (updatedUser.email) {
            localStorage.setItem(
              `elrizo_user_profile_${updatedUser.email.toLowerCase().trim()}`,
              JSON.stringify(updatedUser)
            );
          }
        } catch (e) {
          console.error("Local storage error:", e);
        }

        get().addToast(
          get().language === 'ru' ? 'Данные профиля успешно сохранены!' : "Profil ma'lumotlari muvaffaqiyatli saqlandi!",
          'success'
        );
      },

      // Supabase Connection Status & Real-time Orders Sync
      supabaseConnected: true,
      initSupabaseCheck: async () => {
        const isOk = await checkSupabaseConnection();
        set({ supabaseConnected: isOk });

        // 0. Server sessiyasini tekshirish: brauzerdagi "user" serverdagi sessiyaga mos bo'lishi shart.
        //    Sessiya yo'q bo'lsa (masalan eski versiyadan qolgan yoki qo'lda o'zgartirilgan localStorage) — chiqarib yuboramiz.
        const localUser = get().user;
        if (localUser) {
          const serverSession = await fetchServerSession();
          if (!serverSession) {
            // Admin sessiyasi tugagan bo'lsa, qurilmada qolgan mijozlar buyurtmalarini ham tozalaymiz
            set(localUser.isAdmin ? { user: null, orders: [] } : { user: null });
          } else {
            const isAdmin = serverSession.role === 'admin';
            if (Boolean(localUser.isAdmin) !== isAdmin || localUser.email?.toLowerCase() !== serverSession.email) {
              set({
                user: { ...localUser, email: serverSession.email, isAdmin, role: isAdmin ? 'admin' : 'user' },
                ...(localUser.isAdmin && !isAdmin ? { orders: [] } : {}),
              });
            }
          }
        }

        if (isOk) {
          try {
            // 1. Orders (faqat admin uchun serverdan keladi; oddiy foydalanuvchida o'z qurilmasidagi buyurtmalar qoladi)
            // Admin — barcha buyurtmalar; mijoz — serverdagi o'z buyurtmalari (qurilmada hali yuborilmagan
            // buyurtmalar bo'lsa, ular ham saqlanib qoladi)
            const isAdminUser = Boolean(get().user?.isAdmin);
            const remoteOrders = get().user ? await fetchOrdersFromSupabase(!isAdminUser) : [];
            if (remoteOrders && remoteOrders.length > 0) {
              if (isAdminUser) {
                set({ orders: remoteOrders });
              } else {
                const known = new Set(remoteOrders.map((o) => o.contractNumber));
                set((state) => ({ orders: [...remoteOrders, ...state.orders.filter((o) => !known.has(o.contractNumber))] }));
              }
            }

            // Buyurtmalar jadvali endi ommaviy emas, shuning uchun realtime o'rniga admin uchun davriy yangilash
            if (typeof window !== 'undefined' && !(window as any).__elrizoOrdersPoll) {
              (window as any).__elrizoOrdersPoll = window.setInterval(async () => {
                if (!get().user?.isAdmin || document.hidden) return;
                const refreshed = await fetchOrdersFromSupabase();
                if (refreshed && refreshed.length > 0) set({ orders: refreshed });
              }, 30_000);
            }

            // 2. Reviews
            const remoteReviews = await fetchReviewsFromSupabase();
            if (remoteReviews && Object.keys(remoteReviews).length > 0) {
              set((state) => ({
                reviews: { ...state.reviews, ...remoteReviews }
              }));
            }

            // 3. Promo Codes
            const remotePromo = get().user?.isAdmin ? await fetchAllPromoCodesAdmin() : await fetchPromoCodesFromSupabase();
            if (remotePromo && remotePromo.length > 0) {
              set({ promoCodes: remotePromo });
            }

            // 4. Agar foydalanuvchi tizimda bo'lsa, profilni yangilash
            const currentUser = get().user;
            if (currentUser?.email) {
              const cloudProfile = await fetchUserProfileFromSupabase(currentUser.email);
              if (cloudProfile) {
                set({ user: { ...currentUser, ...cloudProfile } });
                const history = await fetchMyCashbackHistory();
                if (history) set({ cashbackTransactions: history });
              }
            }

            // 5. Supabase Real-time o'rnatish
            setupSupabaseRealtime({
              onOrdersChange: async () => {
                // Oddiy foydalanuvchi uchun server bo'sh ro'yxat qaytaradi — uning qurilmadagi
                // buyurtmalarini o'chirib yubormaslik uchun faqat admin va bo'sh bo'lmagan javobda yangilaymiz
                if (!get().user?.isAdmin) return;
                const refreshedOrders = await fetchOrdersFromSupabase();
                if (refreshedOrders && refreshedOrders.length > 0) set({ orders: refreshedOrders });
              },
              onProductsChange: async () => {
                const refreshedProducts = await fetchProductsFromSupabase();
                if (refreshedProducts && refreshedProducts.length > 0) {
                  set({ products: refreshedProducts });
                }
              },
              onReviewsChange: async () => {
                const refreshedReviews = await fetchReviewsFromSupabase();
                if (refreshedReviews) {
                  set((state) => ({ reviews: { ...state.reviews, ...refreshedReviews } }));
                }
              },
              onProfilesChange: async () => {
                const u = get().user;
                if (u?.email) {
                  const p = await fetchUserProfileFromSupabase(u.email);
                  if (p) set({ user: { ...u, ...p } });
                }
              }
            });
          } catch (e) {
            console.warn("Supabase full sync warning:", e);
          }
        }
      },

      // Calculator Modal
      calculatorProduct: null,
      isCalculatorOpen: false,
      openCalculator: (product) => set({ calculatorProduct: product, isCalculatorOpen: true }),
      closeCalculator: () => set({ calculatorProduct: null, isCalculatorOpen: false }),

      // Selected City
      selectedCity: 'Toshkent',
      setSelectedCity: (city: string) => set({ selectedCity: city }),
      isCityModalOpen: false,
      openCityModal: () => set({ isCityModalOpen: true }),
      closeCityModal: () => set({ isCityModalOpen: false }),

      // Product Comparison (Taqqoslash)
      comparisonList: [],
      addToComparison: (productId: string) => {
        const { comparisonList, products } = get();
        if (comparisonList.includes(productId)) {
          get().addToast(
            get().language === 'ru' ? 'Этот товар уже добавлен к сравнению' : "Ushbu mahsulot allaqachon taqqoslashga qo'shilgan",
            'info'
          );
          return;
        }
        if (comparisonList.length >= 4) {
          get().addToast(
            get().language === 'ru' ? 'Можно сравнивать максимум 4 товара одновременно' : "Bir vaqtda ko'pi bilan 4 ta mahsulotni taqqoslash mumkin",
            'warning'
          );
          return;
        }
        const product = products.find(p => p.id === productId);
        set({ comparisonList: [...comparisonList, productId] });
        get().addToast(
          get().language === 'ru'
            ? `"${product?.title.slice(0, 25)}..." добавлен к сравнению`
            : `"${product?.title.slice(0, 25)}..." taqqoslashga qo'shildi`,
          'success'
        );
      },
      removeFromComparison: (productId: string) => {
        set((state) => ({
          comparisonList: state.comparisonList.filter((id) => id !== productId),
        }));
      },
      clearComparison: () => set({ comparisonList: [] }),
      isComparisonModalOpen: false,
      openComparisonModal: () => set({ isComparisonModalOpen: true }),
      closeComparisonModal: () => set({ isComparisonModalOpen: false }),

      // Real Customer Reviews (Sharhlar)
      reviews: INITIAL_REVIEWS,
      addReview: (productId: string, reviewData) => {
        const newRev: Review = {
          id: `rev-${Date.now()}`,
          productId,
          userName: reviewData.userName || "Hurmatli Mijoz",
          rating: reviewData.rating,
          comment: reviewData.comment,
          createdAt: new Date().toISOString(),
          verifiedPurchase: true,
          likesCount: 0,
          images: reviewData.images || [],
          status: 'approved',
        };
        set((state) => {
          const currentList = state.reviews[productId] || [];
          return {
            reviews: {
              ...state.reviews,
              [productId]: [newRev, ...currentList],
            },
          };
        });

        // Supabase-ga sharhni saqlash
        saveReviewToSupabase(newRev).catch((e) => {
          console.warn("Supabase saveReview error:", e);
        });

        get().addToast(
          get().language === 'ru' ? 'Ваш отзыв принят и опубликован! Спасибо!' : 'Sharhingiz qabul qilindi va chop etildi! Rahmat!',
          'success'
        );
      },

      deleteReviewAdmin: (productId: string, reviewId: string) => {
        set((state) => {
          const currentList = state.reviews[productId] || [];
          return {
            reviews: {
              ...state.reviews,
              [productId]: currentList.filter(r => r.id !== reviewId),
            },
          };
        });
        deleteReviewFromSupabase(reviewId).catch((e) =>
          console.warn('Supabase deleteReview error:', e)
        );
        get().addToast(
          get().language === 'ru' ? 'Отзыв успешно удалён' : "Sharh muvaffaqiyatli o'chirildi",
          'info'
        );
      },

      // Stock Management
      updateProductStock: (productId: string, newStock: number) => {
        set((state) => ({
          products: state.products.map(p => {
            if (p.id === productId) {
              const stock = Math.max(0, newStock);
              return {
                ...p,
                stockCount: stock,
                inStock: stock > 0,
              };
            }
            return p;
          }),
        }));
        get().addToast(
          get().language === 'ru' ? 'Остаток товара обновлён' : "Tovar qoldig'i yangilandi",
          'success'
        );
      },

      // User Cards & Auto-Debit
      userCards: [
        {
          id: 'card-uzcard-1',
          cardNumber: '8600 •••• •••• 4912',
          cardHolder: "OTABEK JURAYEV",
          expiryDate: '08/28',
          cardType: 'uzcard',
          isAutoDebitEnabled: true,
          isDefault: true,
          balance: 4250000,
        },
        {
          id: 'card-humo-2',
          cardNumber: '9860 •••• •••• 7741',
          cardHolder: "OTABEK JURAYEV",
          expiryDate: '12/29',
          cardType: 'humo',
          isAutoDebitEnabled: false,
          isDefault: false,
          balance: 1890000,
        }
      ],
      addUserCard: (card) => {
        const newCard: UserCard = {
          ...card,
          id: `card-${Date.now()}`,
        };
        set((state) => ({
          userCards: [...state.userCards, newCard],
        }));
        get().addToast(
          get().language === 'ru' ? 'Новая банковская карта успешно привязана!' : 'Yangi bank kartasi muvaffaqiyatli ulandi!',
          'success'
        );
      },
      removeUserCard: (cardId) => {
        set((state) => ({
          userCards: state.userCards.filter(c => c.id !== cardId),
        }));
        get().addToast(
          get().language === 'ru' ? 'Карта удалена из списка' : "Karta ro'yxatdan o'chirildi",
          'info'
        );
      },
      toggleCardAutoDebit: (cardId) => {
        set((state) => ({
          userCards: state.userCards.map(c => 
            c.id === cardId ? { ...c, isAutoDebitEnabled: !c.isAutoDebitEnabled } : c
          ),
        }));
        get().addToast(
          get().language === 'ru' ? 'Статус Auto-debit изменён' : "Auto-debit holati o'zgartirildi",
          'success'
        );
      },

      // Abandoned Cart Modal
      isAbandonedCartOpen: false,
      openAbandonedCart: () => set({ isAbandonedCartOpen: true }),
      closeAbandonedCart: () => set({ isAbandonedCartOpen: false }),

      // Order Tracking (Buyurtmani kuzatish)
      isOrderTrackingOpen: false,
      openOrderTracking: () => set({ isOrderTrackingOpen: true }),
      closeOrderTracking: () => set({ isOrderTrackingOpen: false }),

      // Jamg'arma Karta & Keshbek
      cashbackTransactions: [
        {
          id: 'tx-init-1',
          type: 'earned',
          amount: 150000,
          date: '2026-10-15T12:00:00Z',
          description: "ELRIZO Nasiya xarididan 1% keshbek",
        },
        {
          id: 'tx-init-2',
          type: 'earned',
          amount: 50000,
          date: '2026-10-18T09:30:00Z',
          description: "Do'stni taklif qilganlik uchun referal bonus",
        }
      ],
      useCashbackInCheckout: false,
      setUseCashbackInCheckout: (val: boolean) => set({ useCashbackInCheckout: val }),
      toggleUseCashbackInCheckout: () => set((state) => ({ useCashbackInCheckout: !state.useCashbackInCheckout })),
      getCashbackDiscount: () => {
        const { user, useCashbackInCheckout, getCartTotal } = get();
        if (!useCashbackInCheckout || !user || !user.cashbackBalance) return 0;
        const maxUsable = Math.floor(getCartTotal() * 0.3);
        return Math.min(user.cashbackBalance, maxUsable);
      },
      addCashback: (amount: number, description: string, orderId?: string) => {
        const tx: CashbackTransaction = {
          id: `tx-${Date.now()}`,
          orderId,
          type: 'earned',
          amount,
          date: new Date().toISOString(),
          description,
        };
        set((state) => {
          const currentBal = state.user?.cashbackBalance || 0;
          return {
            cashbackTransactions: [tx, ...state.cashbackTransactions],
            user: state.user ? { ...state.user, cashbackBalance: currentBal + amount } : null,
          };
        });
      },
      spendCashback: (amount: number, description: string, orderId?: string) => {
        const { user } = get();
        if (!user || (user.cashbackBalance || 0) < amount) return false;
        const tx: CashbackTransaction = {
          id: `tx-${Date.now()}`,
          orderId,
          type: 'spent',
          amount,
          date: new Date().toISOString(),
          description,
        };
        set((state) => ({
          cashbackTransactions: [tx, ...state.cashbackTransactions],
          user: state.user ? { ...state.user, cashbackBalance: (state.user.cashbackBalance || 0) - amount } : null,
        }));
        return true;
      },
      isCashbackCardModalOpen: false,
      openCashbackCardModal: () => set({ isCashbackCardModalOpen: true }),
      closeCashbackCardModal: () => set({ isCashbackCardModalOpen: false }),

      // Info & Trust Modals
      infoModalTopic: null,
      openInfoModal: (topic: InfoModalTopic) => set({ infoModalTopic: topic }),
      closeInfoModal: () => set({ infoModalTopic: null }),

      // Toasts
      toasts: [],
      addToast: (message, type = 'info') => {
        const id = `${Date.now()}-${Math.random()}`;
        set((state) => ({ toasts: [...state.toasts, { id, message, type }] }));
        setTimeout(() => {
          get().removeToast(id);
        }, 3500);
      },
      removeToast: (id) => {
        set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
      },

      // Theme (Faqat Light mode - Dark mode butunlay o'chirilgan)
      theme: 'light' as Theme,
      setTheme: (_theme?: Theme) => {
        if (typeof document !== 'undefined') {
          document.documentElement.classList.remove('dark');
        }
        set({ theme: 'light' });
      },
      toggleTheme: () => {
        if (typeof document !== 'undefined') {
          document.documentElement.classList.remove('dark');
        }
        set({ theme: 'light' });
      },

      // Language (UZ/RU faqat O'zbek va Rus tillari, EN butunlay olib tashlangan)
      language: 'uz' as Language,
      setLanguage: (lang: Language) => {
        const safeLang: Language = lang === 'ru' ? 'ru' : 'uz';
        set({ language: safeLang });
        if (typeof document !== 'undefined') {
          document.documentElement.lang = safeLang;
        }
      },
      t: (key: TranslationKey) => getTranslation(get().language, key),
    }),
    {
      name: 'elrizo_store_v3', // Yangi toza kalit (0 dan boshlash uchun)
      storage: createJSONStorage(() => {
        if (typeof window !== 'undefined' && window.localStorage) {
          return window.localStorage;
        }
        return {
          getItem: () => null,
          setItem: () => {},
          removeItem: () => {},
        };
      }),
      onRehydrateStorage: () => (state) => {
        if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
          try {
            localStorage.removeItem('elrizo_nasiya_storage');
            localStorage.removeItem('elrizo_store_v2');
          } catch (e) {}
        }
        if (state) {
          // Ingliz tilini butunlay yo'q qilish: foydalanuvchi brauzerida eski "en" qolgan bo'lsa darhol "uz"ga majburlash
          if ((state as any).language !== 'ru' && (state as any).language !== 'uz') {
            state.language = 'uz';
          }
          if (!state.products || state.products.length === 0) {
            state.products = PRODUCTS;
          } else {
            // Yangilangan original mahsulot rasmlarini va ranglarini xotiradagi tovarlarga zudlik bilan sinxronizatsiya qilish:
            state.products = state.products.map((p) => {
              const fresh = PRODUCTS.find((fp) => fp.id === p.id);
              if (fresh && fresh.images && fresh.images.length > 0) {
                p.images = fresh.images;
                if (fresh.colors) {
                  p.colors = fresh.colors;
                }
              }
              // Narxlar ham katalogdan yangilanadi: server buyurtma summasini katalog narxi bo'yicha
              // tekshiradi, eskirgan narx bilan berilgan buyurtma rad etilardi
              if (fresh) {
                p.price = fresh.price;
                p.originalPrice = fresh.originalPrice;
                p.discountPercentage = fresh.discountPercentage;
                p.storageOptions = fresh.storageOptions;
                p.hasZeroDown = fresh.hasZeroDown;
              }
              return p;
            });
          }
          // Admin tekshiruv uchun ochgan barcha sinov buyurtmalarini bir marta tozalash
          if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
            const hasReset = localStorage.getItem('elrizo_admin_test_orders_cleared_v3');
            if (!hasReset) {
              state.orders = [];
              state.cashbackTransactions = [];
              if (state.user) {
                state.user.scoringLimit = 0;
                state.user.usedLimit = 0;
                state.user.cashbackBalance = 0;
                if (state.user.loyaltyCardNumber) {
                  delete state.user.loyaltyCardNumber;
                }
              }
              localStorage.setItem('elrizo_admin_test_orders_cleared_v3', 'true');
            }
          } else {
            state.orders = [];
          }
          if (state.promoCodes) {
            state.promoCodes = state.promoCodes.map((p: any) => ({ ...p, usageCount: p.usageCount || 0 }));
          }
        }
        if (state?.user) {
          // Saqlangan profil ma'lumotlarini tiklash
          if (state.user.email) {
            try {
              const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(`elrizo_user_profile_${state.user.email.toLowerCase().trim()}`) : null;
              if (raw) {
                const saved = JSON.parse(raw);
                if (saved.fullName) state.user.fullName = saved.fullName;
                if (saved.avatarUrl) state.user.avatarUrl = saved.avatarUrl;
                if (saved.phone) state.user.phone = saved.phone;
                if (saved.address) state.user.address = saved.address;
                if (saved.city) state.user.city = saved.city;
                if (saved.passportOrPinfl) state.user.passportOrPinfl = saved.passportOrPinfl;
                if (typeof saved.cashbackBalance === 'number') state.user.cashbackBalance = saved.cashbackBalance;
                if (typeof saved.scoringLimit === 'number') state.user.scoringLimit = saved.scoringLimit;
                if (typeof saved.usedLimit === 'number') state.user.usedLimit = saved.usedLimit;
              }
            } catch (e) {}
          }
        }
        if (state && (state.language as any) === 'en') {
          state.language = 'uz';
        }
        if (state) {
          state.theme = 'light';
        }
        if (state && typeof document !== 'undefined') {
          document.documentElement.classList.remove('dark');
          if (state.language) {
            document.documentElement.lang = state.language;
          }
        }
      },
      partialize: (state) => ({
        products: state.products,
        cart: state.cart,
        favorites: state.favorites,
        user: state.user,
        orders: state.orders,
        theme: state.theme,
        language: state.language,
        promoCodes: state.promoCodes,
        appliedPromoCode: state.appliedPromoCode,
        usedPromoCodes: state.usedPromoCodes,
        promoUsageByUser: state.promoUsageByUser,
        selectedCity: state.selectedCity,
        comparisonList: state.comparisonList,
        reviews: state.reviews,
        questions: state.questions,
        recentlyViewedIds: state.recentlyViewedIds,
        recentSearches: state.recentSearches,
        notifications: state.notifications,
        cashbackTransactions: state.cashbackTransactions,
        debtorsList: state.debtorsList,
        referredByCode: state.referredByCode,
      }),
    }
  )
);
