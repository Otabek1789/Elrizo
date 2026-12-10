'use client';
import React, { useState, useEffect } from 'react';
import { useNavigate, Navigate, Link } from '@/lib/navigation';
import { motion, AnimatePresence, Variants } from 'framer-motion';
import { 
  Crown, 
  ShieldCheck, 
  Package, 
  Users, 
  DollarSign, 
  Calendar, 
  CheckCircle, 
  XCircle, 
  Clock, 
  Plus, 
  Trash2, 
  ArrowLeft,
  Search,
  Filter,
  TrendingUp,
  TrendingDown,
  FileText,
  LayoutDashboard,
  BarChart3,
  MapPin,
  ChevronRight,
  LogOut,
  Sparkles,
  Layers,
  Activity,
  Globe,
  Compass,
  AlertTriangle,
  AlertCircle,
  Menu,
  ChevronLeft,
  ExternalLink,
  Check,
  RefreshCw,
  Eye,
  X,
  Copy,
  Bell,
  Percent,
  Zap,
  Award,
  Tag,
  Mail,
  CheckCircle2,
  Send,
  Pencil,
  Save,
  CreditCard,
  Key,
  Link2,
  Star,
  Phone,
  MessageSquare
} from 'lucide-react';
import { useStore } from '../store/useStore';
import { formatPrice } from '../utils/calculator';
import { fetchOrdersFromSupabase, fetchServerSession } from '../lib/supabase';
import { sendPaymentReminderSms } from '../lib/smsService';
import { useTranslation } from '../utils/translations';
import { CATEGORIES } from '../data/mockData';
import { Order, Product, PromoCode } from '../types';
import { CustomSelect } from '../components/CustomSelect';
import { testTelegramBotConnection, sendProductToTelegram, TELEGRAM_BOT_USERNAME, TELEGRAM_ADMIN_CHAT_ID } from '../utils/telegramBot';
import { 
  getPaymentMerchantConfig, 
  savePaymentMerchantConfig, 
  createPaymeInvoiceUrl, 
  createClickInvoiceUrl 
} from '../lib/paymentService';

interface RegionCoordinate {
  name: string;
  lat: string;
  lng: string;
  applicationsCount: number;
  totalVolume: number;
  activeRate: string;
  share: number;
}

const BASE_REGIONS = [
  { name: 'Toshkent shahri & viloyati', nameRu: 'г. Ташкент и область', match: ['toshkent', 'tashkent', 'chilonzor', 'yunusobod', 'mirzo ulug\'bek', 'sergeli', 'uchtepa'], lat: '41.2995° N', lng: '69.2401° E' },
  { name: 'Samarqand viloyati', nameRu: 'Самаркандская область', match: ['samarqand', 'samarkand'], lat: '39.6542° N', lng: '66.9597° E' },
  { name: 'Farg\'ona vodiysi (Farg\'ona/Andijon/Namangan)', nameRu: 'Ферганская долина (Фергана/Андижан/Наманган)', match: ['farg\'ona', 'fergana', 'andijon', 'namangan'], lat: '40.3842° N', lng: '71.7843° E' },
  { name: 'Buxoro viloyati', nameRu: 'Бухарская область', match: ['buxoro', 'bukhara'], lat: '39.7681° N', lng: '64.4217° E' },
  { name: 'Qashqadaryo & Surxondaryo', nameRu: 'Кашкадарья и Сурхандарья', match: ['qashqadaryo', 'surxondaryo', 'qarshi', 'termiz'], lat: '38.8606° N', lng: '65.7891° E' },
  { name: 'Xorazm & Qoraqalpog\'iston', nameRu: 'Хорезм и Каракалпакстан', match: ['xorazm', 'urganch', 'nukus', 'qoraqalpog\'iston'], lat: '41.5562° N', lng: '60.6313° E' },
];

const MONTHS_UZ = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentyabr', 'Oktyabr', 'Noyabr', 'Dekabr'];
const MONTHS_RU = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];

const containerVariants: Variants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: {
      staggerChildren: 0.08,
    },
  },
};

const itemVariants: Variants = {
  hidden: { opacity: 0, y: 18, scale: 0.98 },
  show: { 
    opacity: 1, 
    y: 0, 
    scale: 1, 
    transition: { type: 'spring', stiffness: 350, damping: 25 } 
  },
};

interface ChartPoint {
  month: string;
  cx: number;
  cy: number;
  volume: string;
  growth: string;
}

interface ChartDataset {
  subtitle: { uz: string; ru: string; en: string };
  growth: string;
  linePoints: string;
  areaPoints: string;
  points: {
    label: { uz: string; ru: string; en: string };
    cx: number;
    cy: number;
    volume: { uz: string; ru: string; en: string };
    growth: string;
  }[];
}

const TIMEFRAME_LABELS: Record<'1m' | '6m' | '1y', { uz: string; ru: string; en: string }> = {
  '1m': { uz: '1 Oy', ru: '1 Мес', en: '1M' },
  '6m': { uz: '6 Oy', ru: '6 Мес', en: '6M' },
  '1y': { uz: '1 Yil', ru: '1 Год', en: '1Y' },
};

// DB'dan kelgan buyurtmalarda totalPrice null/string bo'lishi mumkin — NaN oldini olish
const safeAmount = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const getDynamicChartDataset = (allOrders: Order[], timeframe: '1m' | '6m' | '1y', language: string): ChartDataset => {
  // Tanlangan davr (1 oy / 6 oy / 1 yil) bo'yicha filtr; bekor qilingan buyurtmalar hajmga kirmaydi
  const monthsBack = timeframe === '1m' ? 1 : timeframe === '6m' ? 6 : 12;
  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - monthsBack);
  const orders = allOrders.filter((o) => {
    if (o.status === 'cancelled') return false;
    if (!o.createdAt) return true;
    const d = new Date(o.createdAt);
    return isNaN(d.getTime()) || d >= cutoff;
  });
  const totalVolume = orders.reduce((sum, o) => sum + safeAmount(o.totalPrice), 0);

  if (orders.length === 0 || totalVolume === 0) {
    return {
      subtitle: {
        uz: "Hozircha xaridlar amalga oshirilmagan (0 so'm)",
        ru: "Покупок пока не совершено (0 сум)",
        en: "No purchases made yet (0 UZS)",
      },
      growth: "0%",
      linePoints: "50,220 240,220 440,220 650,220",
      areaPoints: "50,220 50,220 240,220 440,220 650,220 650,220",
      points: [
        { label: { uz: "1-davr", ru: "1-период", en: "P1" }, cx: 50, cy: 220, volume: { uz: "0 so'm", ru: "0 сум", en: "0 UZS" }, growth: "0%" },
        { label: { uz: "2-davr", ru: "2-период", en: "P2" }, cx: 240, cy: 220, volume: { uz: "0 so'm", ru: "0 сум", en: "0 UZS" }, growth: "0%" },
        { label: { uz: "3-davr", ru: "3-период", en: "P3" }, cx: 440, cy: 220, volume: { uz: "0 so'm", ru: "0 сум", en: "0 UZS" }, growth: "0%" },
        { label: { uz: "Hozirgi", ru: "Текущий", en: "Current" }, cx: 650, cy: 220, volume: { uz: "0 so'm", ru: "0 сум", en: "0 UZS" }, growth: "0%" },
      ],
    };
  }

  const orderCount = orders.length;
  const growthRate = `+${Math.min(100, orderCount * 20)}%`;
  const formattedVol = `${(totalVolume / 1000000).toFixed(1)} mln`;
  return {
    subtitle: {
      uz: `Jami rasmiylashtirilgan ${orderCount} ta ariza (${(totalVolume / 1000000).toFixed(1)} mln so'm)`,
      ru: `Всего оформлено ${orderCount} заявок (${(totalVolume / 1000000).toFixed(1)} млн сум)`,
      en: `Total processed ${orderCount} orders (${(totalVolume / 1000000).toFixed(1)}M UZS)`,
    },
    growth: growthRate,
    linePoints: "50,200 240,160 440,110 650,60",
    areaPoints: "50,220 50,200 240,160 440,110 650,60 650,220",
    points: [
      { label: { uz: "Boshlang'ich", ru: "Старт", en: "Start" }, cx: 50, cy: 200, volume: { uz: "0 so'm", ru: "0 сум", en: "0 UZS" }, growth: "0%" },
      { label: { uz: "Arizalar", ru: "Заявки", en: "Orders" }, cx: 240, cy: 160, volume: { uz: `${Math.round(totalVolume * 0.35 / 1000000)} mln`, ru: `${Math.round(totalVolume * 0.35 / 1000000)} млн`, en: `${Math.round(totalVolume * 0.35 / 1000000)}M` }, growth: "+35%" },
      { label: { uz: "Tasdiqlangan", ru: "Одобрено", en: "Approved" }, cx: 440, cy: 110, volume: { uz: `${Math.round(totalVolume * 0.75 / 1000000)} mln`, ru: `${Math.round(totalVolume * 0.75 / 1000000)} млн`, en: `${Math.round(totalVolume * 0.75 / 1000000)}M` }, growth: "+75%" },
      { label: { uz: "Jami", ru: "Всего", en: "Total" }, cx: 650, cy: 60, volume: { uz: formattedVol, ru: formattedVol, en: formattedVol }, growth: growthRate },
    ],
  };
};

export const AdminPanel: React.FC = () => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { 
    user, 
    orders, 
    updateOrderStatus, 
    deleteOrder, 
    clearAllOrders,
    products, 
    addProduct, 
    updateProduct,
    deleteProduct,
    updateProductStock,
    reviews,
    deleteReviewAdmin,
    questions,
    answerProductQuestion,
    deleteProductQuestion,
    fetchProductsFromCloud,
    logoutUser,
    addToast,
    theme,
    language,
    setLanguage,
    promoCodes,
    addPromoCode,
    togglePromoCode,
    deletePromoCode,
    debtorsList,
    markDebtorPaid,
    updateDebtorSmsSent,
    processAutoDebitBatch
  } = useStore();

  const [activeSection, setActiveSection] = useState<'dashboard' | 'applications' | 'debtors' | 'reviews' | 'analytics' | 'products' | 'telegram' | 'promos' | 'coordinates' | 'customers' | 'payments'>('dashboard');
  const [isSendingBulkSms, setIsSendingBulkSms] = useState(false);
  const [isProcessingAutoDebit, setIsProcessingAutoDebit] = useState(false);
  const [questionDrafts, setQuestionDrafts] = useState<Record<string, string>>({});
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | Order['status']>('all');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [copiedRegion, setCopiedRegion] = useState<string | null>(null);
  const [activeChartPoint, setActiveChartPoint] = useState<ChartPoint | null>(null);
  const [chartTimeframe, setChartTimeframe] = useState<'1m' | '6m' | '1y'>('1y');

  // To'lov tizimlari sozlamalari (Payme & Click)
  const [paymeMerchantId, setPaymeMerchantId] = useState('');
  const [paymeKey, setPaymeKey] = useState('');
  const [clickServiceId, setClickServiceId] = useState('');
  const [clickMerchantId, setClickMerchantId] = useState('');
  const [clickSecretKey, setClickSecretKey] = useState('');
  const [copiedWebhook, setCopiedWebhook] = useState<string | null>(null);

  useEffect(() => {
    const config = getPaymentMerchantConfig();
    setPaymeMerchantId(config.paymeMerchantId || '');
    setPaymeKey(config.paymeKey || '');
    setClickServiceId(config.clickServiceId || '');
    setClickMerchantId(config.clickMerchantId || '');
    setClickSecretKey(config.clickSecretKey || '');
  }, []);

  const handleSavePaymentConfig = () => {
    savePaymentMerchantConfig({
      paymeMerchantId: paymeMerchantId.trim(),
      paymeKey: paymeKey.trim(),
      clickServiceId: clickServiceId.trim(),
      clickMerchantId: clickMerchantId.trim(),
      clickSecretKey: clickSecretKey.trim(),
    });
    addToast(language === 'ru' ? 'Настройки Payme и Click сохранены!' : "Payme va Click to'lov sozlamalari saqlandi!", 'success');
  };

  const handleCopyWebhook = (url: string, key: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(url);
      setCopiedWebhook(key);
      addToast(language === 'ru' ? 'Webhook URL скопирован!' : 'Webhook manzili nusxalandi!', 'info');
      setTimeout(() => setCopiedWebhook(null), 2500);
    }
  };

  // Mahsulotni tahrirlash (Edit Product) holati (Supabase integratsiyasi)
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editOriginalPrice, setEditOriginalPrice] = useState('');
  const [editCategoryId, setEditCategoryId] = useState('');
  const [editImage, setEditImage] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editHasZeroDown, setEditHasZeroDown] = useState(true);
  const [editInStock, setEditInStock] = useState(true);
  const [isSavingProduct, setIsSavingProduct] = useState(false);
  const [isSyncingProducts, setIsSyncingProducts] = useState(false);

  const handleStartEditProduct = (p: Product) => {
    setEditingProduct(p);
    setEditTitle(p.title || '');
    setEditPrice(String(p.price ?? ''));
    setEditOriginalPrice(p.originalPrice ? p.originalPrice.toString() : '');
    setEditCategoryId(p.categoryId);
    setEditImage(p.images?.[0] || '');
    setEditDescription(p.description || '');
    setEditHasZeroDown(p.hasZeroDown !== false);
    setEditInStock(p.inStock !== false);
  };

  const handleSaveEditedProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;
    if (!editTitle.trim()) {
      addToast(language === 'ru' ? 'Введите название товара!' : 'Mahsulot nomini kiriting!', 'warning');
      return;
    }
    const priceNum = Number(editPrice.replace(/\D/g, '')) || 0;
    if (priceNum <= 0) {
      addToast(language === 'ru' ? 'Укажите корректную цену товара!' : "Mahsulot narxini to'g'ri kiriting!", 'warning');
      return;
    }
    const origDigits = editOriginalPrice.replace(/\D/g, '');
    const origPriceNum = origDigits ? Number(origDigits) : undefined;
    if (origPriceNum !== undefined && origPriceNum <= priceNum) {
      addToast(language === 'ru' ? 'Старая цена должна быть больше текущей цены (или оставьте поле пустым)' : "Asl narx joriy narxdan katta bo'lishi kerak (yoki bo'sh qoldiring)", 'warning');
      return;
    }
    const cat = CATEGORIES.find(c => c.id === editCategoryId) || CATEGORIES[0];

    setIsSavingProduct(true);
    try {
      await updateProduct(editingProduct.id, {
        title: editTitle.trim(),
        price: priceNum,
        originalPrice: origPriceNum,
        discountPercentage: origPriceNum && origPriceNum > priceNum ? Math.round(((origPriceNum - priceNum) / origPriceNum) * 100) : undefined,
        categoryId: cat.id,
        categoryName: cat.name,
        images: editImage.trim() ? [editImage.trim(), ...((editingProduct.images || []).slice(1))] : (editingProduct.images || []),
        description: editDescription.trim(),
        hasZeroDown: editHasZeroDown,
        inStock: editInStock,
      });
      setEditingProduct(null);
    } catch (err) {
      console.warn('updateProduct error:', err);
      addToast(language === 'ru' ? 'Не удалось сохранить товар' : "Mahsulotni saqlab bo'lmadi", 'error');
    } finally {
      setIsSavingProduct(false);
    }
  };

  const handleSyncProductsFromCloud = async () => {
    setIsSyncingProducts(true);
    try {
      await fetchProductsFromCloud();
      addToast(language === 'ru' ? 'Товары синхронизированы с Supabase!' : 'Mahsulotlar Supabase bilan sinxronlashtirildi!', 'success');
    } catch {
      addToast(language === 'ru' ? 'Ошибка синхронизации' : 'Sinxronizatsiyada xatolik', 'error');
    } finally {
      setIsSyncingProducts(false);
    }
  };

  // Telegram Bot test va tovar post qilish holatlari
  const [isTestingTelegram, setIsTestingTelegram] = useState(false);
  const [telegramTestResult, setTelegramTestResult] = useState<{ success: boolean; message: string } | null>(null);

  // Telegram Post Workspace holatlari
  const [selectedTelegramProductId, setSelectedTelegramProductId] = useState<string>('');
  const [telegramCustomTitle, setTelegramCustomTitle] = useState('iPhone 16 Pro Max 256GB');
  const [telegramCustomPrice, setTelegramCustomPrice] = useState('16500000');
  const [telegramCustomImage, setTelegramCustomImage] = useState('https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=800');
  const [telegramCustomNote, setTelegramCustomNote] = useState("0-0-12 Boshlang'ich to'lovsiz Nasiya! 1 yil rasmiy kafolat.");
  const [telegramTargetChat, setTelegramTargetChat] = useState(TELEGRAM_ADMIN_CHAT_ID);
  const [telegramSearchQuery, setTelegramSearchQuery] = useState('');
  const [isPostingTelegram, setIsPostingTelegram] = useState(false);
  const [sendingProductId, setSendingProductId] = useState<string | null>(null);
  const [newProductPostToTelegram, setNewProductPostToTelegram] = useState(false);

  const handleTestTelegram = async () => {
    setIsTestingTelegram(true);
    setTelegramTestResult(null);
    let res: { success: boolean; message: string };
    try {
      res = await testTelegramBotConnection();
    } catch (err) {
      console.warn('Telegram test error:', err);
      res = { success: false, message: language === 'ru' ? 'Ошибка подключения к Telegram' : "Telegramga ulanishda xatolik" };
    } finally {
      setIsTestingTelegram(false);
    }
    setTelegramTestResult(res);
    if (res.success) {
      addToast(res.message, 'success');
    } else {
      addToast(res.message, 'error');
    }
  };

  const handleSelectProductForTelegram = (p: Product) => {
    setSelectedTelegramProductId(p.id);
    setTelegramCustomTitle(p.title);
    setTelegramCustomPrice(String(p.price ?? ''));
    setTelegramCustomImage(p.images?.[0] || '');
    setTelegramCustomNote(p.hasZeroDown ? "0-0-12 Boshlang'ich to'lovsiz Nasiya! Rasmiy kafolat bilan." : "");
    addToast(language === 'ru' ? `«${p.title}» выбран! Можно опубликовать в Telegram.` : `«${p.title}» tanlandi! Ko'rinishini tekshirib Telegramga tashlashingiz mumkin.`, 'info');
  };

  const handleQuickSendToTelegram = async (p: Product) => {
    if (sendingProductId) return;
    setSendingProductId(p.id);
    let res: { success: boolean; message: string };
    try {
      res = await sendProductToTelegram(p, {
        isMarketingPost: true,
        chatId: telegramTargetChat.trim() || TELEGRAM_ADMIN_CHAT_ID,
      });
    } catch (err) {
      console.warn('Telegram send error:', err);
      res = { success: false, message: language === 'ru' ? 'Не удалось отправить в Telegram' : "Telegramga yuborib bo'lmadi" };
    } finally {
      setSendingProductId(null);
    }
    if (res.success) {
      addToast(res.message, 'success');
    } else {
      addToast(res.message, 'error');
    }
  };

  const handlePublishToTelegram = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!telegramCustomTitle.trim()) {
      addToast(language === 'ru' ? 'Введите название товара!' : 'Mahsulot nomini kiriting!', 'warning');
      return;
    }
    const priceNum = Number(telegramCustomPrice.replace(/\D/g, '')) || 0;
    if (priceNum <= 0) {
      addToast(language === 'ru' ? 'Укажите корректную цену товара!' : "Mahsulot narxini to'g'ri kiriting!", 'warning');
      return;
    }

    if (isPostingTelegram) return;
    setIsPostingTelegram(true);
    const existing = products.find(p => p.id === selectedTelegramProductId);
    const prod: Product = existing ? {
      ...existing,
      title: telegramCustomTitle,
      price: priceNum,
      images: telegramCustomImage ? [telegramCustomImage, ...(existing.images || []).slice(1)] : (existing.images || []),
    } : {
      id: `prod-${Date.now()}`,
      title: telegramCustomTitle,
      slug: telegramCustomTitle.toLowerCase().replace(/\s+/g, '-'),
      price: priceNum,
      rating: 5.0,
      reviewsCount: 1,
      images: [telegramCustomImage || '/products/prod-001.webp'],
      categoryId: CATEGORIES[0].id,
      categoryName: CATEGORIES[0].name,
      inStock: true,
      stockCount: 10,
      hasZeroDown: true,
      maxMonths: 24,
      specs: {},
      description: telegramCustomNote || '',
      sku: `ELR-${Date.now().toString().slice(-4)}`
    };

    let res: { success: boolean; message: string };
    try {
      res = await sendProductToTelegram(prod, {
        isMarketingPost: true,
        price: priceNum,
        chatId: telegramTargetChat.trim() || TELEGRAM_ADMIN_CHAT_ID,
        customNote: telegramCustomNote.trim() || undefined,
      });
    } catch (err) {
      console.warn('Telegram publish error:', err);
      res = { success: false, message: language === 'ru' ? 'Не удалось отправить в Telegram' : "Telegramga yuborib bo'lmadi" };
    } finally {
      setIsPostingTelegram(false);
    }
    if (res.success) {
      addToast(language === 'ru' ? `«${telegramCustomTitle}» успешно опубликован в Telegram!` : `«${telegramCustomTitle}» Telegramga muvaffaqiyatli joylandi!`, 'success');
    } else {
      addToast(res.message, 'error');
    }
  };

  // Promokod qo'shish formasi
  const [newPromo, setNewPromo] = useState({
    code: '',
    discountType: 'percentage' as 'percentage' | 'fixed',
    discountValue: '',
    description: '',
  });
  const [isAddPromoModalOpen, setIsAddPromoModalOpen] = useState(false);

  // Live real-time digital clock (hydration-safe)
  const [currentTime, setCurrentTime] = useState<string>('--:--:--');

  useEffect(() => {
    const updateClock = () => {
      const d = new Date();
      setCurrentTime(d.toLocaleTimeString('uz-UZ', { hour12: false }));
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, []);

  // Yangi tovar formasi
  const [newProduct, setNewProduct] = useState({
    title: '',
    price: '',
    originalPrice: '',
    categoryId: CATEGORIES[0].id,
    image: '/products/prod-001.webp',
    hasZeroDown: true,
    maxMonths: 24 as 3 | 6 | 12 | 24,
    description: '',
  });
  const [isCreatingProduct, setIsCreatingProduct] = useState(false);

  // SSR va brauzerdagi birinchi render bir xil bo'lishi uchun (user/language localStorage'dan keladi)
  const [hasMounted, setHasMounted] = useState(false);
  useEffect(() => {
    setHasMounted(true);
    // Mobil ekranda 280px sidebar kontentni deyarli to'liq yopib qo'yadi — sukut bo'yicha yig'ilgan holda
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setIsSidebarCollapsed(true);
    }
  }, []);

  // Faqat administratorlar uchun xavfsizlik tekshiruvi.
  // Brauzerdagi user.isAdmin faqat interfeys uchun; haqiqiy ruxsat — serverdagi imzolangan sessiya.
  const isAuthorizedAdmin = !!user && !!user.isAdmin;

  useEffect(() => {
    if (!isAuthorizedAdmin) {
      navigate('/login', { replace: true });
      return;
    }
    let cancelled = false;
    fetchServerSession().then((session) => {
      if (cancelled) return;
      if (!session || session.role !== 'admin') {
        useStore.setState({ user: null });
        navigate('/login', { replace: true });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isAuthorizedAdmin, navigate]);

  useEffect(() => {
    if (!isAuthorizedAdmin) return;
    let isMounted = true;
    fetchOrdersFromSupabase().then((remoteOrders) => {
      if (isMounted && remoteOrders && remoteOrders.length > 0) {
        const localOrders = useStore.getState().orders;
        const merged = [...remoteOrders];
        for (const local of localOrders) {
          if (!merged.some(m => (m.contractNumber && m.contractNumber === local.contractNumber) || m.id === local.id)) {
            merged.push(local);
          }
        }
        useStore.setState({ orders: merged });
      }
    }).catch(err => {
      console.warn("Auto-syncing orders from Supabase:", err);
    });
    return () => { isMounted = false; };
  }, [isAuthorizedAdmin]);

  // Barcha hooklar chaqirilgandan keyin xavfsizlik ekrani (Rules of Hooks ga 100% mos)
  if (!hasMounted) {
    return <div className="min-h-screen bg-[#F8F9FA] dark:bg-slate-900" />;
  }

  if (!isAuthorizedAdmin) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 bg-[#F8F9FA] dark:bg-slate-900 text-center">
        <div className="w-16 h-16 rounded-3xl bg-purple-100 dark:bg-purple-950/60 text-uzum-primary dark:text-purple-300 flex items-center justify-center mb-4">
          <ShieldCheck className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-black text-gray-900 dark:text-white mb-2">
          {language === 'ru' ? 'Требуется вход администратора' : 'Administrator sifatida kirish talab qilinadi'}
        </h2>
        <p className="text-sm text-gray-500 dark:text-slate-400 max-w-sm mb-6">
          {language === 'ru' 
            ? 'Вы вышли из системы. Пожалуйста, войдите снова.' 
            : "Siz tizimdan chiqqansiz. Qayta kirish uchun Login sahifasiga o'ting."}
        </p>
        <Link
          to="/login"
          className="px-6 py-3 rounded-2xl bg-uzum-primary hover:bg-[#520080] text-white font-extrabold text-sm shadow-lg shadow-purple-500/25 transition-all no-underline inline-block"
        >
          {language === 'ru' ? 'Перейти на страницу входа' : "Kirish sahifasiga o'tish"}
        </Link>
      </div>
    );
  }

  // Hisob-kitoblar (Real buyurtmalar va Supabase arizalariga asoslangan)
  const totalOrdersCount = orders.length;
  // Bekor qilingan buyurtmalar portfel/tushum hisobiga kirmaydi
  const activeOrders = orders.filter((o) => o.status !== 'cancelled');
  const totalOrdersAmount = activeOrders.reduce((sum, o) => sum + safeAmount(o.totalPrice), 0);
  const totalMonthlyIncome = activeOrders.reduce((sum, o) => sum + safeAmount(o.monthlyPayment), 0);

  // Oxirgi 6 oy bo'yicha bitimlar hajmi (analitika grafigi uchun)
  const last6Months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - (5 - i));
    const key = d.getMonth();
    const year = d.getFullYear();
    const sum = activeOrders.reduce((acc, o) => {
      if (!o.createdAt) return acc;
      const od = new Date(o.createdAt);
      return od.getMonth() === key && od.getFullYear() === year ? acc + safeAmount(o.totalPrice) : acc;
    }, 0);
    return { key, year, sum };
  });
  const last6MonthsTotal = last6Months.reduce((s, m) => s + m.sum, 0);
  const last6MonthsMax = Math.max(0, ...last6Months.map((m) => m.sum));

  // Muddatlar taqsimoti (Real tanlangan muddatlar foizi)
  const count12 = orders.filter((o) => o.installmentMonths === 12).length;
  const count24 = orders.filter((o) => o.installmentMonths === 24).length;
  const count6 = orders.filter((o) => o.installmentMonths === 6).length;
  const count3 = orders.filter((o) => o.installmentMonths === 3).length;

  const pct12 = totalOrdersCount > 0 ? Math.round((count12 / totalOrdersCount) * 100) : 0;
  const pct24 = totalOrdersCount > 0 ? Math.round((count24 / totalOrdersCount) * 100) : 0;
  const pct6 = totalOrdersCount > 0 ? Math.round((count6 / totalOrdersCount) * 100) : 0;
  const pct3 = totalOrdersCount > 0 ? Math.round((count3 / totalOrdersCount) * 100) : 0;

  // Skoring taqsimoti
  const highScoringCount = orders.filter((o) => (o.scoringScore || 750) >= 750).length;
  const midScoringCount = orders.filter((o) => (o.scoringScore || 750) >= 600 && (o.scoringScore || 750) < 750).length;
  const lowScoringCount = orders.filter((o) => (o.scoringScore || 750) < 600).length;

  const pctHighScoring = totalOrdersCount > 0 ? Math.round((highScoringCount / totalOrdersCount) * 100) : 0;
  const pctMidScoring = totalOrdersCount > 0 ? Math.round((midScoringCount / totalOrdersCount) * 100) : 0;
  const pctLowScoring = totalOrdersCount > 0 ? Math.round((lowScoringCount / totalOrdersCount) * 100) : 0;

  // Viloyatlar bo'yicha dinamik xaritalash
  const dynamicRegions: RegionCoordinate[] = BASE_REGIONS.map((reg) => {
    const matching = activeOrders.filter((o) => {
      const searchStr = (o.deliveryAddress || '').toLowerCase();
      return reg.match.some((m) => searchStr.includes(m));
    });
    const count = matching.length;
    const vol = matching.reduce((sum, o) => sum + safeAmount(o.totalPrice), 0);
    const share = totalOrdersAmount > 0 ? Math.round((vol / totalOrdersAmount) * 100) : 0;
    return {
      name: language === 'ru' ? reg.nameRu : reg.name,
      lat: reg.lat,
      lng: reg.lng,
      applicationsCount: count,
      totalVolume: vol,
      activeRate: count > 0 ? '100%' : '0%',
      share,
    };
  });

  // Dinamik grafik
  const currentChartData = getDynamicChartDataset(orders, chartTimeframe, language);

  // Webhook manzillari joriy domendan olinadi (localhost'da esa production domeni ko'rsatiladi —
  // to'lov tizimlari localhost'ga murojaat qila olmaydi)
  const PRODUCTION_ORIGIN = 'https://elrizonasiya.vercel.app';
  const siteOrigin = typeof window !== 'undefined' && !/^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?$/.test(window.location.origin)
    ? window.location.origin
    : PRODUCTION_ORIGIN;
  const paymeWebhookUrl = `${siteOrigin}/api/payment/payme`;
  const clickWebhookUrl = `${siteOrigin}/api/payment/click`;

  // Filtr
  const searchQuery = searchFilter.trim().toLowerCase();
  // Telefon qidiruvi: "+998 90 123" va "99890123" bir xil topilsin
  const searchDigits = /^[\d\s+()-]+$/.test(searchQuery) ? searchQuery.replace(/\D/g, '') : '';
  const filteredOrders = orders.filter((o) => {
    const matchesSearch = !searchQuery ||
      (o.customerName || '').toLowerCase().includes(searchQuery) ||
      (o.contractNumber || '').toLowerCase().includes(searchQuery) ||
      String(o.id || '').toLowerCase().includes(searchQuery) ||
      (o.customerPhone || '').toLowerCase().includes(searchQuery) ||
      (!!searchDigits && (o.customerPhone || '').replace(/\D/g, '').includes(searchDigits));
    const matchesStatus = statusFilter === 'all' || o.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreatingProduct) return;
    const title = newProduct.title.trim();
    if (!title) {
      addToast(language === 'ru' ? 'Введите название товара!' : 'Mahsulot nomini kiriting!', 'warning');
      return;
    }

    const numericPrice = Number(newProduct.price.replace(/\D/g, '')) || 0;
    if (numericPrice <= 0) {
      addToast(language === 'ru' ? 'Укажите корректную цену товара!' : "Mahsulot narxini to'g'ri kiriting!", 'warning');
      return;
    }
    const origDigits = newProduct.originalPrice.replace(/\D/g, '');
    const numericOriginalPrice = origDigits ? Number(origDigits) : undefined;
    if (numericOriginalPrice !== undefined && numericOriginalPrice <= numericPrice) {
      addToast(language === 'ru' ? 'Старая цена должна быть больше текущей цены (или оставьте поле пустым)' : "Eski narx joriy narxdan katta bo'lishi kerak (yoki bo'sh qoldiring)", 'warning');
      return;
    }
    if (!newProduct.image.trim()) {
      addToast(language === 'ru' ? 'Укажите ссылку на фото товара!' : 'Mahsulot rasmi havolasini kiriting!', 'warning');
      return;
    }
    const category = CATEGORIES.find(c => c.id === newProduct.categoryId) || CATEGORIES[0];

    const productObj: Product = {
      id: `prod-${Date.now()}`,
      sku: `ELR-${Date.now().toString().slice(-4)}`,
      title,
      slug: title.toLowerCase().replace(/\s+/g, '-'),
      price: numericPrice,
      originalPrice: numericOriginalPrice,
      discountPercentage: numericOriginalPrice ? Math.round(((numericOriginalPrice - numericPrice) / numericOriginalPrice) * 100) : undefined,
      rating: 5.0,
      reviewsCount: 1,
      images: [newProduct.image.trim()],
      categoryId: category.id,
      categoryName: category.name,
      inStock: true,
      stockCount: 10,
      isBestSeller: true,
      hasZeroDown: newProduct.hasZeroDown,
      maxMonths: newProduct.maxMonths,
      specs: {
        'Kafolat': '1 yil rasmiy kafolat',
        'Holati': 'Yangi, original',
      },
      description: newProduct.description || 'Elrizo Nasiya Savdo orqali 0% boshlang\'ich to\'lov bilan rasmiylashtiring.',
      deliveryDays: 1,
    };

    setIsCreatingProduct(true);
    try {
      await addProduct(productObj);
    } catch (err) {
      console.warn('addProduct error:', err);
      addToast(language === 'ru' ? 'Не удалось добавить товар' : "Mahsulotni qo'shib bo'lmadi", 'error');
      return;
    } finally {
      setIsCreatingProduct(false);
    }
    addToast(language === 'ru' ? `Товар «${title}» успешно добавлен!` : `${title} mahsuloti muvaffaqiyatli qo'shildi!`, 'success');

    if (newProductPostToTelegram) {
      sendProductToTelegram(productObj, {
        isMarketingPost: true,
        chatId: telegramTargetChat.trim() || TELEGRAM_ADMIN_CHAT_ID,
      }).then((res) => {
        if (!res.success) addToast(res.message, 'error');
      }).catch((err) => {
        console.warn('Telegram send error:', err);
        addToast(language === 'ru' ? 'Не удалось отправить в Telegram' : "Telegramga yuborib bo'lmadi", 'error');
      });
    }

    setNewProduct({
      title: '',
      price: '',
      originalPrice: '',
      categoryId: CATEGORIES[0].id,
      image: '/products/prod-001.webp',
      hasZeroDown: true,
      maxMonths: 24,
      description: '',
    });
  };

  const handleCreatePromo = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = newPromo.code.trim().toUpperCase();
    const val = Number(newPromo.discountValue);
    if (!cleanCode || !val || isNaN(val) || val <= 0) {
      addToast(language === 'ru' ? 'Заполните код и сумму скидки корректно' : "Promokod kodi va qiymatini to'g'ri kiriting", 'warning');
      return;
    }
    if (newPromo.discountType === 'percentage' && val > 100) {
      addToast(language === 'ru' ? 'Процент скидки не может превышать 100%' : "Chegirma foizi 100% dan oshmasligi kerak", 'warning');
      return;
    }
    if (promoCodes.some((p) => (p.code || '').toUpperCase() === cleanCode)) {
      addToast(language === 'ru' ? `Промокод ${cleanCode} уже существует` : `${cleanCode} promokodi allaqachon mavjud`, 'warning');
      return;
    }

    const promoObj: PromoCode = {
      id: `promo-${Date.now()}`,
      code: cleanCode,
      discountType: newPromo.discountType,
      discountValue: val,
      description: newPromo.description.trim() || `${cleanCode} maxsus aksiyasi`,
      isActive: true,
      usageCount: 0,
    };

    // Muvaffaqiyat/xatolik toast'ini store server javobidan keyin o'zi ko'rsatadi
    addPromoCode(promoObj);
    setNewPromo({
      code: '',
      discountType: 'percentage',
      discountValue: '',
      description: '',
    });
    setIsAddPromoModalOpen(false);
  };

  const getStatusLabel = (status: Order['status']): string => {
    const labels: Record<Order['status'], [string, string]> = {
      pending: ['Kutilmoqda', 'Ожидание'],
      scoring_approved: ['Tasdiqlangan', 'Одобрено'],
      processing: ['Jarayonda', 'В обработке'],
      delivered: ['Yetkazildi', 'Доставлено'],
      paid: ["To'langan", 'Оплачено'],
      cancelled: ['Bekor qilingan', 'Отменено'],
    };
    const pair = labels[status];
    return pair ? (language === 'ru' ? pair[1] : pair[0]) : String(status);
  };

  const handleCopyGps = (name: string, lat: string, lng: string) => {
    navigator.clipboard?.writeText(`${lat}, ${lng}`);
    setCopiedRegion(name);
    addToast(language === 'ru' ? `GPS-координаты ${name} скопированы!` : `${name} GPS koordinatasi nusxalandi!`, 'info');
    setTimeout(() => setCopiedRegion(null), 2000);
  };

  interface NavItem {
    id: 'dashboard' | 'applications' | 'debtors' | 'reviews' | 'analytics' | 'products' | 'telegram' | 'promos' | 'coordinates' | 'customers' | 'payments';
    labelUz: string;
    labelRu: string;
    labelEn: string;
    icon: any;
    count?: number;
    iconColor?: string;
  }

  interface NavSection {
    titleUz: string;
    titleRu: string;
    titleEn: string;
    items: NavItem[];
  }

  const navSections: NavSection[] = [
    {
      titleUz: 'Boshqaruv',
      titleRu: 'Управление',
      titleEn: 'Management',
      items: [
        { id: 'dashboard', labelUz: 'Dashboard Overview', labelRu: 'Дашборд', labelEn: 'Dashboard', icon: LayoutDashboard },
        { id: 'applications', labelUz: 'Nasiya Arizalari', labelRu: 'Заявки', labelEn: 'Applications', icon: FileText, count: orders.length },
        { id: 'debtors', labelUz: "Debitorlik & To'lovlar", labelRu: 'Дебиторка и Платежи', labelEn: 'Debtors & Billing', icon: Calendar, iconColor: 'text-rose-500', count: debtorsList.filter(d => d.status === 'overdue').length },
        { id: 'analytics', labelUz: 'Grafikalar & Tahlil', labelRu: 'Аналитика', labelEn: 'Analytics', icon: BarChart3 },
      ],
    },
    {
      titleUz: 'Katalog & Savdo',
      titleRu: 'Каталог и продажи',
      titleEn: 'Catalog & Sales',
      items: [
        { id: 'products', labelUz: 'Mahsulotlar Bazasi', labelRu: 'Товары', labelEn: 'Products', icon: Package, count: products.length },
        { id: 'reviews', labelUz: 'Sharhlar Moderatsiyasi', labelRu: 'Отзывы клиентов', labelEn: 'Reviews Moderation', icon: Star, iconColor: 'text-amber-500' },
        { id: 'telegram', labelUz: 'Telegram Post', labelRu: 'Пост в Телеграм', labelEn: 'Telegram Post', icon: Send, iconColor: 'text-sky-500' },
        { id: 'promos', labelUz: 'Promokodlar', labelRu: 'Промокоды', labelEn: 'Promo Codes', icon: Tag, count: promoCodes.length },
        { id: 'coordinates', labelUz: 'Viloyatlar & GPS', labelRu: 'Регионы (GPS)', labelEn: 'Regions (GPS)', icon: Compass, iconColor: 'text-emerald-500' },
      ],
    },
    {
      titleUz: 'Mijozlar & Tizim',
      titleRu: 'Клиенты и система',
      titleEn: 'Customers & System',
      items: [
        { id: 'customers', labelUz: 'Mijozlar CRM', labelRu: 'Клиенты CRM', labelEn: 'Customers CRM', icon: Users },
        { id: 'payments', labelUz: "To'lovlar (Payme & Click)", labelRu: "Оплата (Payme & Click)", labelEn: "Payments", icon: CreditCard, iconColor: 'text-teal-500' },
      ],
    },
  ];

  return (
    <div className="h-full w-full bg-[#F8F9FA] dark:bg-slate-900 text-gray-900 dark:text-gray-100 flex overflow-hidden selection:bg-purple-200 selection:text-purple-900">
      {/* 1. PROFESSIONAL ENTERPRISE COLLAPSIBLE SIDEBAR */}
      <motion.aside
        animate={{ width: isSidebarCollapsed ? 80 : 280 }}
        transition={{ type: 'spring', stiffness: 300, damping: 28 }}
        className="bg-white dark:bg-slate-800 border-r border-gray-200 dark:border-slate-800 flex flex-col h-full shrink-0 relative z-30 shadow-sm dark:shadow-2xl transition-colors"
      >
        {/* Sidebar Brand Header */}
        {isSidebarCollapsed ? (
          <div className="p-3.5 flex flex-col items-center justify-center gap-2 border-b border-gray-100 dark:border-slate-800/80 shrink-0">
            <div 
              onClick={() => setIsSidebarCollapsed(false)}
              className="w-10 h-10 rounded-xl bg-gradient-to-tr from-amber-500 to-orange-500 flex items-center justify-center text-slate-900 shadow-md shadow-amber-500/25 shrink-0 cursor-pointer"
              title={language === 'ru' ? 'ELRIZO Admin (Развернуть)' : 'ELRIZO Admin (Kengaytirish)'}
            >
              <Crown className="w-5 h-5 fill-slate-950 text-slate-950" />
            </div>
            <button
              type="button"
              onClick={() => setIsSidebarCollapsed(false)}
              className="p-1 rounded-lg text-gray-400 hover:text-gray-900 dark:text-slate-400 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-slate-700/60 transition-colors"
              title={language === 'ru' ? 'Развернуть' : 'Kengaytirish'}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="p-4 flex items-center justify-between border-b border-gray-100 dark:border-slate-800/80 shrink-0">
            <div className="flex items-center gap-3 overflow-hidden">
              <div 
                className="w-10 h-10 rounded-xl bg-gradient-to-tr from-amber-500 to-orange-500 flex items-center justify-center text-slate-900 shadow-md shadow-amber-500/25 shrink-0"
              >
                <Crown className="w-5 h-5 fill-slate-950 text-slate-950" />
              </div>
              <div className="flex flex-col truncate">
                <span className="text-sm font-black text-gray-900 dark:text-white tracking-wide">ELRIZO ADMIN</span>
                <span className="text-[10px] text-amber-600 dark:text-amber-400 font-extrabold flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  Super Administrator
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsSidebarCollapsed(true)}
              className="p-1.5 rounded-lg text-gray-400 hover:text-gray-900 dark:text-slate-400 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-slate-700/60 transition-colors"
              title={language === 'ru' ? 'Свернуть' : 'Kichraytirish'}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Scrollable Navigation & Quick Metrics Snapshot */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden p-3 space-y-4">
          {navSections.map((section, sIdx) => {
            const sectionTitle = language === 'ru' ? section.titleRu : section.titleUz;
            return (
              <div key={sIdx} className="space-y-1">
                {!isSidebarCollapsed && (
                  <div className="px-3 pt-1 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-gray-400 dark:text-slate-500">
                    {sectionTitle}
                  </div>
                )}
                {isSidebarCollapsed && sIdx > 0 && (
                  <div className="my-2 border-t border-gray-100 dark:border-slate-800/80 mx-2" />
                )}
                <div className="space-y-1">
                  {section.items.map((item) => {
                    const Icon = item.icon;
                    const isSelected = activeSection === item.id;
                    const label = language === 'ru' ? item.labelRu : item.labelUz;

                    return (
                      <motion.button
                        key={item.id}
                        whileHover={{ x: isSidebarCollapsed ? 0 : 4, scale: isSidebarCollapsed ? 1.06 : 1.01 }}
                        whileTap={{ scale: 0.95 }}
                        onClick={() => setActiveSection(item.id)}
                        title={isSidebarCollapsed ? label : undefined}
                        className={`relative w-full flex items-center ${isSidebarCollapsed ? 'justify-center p-2.5' : 'justify-between px-3 py-2.5'} rounded-xl transition-all ${
                          isSelected
                            ? 'text-white font-black shadow-md'
                            : 'text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100/80 dark:hover:bg-slate-800'
                        }`}
                      >
                        {/* Active sliding pill */}
                        {isSelected && (
                          <motion.div
                            layoutId="adminSidebarActivePill"
                            className="absolute inset-0 bg-gradient-to-r from-purple-600 via-purple-700 to-indigo-600 rounded-xl -z-10 shadow-lg shadow-purple-600/30"
                            transition={{ type: 'spring', stiffness: 350, damping: 28 }}
                          />
                        )}

                        <div className={`flex items-center ${isSidebarCollapsed ? 'justify-center' : 'gap-3'} relative z-10`}>
                          <motion.div
                            animate={isSelected ? { scale: [1, 1.2, 1] } : {}}
                            transition={{ duration: 0.3 }}
                          >
                            <Icon className={`w-5 h-5 shrink-0 ${'iconColor' in item && item.iconColor ? item.iconColor : ''}`} />
                          </motion.div>
                          {!isSidebarCollapsed && <span className="text-xs font-bold">{label}</span>}
                        </div>

                        {!isSidebarCollapsed && item.count !== undefined && (
                          <motion.span 
                            key={item.count}
                            initial={{ scale: 0.8 }}
                            animate={{ scale: 1 }}
                            className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold relative z-10 transition-colors ${
                              isSelected
                                ? 'bg-white/20 text-white'
                                : 'bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-slate-300'
                            }`}
                          >
                            {item.count}
                          </motion.span>
                        )}
                      </motion.button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* Quick Metrics Snapshot */}
          {!isSidebarCollapsed && (
            <div className="pt-2">
              <div className="p-3 rounded-2xl bg-gradient-to-br from-purple-500/5 via-indigo-500/5 to-purple-600/10 dark:from-purple-950/20 dark:via-indigo-950/20 dark:to-purple-900/30 border border-purple-200/60 dark:border-purple-800/40 space-y-2.5">
                <div className="flex items-center justify-between text-[11px] font-black text-gray-700 dark:text-slate-300">
                  <span className="flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                    {language === 'ru' ? 'Сводка данных' : "Tezkor ko'rsatkichlar"}
                  </span>
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                </div>

                <div className="grid grid-cols-2 gap-2 text-center">
                  <div className="p-2 rounded-xl bg-white dark:bg-slate-800/80 border border-gray-100 dark:border-slate-700/60 shadow-xs">
                    <div className="text-[10px] text-gray-500 dark:text-slate-400 font-medium">
                      {language === 'ru' ? 'Товары' : 'Tovarlar'}
                    </div>
                    <div className="text-sm font-black text-purple-600 dark:text-purple-400">
                      {products.length}
                    </div>
                  </div>

                  <div className="p-2 rounded-xl bg-white dark:bg-slate-800/80 border border-gray-100 dark:border-slate-700/60 shadow-xs">
                    <div className="text-[10px] text-gray-500 dark:text-slate-400 font-medium">
                      {language === 'ru' ? 'Заявки' : 'Arizalar'}
                    </div>
                    <div className="text-sm font-black text-amber-600 dark:text-amber-400">
                      {orders.length}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sidebar Footer */}
        <div className="p-3 border-t border-gray-200 dark:border-slate-800/80 space-y-2 shrink-0 bg-white dark:bg-slate-800">
          {!isSidebarCollapsed && (
            <motion.div 
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="p-2.5 rounded-xl bg-gray-50 dark:bg-slate-800/60 border border-gray-200 dark:border-slate-700/50 text-[11px] space-y-1"
            >
              <div className="text-gray-500 dark:text-slate-400">{language === 'ru' ? 'Состояние системы:' : 'Tizim holati:'}</div>
              <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-bold">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <span>Supabase Cloud Online</span>
              </div>
            </motion.div>
          )}

          <motion.button
            whileHover={{ scale: 1.05, x: isSidebarCollapsed ? 0 : 3 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => {
              logoutUser();
              navigate('/login', { replace: true });
            }}
            className={`w-full flex items-center ${isSidebarCollapsed ? 'justify-center p-3' : 'gap-3 p-2.5'} text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-xl transition-colors cursor-pointer`}
            title={isSidebarCollapsed ? (language === 'ru' ? 'Выйти' : 'Tizimdan chiqish') : undefined}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!isSidebarCollapsed && <span>{language === 'ru' ? 'Выйти' : 'Tizimdan chiqish'}</span>}
          </motion.button>
        </div>
      </motion.aside>

      {/* 2. MAIN CONTENT AREA */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto">
        {/* Top Navbar with Language and Theme Switcher */}
        <header className="bg-white/90 dark:bg-slate-800/80 backdrop-blur-md border-b border-gray-200 dark:border-slate-800 px-6 py-4 flex items-center justify-between sticky top-0 z-20 transition-colors">
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                window.scrollTo(0, 0);
                navigate('/', { replace: true });
              }}
              className="h-9 px-3 rounded-xl bg-gray-100 dark:bg-slate-800 hover:bg-gray-200 dark:hover:bg-slate-700 text-gray-700 dark:text-slate-300 transition-colors flex items-center gap-2 text-xs font-bold border border-gray-200 dark:border-slate-700 shadow-xs"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{language === 'ru' ? 'В магазин' : "Do'konga qaytish"}</span>
            </button>

            {/* Animated Title */}
            <AnimatePresence mode="wait">
              <motion.h2
                key={activeSection}
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 10 }}
                transition={{ duration: 0.2 }}
                className="text-base sm:text-lg font-black text-gray-900 dark:text-white"
              >
                {activeSection === 'dashboard' && (language === 'ru' ? 'Панель управления' : 'Boshqaruv Paneli & Umumiy Holat')}
                {activeSection === 'applications' && (language === 'ru' ? 'Заявки на рассрочку' : 'Nasiya Savdo Arizalari va Shartnomalar')}
                {activeSection === 'debtors' && (language === 'ru' ? 'Дебиторская задолженность и Автоплатежи' : 'Debitorlik Qarzdorlik & Auto-Debit Nazorati')}
                {activeSection === 'reviews' && (language === 'ru' ? 'Модерация отзывов покупателей' : 'Xaridorlar Sharhlari & Foto-baholash')}
                {activeSection === 'analytics' && (language === 'ru' ? 'Финансовая аналитика' : 'Moliyaviy Statistikalar va Dinamik Grafikalar')}
                {activeSection === 'promos' && (language === 'ru' ? 'Управление промокодами' : 'Promokodlar va Chegirmalar Boshqaruvi')}
                {activeSection === 'coordinates' && (language === 'ru' ? 'Регионы и GPS координаты' : 'Viloyatlar Geografiyasi va GPS Koordinatalari')}
                {activeSection === 'products' && (language === 'ru' ? 'Каталог товаров' : "Mahsulotlar Katalogi va Yangi Tovar Qo'shish")}
                {activeSection === 'telegram' && (language === 'ru' ? 'Публикация товаров в Telegram' : "Tovarlarni Telegramga Tashlash & Marketing")}
                {activeSection === 'customers' && (language === 'ru' ? 'База клиентов (CRM)' : 'Mijozlar Portfeli va Skoring Tahlili')}
                {activeSection === 'payments' && (language === 'ru' ? 'Платежные системы (Payme & Click)' : "To'lov Tizimlari Sozlamalari (Payme & Click)")}
              </motion.h2>
            </AnimatePresence>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Live Digital Clock Badge */}
            <div 
              className="h-9 hidden lg:flex items-center gap-1.5 px-3 rounded-xl bg-gray-100 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-xs font-mono font-bold text-gray-700 dark:text-slate-300 shadow-xs"
            >
              <Clock className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
              <span>{currentTime}</span>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            </div>

            {/* Notification Bell with exact square w-9 h-9 and centered icon */}
            <button
              type="button"
              className="admin-bell-btn relative w-9 h-9 rounded-xl bg-gray-100 dark:bg-slate-800 hover:bg-gray-200 dark:hover:bg-slate-700 text-gray-700 dark:text-slate-300 border border-gray-200 dark:border-slate-700 flex items-center justify-center cursor-pointer shadow-xs transition-all active:scale-95 shrink-0"
              onClick={() => addToast(language === 'ru' ? 'Новые заявки и системные уведомления доставляются вовремя' : "Yangi arizalar va tizim xabarnomalari o'z vaqtida yetkazilmoqda", 'info')}
              title={language === 'ru' ? 'Уведомления' : 'Bildirishnomalar'}
            >
              <Bell className="w-4 h-4 admin-bell-icon" />
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-500" />
            </button>

            {/* Language Switcher */}
            <div className="h-9 flex items-center bg-gray-100 dark:bg-slate-800 p-1 rounded-xl border border-gray-200 dark:border-slate-700 text-xs font-bold shadow-xs">
              <Globe className="w-3.5 h-3.5 text-gray-500 dark:text-slate-400 mx-1.5" />
              {(['uz', 'ru'] as const).map((lang) => (
                <motion.button
                  key={lang}
                  whileHover={{ scale: 1.1 }}
                  whileTap={{ scale: 0.9 }}
                  onClick={() => setLanguage(lang)}
                  className={`px-2 py-1 rounded-lg uppercase text-[11px] font-extrabold transition-all ${
                    language === lang
                      ? 'bg-uzum-primary text-white shadow-sm'
                      : 'text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-white'
                  }`}
                >
                  {lang}
                </motion.button>
              ))}
            </div>

            <div className="text-right hidden sm:block">
              <div className="text-xs font-bold text-gray-900 dark:text-white">
                {user?.fullName || (language === 'ru' ? 'Администратор' : 'Administrator')}
              </div>
              <div className="text-[10px] text-amber-600 dark:text-amber-400 font-mono">
                {user?.email || user?.phone || ''}
              </div>
            </div>
            
            <div 
              className="w-9 h-9 rounded-xl bg-amber-500 text-slate-950 font-black flex items-center justify-center shadow-md select-none"
            >
              <Crown className="w-5 h-5 text-slate-950" />
            </div>
          </div>
        </header>

        {/* Dynamic Section Contents with AnimatePresence */}
        <div className="p-6 space-y-6">
          <AnimatePresence mode="wait">
            {/* SECTION: DASHBOARD */}
            {activeSection === 'dashboard' && (
              <motion.div 
                key="dashboard"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.25 }}
                className="space-y-6"
              >
                {/* Stat Cards in Staggered Grid */}
                <motion.div 
                  variants={containerVariants}
                  initial="hidden"
                  animate="show"
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
                >
                  <motion.div 
                    variants={itemVariants}
                    whileHover={{ y: -6, scale: 1.025 }}
                    className="relative overflow-hidden p-5 rounded-3xl bg-white dark:bg-slate-800/90 border border-gray-200 dark:border-slate-700/80 shadow-sm hover:shadow-xl dark:shadow-lg transition-all group"
                  >
                    <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-purple-500 via-indigo-500 to-purple-600 group-hover:h-1.5 transition-all" />
                    <div className="flex justify-between items-center text-gray-500 dark:text-slate-400 text-xs font-bold">
                      <span>{language === 'ru' ? 'ВСЕГО ЗАЯВОК' : 'JAMI ARIZALAR'}</span>
                      <motion.div 
                        whileHover={{ rotate: 360, scale: 1.25 }}
                        transition={{ duration: 0.5 }}
                        className="p-2 rounded-xl bg-purple-50 dark:bg-purple-950/60"
                      >
                        <FileText className="w-5 h-5 text-purple-600 dark:text-purple-400" />
                      </motion.div>
                    </div>
                    <div className="text-2xl font-black text-gray-900 dark:text-white mt-2 flex items-baseline gap-1">
                      <span>{orders.length}</span>
                      <span className="text-xs font-bold text-gray-400">
                        {language === 'ru' ? 'заявок' : 'ta ariza'}
                      </span>
                    </div>
                    <div className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1 font-semibold flex items-center gap-1">
                      <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
                      <span>100% Cloud & LocalStorage</span>
                    </div>
                  </motion.div>

                  <motion.div 
                    variants={itemVariants}
                    whileHover={{ y: -6, scale: 1.025 }}
                    className="relative overflow-hidden p-5 rounded-3xl bg-white dark:bg-slate-800/90 border border-gray-200 dark:border-slate-700/80 shadow-sm hover:shadow-xl dark:shadow-lg transition-all group"
                  >
                    <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 group-hover:h-1.5 transition-all" />
                    <div className="flex justify-between items-center text-gray-500 dark:text-slate-400 text-xs font-bold">
                      <span>{language === 'ru' ? 'ПОРТФЕЛЬ РАССРОЧКИ' : 'NASIYA PORTFELI'}</span>
                      <motion.div 
                        whileHover={{ rotate: 360, scale: 1.25 }}
                        transition={{ duration: 0.5 }}
                        className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60"
                      >
                        <DollarSign className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                      </motion.div>
                    </div>
                    <div className="text-xl font-black text-gray-900 dark:text-white mt-2">{formatPrice(totalOrdersAmount, true, language)}</div>
                    <div className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1 font-semibold flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>{language === 'ru' ? 'Без отменённых заявок' : 'Bekor qilinganlarsiz'}</span>
                    </div>
                  </motion.div>

                  <motion.div 
                    variants={itemVariants}
                    whileHover={{ y: -6, scale: 1.025 }}
                    className="relative overflow-hidden p-5 rounded-3xl bg-white dark:bg-slate-800/90 border border-gray-200 dark:border-slate-700/80 shadow-sm hover:shadow-xl dark:shadow-lg transition-all group"
                  >
                    <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 group-hover:h-1.5 transition-all" />
                    <div className="flex justify-between items-center text-gray-500 dark:text-slate-400 text-xs font-bold">
                      <span>{language === 'ru' ? 'ЕЖЕМЕСЯЧНЫЙ ПОТОК' : 'OYLIK TUSHUM'}</span>
                      <motion.div 
                        whileHover={{ rotate: 360, scale: 1.25 }}
                        transition={{ duration: 0.5 }}
                        className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/60"
                      >
                        <TrendingUp className="w-5 h-5 text-amber-500 dark:text-amber-400" />
                      </motion.div>
                    </div>
                    <div className="text-xl font-black text-amber-600 dark:text-amber-300 mt-2">{formatPrice(totalMonthlyIncome, true, language)}/{language === 'ru' ? 'мес' : 'oy'}</div>
                    <div className="text-[11px] text-purple-600 dark:text-purple-400 mt-1 font-semibold flex items-center gap-1">
                      <Zap className="w-3.5 h-3.5" />
                      <span>{language === 'ru' ? 'График платежей' : 'Rejalashtirilgan oylik grafik'}</span>
                    </div>
                  </motion.div>

                  <motion.div 
                    variants={itemVariants}
                    whileHover={{ y: -6, scale: 1.025 }}
                    className="relative overflow-hidden p-5 rounded-3xl bg-white dark:bg-slate-800/90 border border-gray-200 dark:border-slate-700/80 shadow-sm hover:shadow-xl dark:shadow-lg transition-all group"
                  >
                    <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-blue-500 via-cyan-500 to-blue-600 group-hover:h-1.5 transition-all" />
                    <div className="flex justify-between items-center text-gray-500 dark:text-slate-400 text-xs font-bold">
                      <span>{language === 'ru' ? 'ТОВАРОВ В КАТАЛОГЕ' : "DO'KONDA TOVARLAR"}</span>
                      <motion.div 
                        whileHover={{ rotate: 360, scale: 1.25 }}
                        transition={{ duration: 0.5 }}
                        className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/60"
                      >
                        <Package className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                      </motion.div>
                    </div>
                    <div className="text-2xl font-black text-gray-900 dark:text-white mt-2">
                      {products.length} {language === 'ru' ? 'шт' : 'dona'}
                    </div>
                    <div className="text-[11px] text-blue-600 dark:text-blue-400 mt-1 font-semibold flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{language === 'ru' ? 'С условием 0-0-12' : '0-0-12 sharti bilan'}</span>
                    </div>
                  </motion.div>
                </motion.div>

                {/* JONLI GRAFIKALAR (Animated Charts) */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* SVG Area Line Chart with Path Animation */}
                  <motion.div 
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.4 }}
                    className="lg:col-span-8 p-6 rounded-3xl bg-white dark:bg-slate-800/90 border border-gray-200 dark:border-slate-700 shadow-sm dark:shadow-xl space-y-4 transition-colors relative"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-black text-gray-900 dark:text-white flex items-center gap-2">
                          <Activity className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                          <span>{language === 'ru' ? 'Динамика рассрочки (2026)' : "Nasiya Savdo O'sish Dinamikasi (2026)"}</span>
                        </h3>
                        <p className="text-xs text-gray-500 dark:text-slate-400">
                          {currentChartData.subtitle[language as 'uz' | 'ru'] || currentChartData.subtitle.uz}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        {/* Timeframe selector (O'zbekcha / Ruscha / Inglizcha) */}
                        <div className="flex items-center bg-gray-100 dark:bg-slate-900 p-0.5 rounded-xl border border-gray-200 dark:border-slate-700 text-[11px] font-bold">
                          {(['1m', '6m', '1y'] as const).map((tf) => (
                            <motion.button
                              key={tf}
                              whileHover={{ scale: 1.05 }}
                              whileTap={{ scale: 0.95 }}
                              onClick={() => {
                                setChartTimeframe(tf);
                                setActiveChartPoint(null);
                              }}
                              className={`px-3 py-1 rounded-lg uppercase transition-all ${
                                chartTimeframe === tf 
                                  ? 'bg-purple-600 text-white shadow-xs font-black' 
                                  : 'text-gray-500 hover:text-gray-900 dark:hover:text-white'
                              }`}
                            >
                              {TIMEFRAME_LABELS[tf][language as 'uz' | 'ru'] || TIMEFRAME_LABELS[tf].uz}
                            </motion.button>
                          ))}
                        </div>

                        <span
                          className="text-xs font-bold bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300 px-3 py-1 rounded-full border border-purple-200 dark:border-purple-500/30 shadow-xs"
                        >
                          {currentChartData.growth} {language === 'ru' ? 'Рост' : "O'sish"}
                        </span>
                      </div>
                    </div>

                    {/* Interactive Active Point Floating Tooltip */}
                    <AnimatePresence>
                      {activeChartPoint && (
                        <motion.div 
                          initial={{ opacity: 0, y: 10, scale: 0.9 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.9 }}
                          className="absolute top-20 right-8 z-20 p-3 bg-purple-900/90 text-white rounded-2xl shadow-xl backdrop-blur-md border border-purple-500/40 text-xs space-y-1"
                        >
                          <div className="font-extrabold text-amber-300 flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                            <span>{language === 'ru' ? `Статистика за ${activeChartPoint.month}:` : `${activeChartPoint.month} statistikasi:`}</span>
                          </div>
                          <div>{language === 'ru' ? 'Общий объем:' : 'Umumiy hajm:'} <strong className="text-white">{activeChartPoint.volume}</strong></div>
                          <div>{language === 'ru' ? 'Темп роста:' : "O'sish sur'ati:"} <strong className="text-emerald-300">{activeChartPoint.growth}</strong></div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    {/* SVG Chart with Animated Lines & Points */}
                    <div className="h-64 w-full pt-4">
                      <svg viewBox="0 0 700 240" className="w-full h-full overflow-visible">
                        <defs>
                          <linearGradient id="areaGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#7000FF" stopOpacity="0.45" />
                            <stop offset="100%" stopColor="#7000FF" stopOpacity="0.0" />
                          </linearGradient>
                        </defs>

                        {/* Grid lines */}
                        <line x1="0" y1="40" x2="700" y2="40" stroke={theme === 'dark' ? '#4B3D7D' : '#E2E8F0'} strokeDasharray="4" />
                        <line x1="0" y1="100" x2="700" y2="100" stroke={theme === 'dark' ? '#4B3D7D' : '#E2E8F0'} strokeDasharray="4" />
                        <line x1="0" y1="160" x2="700" y2="160" stroke={theme === 'dark' ? '#4B3D7D' : '#E2E8F0'} strokeDasharray="4" />
                        <line x1="0" y1="220" x2="700" y2="220" stroke={theme === 'dark' ? '#4B3D7D' : '#CBD5E1'} />

                        {/* Area Fill */}
                        <motion.polygon
                          key={`poly-${chartTimeframe}`}
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          transition={{ duration: 0.6 }}
                          points={currentChartData.areaPoints}
                          fill="url(#areaGradient)"
                        />

                        {/* Animated Trend Line */}
                        <motion.polyline
                          key={`line-${chartTimeframe}`}
                          fill="none"
                          stroke="#8B5CF6"
                          strokeWidth="4"
                          strokeLinecap="round"
                          points={currentChartData.linePoints}
                          initial={{ pathLength: 0 }}
                          animate={{ pathLength: 1 }}
                          transition={{ duration: 0.9, ease: 'easeInOut' }}
                        />

                        {/* Interactive Data Points */}
                        {currentChartData.points.map((pt, idx) => {
                          const pLabel = pt.label[language as 'uz' | 'ru'] || pt.label.uz;
                          const pVolume = pt.volume[language as 'uz' | 'ru'] || pt.volume.uz;
                          const isHovered = activeChartPoint?.month === pLabel;
                          return (
                            <g key={`${chartTimeframe}-${idx}`}>
                              <motion.circle
                                cx={pt.cx}
                                cy={pt.cy}
                                r={isHovered ? "8" : "6"}
                                fill="#FBBF24"
                                stroke={theme === 'dark' ? '#2B234B' : '#FFFFFF'}
                                strokeWidth="2.5"
                                initial={{ scale: 0 }}
                                animate={{ scale: 1 }}
                                transition={{ delay: 0.08 + idx * 0.06, type: 'spring' }}
                                whileHover={{ scale: 2.2, r: 8 }}
                                onMouseEnter={() => setActiveChartPoint({
                                  month: pLabel,
                                  cx: pt.cx,
                                  cy: pt.cy,
                                  volume: pVolume,
                                  growth: pt.growth,
                                })}
                                onMouseLeave={() => setActiveChartPoint(null)}
                                className="cursor-pointer"
                              />
                              {/* Outer halo */}
                              <circle
                                cx={pt.cx}
                                cy={pt.cy}
                                r="12"
                                fill="#8B5CF6"
                                opacity="0.18"
                                className="pointer-events-none"
                              />
                            </g>
                          );
                        })}
                      </svg>

                      {/* Bottom Period/Month Labels */}
                      <div className="flex justify-between text-[11px] text-gray-500 dark:text-slate-400 font-bold pt-2 px-2">
                        {currentChartData.points.map((p, idx) => {
                          const pLabel = p.label[language as 'uz' | 'ru'] || p.label.uz;
                          const isSelected = activeChartPoint?.month === pLabel;
                          return (
                            <span 
                              key={`${chartTimeframe}-${idx}`}
                              onClick={() => setActiveChartPoint({
                                month: pLabel,
                                cx: p.cx,
                                cy: p.cy,
                                volume: p.volume[language as 'uz' | 'ru'] || p.volume.uz,
                                growth: p.growth,
                              })}
                              className={`cursor-pointer transition-colors ${
                                isSelected 
                                  ? 'text-purple-600 dark:text-purple-400 font-black scale-110' 
                                  : 'hover:text-gray-900 dark:hover:text-white'
                              }`}
                            >
                              {pLabel}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  </motion.div>

                  {/* Donut / Tenure Distribution with Animated Progress Bars */}
                  <motion.div 
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.4, delay: 0.1 }}
                    className="lg:col-span-4 p-6 rounded-3xl bg-white dark:bg-slate-800/90 border border-gray-200 dark:border-slate-700 shadow-sm dark:shadow-xl space-y-4 flex flex-col justify-between transition-colors"
                  >
                    <div>
                      <h3 className="text-sm font-black text-gray-900 dark:text-white flex items-center gap-2">
                        <Award className="w-4 h-4 text-amber-500" />
                        <span>{language === 'ru' ? 'Распределение сроков' : 'Muddatlar Taqsimoti'}</span>
                      </h3>
                      <p className="text-xs text-gray-500 dark:text-slate-400">
                        {language === 'ru' ? 'Сроки рассрочки, выбранные покупателями' : 'Xaridorlar tanlagan muddatlar'}
                      </p>
                    </div>

                    <div className="space-y-3.5 text-xs">
                      <motion.div whileHover={{ x: 5 }} className="transition-transform cursor-pointer">
                        <div className="flex justify-between font-bold mb-1">
                          <span className="text-gray-700 dark:text-slate-200">
                            {language === 'ru' ? '12 мес (Популярный)' : '12 oy (Eng ommabop)'}
                          </span>
                          <span className="text-amber-500 dark:text-amber-400 font-extrabold">{pct12}%</span>
                        </div>
                        <div className="w-full h-2.5 rounded-full bg-gray-100 dark:bg-slate-700 overflow-hidden shadow-inner">
                          <motion.div 
                            className="h-full bg-gradient-to-r from-amber-400 to-amber-500 rounded-full"
                            initial={{ width: 0 }}
                            animate={{ width: `${pct12}%` }}
                            transition={{ duration: 1.2, delay: 0.2, ease: 'easeOut' }}
                          />
                        </div>
                      </motion.div>

                      <motion.div whileHover={{ x: 5 }} className="transition-transform cursor-pointer">
                        <div className="flex justify-between font-bold mb-1">
                          <span className="text-gray-700 dark:text-slate-200">
                            {language === 'ru' ? '24 мес (Бытовая техника)' : '24 oy (Katta maishiy texnika)'}
                          </span>
                          <span className="text-purple-600 dark:text-purple-400 font-extrabold">{pct24}%</span>
                        </div>
                        <div className="w-full h-2.5 rounded-full bg-gray-100 dark:bg-slate-700 overflow-hidden shadow-inner">
                          <motion.div 
                            className="h-full bg-gradient-to-r from-purple-500 to-indigo-500 rounded-full"
                            initial={{ width: 0 }}
                            animate={{ width: `${pct24}%` }}
                            transition={{ duration: 1.2, delay: 0.35, ease: 'easeOut' }}
                          />
                        </div>
                      </motion.div>

                      <motion.div whileHover={{ x: 5 }} className="transition-transform cursor-pointer">
                        <div className="flex justify-between font-bold mb-1">
                          <span className="text-gray-700 dark:text-slate-200">
                            {language === 'ru' ? '6 мес (Короткий срок)' : '6 oy (Qisqa muddat)'}
                          </span>
                          <span className="text-emerald-600 dark:text-emerald-400 font-extrabold">{pct6}%</span>
                        </div>
                        <div className="w-full h-2.5 rounded-full bg-gray-100 dark:bg-slate-700 overflow-hidden shadow-inner">
                          <motion.div 
                            className="h-full bg-gradient-to-r from-emerald-400 to-teal-500 rounded-full"
                            initial={{ width: 0 }}
                            animate={{ width: `${pct6}%` }}
                            transition={{ duration: 1.2, delay: 0.5, ease: 'easeOut' }}
                          />
                        </div>
                      </motion.div>

                      <motion.div whileHover={{ x: 5 }} className="transition-transform cursor-pointer">
                        <div className="flex justify-between font-bold mb-1">
                          <span className="text-gray-700 dark:text-slate-200">
                            {language === 'ru' ? '3 мес (0% без переплат)' : '3 oy (0% Ustamasiz 0-0-12)'}
                          </span>
                          <span className="text-blue-600 dark:text-blue-400 font-extrabold">{pct3}%</span>
                        </div>
                        <div className="w-full h-2.5 rounded-full bg-gray-100 dark:bg-slate-700 overflow-hidden shadow-inner">
                          <motion.div 
                            className="h-full bg-gradient-to-r from-blue-400 to-cyan-500 rounded-full"
                            initial={{ width: 0 }}
                            animate={{ width: `${pct3}%` }}
                            transition={{ duration: 1.2, delay: 0.65, ease: 'easeOut' }}
                          />
                        </div>
                      </motion.div>
                    </div>

                    <motion.div 
                      whileHover={{ scale: 1.02 }}
                      className="p-3 rounded-2xl bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800/50 text-xs text-purple-900 dark:text-purple-200 font-medium flex items-center gap-2"
                    >
                      <Sparkles className="w-4 h-4 text-purple-600 dark:text-purple-400 shrink-0" />
                      <span>
                        {totalOrdersCount > 0 
                          ? (language === 'ru' 
                              ? `${pct12 + pct24}% покупателей предпочитают рассрочку на 12 и 24 месяца.` 
                              : `Xaridorlarning ${pct12 + pct24}% qismi 12 va 24 oylik muddatli to'lovni afzal ko'rmoqda.`)
                          : (language === 'ru'
                              ? 'Пока нет оформленных заказов на рассрочку (0%).'
                              : "Hozircha rasmiylashtirilgan nasiya arizalari mavjud emas (0%).")
                        }
                      </span>
                    </motion.div>
                  </motion.div>
                </div>

                {/* JONLI OXIRGI ARIZALAR OQIMI (Live Stream Feed) */}
                <motion.div 
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.2 }}
                  className="p-6 rounded-3xl bg-white dark:bg-slate-800/90 border border-gray-200 dark:border-slate-700 shadow-sm dark:shadow-xl space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                      <h3 className="text-sm font-black text-gray-900 dark:text-white">
                        {language === 'ru' ? 'Лента заявок (Последние заказы)' : 'Jonli Nasiya Oqimi (Oxirgi buyurtmalar)'}
                      </h3>
                    </div>
                    <motion.button
                      whileHover={{ scale: 1.05, x: 2 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={() => setActiveSection('applications')}
                      className="text-xs font-bold text-purple-600 dark:text-purple-400 flex items-center gap-1 hover:underline"
                    >
                      <span>{language === 'ru' ? 'Смотреть все заявки' : "Barcha arizalarni ko'rish"}</span>
                      <ChevronRight className="w-4 h-4" />
                    </motion.button>
                  </div>

                  {orders.length === 0 ? (
                    <div className="py-8 text-center text-gray-400 dark:text-slate-500 text-xs">
                      {language === 'ru' ? 'Заявок пока нет' : "Hozircha arizalar mavjud emas"}
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-2xl border border-gray-100 dark:border-slate-800">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-gray-100 dark:border-slate-800 bg-gray-50/70 dark:bg-slate-900/40 text-[11px] font-extrabold uppercase text-gray-500 dark:text-slate-400">
                            <th className="py-3 px-4">{language === 'ru' ? '№ Договора' : 'Shartnoma #'}</th>
                            <th className="py-3 px-4">{language === 'ru' ? 'Клиент' : 'Mijoz'}</th>
                            <th className="py-3 px-4">{language === 'ru' ? 'Срок' : 'Muddat'}</th>
                            <th className="py-3 px-4">{language === 'ru' ? 'Сумма' : 'Jami summa'}</th>
                            <th className="py-3 px-4">{language === 'ru' ? 'В месяц' : "Oylik to'lov"}</th>
                            <th className="py-3 px-4">{language === 'ru' ? 'Скоринг' : 'Skoring'}</th>
                            <th className="py-3 px-4">{language === 'ru' ? 'Статус' : 'Holat'}</th>
                            <th className="py-3 px-4 text-right">{language === 'ru' ? 'Действие' : 'Ko\'rish'}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100 dark:divide-slate-800 text-xs">
                          {orders.slice(0, 5).map((ord) => (
                            <motion.tr 
                              key={ord.id} 
                              whileHover={{ backgroundColor: theme === 'dark' ? '#2b234b80' : '#faf5ff' }}
                              onClick={() => setSelectedOrder(ord)} 
                              className="cursor-pointer transition-colors"
                            >
                              <td className="py-3.5 px-4 font-mono font-bold text-purple-600 dark:text-purple-400">
                                {ord.contractNumber || ord.id}
                              </td>
                              <td className="py-3.5 px-4 font-bold text-gray-900 dark:text-white">
                                {ord.customerName || '—'}
                              </td>
                              <td className="py-3.5 px-4 text-gray-500 dark:text-slate-400 font-medium">
                                {ord.installmentMonths ? `${ord.installmentMonths} ${language === 'ru' ? 'мес' : 'oy'}` : (language === 'ru' ? 'Наличные' : 'Naqd')}
                              </td>
                              <td className="py-3.5 px-4 font-black text-amber-600 dark:text-amber-400">
                                {formatPrice(ord.totalPrice, true, language)}
                              </td>
                              <td className="py-3.5 px-4 font-bold text-emerald-600 dark:text-emerald-400">
                                {ord.installmentMonths ? formatPrice(ord.monthlyPayment || Math.round(safeAmount(ord.totalPrice) / ord.installmentMonths), true, language) : '—'}
                              </td>
                              <td className="py-3.5 px-4">
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30">
                                  {ord.scoringScore || 795} {language === 'ru' ? 'баллов' : 'ball'}
                                </span>
                              </td>
                              <td className="py-3.5 px-4">
                                <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/50">
                                  {getStatusLabel(ord.status)}
                                </span>
                              </td>
                              <td className="py-3.5 px-4 text-right">
                                <button className="text-xs font-bold text-purple-600 dark:text-purple-400 hover:text-purple-700 flex items-center gap-1 justify-end ml-auto">
                                  <span>{language === 'ru' ? 'Детали' : 'Batafsil'}</span>
                                  <ChevronRight className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </motion.tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </motion.div>
              </motion.div>
            )}

            {/* SECTION: VILOYATLAR & KOORDINATALAR (GEO COORDINATES) */}
            {activeSection === 'coordinates' && (
              <motion.div 
                key="coordinates"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.25 }}
                className="space-y-6"
              >
                <div className="p-6 rounded-3xl bg-white dark:bg-slate-800/90 border border-gray-200 dark:border-slate-700 shadow-sm dark:shadow-xl space-y-5 transition-colors">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h3 className="text-base font-black text-gray-900 dark:text-white flex items-center gap-2">
                        <Globe className="w-5 h-5 text-emerald-500 dark:text-emerald-400" />
                        <span>{language === 'ru' ? 'Координаты рассрочки по регионам Узбекистана' : "O'zbekiston Viloyatlari bo'yicha Nasiya Koordinatalari"}</span>
                      </h3>
                      <p className="text-xs text-gray-500 dark:text-slate-400">
                        {language === 'ru' ? 'Плотность и статистика заявок на рассрочку по координатам GPS' : "GPS kenglik va uzunlik koordinatalari bo'yicha Nasiya arizalari zichligi va statistikasi"}
                      </p>
                    </div>
                    <span className="text-xs bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold px-3 py-1.5 rounded-full border border-emerald-200 dark:border-emerald-500/30 flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      <span>
                        {totalOrdersCount > 0 
                          ? (language === 'ru' 
                              ? `${dynamicRegions.filter(r => r.applicationsCount > 0).length} активных региональных кластеров` 
                              : `${dynamicRegions.filter(r => r.applicationsCount > 0).length} ta faol hududiy klaster`)
                          : (language === 'ru' ? '0 активных заявок' : '0 ta faol buyurtma')
                        }
                      </span>
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead>
                        <tr className="border-b border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900/50 text-gray-600 dark:text-slate-400 font-bold uppercase tracking-wider">
                          <th className="py-3 px-4">{language === 'ru' ? 'Регион' : 'Viloyat / Hudud'}</th>
                          <th className="py-3 px-4">{language === 'ru' ? 'GPS Широта' : 'GPS Kenglik'}</th>
                          <th className="py-3 px-4">{language === 'ru' ? 'GPS Долгота' : 'GPS Uzunlik'}</th>
                          <th className="py-3 px-4">{language === 'ru' ? 'Заявки' : 'Arizalar soni'}</th>
                          <th className="py-3 px-4">{language === 'ru' ? 'Общий объем' : 'Umumiy hajm'}</th>
                          <th className="py-3 px-4">{language === 'ru' ? 'Копия' : 'Ulashish/Nusxa'}</th>
                          <th className="py-3 px-4">{language === 'ru' ? 'Дисциплина оплат' : "To'lov intizomi"}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 dark:divide-slate-700/60 text-gray-700 dark:text-slate-200">
                        {dynamicRegions.map((reg, idx) => (
                          <motion.tr 
                            key={idx}
                            initial={{ opacity: 0, x: -15 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ delay: idx * 0.05 }}
                            whileHover={{ x: 6, backgroundColor: theme === 'dark' ? '#4b3d7d30' : '#f8fafc' }}
                            className="transition-colors cursor-default"
                          >
                            <td className="py-3.5 px-4 font-bold text-gray-900 dark:text-white flex items-center gap-2">
                              <motion.div whileHover={{ scale: 1.3, rotate: 15 }}>
                                <MapPin className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0" />
                              </motion.div>
                              <span>{reg.name}</span>
                            </td>
                            <td className="py-3.5 px-4 font-mono text-purple-600 dark:text-purple-300">{reg.lat}</td>
                            <td className="py-3.5 px-4 font-mono text-purple-600 dark:text-purple-300">{reg.lng}</td>
                            <td className="py-3.5 px-4 font-bold text-emerald-600 dark:text-emerald-400">
                              <div className="flex items-center gap-2">
                                <span>{reg.applicationsCount} {language === 'ru' ? 'шт' : 'ta'}</span>
                                <div className="w-16 h-1.5 bg-gray-100 dark:bg-slate-700 rounded-full overflow-hidden">
                                  <motion.div 
                                    className="h-full bg-emerald-500" 
                                    initial={{ width: 0 }}
                                    animate={{ width: `${reg.share}%` }}
                                    transition={{ duration: 1, delay: idx * 0.1 }}
                                  />
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 font-extrabold text-gray-900 dark:text-white">{formatPrice(reg.totalVolume, true, language)}</td>
                            <td className="py-3.5 px-4">
                              <motion.button
                                whileHover={{ scale: 1.1 }}
                                whileTap={{ scale: 0.9 }}
                                onClick={() => handleCopyGps(reg.name, reg.lat, reg.lng)}
                                className="px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-slate-300 hover:bg-purple-100 dark:hover:bg-purple-900/50 hover:text-purple-600 flex items-center gap-1 font-bold text-[11px] transition-colors"
                              >
                                {copiedRegion === reg.name ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                                    <span className="text-emerald-600">{language === 'ru' ? 'Скопировано' : 'Nusxalandi'}</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5" />
                                    <span>{language === 'ru' ? 'Копировать' : 'Nusxalash'}</span>
                                  </>
                                )}
                              </motion.button>
                            </td>
                            <td className="py-3.5 px-4">
                              <span className="text-emerald-700 dark:text-emerald-300 font-bold bg-emerald-50 dark:bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-500/20">
                                {reg.activeRate}
                              </span>
                            </td>
                          </motion.tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </motion.div>
            )}

            {/* SECTION: APPLICATIONS TABLE */}
            {activeSection === 'applications' && (
              <motion.div 
                key="applications"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.25 }}
                className="p-6 rounded-3xl bg-white dark:bg-slate-800/90 border border-gray-200 dark:border-slate-700 shadow-sm dark:shadow-xl space-y-4 transition-colors"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-base font-black text-gray-900 dark:text-white flex items-center gap-2">
                      <FileText className="w-5 h-5 text-purple-600 dark:text-purple-400" />
                      <span>{language === 'ru' ? 'Договоры рассрочки' : 'Nasiya Savdo Shartnomalari'}</span>
                    </h3>
                    <p className="text-xs text-gray-500 dark:text-slate-400">
                      {language === 'ru' ? 'Нажмите на любую строку для просмотра полного досье' : "Mijoz ma'lumotlarini to'liq ko'rish uchun istalgan qatorni bosing"}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="relative w-full sm:w-64">
                      <input
                        type="text"
                        placeholder={language === 'ru' ? 'Имя клиента или договор...' : 'Mijoz ismi yoki shartnoma...'}
                        value={searchFilter}
                        onChange={(e) => setSearchFilter(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-xl text-xs outline-none focus:border-purple-500 text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-slate-500 transition-all focus:ring-2 focus:ring-purple-200 dark:focus:ring-purple-900"
                      />
                      <Search className="w-4 h-4 text-gray-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    </div>

                    {/* Animated Filter Pills */}
                    <div className="flex flex-wrap items-center bg-gray-100 dark:bg-slate-900 p-1 rounded-xl border border-gray-200 dark:border-slate-700 text-xs font-bold">
                      {[
                        { id: 'all', label: language === 'ru' ? 'Все' : 'Barchasi' },
                        { id: 'pending', label: getStatusLabel('pending') },
                        { id: 'scoring_approved', label: getStatusLabel('scoring_approved') },
                        { id: 'processing', label: getStatusLabel('processing') },
                        { id: 'delivered', label: getStatusLabel('delivered') },
                        { id: 'paid', label: getStatusLabel('paid') },
                        { id: 'cancelled', label: getStatusLabel('cancelled') },
                      ].map((tab) => (
                        <motion.button
                          key={tab.id}
                          whileHover={{ scale: 1.05 }}
                          whileTap={{ scale: 0.95 }}
                          onClick={() => setStatusFilter(tab.id as 'all' | Order['status'])}
                          className={`relative px-3 py-1.5 rounded-lg text-[11px] font-extrabold transition-all ${
                            statusFilter === tab.id 
                              ? 'text-white' 
                              : 'text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-white'
                          }`}
                        >
                          {statusFilter === tab.id && (
                            <motion.div 
                              layoutId="activeFilterPill"
                              className="absolute inset-0 bg-purple-600 rounded-lg shadow-sm -z-10"
                              transition={{ type: 'spring', stiffness: 350, damping: 25 }}
                            />
                          )}
                          <span>{tab.label}</span>
                        </motion.button>
                      ))}
                    </div>

                    {orders.length > 0 && (
                      <motion.button
                        whileHover={{ scale: 1.04 }}
                        whileTap={{ scale: 0.96 }}
                        onClick={() => {
                          if (window.confirm(language === 'ru' ? 'Вы уверены, что хотите очистить все тестовые заявки?' : "Haqiqatan ham barcha test arizalarni tozalab, 0 ta qilmoqchimisiz?")) {
                            clearAllOrders();
                          }
                        }}
                        className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/40 text-rose-600 dark:text-rose-400 text-xs font-bold transition-colors cursor-pointer border border-rose-200/60 dark:border-rose-900/40"
                        title={language === 'ru' ? 'Очистить все тестовые заявки' : "Barcha test arizalarni tozalash (0 qilish)"}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{language === 'ru' ? 'Очистить тесты (0)' : "Testlarni tozalash (0 qilish)"}</span>
                      </motion.button>
                    )}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900/60 text-gray-600 dark:text-slate-400 font-bold uppercase tracking-wider">
                        <th className="py-3 px-3">{language === 'ru' ? 'Договор №' : 'Shartnoma №'}</th>
                        <th className="py-3 px-3">{language === 'ru' ? 'Клиент и ПИНФЛ' : 'Mijoz & PINFL'}</th>
                        <th className="py-3 px-3">{language === 'ru' ? 'Телефон' : 'Telefon'}</th>
                        <th className="py-3 px-3">{language === 'ru' ? 'Срок' : 'Muddat'}</th>
                        <th className="py-3 px-3">{language === 'ru' ? 'Ежемес. платеж' : "Oylik to'lov"}</th>
                        <th className="py-3 px-3">{language === 'ru' ? 'Общая сумма' : 'Jami summa'}</th>
                        <th className="py-3 px-3">{language === 'ru' ? 'Скоринг' : 'Skoring'}</th>
                        <th className="py-3 px-3">{language === 'ru' ? 'Статус' : 'Holat'}</th>
                        <th className="py-3 px-3 text-right">{language === 'ru' ? 'Действия' : 'Amallar'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-slate-700/50 text-gray-700 dark:text-slate-300">
                      {filteredOrders.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-8 text-center text-gray-400 dark:text-slate-500">
                            {language === 'ru' ? 'Заявок не найдено' : 'Hech qanday ariza topilmadi'}
                          </td>
                        </tr>
                      ) : (
                        filteredOrders.map((ord, idx) => (
                          <motion.tr 
                            key={ord.id}
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: idx * 0.03 }}
                            whileHover={{ backgroundColor: theme === 'dark' ? '#4b3d7d35' : '#f8fafc', scale: 1.002 }}
                            className="transition-colors cursor-pointer group"
                            onClick={() => setSelectedOrder(ord)}
                          >
                            <td className="py-3 px-3 font-mono font-bold text-purple-600 dark:text-purple-400 flex items-center gap-1.5">
                              <Eye className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity" />
                              <span>{ord.contractNumber || ord.id}</span>
                            </td>
                            <td className="py-3 px-3">
                              <div className="font-bold text-gray-900 dark:text-white group-hover:text-purple-600 transition-colors">{ord.customerName || '—'}</div>
                              <div className="text-[10px] text-gray-400 dark:text-slate-500 font-mono">{ord.pinfl || '—'}</div>
                            </td>
                            <td className="py-3 px-3 font-mono">{ord.customerPhone || '—'}</td>
                            <td className="py-3 px-3">
                              <span className="bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300 font-bold px-2 py-0.5 rounded-full text-[10px]">
                                {ord.installmentMonths ? `${ord.installmentMonths} ${language === 'ru' ? 'мес' : 'oy'}` : (language === 'ru' ? 'Наличные' : 'Naqd')}
                              </span>
                            </td>
                            <td className="py-3 px-3 font-bold text-gray-900 dark:text-white">
                              {formatPrice(ord.monthlyPayment || 0, true, language)}
                            </td>
                            <td className="py-3 px-3 font-extrabold text-amber-600 dark:text-amber-300">
                              {formatPrice(ord.totalPrice, true, language)}
                            </td>
                            <td className="py-3 px-3">
                              <span className="text-emerald-700 dark:text-emerald-400 font-bold bg-emerald-50 dark:bg-emerald-500/10 px-2 py-0.5 rounded text-[10px] flex items-center gap-1 w-fit">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                {ord.scoringScore || 795} {language === 'ru' ? 'баллов' : 'ball'}
                              </span>
                            </td>
                            <td className="py-3 px-3 min-w-[150px]" onClick={(e) => e.stopPropagation()}>
                              <CustomSelect
                                size="sm"
                                value={ord.status}
                                onChange={(val) => updateOrderStatus(ord.id, val as Order['status'])}
                                buttonClassName="!py-1 !px-2.5 text-[11px] font-bold rounded-lg border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xs"
                                dropdownClassName="w-44 !z-50"
                                options={[
                                  { value: 'scoring_approved', label: language === 'ru' ? 'Одобрено' : 'Tasdiqlangan', badge: 'Skoring' },
                                  { value: 'processing', label: language === 'ru' ? 'В обработке' : 'Jarayonda' },
                                  { value: 'delivered', label: language === 'ru' ? 'Доставлено' : 'Yetkazildi' },
                                  { value: 'pending', label: language === 'ru' ? 'Ожидание' : 'Kutilmoqda' },
                                  { value: 'paid', label: getStatusLabel('paid') },
                                  { value: 'cancelled', label: getStatusLabel('cancelled') },
                                ]}
                              />
                            </td>
                            <td className="py-3 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                              <motion.button
                                whileHover={{ scale: 1.25, rotate: 10 }}
                                whileTap={{ scale: 0.9 }}
                                onClick={() => {
                                  if (window.confirm(language === 'ru' ? `Удалить заявку ${ord.contractNumber || ord.id}?` : `${ord.contractNumber || ord.id} arizasini o'chirishni tasdiqlaysizmi?`)) {
                                    deleteOrder(ord.id);
                                  }
                                }}
                                className="p-1.5 text-gray-400 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-lg transition-colors"
                                title={language === 'ru' ? 'Удалить' : "O'chirish"}
                              >
                                <Trash2 className="w-4 h-4" />
                              </motion.button>
                            </td>
                          </motion.tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </motion.div>
            )}

            {/* SECTION: DEBTORS & AUTO-DEBIT BILLING */}
            {activeSection === 'debtors' && (() => {
              const expectedAmount = debtorsList.filter(d => d.status !== 'paid').reduce((s, d) => s + d.monthlyAmount, 0);
              const paidAmount = debtorsList.filter(d => d.status === 'paid').reduce((s, d) => s + d.monthlyAmount, 0);
              const overdueAmount = debtorsList.filter(d => d.status === 'overdue').reduce((s, d) => s + d.monthlyAmount, 0);
              const overdueCount = debtorsList.filter(d => d.status === 'overdue').length;
              const autoDebitCount = debtorsList.filter(d => d.autoDebitStatus === 'active').length;
              const totalDebtSum = expectedAmount + paidAmount;
              const paidPercent = totalDebtSum > 0 ? Math.round((paidAmount / totalDebtSum) * 100) : 0;

              return (
              <motion.div
                key="debtors"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                className="space-y-6"
              >
                {/* 4 KPI Metrics Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="p-4 rounded-2xl bg-white border border-gray-200 shadow-xs space-y-1">
                    <span className="text-[11px] font-bold text-gray-500 block uppercase">
                      {language === 'ru' ? 'Ожидаемая дебиторка' : 'Kutilayotgan qarzdorlik'}
                    </span>
                    <strong className="text-xl font-black text-gray-900 font-mono">
                      {formatPrice(expectedAmount, true, language)}
                    </strong>
                    <span className="text-[10px] text-gray-400 block">
                      {language === 'ru'
                        ? `Всего ${debtorsList.filter(d => d.status !== 'paid').length} активных договоров`
                        : `Jami ${debtorsList.filter(d => d.status !== 'paid').length} ta faol nasiya shartnomasi`}
                    </span>
                  </div>

                  <div className="p-4 rounded-2xl bg-white border border-gray-200 shadow-xs space-y-1">
                    <span className="text-[11px] font-bold text-emerald-600 block uppercase">
                      {language === 'ru' ? 'Оплаченная сумма' : 'To‘langan summa'}
                    </span>
                    <strong className="text-xl font-black text-emerald-600 font-mono">
                      {formatPrice(paidAmount, true, language)}
                    </strong>
                    <span className="text-[10px] text-emerald-700 font-bold block">
                      {language === 'ru' ? `Поступило ${paidPercent}% выручки` : `${paidPercent}% tushum qabul qilindi`}
                    </span>
                  </div>

                  <div className="p-4 rounded-2xl bg-white border border-gray-200 shadow-xs space-y-1">
                    <span className="text-[11px] font-bold text-rose-600 block uppercase">
                      {language === 'ru' ? 'Просроченная задолженность' : 'Muddati o‘tgan qarzdorlik'}
                    </span>
                    <strong className="text-xl font-black text-rose-600 font-mono">
                      {formatPrice(overdueAmount, true, language)}
                    </strong>
                    <span className="text-[10px] text-rose-700 font-bold block">
                      {language === 'ru' ? `${overdueCount} платежей просрочено` : `${overdueCount} ta to'lov kechikmoqda`}
                    </span>
                  </div>

                  <div className="p-4 rounded-2xl bg-white border border-gray-200 shadow-xs space-y-1">
                    <span className="text-[11px] font-bold text-purple-600 block uppercase">
                      {language === 'ru' ? 'Подключён Auto-Debit' : 'Auto-Debit Ulangan'}
                    </span>
                    <strong className="text-xl font-black text-purple-600 font-mono">
                      {autoDebitCount} {language === 'ru' ? 'карт' : 'ta karta'}
                    </strong>
                    <span className="text-[10px] text-purple-700 font-bold block">
                      {language === 'ru' ? 'Автосписание активно' : 'Avtomatik yechish faol'}
                    </span>
                  </div>
                </div>

                {/* Bulk Actions Header */}
                <div className="p-4 rounded-2xl bg-gradient-to-r from-gray-900 to-purple-950 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md">
                  <div>
                    <h3 className="text-sm font-black">{language === 'ru' ? "Управление дебиторской задолженностью и автоматизация" : "Debitorlik Qarzdorlar Boshqaruvi & Avtomatlashtirish"}</h3>
                    <p className="text-xs text-purple-200 mt-0.5">
                      {language === 'ru' ? "Отправка SMS-напоминаний (Eskiz) просрочившим клиентам или автосписание с карты одной кнопкой" : "Kechikayotgan mijozlarga bitta tugma orqali rasmiy Eskiz SMS eslatma jo'natish yoki kartadan avtomatik yechish"}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isSendingBulkSms}
                      onClick={async () => {
                        setIsSendingBulkSms(true);
                        const overdueList = debtorsList.filter(d => d.status === 'overdue' || d.status === 'due_today');
                        let sentCount = 0;
                        try {
                          for (const d of overdueList) {
                            try {
                              const res = await sendPaymentReminderSms(d.customerPhone, d.customerName, d.dueDate, d.monthlyAmount);
                              if (res?.success) {
                                updateDebtorSmsSent(d.id);
                                sentCount += 1;
                              }
                            } catch (err) {
                              console.warn('SMS reminder error:', err);
                            }
                          }
                        } finally {
                          setIsSendingBulkSms(false);
                        }
                        addToast(
                          language === 'ru'
                            ? `SMS-напоминание отправлено ${sentCount} из ${overdueList.length} должников`
                            : `${overdueList.length} ta qarzdordan ${sentCount} tasiga rasmiy SMS eslatma yuborildi!`,
                          sentCount === overdueList.length ? 'success' : 'warning'
                        );
                      }}
                      className="px-4 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow transition-all flex items-center gap-1.5 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{isSendingBulkSms ? (language === 'ru' ? 'Отправка SMS...' : "SMS yuborilmoqda...") : (language === 'ru' ? 'Массовая рассылка SMS' : "Ommaviy SMS yuborish")}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isProcessingAutoDebit}
                      onClick={() => {
                        setIsProcessingAutoDebit(true);
                        setTimeout(() => {
                          setIsProcessingAutoDebit(false);
                          const count = processAutoDebitBatch();
                          if (count > 0) {
                            addToast(language === 'ru' ? `Автоматически списано платежей с карт: ${count}` : `${count} ta bugungi to'lov ulangan kartalardan avtomatik yechildi!`, 'success');
                          } else {
                            addToast(language === 'ru' ? 'Сегодня нет активных платежей для автосписания' : "Bugun avtomatik yechish uchun faol to'lov topilmadi", 'info');
                          }
                        }, 800);
                      }}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow transition-all flex items-center gap-1.5 cursor-pointer"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>{isProcessingAutoDebit ? (language === 'ru' ? 'Списание...' : "Yechilmoqda...") : (language === 'ru' ? 'Автосписание' : "Avtomatik yechish")}</span>
                    </button>
                  </div>
                </div>

                {/* Debtors List Table */}
                <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-xs">
                  <div className="p-4 border-b border-gray-100 flex items-center justify-between">
                    <h4 className="text-xs font-black text-gray-900 uppercase tracking-wider">
                      {language === 'ru' ? "График платежей и задолженности клиентов" : "Mijozlar to'lov grafigi va qarzdorliklar"} ({debtorsList.length})
                    </h4>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-gray-50 border-b border-gray-100 text-gray-500 font-bold uppercase text-[10px]">
                        <tr>
                          <th className="px-4 py-3">{language === 'ru' ? "Договор и товар" : "Shartnoma & Tovar"}</th>
                          <th className="px-4 py-3">{language === 'ru' ? "Клиент и телефон" : "Mijoz & Telefon"}</th>
                          <th className="px-4 py-3">{language === 'ru' ? "Ежемес. сумма" : "Oylik summa"}</th>
                          <th className="px-4 py-3">{language === 'ru' ? "Дата платежа" : "To'lov sanasi"}</th>
                          <th className="px-4 py-3">{language === 'ru' ? "Статус" : "Holati"}</th>
                          <th className="px-4 py-3">Auto-Debit</th>
                          <th className="px-4 py-3 text-right">{language === 'ru' ? "Действия" : "Amallar"}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 font-medium">
                        {debtorsList.map((d) => (
                          <tr key={d.id} className="hover:bg-gray-50 transition-colors">
                            <td className="px-4 py-3">
                              <span className="font-mono font-bold text-purple-700 block">{d.contractNumber}</span>
                              <span className="text-[11px] text-gray-500">{d.productTitle}</span>
                            </td>
                            <td className="px-4 py-3">
                              <span className="font-bold text-gray-900 block">{d.customerName}</span>
                              <span className="text-[11px] text-gray-500 font-mono flex items-center gap-1">
                                <Phone className="w-3 h-3 text-gray-400" />
                                {d.customerPhone}
                              </span>
                            </td>
                            <td className="px-4 py-3 font-mono font-black text-gray-900">
                              {formatPrice(d.monthlyAmount, true, language)}
                            </td>
                            <td className="px-4 py-3 font-mono text-gray-700">
                              {d.dueDate}
                            </td>
                            <td className="px-4 py-3">
                              {d.status === 'paid' && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                                  {language === 'ru' ? "Оплачено" : "To'langan"}
                                </span>
                              )}
                              {d.status === 'due_today' && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 animate-pulse">
                                  {language === 'ru' ? "Оплата сегодня" : "Bugun to'lov"}
                                </span>
                              )}
                              {d.status === 'overdue' && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                                  +{d.daysOverdue} {language === 'ru' ? "дн. просрочки" : "kun kechikdi"}
                                </span>
                              )}
                              {d.status === 'upcoming' && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800">
                                  {language === 'ru' ? "На следующей неделе" : "Kelgusi hafta"}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                d.autoDebitStatus === 'active' 
                                  ? 'bg-purple-100 text-purple-800' 
                                  : d.autoDebitStatus === 'failed' 
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-gray-100 text-gray-600'
                              }`}>
                                {d.autoDebitStatus === 'active' ? (language === 'ru' ? 'Активен' : 'Faol') : d.autoDebitStatus === 'failed' ? (language === 'ru' ? 'Ошибка' : 'Muvaffaqiyatsiz') : (language === 'ru' ? 'Не подключён' : "Bog'lanmagan")}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      const res = await sendPaymentReminderSms(d.customerPhone, d.customerName, d.dueDate, d.monthlyAmount);
                                      if (!res?.success) throw new Error(res?.message || 'SMS error');
                                      updateDebtorSmsSent(d.id);
                                      addToast(language === 'ru' ? `SMS-напоминание отправлено: ${d.customerName}` : `${d.customerName} ga SMS eslatma jo'natildi`, 'success');
                                    } catch (err) {
                                      console.warn('SMS reminder error:', err);
                                      addToast(language === 'ru' ? 'Не удалось отправить SMS' : "SMS yuborib bo'lmadi", 'error');
                                    }
                                  }}
                                  className="p-1.5 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 transition-colors cursor-pointer"
                                  title={language === 'ru' ? 'Отправить SMS' : 'SMS yuborish'}
                                >
                                  <Send className="w-3.5 h-3.5" />
                                </button>
                                {d.status !== 'paid' && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (window.confirm(language === 'ru' ? `Подтвердить оплату ${formatPrice(d.monthlyAmount, true, language)} от ${d.customerName}?` : `${d.customerName} — ${formatPrice(d.monthlyAmount, true, language)} to'lovini tasdiqlaysizmi?`)) {
                                        markDebtorPaid(d.id);
                                      }
                                    }}
                                    className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600 hover:bg-emerald-100 transition-colors cursor-pointer"
                                    title={language === 'ru' ? 'Подтвердить оплату' : "To'lovni tasdiqlash"}
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </motion.div>
              );
            })()}

            {/* SECTION: REVIEWS MODERATION */}
            {activeSection === 'reviews' && (
              <motion.div
                key="reviews"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                className="space-y-6"
              >
                <div className="bg-white rounded-2xl border border-gray-200 p-5 flex items-center justify-between shadow-xs">
                  <div>
                    <h3 className="text-sm font-black text-gray-900">
                      {language === 'ru' ? 'Отзывы и оценки покупателей' : 'Sharhlar va baholashlar'}
                    </h3>
                    <p className="text-xs text-gray-500 mt-0.5">
                      {language === 'ru'
                        ? 'Отзывы, фото-оценки и модерация пользователей'
                        : 'Foydalanuvchilar qoldirgan sharhlar, foto-baholashlar va moderatsiya'}
                    </p>
                  </div>
                </div>

                <div className="space-y-4">
                  {Object.values(reviews).every(list => list.length === 0) ? (
                    <div className="bg-white rounded-2xl border border-gray-200 p-10 text-center text-xs text-gray-400">
                      {language === 'ru' ? 'Отзывов пользователей пока нет' : 'Hozircha foydalanuvchi sharhlari mavjud emas'}
                    </div>
                  ) : (
                  Object.entries(reviews).flatMap(([pId, revList]) => 
                    revList.map(rev => {
                      const prod = products.find(p => p.id === pId);
                      return (
                        <div key={rev.id} className="bg-white rounded-2xl border border-gray-200 p-5 shadow-xs flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                          <div className="space-y-2 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-sm text-gray-900">{rev.userName}</span>
                              <span className="text-[10px] bg-purple-100 text-purple-800 font-bold px-2 py-0.5 rounded-full">
                                {prod?.title || pId}
                              </span>
                              {rev.verifiedPurchase && (
                                <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded-full flex items-center gap-1">
                                  <CheckCircle2 className="w-3 h-3" />
                                  {language === 'ru' ? 'Покупка подтверждена' : 'Xarid tasdiqlangan'}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2">
                              <div className="flex text-amber-400">
                                {[1, 2, 3, 4, 5].map((s) => (
                                  <Star
                                    key={s}
                                    className={`w-3.5 h-3.5 ${s <= rev.rating ? 'fill-current' : 'text-gray-300'}`}
                                  />
                                ))}
                              </div>
                              <span className="text-xs text-gray-400 font-mono">
                                {new Date(rev.createdAt).toLocaleDateString(language === 'ru' ? 'ru-RU' : 'uz-UZ')}
                              </span>
                            </div>

                            <p className="text-xs text-gray-700 leading-relaxed max-w-2xl">
                              {rev.comment}
                            </p>

                            {/* Customer Photos */}
                            {rev.images && rev.images.length > 0 && (
                              <div className="flex gap-2 pt-1">
                                {rev.images.map((imgUrl, idx) => (
                                  <img
                                    key={idx}
                                    src={imgUrl}
                                    alt="Review attach"
                                    className="w-14 h-14 rounded-xl object-contain bg-gray-50 border border-gray-200 p-1"
                                  />
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-2 self-end sm:self-start">
                            <button
                              type="button"
                              onClick={() => {
                                if (window.confirm(language === 'ru' ? 'Удалить этот отзыв?' : "Ushbu sharhni o'chirishni tasdiqlaysizmi?")) {
                                  deleteReviewAdmin(pId, rev.id);
                                }
                              }}
                              className="px-3 py-1.5 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-bold transition-colors cursor-pointer flex items-center gap-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>{language === 'ru' ? 'Удалить' : "O'chirish"}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )
                  )}
                </div>

                {/* Q&A Moderation Panel (#5) */}
                <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-xs space-y-4">
                  <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                    <div>
                      <h3 className="text-sm font-black text-gray-900">
                        {language === 'ru' ? 'Вопросы и ответы (Q&A)' : 'Savol-javoblar (Mijozlar savollari)'}
                      </h3>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {language === 'ru'
                          ? 'Ответьте на вопросы покупателей со страницы товара'
                          : 'Mahsulot sahifasidan yuborilgan savollarga rasmiy javob yozing'}
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-purple-100 text-purple-800 text-xs font-bold">
                      {Object.values(questions).reduce((s, l) => s + l.length, 0)} {language === 'ru' ? 'шт' : 'ta'}
                    </span>
                  </div>

                  {Object.values(questions).every(list => list.length === 0) ? (
                    <div className="py-6 text-center text-xs text-gray-400">
                      {language === 'ru' ? 'Вопросов от клиентов пока нет' : 'Hozircha mijozlardan savollar kelib tushmagan'}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {Object.entries(questions).flatMap(([pId, qList]) =>
                        qList.map((q) => {
                          const prod = products.find((p) => p.id === pId);
                          const draftValue = questionDrafts[q.id] ?? q.answer ?? '';
                          return (
                            <div key={q.id} className="p-4 rounded-2xl border border-gray-200 bg-gray-50/50 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-xs text-gray-900">{q.userName}</span>
                                  <span className="text-[10px] bg-purple-100 text-purple-800 font-bold px-2 py-0.5 rounded-full">
                                    {prod?.title || pId}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (window.confirm(language === 'ru' ? 'Удалить этот вопрос?' : "Ushbu savolni o'chirishni tasdiqlaysizmi?")) {
                                      deleteProductQuestion(pId, q.id);
                                    }
                                  }}
                                  className="text-xs text-rose-600 hover:underline font-bold cursor-pointer"
                                >
                                  {language === 'ru' ? 'Удалить' : "O'chirish"}
                                </button>
                              </div>
                              <p className="text-xs font-semibold text-gray-800">{q.question}</p>
                              <div className="flex flex-col sm:flex-row gap-2">
                                <input
                                  type="text"
                                  value={draftValue}
                                  onChange={(e) =>
                                    setQuestionDrafts((prev) => ({ ...prev, [q.id]: e.target.value }))
                                  }
                                  placeholder={language === 'ru' ? 'Введите официальный ответ...' : 'Rasmiy javobingizni kiriting...'}
                                  className="flex-1 px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs text-gray-900 outline-none focus:border-uzum-primary"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!draftValue.trim()) return;
                                    answerProductQuestion(pId, q.id, draftValue);
                                  }}
                                  className="px-4 py-2 rounded-xl bg-uzum-primary hover:bg-uzum-hover text-white text-xs font-bold transition-colors cursor-pointer shrink-0"
                                >
                                  {q.answer
                                    ? (language === 'ru' ? 'Обновить ответ' : 'Javobni yangilash')
                                    : (language === 'ru' ? 'Отправить ответ' : 'Javob yuborish')}
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              </motion.div>
            )}

            {/* SECTION: PRODUCTS */}
            {activeSection === 'products' && (
              <motion.div 
                key="products"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.25 }}
                className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start"
              >
                {/* Form */}
                <div className="lg:col-span-5 bg-white dark:bg-slate-800/90 p-5 rounded-3xl border border-gray-200 dark:border-slate-700 shadow-sm dark:shadow-xl space-y-4 transition-colors">
                  <div className="flex items-center gap-2 border-b border-gray-200 dark:border-slate-700 pb-3">
                    <motion.div 
                      whileHover={{ rotate: 180 }}
                      className="p-1 rounded-lg bg-purple-50 dark:bg-purple-950/60"
                    >
                      <Plus className="w-5 h-5 text-purple-600 dark:text-purple-400" />
                    </motion.div>
                    <h3 className="text-base font-bold text-gray-900 dark:text-white">
                      {language === 'ru' ? 'Добавить товар' : "Yangi Mahsulot Qo'shish"}
                    </h3>
                  </div>

                  <form onSubmit={handleCreateProduct} className="space-y-3 text-xs">
                    <div>
                      <label className="block font-bold text-gray-700 dark:text-slate-300 mb-1">
                        {language === 'ru' ? 'Название товара *' : 'Mahsulot nomi *'}
                      </label>
                      <input
                        type="text"
                        required
                        value={newProduct.title}
                        onChange={(e) => setNewProduct({ ...newProduct, title: e.target.value })}
                        placeholder="iPhone 16 Pro Max 512GB"
                        className="w-full px-3 py-2 rounded-xl bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 text-gray-900 dark:text-white outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-200 dark:focus:ring-purple-900"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block font-bold text-gray-700 dark:text-slate-300 mb-1">
                          {language === 'ru' ? 'Цена (сум) *' : 'Narxi (so\'m) *'}
                        </label>
                        <input
                          type="number"
                          required
                          min="1"
                          step="1"
                          value={newProduct.price}
                          onChange={(e) => setNewProduct({ ...newProduct, price: e.target.value })}
                          placeholder="18000000"
                          className="w-full px-3 py-2 rounded-xl bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 text-gray-900 dark:text-white outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-200 dark:focus:ring-purple-900"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-gray-700 dark:text-slate-300 mb-1">
                          {language === 'ru' ? 'Старая цена' : 'Eski narxi'}
                        </label>
                        <input
                          type="number"
                          value={newProduct.originalPrice}
                          onChange={(e) => setNewProduct({ ...newProduct, originalPrice: e.target.value })}
                          placeholder="20000000"
                          className="w-full px-3 py-2 rounded-xl bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 text-gray-900 dark:text-white outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-200 dark:focus:ring-purple-900"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block font-bold text-gray-700 dark:text-slate-300 mb-1">
                        {language === 'ru' ? 'Категория *' : 'Toifasi *'}
                      </label>
                      <CustomSelect
                        value={newProduct.categoryId}
                        onChange={(val) => setNewProduct({ ...newProduct, categoryId: val as string })}
                        buttonClassName="bg-gray-50 dark:bg-slate-900 border-gray-200 dark:border-slate-700"
                        options={CATEGORIES.map((c) => ({
                          value: c.id,
                          label: c.name,
                        }))}
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-gray-700 dark:text-slate-300 mb-1">
                        {language === 'ru' ? 'Ссылка на фото *' : 'Rasm URL *'}
                      </label>
                      <input
                        type="text"
                        required
                        value={newProduct.image}
                        onChange={(e) => setNewProduct({ ...newProduct, image: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 text-gray-900 dark:text-white outline-none focus:border-purple-500"
                      />
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="checkbox"
                        id="zeroDownCheckAdmin"
                        checked={newProduct.hasZeroDown}
                        onChange={(e) => setNewProduct({ ...newProduct, hasZeroDown: e.target.checked })}
                        className="w-4 h-4 text-purple-600 rounded"
                      />
                      <label htmlFor="zeroDownCheckAdmin" className="font-bold text-gray-700 dark:text-slate-300 cursor-pointer">
                        {language === 'ru' ? 'Рассрочка 0-0-12 без первоначального взноса' : "0-0-12 Boshlang'ich to'lovsiz Nasiya"}
                      </label>
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        id="postToTelegramCheckAdmin"
                        checked={newProductPostToTelegram}
                        onChange={(e) => setNewProductPostToTelegram(e.target.checked)}
                        className="w-4 h-4 text-sky-600 rounded cursor-pointer"
                      />
                      <label htmlFor="postToTelegramCheckAdmin" className="font-bold text-gray-700 dark:text-slate-300 cursor-pointer flex items-center gap-1.5 text-xs">
                        <Send className="w-3.5 h-3.5 text-sky-500" />
                        <span>{language === 'ru' ? "После добавления опубликовать и в Telegram-бот" : "Qo'shilishi bilan Telegram botga ham post qilish"}</span>
                      </label>
                    </div>

                    <motion.button
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      type="submit"
                      disabled={isCreatingProduct}
                      className="w-full py-3 bg-gradient-to-r from-purple-600 to-indigo-600 text-white font-extrabold text-xs rounded-xl transition-all shadow-lg shadow-purple-600/30 hover:brightness-110 mt-2 disabled:opacity-60"
                    >
                      {language === 'ru' ? 'Добавить товар в каталог' : "Tovarni Qo'shish"}
                    </motion.button>
                  </form>
                </div>

                {/* List */}
                <div className="lg:col-span-7 bg-white dark:bg-slate-800/90 p-5 rounded-3xl border border-gray-200 dark:border-slate-700 shadow-sm dark:shadow-xl space-y-4 transition-colors">
                  <h3 className="text-base font-bold text-gray-900 dark:text-white border-b border-gray-200 dark:border-slate-700 pb-3 flex items-center justify-between">
                    <div>
                      <span>{language === 'ru' ? `Товары в магазине (${products.length})` : `Do'kondagi mahsulotlar (${products.length})`}</span>
                      <div className="text-[11px] font-normal text-emerald-600 dark:text-emerald-400">● {language === 'ru' ? "Подключено к Supabase Cloud" : "Supabase Cloud bilan ulangan"}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={handleSyncProductsFromCloud}
                        disabled={isSyncingProducts}
                        className="px-2.5 py-1 text-xs font-bold bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 hover:bg-purple-100 rounded-lg flex items-center gap-1 transition-colors cursor-pointer"
                        title={language === 'ru' ? "Обновить товары из Supabase" : "Supabase-dan mahsulotlarni yangilash"}
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isSyncingProducts ? 'animate-spin' : ''}`} />
                        <span>{language === 'ru' ? "Синхронизировать" : "Sinxronlash"}</span>
                      </button>
                    </div>
                  </h3>

                  <div className="space-y-3 max-h-[520px] overflow-y-auto pr-1">
                    <AnimatePresence>
                      {products.map((p) => (
                        <motion.div 
                          key={p.id}
                          initial={{ opacity: 0, scale: 0.95 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.9, height: 0 }}
                          whileHover={{ scale: 1.015, y: -2 }}
                          className="p-3 bg-gray-50 dark:bg-slate-900/60 rounded-2xl border border-gray-200 dark:border-slate-700/60 flex items-center justify-between gap-3 text-xs shadow-xs"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <motion.img 
                              whileHover={{ scale: 1.15 }}
                              src={p.images?.[0] || '/products/prod-001.webp'} 
                              alt="" 
                              onError={(e) => { (e.currentTarget as HTMLImageElement).src = '/products/prod-001.webp'; }}
                              className="w-12 h-12 rounded-xl object-contain bg-white dark:bg-slate-800 p-1 shrink-0 border border-gray-200 dark:border-slate-700 cursor-pointer" 
                            />
                            <div className="truncate">
                              <h4 className="font-bold text-gray-900 dark:text-white truncate">{p.title}</h4>
                              <div className="flex items-center gap-2 mt-0.5">
                                <span className="text-amber-600 dark:text-amber-400 font-extrabold">{formatPrice(p.price, true, language)}</span>
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  (p.stockCount ?? 10) > 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                                }`}>
                                  {(p.stockCount ?? 10) > 0 ? (language === 'ru' ? `Остаток: ${p.stockCount ?? 10} шт` : `Qoldiq: ${p.stockCount ?? 10} dona`) : (language === 'ru' ? 'Нет в наличии' : 'Tugagan')}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {/* Tezkor omborxona boshqaruvi */}
                            <div className="flex items-center gap-1 bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-lg p-0.5 shadow-xs">
                              <button
                                type="button"
                                onClick={() => updateProductStock(p.id, Math.max(0, (p.stockCount ?? 10) - 1))}
                                className="w-5 h-5 rounded flex items-center justify-center text-gray-500 hover:bg-gray-100 dark:hover:bg-slate-700 font-bold cursor-pointer"
                                title={language === 'ru' ? "Уменьшить остаток" : "Qoldiqni kamaytirish"}
                              >
                                -
                              </button>
                              <span className="font-mono font-bold text-xs px-1 text-gray-800 dark:text-slate-200 min-w-5 text-center">
                                {p.stockCount ?? 10}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateProductStock(p.id, (p.stockCount ?? 10) + 1)}
                                className="w-5 h-5 rounded flex items-center justify-center text-gray-500 hover:bg-gray-100 dark:hover:bg-slate-700 font-bold cursor-pointer"
                                title={language === 'ru' ? "Увеличить остаток" : "Qoldiqni oshirish"}
                              >
                                +
                              </button>
                            </div>
                            <motion.button
                              whileHover={{ scale: 1.05 }}
                              whileTap={{ scale: 0.95 }}
                              onClick={() => handleQuickSendToTelegram(p)}
                              disabled={sendingProductId === p.id}
                              className="px-2.5 py-1.5 text-sky-600 hover:text-white hover:bg-sky-500 bg-sky-50 dark:bg-sky-950/50 dark:text-sky-400 dark:hover:text-white rounded-xl transition-all flex items-center gap-1.5 font-bold text-xs shrink-0 cursor-pointer disabled:opacity-50"
                              title={language === 'ru' ? "Отправить этот товар в Telegram-бот" : "Ushbu tovarni Telegram botga tashlash"}
                            >
                              {sendingProductId === p.id ? (
                                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Send className="w-3.5 h-3.5 -rotate-12" />
                              )}
                              <span className="hidden sm:inline">{language === 'ru' ? "В Telegram" : "Telegramga"}</span>
                            </motion.button>

                            <motion.button
                              whileHover={{ scale: 1.15 }}
                              whileTap={{ scale: 0.9 }}
                              onClick={() => handleStartEditProduct(p)}
                              className="p-2 text-gray-500 hover:text-amber-600 dark:text-slate-400 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-500/10 rounded-lg transition-colors shrink-0 cursor-pointer"
                              title={language === 'ru' ? 'Редактировать' : "Tahrirlash"}
                            >
                              <Pencil className="w-4 h-4" />
                            </motion.button>

                            <motion.button
                              whileHover={{ scale: 1.25, rotate: 10 }}
                              whileTap={{ scale: 0.9 }}
                              onClick={() => {
                                if (window.confirm(language === 'ru' ? `Удалить товар «${p.title}»? (Будет удалён из Supabase и магазина)` : `«${p.title}» mahsulotini o'chirishni tasdiqlaysizmi? (Supabase va do'kondan o'chiriladi)`)) {
                                  deleteProduct(p.id);
                                }
                              }}
                              className="p-2 text-gray-400 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-lg transition-colors shrink-0 cursor-pointer"
                              title={language === 'ru' ? 'Удалить' : "O'chirish"}
                            >
                              <Trash2 className="w-4 h-4" />
                            </motion.button>
                          </div>
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  </div>
                </div>
              </motion.div>
            )}

            {/* SECTION: TELEGRAM PRODUCT PUBLISHER */}
            {activeSection === 'telegram' && (
              <motion.div 
                key="telegram"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.25 }}
                className="space-y-6"
              >
                {/* Top Header Card */}
                <div className="bg-gradient-to-r from-sky-600 via-sky-500 to-indigo-600 rounded-3xl p-6 text-white shadow-xl shadow-sky-500/20 relative overflow-hidden flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                  <div className="relative z-10 space-y-1">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/20 backdrop-blur-md text-xs font-bold uppercase tracking-wider text-sky-100">
                      <Send className="w-3.5 h-3.5" />
                      <span>{language === 'ru' ? "Telegram-маркетинг и центр товаров" : "Telegram Marketing & Mahsulotlar Markazi"}</span>
                    </div>
                    <h2 className="text-xl sm:text-2xl font-black">
                      {language === 'ru' ? "Опубликуйте любой товар в Telegram" : "O'zingiz xohlagan tovarni Telegramga tashlang"}
                    </h2>
                    <p className="text-xs sm:text-sm text-sky-100 max-w-2xl">
                      {language === 'ru' ? "Выберите любой товар из каталога или введите новые данные. Пост с фото, ценой, рассрочкой 0-0-12 и ссылкой на покупку мгновенно появится в вашем Telegram-боте или канале." : "Katalogdagi istalgan tovarni tanlang yoki yangi ma'lumotlarni kiriting. Tovar fotosurati, rasmiy narxi, 0-0-12 nasiya to'lovi va to'g'ridan-to'g'ri xarid havolasi bilan Telegram bot yoki kanalingizga bir zumda post bo'lib tushadi."}
                    </p>
                  </div>

                  <div className="relative z-10 flex flex-wrap items-center gap-2 shrink-0">
                    <div className="bg-white/15 backdrop-blur-md rounded-2xl px-4 py-2.5 border border-white/20 text-xs">
                      <div className="text-sky-200 text-[10px] font-bold uppercase">{language === 'ru' ? 'Подключенный бот' : 'Ulangan bot'}</div>
                      <div className="font-extrabold text-white flex items-center gap-1.5 mt-0.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                        @{TELEGRAM_BOT_USERNAME}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleTestTelegram}
                      disabled={isTestingTelegram}
                      className="px-4 py-2.5 rounded-2xl bg-white text-sky-700 hover:bg-sky-50 font-black text-xs shadow-md transition-all flex items-center gap-2 cursor-pointer disabled:opacity-70"
                    >
                      {isTestingTelegram ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5 text-amber-500" />}
                      <span>{language === 'ru' ? "Проверить подключение" : "Ulanishni tekshirish"}</span>
                    </button>
                  </div>
                </div>

                {/* Main Workspace: 2-Columns */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                  {/* Left Column: Product Selector & Custom Form */}
                  <div className="lg:col-span-7 space-y-6">
                    {/* 1. Quick Catalog Picker */}
                    <div className="bg-white dark:bg-slate-800/90 p-5 rounded-3xl border border-gray-200 dark:border-slate-700 shadow-sm dark:shadow-xl space-y-3">
                      <div className="flex items-center justify-between gap-2 border-b border-gray-100 dark:border-slate-700 pb-3">
                        <div className="flex items-center gap-2">
                          <Package className="w-5 h-5 text-sky-500" />
                          <h3 className="text-sm font-extrabold text-gray-900 dark:text-white">
                            {language === 'ru' ? `1. Выберите товар из каталога (доступно: ${products.length})` : `1. Katalogdan tovarni tanlash (${products.length} ta mavjud)`}
                          </h3>
                        </div>
                        <span className="text-[11px] text-gray-500 dark:text-slate-400">
                          {language === 'ru' ? "Форма заполнится автоматически" : "Bosganda forma avtomatik to'ladi"}
                        </span>
                      </div>

                      {/* Search bar inside picker */}
                      <div className="relative">
                        <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={telegramSearchQuery}
                          onChange={(e) => setTelegramSearchQuery(e.target.value)}
                          placeholder={language === 'ru' ? "Поиск (например: iPhone, Samsung, MacBook)..." : "Qidirish (masalan: iPhone, Samsung, MacBook)..."}
                          className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 text-gray-900 dark:text-white outline-none focus:border-sky-500"
                        />
                      </div>

                      {/* Mini Cards Grid */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-[220px] overflow-y-auto pr-1">
                        {products
                          .filter(p => !telegramSearchQuery || p.title.toLowerCase().includes(telegramSearchQuery.toLowerCase()))
                          .map(p => {
                            const isSelected = selectedTelegramProductId === p.id;
                            return (
                              <div
                                key={p.id}
                                onClick={() => handleSelectProductForTelegram(p)}
                                className={`p-2.5 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between gap-1.5 ${
                                  isSelected
                                    ? 'border-sky-500 bg-sky-50/80 dark:bg-sky-950/40 shadow-sm ring-2 ring-sky-400/30'
                                    : 'border-gray-200 dark:border-slate-700 hover:border-sky-300 bg-gray-50/50 dark:bg-slate-900/50'
                                }`}
                              >
                                <div className="flex items-center gap-2">
                                  <img
                                    src={p.images?.[0] || '/products/prod-001.webp'}
                                    alt={p.title}
                                    className="w-10 h-10 object-contain rounded-lg bg-white dark:bg-slate-800 p-0.5 border border-gray-100 dark:border-slate-700"
                                  />
                                  <div className="min-w-0">
                                    <p className="text-[11px] font-bold text-gray-900 dark:text-white truncate">
                                      {p.title}
                                    </p>
                                    <p className="text-[10px] text-amber-600 dark:text-amber-400 font-extrabold">
                                      {formatPrice(p.price, true, language)}
                                    </p>
                                  </div>
                                </div>
                                {isSelected && (
                                  <span className="text-[9px] font-black text-sky-600 dark:text-sky-400 self-end flex items-center gap-1">
                                    <Check className="w-3 h-3" /> {language === 'ru' ? "Выбрано" : "Tanlangan"}
                                  </span>
                                )}
                              </div>
                            );
                          })}
                      </div>
                    </div>

                    {/* 2. Custom Post Details Form */}
                    <form onSubmit={handlePublishToTelegram} className="bg-white dark:bg-slate-800/90 p-5 rounded-3xl border border-gray-200 dark:border-slate-700 shadow-sm dark:shadow-xl space-y-4">
                      <div className="flex items-center gap-2 border-b border-gray-100 dark:border-slate-700 pb-3">
                        <Sparkles className="w-5 h-5 text-amber-500" />
                        <h3 className="text-sm font-extrabold text-gray-900 dark:text-white">
                          {language === 'ru' ? "2. Настройка данных поста" : "2. Post ma'lumotlarini sozlash"}
                        </h3>
                      </div>

                      <div className="space-y-3 text-xs">
                        <div>
                          <label className="block font-bold text-gray-700 dark:text-slate-300 mb-1">
                            {language === 'ru' ? "Название товара *" : "Mahsulot nomi *"}
                          </label>
                          <input
                            type="text"
                            required
                            value={telegramCustomTitle}
                            onChange={(e) => setTelegramCustomTitle(e.target.value)}
                            placeholder="iPhone 16 Pro Max 256GB"
                            className="w-full px-3 py-2.5 rounded-xl bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 text-gray-900 dark:text-white outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-200 dark:focus:ring-sky-900"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block font-bold text-gray-700 dark:text-slate-300 mb-1">
                              {language === 'ru' ? "Цена (в сумах) *" : "Narxi (so'mda) *"}
                            </label>
                            <input
                              type="text"
                              required
                              value={telegramCustomPrice}
                              onChange={(e) => setTelegramCustomPrice(e.target.value)}
                              placeholder="16500000"
                              className="w-full px-3 py-2.5 rounded-xl bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 text-gray-900 dark:text-white outline-none focus:border-sky-500"
                            />
                          </div>

                          <div>
                            <label className="block font-bold text-gray-700 dark:text-slate-300 mb-1">
                              {language === 'ru' ? "Получатель (Chat ID или канал)" : "Yuborish manzili (Chat ID yoki Kanal)"}
                            </label>
                            <input
                              type="text"
                              value={telegramTargetChat}
                              onChange={(e) => setTelegramTargetChat(e.target.value)}
                              placeholder={TELEGRAM_ADMIN_CHAT_ID}
                              className="w-full px-3 py-2.5 rounded-xl bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 text-gray-900 dark:text-white outline-none focus:border-sky-500"
                            />
                            <span className="text-[10px] text-gray-400 mt-0.5 block">
                              {language === 'ru' ? "По умолчанию:" : "Sukut bo'yicha:"} <code>{TELEGRAM_ADMIN_CHAT_ID}</code> {language === 'ru' ? "(Ваш Telegram)" : "(Sizning Telegramingiz)"}
                            </span>
                          </div>
                        </div>

                        <div>
                          <label className="block font-bold text-gray-700 dark:text-slate-300 mb-1">
                            {language === 'ru' ? "Ссылка на фото (URL) *" : "Rasm havolasi (URL) *"}
                          </label>
                          <input
                            type="text"
                            required
                            value={telegramCustomImage}
                            onChange={(e) => setTelegramCustomImage(e.target.value)}
                            placeholder="https://images.unsplash.com/..."
                            className="w-full px-3 py-2.5 rounded-xl bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 text-gray-900 dark:text-white outline-none focus:border-sky-500"
                          />
                        </div>

                        <div>
                          <label className="block font-bold text-gray-700 dark:text-slate-300 mb-1">
                            {language === 'ru' ? "Текст акции или примечание" : "Maxsus aksiya yoki izoh matni"}
                          </label>
                          <textarea
                            rows={2}
                            value={telegramCustomNote}
                            onChange={(e) => setTelegramCustomNote(e.target.value)}
                            placeholder="0-0-12 Boshlang'ich to'lovsiz Nasiya! 1 yil rasmiy kafolat."
                            className="w-full px-3 py-2 rounded-xl bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-700 text-gray-900 dark:text-white outline-none focus:border-sky-500 resize-none"
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={isPostingTelegram}
                        className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-sky-500 via-sky-600 to-indigo-600 hover:from-sky-600 hover:to-indigo-700 text-white font-black text-sm shadow-lg shadow-sky-500/25 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                      >
                        {isPostingTelegram ? (
                          <>
                            <RefreshCw className="w-4 h-4 animate-spin" />
                            <span>{language === 'ru' ? "Отправка в Telegram..." : "Telegramga yuborilmoqda..."}</span>
                          </>
                        ) : (
                          <>
                            <Send className="w-4 h-4 -rotate-12" />
                            <span>{language === 'ru' ? "Опубликовать товар в Telegram" : "Ushbu Tovarni Telegramga Tashlash"}</span>
                          </>
                        )}
                      </button>
                    </form>
                  </div>

                  {/* Right Column: Live Telegram Post Preview */}
                  <div className="lg:col-span-5 space-y-4 sticky top-6">
                    <div className="flex items-center justify-between border-b border-gray-200 dark:border-slate-700 pb-2">
                      <div className="flex items-center gap-2">
                        <Eye className="w-4 h-4 text-sky-500" />
                        <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                          {language === 'ru' ? "Как это выглядит в Telegram (превью)" : "Telegramda qanday ko'rinadi (Jonli Preview)"}
                        </h3>
                      </div>
                      <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-sky-100 dark:bg-sky-950 text-sky-600 dark:text-sky-400 font-bold">
                        Live Preview
                      </span>
                    </div>

                    {/* Telegram Chat Bubble Simulation */}
                    <div className="bg-[#54759e]/15 dark:bg-[#0e1621] p-4 rounded-3xl border border-sky-500/20 shadow-xl">
                      <div className="bg-white dark:bg-[#182533] rounded-2xl overflow-hidden shadow-md max-w-sm mx-auto border border-gray-200/60 dark:border-[#243447]">
                        {/* Post Photo */}
                        <div className="w-full h-56 bg-gray-100 dark:bg-[#202f42] flex items-center justify-center overflow-hidden relative">
                          <img
                            src={telegramCustomImage || '/products/prod-001.webp'}
                            alt=""
                            className="w-full h-full object-cover"
                            onError={(e) => {
                              (e.target as any).src = '/products/prod-001.webp';
                            }}
                          />
                          <div className="absolute top-2 left-2 bg-black/60 backdrop-blur-md px-2.5 py-1 rounded-lg text-[10px] font-black text-white flex items-center gap-1">
                            <Crown className="w-3 h-3 text-amber-400 fill-amber-400" />
                            <span>ELRIZO</span>
                          </div>
                        </div>

                        {/* Post Caption */}
                        <div className="p-4 space-y-2.5 text-xs text-gray-800 dark:text-gray-100">
                          <div className="font-bold text-[13px] text-sky-600 dark:text-sky-400">
                            🔥 ELRIZO NASIYA SAVDO — MAXSUS TAKLIF
                          </div>

                          <div className="font-extrabold text-sm text-gray-900 dark:text-white">
                            📱 {telegramCustomTitle || 'Mahsulot nomi'}
                          </div>

                          <div className="space-y-1 py-1 border-y border-gray-100 dark:border-slate-700/60 font-mono text-[11px]">
                            <div>
                              💰 <b>Narxi:</b> <span className="font-extrabold text-amber-600 dark:text-amber-400">{(Number(telegramCustomPrice.replace(/\D/g, '')) || 0).toLocaleString('uz-UZ')} so'm</span>
                            </div>
                            <div>
                              ⚡ <b>Muddatli to'lov:</b> <code>{Math.round(((Number(telegramCustomPrice.replace(/\D/g, '')) || 0) * 1.24) / 12).toLocaleString('uz-UZ')} so'm / oy</code> (12 oy)
                            </div>
                            <div className="text-emerald-600 dark:text-emerald-400 font-bold font-sans">
                              ✅ 0-0-12 Boshlang'ich to'lovsiz Nasiya!
                            </div>
                          </div>

                          {telegramCustomNote && (
                            <div className="text-[11px] italic text-gray-600 dark:text-slate-300 bg-gray-50 dark:bg-slate-900/60 p-2 rounded-xl">
                              📝 {telegramCustomNote}
                            </div>
                          )}

                          <div className="text-[10px] text-gray-500 dark:text-slate-400 space-y-0.5">
                            <div>🚚 Yetkazib berish: Butun O'zbekiston bo'ylab 1 kunda!</div>
                            <div>🛡️ Kafolat: 1 yil rasmiy kafolat</div>
                            <div className="text-sky-600 dark:text-sky-400 font-bold truncate">
                              🌐 Saytda: https://elrizonasiya.vercel.app/product/{selectedTelegramProductId || 'new'}
                            </div>
                          </div>

                          <div className="text-[10px] text-gray-400 dark:text-gray-500 flex items-center justify-between pt-1">
                            <span>{currentTime}</span>
                            <span className="text-sky-500 flex items-center gap-0.5">
                              <Check className="w-3 h-3" />
                              <Check className="w-3 h-3 -ml-1.5" />
                            </span>
                          </div>
                        </div>

                        {/* Simulated Inline Button */}
                        <div className="p-2 bg-gray-50 dark:bg-[#1f2d3d] border-t border-gray-100 dark:border-slate-800">
                          <div className="w-full py-2 bg-sky-500/15 dark:bg-sky-500/20 text-sky-600 dark:text-sky-300 rounded-xl text-center font-bold text-xs">
                            🛍️ Saytda Buyurtma Berish
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {/* SECTION: ANALYTICS & STATS */}
            {activeSection === 'analytics' && (
              <motion.div 
                key="analytics"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.25 }}
                className="space-y-6"
              >
                {/* Credit Scoring */}
                <div className="p-6 rounded-3xl bg-white dark:bg-slate-800/90 border border-gray-200 dark:border-slate-700 shadow-sm dark:shadow-xl space-y-4 transition-colors">
                  <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-emerald-500" />
                    <span>{language === 'ru' ? 'Кредитный скоринг (КАТМ)' : 'Kredit Skoringi Taqsimoti (KATM)'}</span>
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-center">
                    <motion.div 
                      whileHover={{ y: -6, scale: 1.02 }}
                      className="p-5 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 rounded-2xl space-y-1 shadow-xs"
                    >
                      <span className="text-xs text-emerald-700 dark:text-emerald-400 font-bold block">
                        {language === 'ru' ? 'Отлично (750 - 1000 баллов)' : "A'lo (750 - 1000 ball)"}
                      </span>
                      <span className="text-3xl font-black text-gray-900 dark:text-white mt-1 block">{pctHighScoring}%</span>
                      <span className="text-[11px] text-gray-500 dark:text-slate-400">
                        {language === 'ru' ? 'Автоодобрение' : 'Avtomatik tasdiqlash'}
                      </span>
                      <div className="w-full h-2 bg-emerald-200 dark:bg-emerald-900/50 rounded-full mt-3 overflow-hidden">
                        <motion.div className="h-full bg-emerald-500 rounded-full" initial={{ width: 0 }} animate={{ width: `${pctHighScoring}%` }} transition={{ duration: 1.2 }} />
                      </div>
                    </motion.div>

                    <motion.div 
                      whileHover={{ y: -6, scale: 1.02 }}
                      className="p-5 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 rounded-2xl space-y-1 shadow-xs"
                    >
                      <span className="text-xs text-amber-700 dark:text-amber-400 font-bold block">
                        {language === 'ru' ? 'Средний (600 - 750 баллов)' : "O'rtacha (600 - 750 ball)"}
                      </span>
                      <span className="text-3xl font-black text-gray-900 dark:text-white mt-1 block">{pctMidScoring}%</span>
                      <span className="text-[11px] text-gray-500 dark:text-slate-400">
                        {language === 'ru' ? 'С первым взносом' : "Dastlabki to'lov bilan"}
                      </span>
                      <div className="w-full h-2 bg-amber-200 dark:bg-amber-900/50 rounded-full mt-3 overflow-hidden">
                        <motion.div className="h-full bg-amber-500 rounded-full" initial={{ width: 0 }} animate={{ width: `${pctMidScoring}%` }} transition={{ duration: 1.2 }} />
                      </div>
                    </motion.div>

                    <motion.div 
                      whileHover={{ y: -6, scale: 1.02 }}
                      className="p-5 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 rounded-2xl space-y-1 shadow-xs"
                    >
                      <span className="text-xs text-rose-700 dark:text-rose-400 font-bold block">
                        {language === 'ru' ? 'Низкий (менее 600 баллов)' : "Past (600 dan kam)"}
                      </span>
                      <span className="text-3xl font-black text-gray-900 dark:text-white mt-1 block">{pctLowScoring}%</span>
                      <span className="text-[11px] text-gray-500 dark:text-slate-400">
                        {language === 'ru' ? 'Ручная проверка' : "Qo'shimcha tekshiruv"}
                      </span>
                      <div className="w-full h-2 bg-rose-200 dark:bg-rose-900/50 rounded-full mt-3 overflow-hidden">
                        <motion.div className="h-full bg-rose-500 rounded-full" initial={{ width: 0 }} animate={{ width: `${pctLowScoring}%` }} transition={{ duration: 1.2 }} />
                      </div>
                    </motion.div>
                  </div>
                </div>

                {/* Monthly Volume Animated Vertical Bar Chart */}
                <div className="p-6 rounded-3xl bg-white dark:bg-slate-800/90 border border-gray-200 dark:border-slate-700 shadow-sm dark:shadow-xl space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                        <BarChart3 className="w-5 h-5 text-purple-600 dark:text-purple-400" />
                        <span>{language === 'ru' ? 'Сравнение объемов сделок по месяцам' : 'Oylik Bitimlar Hajmi Taqqoslami'}</span>
                      </h3>
                      <p className="text-xs text-gray-500 dark:text-slate-400">
                        {language === 'ru' ? 'Завершенные договоры рассрочки за каждый месяц' : 'Har bir oy uchun yakunlangan Nasiya shartnomalari'}
                      </p>
                    </div>
                    <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-500/20">
                      {language === 'ru'
                        ? `В среднем в месяц (6 мес): ${formatPrice(Math.round(last6MonthsTotal / 6), true, language)}`
                        : `O'rtacha oylik (6 oy): ${formatPrice(Math.round(last6MonthsTotal / 6), true, language)}`}
                    </span>
                  </div>

                  <div className="h-48 flex items-end justify-between gap-2 sm:gap-4 pt-8 px-2">
                    {last6Months.map((col, idx) => {
                      const monthLabel = (language === 'ru' ? MONTHS_RU : MONTHS_UZ)[col.key];
                      const monthSum = col.sum;
                      // Ustun balandligi eng katta oyga nisbatan (jami summaga emas)
                      const height = last6MonthsMax > 0 && monthSum > 0
                        ? `${Math.max(10, Math.min(100, Math.round((monthSum / last6MonthsMax) * 100)))}%`
                        : (last6MonthsTotal > 0 ? '6%' : '0%');
                      const valString = formatPrice(monthSum, true, language);

                      return (
                        <div key={idx} className="flex-1 flex flex-col items-center gap-2 h-full justify-end group">
                          <span className="text-[10px] font-bold text-purple-600 dark:text-purple-300 opacity-0 group-hover:opacity-100 transition-opacity">
                            {valString}
                          </span>
                          <div className="w-full max-w-[48px] bg-gray-100 dark:bg-slate-700/80 rounded-t-xl overflow-hidden h-full flex items-end">
                            <motion.div 
                              className="w-full bg-gradient-to-t from-purple-700 to-indigo-500 rounded-t-xl group-hover:brightness-110 transition-all shadow-md"
                              initial={{ height: 0 }}
                              animate={{ height }}
                              transition={{ duration: 1.2, delay: idx * 0.1, type: 'spring' }}
                            />
                          </div>
                          <span className="text-xs font-bold text-gray-600 dark:text-slate-400">{monthLabel}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </motion.div>
            )}

            {/* SECTION: PROMO CODES MANAGEMENT */}
            {activeSection === 'promos' && (
              <motion.div 
                key="promos"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.25 }}
                className="space-y-6"
              >
                {/* Stats Bar & Add Button */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-800/90 p-5 rounded-3xl border border-gray-200 dark:border-slate-700 shadow-sm">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-purple-600 to-indigo-600 text-white flex items-center justify-center shadow-md">
                      <Tag className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className="text-base font-extrabold text-gray-900 dark:text-white">
                        {language === 'ru' ? 'Активные промокоды и скидки' : 'Promokodlar va Chegirmalar Tizimi'}
                      </h3>
                      <p className="text-xs text-gray-500 dark:text-slate-400">
                        {language === 'ru' ? 'Управление купонами для корзины и оформления рассрочки' : "Savat va Nasiya buyurtmalari uchun promokodlar boshqaruvi"}
                      </p>
                    </div>
                  </div>

                  <motion.button
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={() => setIsAddPromoModalOpen(!isAddPromoModalOpen)}
                    className="px-4 py-2.5 rounded-2xl bg-gradient-to-r from-purple-600 to-indigo-600 text-white text-xs font-bold shadow-md shadow-purple-600/25 flex items-center gap-2 transition-all w-fit"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{language === 'ru' ? 'Создать промокод' : 'Yangi Promokod Qo\'shish'}</span>
                  </motion.button>
                </div>

                {/* Add Promo Code Form Modal / Card */}
                <AnimatePresence>
                  {isAddPromoModalOpen && (
                    <motion.div
                      initial={{ opacity: 0, height: 0, y: -10 }}
                      animate={{ opacity: 1, height: 'auto', y: 0 }}
                      exit={{ opacity: 0, height: 0, y: -10 }}
                      className="overflow-hidden"
                    >
                      <form onSubmit={handleCreatePromo} className="bg-white dark:bg-slate-800 p-6 rounded-3xl border border-purple-200 dark:border-purple-900/60 shadow-lg space-y-4">
                        <div className="flex items-center justify-between border-b border-gray-100 dark:border-slate-700 pb-3">
                          <h4 className="font-extrabold text-sm text-gray-900 dark:text-white flex items-center gap-2">
                            <Sparkles className="w-4 h-4 text-amber-500" />
                            <span>{language === 'ru' ? 'Новый промокод' : 'Yangi Promokod Yaratish'}</span>
                          </h4>
                          <button
                            type="button"
                            onClick={() => setIsAddPromoModalOpen(false)}
                            className="p-1 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-white"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                          <div>
                            <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                              {language === 'ru' ? 'Код (например, WELCOME10):' : 'Kodi (masalan: WELCOME10):'}
                            </label>
                            <input
                              type="text"
                              required
                              value={newPromo.code}
                              onChange={(e) => setNewPromo({ ...newPromo, code: e.target.value.toUpperCase() })}
                              placeholder="WELCOME10"
                              className="w-full px-3.5 py-2 rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900 text-gray-900 dark:text-white text-xs font-mono font-bold uppercase outline-none focus:border-uzum-primary"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                              {language === 'ru' ? 'Тип скидки:' : 'Chegirma turi:'}
                            </label>
                            <CustomSelect
                              size="sm"
                              value={newPromo.discountType}
                              onChange={(val) => setNewPromo({ ...newPromo, discountType: val as any })}
                              buttonClassName="bg-gray-50 dark:bg-slate-900 border-gray-200 dark:border-slate-700"
                              options={[
                                { value: 'percentage', label: language === 'ru' ? 'Процент (%)' : 'Foiz (%)' },
                                { value: 'fixed', label: language === 'ru' ? 'Фиксированная сумма (сум)' : 'Aniq summa (so\'m)' },
                              ]}
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                              {newPromo.discountType === 'percentage' 
                                ? (language === 'ru' ? 'Скидка в процентах (%):' : 'Chegirma foizi (%):') 
                                : (language === 'ru' ? 'Сумма скидки (сум):' : 'Chegirma summasi (so\'m):')}
                            </label>
                            <input
                              type="number"
                              required
                              min="1"
                              value={newPromo.discountValue}
                              onChange={(e) => setNewPromo({ ...newPromo, discountValue: e.target.value })}
                              placeholder={newPromo.discountType === 'percentage' ? '15' : '500000'}
                              className="w-full px-3.5 py-2 rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900 text-gray-900 dark:text-white text-xs font-bold outline-none focus:border-uzum-primary"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                            {language === 'ru' ? 'Описание для клиентов:' : 'Mijozlar uchun tavsif:'}
                          </label>
                          <input
                            type="text"
                            value={newPromo.description}
                            onChange={(e) => setNewPromo({ ...newPromo, description: e.target.value })}
                            placeholder="ELRIZO maxsus aksiyasi — 15% chegirma"
                            className="w-full px-3.5 py-2 rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900 text-gray-900 dark:text-white text-xs outline-none focus:border-uzum-primary"
                          />
                        </div>

                        <div className="flex justify-end gap-2 pt-2">
                          <button
                            type="button"
                            onClick={() => setIsAddPromoModalOpen(false)}
                            className="px-4 py-2 rounded-xl bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-slate-300 text-xs font-bold hover:bg-gray-200 transition-colors"
                          >
                            {language === 'ru' ? 'Отмена' : 'Bekor qilish'}
                          </button>
                          <button
                            type="submit"
                            className="px-5 py-2 rounded-xl bg-uzum-primary hover:bg-uzum-hover text-white text-xs font-bold transition-all shadow-md"
                          >
                            {language === 'ru' ? 'Сохранить промокод' : 'Promokodni Saqlash'}
                          </button>
                        </div>
                      </form>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Promo Codes Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {promoCodes.map((promo) => {
                    const discountDisplay = promo.discountType === 'percentage' 
                      ? `${promo.discountValue}%` 
                      : `${formatPrice(promo.discountValue, true, language)}`;

                    return (
                      <motion.div
                        key={promo.id}
                        whileHover={{ y: -3, scale: 1.01 }}
                        className={`p-5 rounded-3xl border transition-all bg-white dark:bg-slate-800/90 shadow-sm flex flex-col justify-between space-y-4 ${
                          promo.isActive 
                            ? 'border-gray-200 dark:border-slate-700' 
                            : 'border-dashed border-gray-300 dark:border-slate-700 opacity-60'
                        }`}
                      >
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="text-base font-black font-mono tracking-wider text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/60 px-3 py-1 rounded-xl border border-purple-200 dark:border-purple-800">
                              {promo.code}
                            </span>
                            <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                              -{discountDisplay}
                            </span>
                          </div>

                          <p className="text-xs text-gray-600 dark:text-slate-300 leading-relaxed">
                            {promo.description}
                          </p>

                          <div className="flex items-center justify-between text-[11px] text-gray-400 dark:text-slate-400 font-medium">
                            <span>
                              {language === 'ru' ? 'Использовано:' : 'Qo\'llanilgan:'} <strong className="text-gray-900 dark:text-white">{promo.usageCount || 0} {language === 'ru' ? 'раз' : 'marta'}</strong>
                            </span>
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                              {language === 'ru' ? '1 клиент = 1 раз' : '1 kishi = 1 marta'}
                            </span>
                          </div>
                        </div>

                        <div className="pt-3 border-t border-gray-100 dark:border-slate-700/60 flex items-center justify-between text-xs">
                          <button
                            type="button"
                            onClick={() => togglePromoCode(promo.id)}
                            className={`px-3 py-1 rounded-xl font-bold transition-colors ${
                              promo.isActive
                                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100'
                                : 'bg-gray-100 dark:bg-slate-700 text-gray-500 dark:text-slate-400 hover:bg-gray-200'
                            }`}
                          >
                            {promo.isActive ? (
                              <span className="inline-flex items-center gap-1">
                                <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-300" />
                                <span>{language === 'ru' ? 'Активен' : 'Faol'}</span>
                              </span>
                            ) : (
                              <span>{language === 'ru' ? 'Отключен' : 'Nofaol'}</span>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(language === 'ru' ? `Удалить промокод ${promo.code}?` : `${promo.code} promokodini o'chirishni xohlaysizmi?`)) {
                                deletePromoCode(promo.id);
                              }
                            }}
                            className="p-1.5 text-gray-400 hover:text-rose-500 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                            title={language === 'ru' ? 'Удалить' : "O'chirish"}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              </motion.div>
            )}

            {/* SECTION: CUSTOMERS CRM */}
            {activeSection === 'customers' && (
              <motion.div 
                key="customers"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.25 }}
                className="p-6 rounded-3xl bg-white dark:bg-slate-800/90 border border-gray-200 dark:border-slate-700 shadow-sm dark:shadow-xl space-y-4 transition-colors"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                      <Users className="w-5 h-5 text-purple-600 dark:text-purple-400" />
                      <span>{language === 'ru' ? 'База клиентов (CRM)' : 'Mijozlar Bazasi (CRM)'}</span>
                    </h3>
                    <p className="text-xs text-gray-500 dark:text-slate-400">
                      {language === 'ru' ? 'Платежная дисциплина и персональный лимит' : 'Mijozlarning to\'lov intizomi va shaxsiy limiti'}
                    </p>
                  </div>
                  <span className="text-xs font-bold px-3 py-1 rounded-full bg-purple-50 dark:bg-purple-900/30 text-purple-600 dark:text-purple-300">
                    {orders.length} {language === 'ru' ? 'активных клиентов' : 'ta faol mijoz'}
                  </span>
                </div>

                {orders.length === 0 ? (
                  <div className="py-12 text-center text-gray-400 dark:text-slate-500 space-y-2">
                    <Users className="w-10 h-10 mx-auto opacity-30" />
                    <p className="text-sm font-semibold">
                      {language === 'ru' ? 'База клиентов пуста (0 покупок)' : "Mijozlar bazasi bo'sh (0 ta xarid)"}
                    </p>
                    <p className="text-xs">
                      {language === 'ru' ? 'Когда кто-то оформит заказ, данные автоматически появятся здесь' : "Biror kishi xarid qilganda mijoz ma'lumotlari avtomatik shu yerda aks etadi"}
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-gray-100 dark:divide-slate-700">
                    {orders.map((ord, idx) => {
                      const initials = (ord.customerName || '').trim().split(/\s+/).map(n => n[0] || '').join('').slice(0, 2).toUpperCase() || 'M';
                      return (
                        <motion.div 
                          key={ord.id}
                          initial={{ opacity: 0, x: -10 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: idx * 0.04 }}
                          whileHover={{ x: 6, backgroundColor: theme === 'dark' ? '#4b3d7d30' : '#f8fafc' }}
                          className="py-3.5 px-3 rounded-2xl flex justify-between items-center text-xs cursor-pointer transition-colors"
                          onClick={() => setSelectedOrder(ord)}
                        >
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-purple-600 to-indigo-600 text-white font-black flex items-center justify-center shrink-0 shadow-sm">
                              {initials}
                            </div>
                            <div>
                              <div className="font-bold text-gray-900 dark:text-white hover:text-purple-600 transition-colors">{ord.customerName || '—'}</div>
                              <div className="text-[11px] text-gray-500 dark:text-slate-400">{ord.customerPhone || '—'} • {language === 'ru' ? 'ПИНФЛ' : 'PINFL'}: {ord.pinfl || '—'}</div>
                            </div>
                          </div>

                          <div className="text-right">
                            <span className="text-amber-600 dark:text-amber-400 font-extrabold block">{formatPrice(ord.totalPrice, true, language)}</span>
                            <span className="text-emerald-600 dark:text-emerald-400 text-[10px] font-bold flex items-center justify-end gap-1">
                              <CheckCircle className="w-3 h-3" />
                              <span>{language === 'ru' ? 'Платежи: Отлично' : "To'lov holati: A'lo"}</span>
                            </span>
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                )}
              </motion.div>
            )}

            {/* SECTION: PAYMENTS (PAYME & CLICK) */}
            {activeSection === 'payments' && (
              <motion.div
                key="payments"
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.25 }}
                className="space-y-6 max-w-4xl"
              >
                {/* Header Banner */}
                <div className="p-6 rounded-3xl bg-gradient-to-r from-purple-900/90 via-indigo-900/80 to-slate-900 text-white border border-purple-700/50 shadow-xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <CreditCard className="w-6 h-6 text-teal-400" />
                      <h3 className="text-lg font-black tracking-tight">
                        {language === 'ru' ? 'Интеграция Payme и Click' : "Payme va Click Rasmiy To'lov Tizimlari"}
                      </h3>
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] font-extrabold border border-emerald-500/30">
                        Webhook Active
                      </span>
                    </div>
                    <p className="text-xs text-purple-200/80 max-w-xl">
                      {language === 'ru'
                        ? 'Настройте учетные данные мерчанта для приема реальных оплат через карты Uzcard и Humo на расчетный счет ELRIZO.'
                        : "Sayt va botda mijozlar Uzcard va Humo kartalari orqali to'lov qilganda pullar to'g'ridan-to'g'ri korxona hisob raqamiga tushishi uchun kassa kalitlarini ulang."}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleSavePaymentConfig}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-600 hover:to-emerald-700 text-white font-extrabold text-xs shadow-lg shadow-teal-500/25 flex items-center gap-2 shrink-0 transition-transform active:scale-95 cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    <span>{language === 'ru' ? 'Сохранить настройки' : 'Sozlamalarni saqlash'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* 1. PAYME BUSINESS */}
                  <div className="p-6 rounded-3xl bg-white dark:bg-slate-800/90 border border-gray-200 dark:border-slate-700 shadow-sm space-y-4">
                    <div className="flex items-center justify-between border-b border-gray-100 dark:border-slate-700/60 pb-3.5">
                      <div className="flex items-center gap-3">
                        <div className="w-24 h-11 shrink-0 rounded-2xl bg-white border border-gray-200 dark:border-slate-600 flex items-center justify-center px-2.5 shadow-sm">
                          <img src="/payments/payme.png" alt="Payme" className="max-h-6 w-auto object-contain" />
                        </div>
                        <div>
                          <h4 className="font-extrabold text-sm text-gray-900 dark:text-white">Payme Business</h4>
                          <span className="text-[10px] text-teal-600 dark:text-teal-400 font-bold">
                            {paymeMerchantId ? '🟢 ' + (language === 'ru' ? 'Боевой режим (Live)' : 'Ishchi rejim (Live)') : '🟡 ' + (language === 'ru' ? 'Тестовый режим' : 'Sinov rejimi')}
                          </span>
                        </div>
                      </div>
                      <a
                        href="https://business.payme.uz"
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1 font-bold"
                      >
                        <span>business.payme.uz</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>

                    <div className="space-y-3.5 text-xs">
                      <div>
                        <div className="flex justify-between items-center mb-1">
                          <label className="font-bold text-gray-700 dark:text-slate-300">
                            Payme Webhook URL ({language === 'ru' ? 'для кабинета Payme' : 'Payme kabineti uchun'}):
                          </label>
                          <button
                            type="button"
                            onClick={() => handleCopyWebhook(paymeWebhookUrl, 'payme')}
                            className="text-[11px] text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1 font-bold cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                            <span>{copiedWebhook === 'payme' ? (language === 'ru' ? 'Скопировано!' : 'Nusxalandi!') : (language === 'ru' ? 'Копировать' : 'Nusxalash')}</span>
                          </button>
                        </div>
                        <input
                          type="text"
                          readOnly
                          value={paymeWebhookUrl}
                          className="w-full px-3.5 py-2 rounded-xl bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-800 text-[11px] font-mono text-gray-700 dark:text-slate-300 outline-none"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-gray-700 dark:text-slate-300 mb-1">
                          Payme Merchant ID:
                        </label>
                        <input
                          type="text"
                          value={paymeMerchantId}
                          onChange={(e) => setPaymeMerchantId(e.target.value)}
                          placeholder={language === 'ru' ? "Например: 65b0c78a..." : "Masalan: 65b0c78a..."}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-gray-900 dark:text-white text-xs outline-none focus:border-teal-500 font-mono"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-gray-700 dark:text-slate-300 mb-1">
                          Payme Secret Key {language === 'ru' ? "(Ключ кассы)" : "(Kassa kaliti)"}:
                        </label>
                        <input
                          type="password"
                          value={paymeKey}
                          onChange={(e) => setPaymeKey(e.target.value)}
                          disabled
                          placeholder={language === 'ru' ? "Задаётся только на сервере: PAYME_KEY" : "Faqat serverda o'rnatiladi: PAYME_KEY"}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-gray-900 dark:text-white text-xs outline-none focus:border-teal-500 font-mono disabled:opacity-60 disabled:cursor-not-allowed"
                        />
                        <span className="text-[10px] text-gray-400 mt-0.5 block">
                          {language === 'ru'
                            ? 'Секретный ключ не хранится в браузере. Укажите его в переменных окружения сервера (Vercel → Environment Variables → PAYME_KEY).'
                            : "Maxfiy kalit brauzerda saqlanmaydi. Uni server muhit o'zgaruvchilariga kiriting (Vercel → Environment Variables → PAYME_KEY)."}
                        </span>
                      </div>

                      <div className="pt-2 flex justify-between items-center border-t border-gray-100 dark:border-slate-800">
                        <span className="text-[11px] text-gray-400">
                          Format: JSON-RPC 2.0 (Uzcard / Humo)
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const url = createPaymeInvoiceUrl({
                              orderId: 'test_order_1',
                              contractNumber: 'ELR-TEST-001',
                              amount: 50000,
                            });
                            window.open(url, '_blank');
                          }}
                          className="px-3 py-1.5 rounded-xl bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/50 text-teal-700 dark:text-teal-300 font-bold text-[11px] transition-colors flex items-center gap-1.5"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>{language === 'ru' ? 'Тестовая ссылка' : 'Sinov havolasi'}</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* 2. CLICK MERCHANT */}
                  <div className="p-6 rounded-3xl bg-white dark:bg-slate-800/90 border border-gray-200 dark:border-slate-700 shadow-sm space-y-4">
                    <div className="flex items-center justify-between border-b border-gray-100 dark:border-slate-700/60 pb-3.5">
                      <div className="flex items-center gap-3">
                        <div className="w-24 h-11 shrink-0 rounded-2xl bg-white border border-gray-200 dark:border-slate-600 flex items-center justify-center px-2.5 shadow-sm">
                          <img src="/payments/click.png" alt="Click" className="max-h-6 w-auto object-contain" />
                        </div>
                        <div>
                          <h4 className="font-extrabold text-sm text-gray-900 dark:text-white">Click Up Merchant</h4>
                          <span className="text-[10px] text-blue-600 dark:text-blue-400 font-bold">
                            {clickServiceId ? '🟢 ' + (language === 'ru' ? 'Боевой режим (Live)' : 'Ishchi rejim (Live)') : '🟡 ' + (language === 'ru' ? 'Тестовый режим' : 'Sinov rejimi')}
                          </span>
                        </div>
                      </div>
                      <a
                        href="https://merchant.click.uz"
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1 font-bold"
                      >
                        <span>merchant.click.uz</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>

                    <div className="space-y-3.5 text-xs">
                      <div>
                        <div className="flex justify-between items-center mb-1">
                          <label className="font-bold text-gray-700 dark:text-slate-300">
                            Click Webhook URL ({language === 'ru' ? 'для кабинета Click' : 'Click kabineti uchun'}):
                          </label>
                          <button
                            type="button"
                            onClick={() => handleCopyWebhook(clickWebhookUrl, 'click')}
                            className="text-[11px] text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1 font-bold cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                            <span>{copiedWebhook === 'click' ? (language === 'ru' ? 'Скопировано!' : 'Nusxalandi!') : (language === 'ru' ? 'Копировать' : 'Nusxalash')}</span>
                          </button>
                        </div>
                        <input
                          type="text"
                          readOnly
                          value={clickWebhookUrl}
                          className="w-full px-3.5 py-2 rounded-xl bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-800 text-[11px] font-mono text-gray-700 dark:text-slate-300 outline-none"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block font-bold text-gray-700 dark:text-slate-300 mb-1">
                            Click Service ID:
                          </label>
                          <input
                            type="text"
                            value={clickServiceId}
                            onChange={(e) => setClickServiceId(e.target.value)}
                            placeholder={language === 'ru' ? "Например: 31289" : "Masalan: 31289"}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-gray-900 dark:text-white text-xs outline-none focus:border-blue-500 font-mono"
                          />
                        </div>
                        <div>
                          <label className="block font-bold text-gray-700 dark:text-slate-300 mb-1">
                            Click Merchant ID:
                          </label>
                          <input
                            type="text"
                            value={clickMerchantId}
                            onChange={(e) => setClickMerchantId(e.target.value)}
                            placeholder={language === 'ru' ? "Например: 24560" : "Masalan: 24560"}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-gray-900 dark:text-white text-xs outline-none focus:border-blue-500 font-mono"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block font-bold text-gray-700 dark:text-slate-300 mb-1">
                          Click Secret Key {language === 'ru' ? "(Секретный ключ)" : "(Maxfiy kalit)"}:
                        </label>
                        <input
                          type="password"
                          value={clickSecretKey}
                          onChange={(e) => setClickSecretKey(e.target.value)}
                          disabled
                          placeholder={language === 'ru' ? "Задаётся только на сервере: CLICK_SECRET_KEY" : "Faqat serverda o'rnatiladi: CLICK_SECRET_KEY"}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-gray-900 dark:text-white text-xs outline-none focus:border-blue-500 font-mono disabled:opacity-60 disabled:cursor-not-allowed"
                        />
                        <span className="text-[10px] text-gray-400 mt-0.5 block">
                          {language === 'ru'
                            ? 'Секретный ключ не хранится в браузере. Укажите его в переменных окружения сервера (Vercel → Environment Variables → CLICK_SECRET_KEY).'
                            : "Maxfiy kalit brauzerda saqlanmaydi. Uni server muhit o'zgaruvchilariga kiriting (Vercel → Environment Variables → CLICK_SECRET_KEY)."}
                        </span>
                      </div>

                      <div className="pt-2 flex justify-between items-center border-t border-gray-100 dark:border-slate-800">
                        <span className="text-[11px] text-gray-400">
                          Format: Prepare & Complete (Click Up)
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const url = createClickInvoiceUrl({
                              orderId: 'test_order_1',
                              contractNumber: 'ELR-TEST-001',
                              amount: 50000,
                            });
                            window.open(url, '_blank');
                          }}
                          className="px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-blue-700 dark:text-blue-300 font-bold text-[11px] transition-colors flex items-center gap-1.5"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>{language === 'ru' ? 'Тестовая ссылка' : 'Sinov havolasi'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Integration Guide Box */}
                <div className="p-5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/40 text-xs text-amber-900 dark:text-amber-200 space-y-2">
                  <div className="font-extrabold flex items-center gap-2 text-sm text-amber-800 dark:text-amber-300">
                    <ShieldCheck className="w-4 h-4" />
                    <span>{language === 'ru' ? "Инструкция из 3 шагов для приёма реальных платежей:" : "Haqiqiy to'lovlarni qabul qilish bo'yicha 3 qadamli qo'llanma:"}</span>
                  </div>
                  <ol className="list-decimal pl-5 space-y-1.5 text-[11px] text-amber-800/90 dark:text-amber-300/80 leading-relaxed">
                    {language === 'ru' ? (
                      <>
                        <li>
                          Заключите договор от имени вашей компании (ИП или ООО) в <strong>Payme Business (business.payme.uz)</strong> или <strong>Click Merchant (merchant.click.uz)</strong>.
                        </li>
                        <li>
                          Скопируйте указанные выше <strong>Webhook URL</strong> в раздел <em>Настройки (URL-уведомления)</em> личного кабинета.
                        </li>
                        <li>
                          Введите выданные <strong>Merchant ID</strong> в поля выше и нажмите <strong>«Сохранить настройки»</strong>, а <strong>Secret Key</strong> (PAYME_KEY / CLICK_SECRET_KEY) добавьте в переменные окружения сервера (Vercel). После этого все оплаты клиентов будут поступать прямо на ваш банковский счёт!
                        </li>
                      </>
                    ) : (
                      <>
                    <li>
                      <strong>Payme Business (business.payme.uz)</strong> yoki <strong>Click Merchant (merchant.click.uz)</strong> da korxonangiz (YaTT yoki MCHJ) nomidan shartnoma tuzing.
                    </li>
                    <li>
                      Shaxsiy kabinetingizdagi <em>Sozlamalar (URL bildirishnomalar)</em> bo'limiga yuqoridagi <strong>Webhook URL</strong> manzillarini nusxalab qo'ying.
                    </li>
                    <li>
                      Sizga berilgan <strong>Merchant ID</strong> ni yuqoridagi kataklarga yozib, <strong>«Sozlamalarni saqlash»</strong> tugmasini bosing; <strong>Secret Key</strong> (PAYME_KEY / CLICK_SECRET_KEY) ni esa server muhit o'zgaruvchilariga (Vercel) kiriting. Shundan so'ng mijozlar to'lagan barcha pullar to'g'ridan-to'g'ri bank hisob raqamingizga tushadi!
                    </li>
                      </>
                    )}
                  </ol>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* 3. FULL ANIMATED APPLICATION DOSSIER MODAL */}
      <AnimatePresence>
        {selectedOrder && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.88, y: 25 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.88, y: 25 }}
              transition={{ type: 'spring', damping: 25, stiffness: 350 }}
              className="w-full max-w-2xl bg-white dark:bg-slate-800 rounded-3xl border border-gray-200 dark:border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            >
              {/* Modal Header */}
              <div className="p-5 border-b border-gray-100 dark:border-slate-800 flex items-center justify-between bg-gray-50/50 dark:bg-slate-900/50">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-purple-100 dark:bg-purple-950/60 text-uzum-primary dark:text-purple-300 flex items-center justify-center font-bold shadow-xs">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-gray-900 dark:text-white">
                      {language === 'ru' ? 'Договор №' : 'Shartnoma №'} {selectedOrder.contractNumber || selectedOrder.id}
                    </h3>
                    <span className="text-xs text-gray-400">
                      {language === 'ru' ? 'Дата оформления:' : 'Rasmiylashtirilgan sana:'} {selectedOrder.createdAt && !isNaN(new Date(selectedOrder.createdAt).getTime()) ? new Date(selectedOrder.createdAt).toLocaleString(language === 'ru' ? 'ru-RU' : 'uz-UZ') : '—'}
                    </span>
                  </div>
                </div>
                <motion.button
                  whileHover={{ scale: 1.15, rotate: 90 }}
                  whileTap={{ scale: 0.9 }}
                  onClick={() => setSelectedOrder(null)}
                  className="p-2 text-gray-400 hover:text-gray-700 dark:hover:text-white rounded-full hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <X className="w-5 h-5" />
                </motion.button>
              </div>

              {/* Modal Body */}
              <div className="p-6 overflow-y-auto space-y-5 text-xs">
                {/* Customer Info Card */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-2xl bg-gray-50 dark:bg-slate-900/60 border border-gray-200 dark:border-slate-700">
                  <div>
                    <span className="text-gray-400 block text-[11px]">{language === 'ru' ? 'Ф.И.О клиента:' : 'Mijoz F.I.Sh:'}</span>
                    <strong className="text-sm text-gray-900 dark:text-white">{selectedOrder.customerName || '—'}</strong>
                  </div>
                  <div>
                    <span className="text-gray-400 block text-[11px]">{language === 'ru' ? 'Номер телефона:' : 'Telefon raqami:'}</span>
                    <strong className="text-sm font-mono text-gray-900 dark:text-white">{selectedOrder.customerPhone || '—'}</strong>
                  </div>
                  <div>
                    <span className="text-gray-400 block text-[11px]">{language === 'ru' ? 'ПИНФЛ:' : 'JShShIR (PINFL):'}</span>
                    <strong className="text-xs font-mono text-purple-600 dark:text-purple-300">{selectedOrder.pinfl || '—'}</strong>
                  </div>
                  <div>
                    <span className="text-gray-400 block text-[11px]">{language === 'ru' ? 'Адрес доставки:' : 'Yetkazish manzili:'}</span>
                    <strong className="text-xs text-gray-900 dark:text-white">{selectedOrder.deliveryAddress || '—'}</strong>
                  </div>
                </div>

                {/* Scoring & Financial Details */}
                <div className="p-4 rounded-2xl bg-gradient-to-r from-purple-900/90 to-indigo-900/90 text-white space-y-3 shadow-md">
                  <div className="flex justify-between items-center border-b border-white/10 pb-2">
                    <span className="text-purple-200 font-bold flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-400" />
                      <span>{language === 'ru' ? 'Кредитный скоринг:' : 'Kredit Skoringi:'}</span>
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-extrabold border border-emerald-400/30">
                      {(() => {
                        const score = selectedOrder.scoringScore || 795;
                        const grade = score >= 750
                          ? (language === 'ru' ? 'Отлично' : "A'lo")
                          : score >= 600
                            ? (language === 'ru' ? 'Средний' : "O'rtacha")
                            : (language === 'ru' ? 'Низкий' : 'Past');
                        return `${score} ${language === 'ru' ? 'баллов' : 'ball'} (${grade})`;
                      })()}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center pt-1">
                    <div>
                      <span className="text-[10px] text-purple-300 block">{language === 'ru' ? 'Общая сумма:' : 'Jami summa:'}</span>
                      <strong className="text-sm text-amber-300">{formatPrice(selectedOrder.totalPrice, true, language)}</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-purple-300 block">{language === 'ru' ? 'Срок:' : 'Muddat:'}</span>
                      <strong className="text-sm text-white">{selectedOrder.installmentMonths ? `${selectedOrder.installmentMonths} ${language === 'ru' ? 'мес' : 'oy'}` : (language === 'ru' ? 'Наличные' : 'Naqd')}</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-purple-300 block">{language === 'ru' ? 'Ежемесячный платёж:' : "Oylik to'lov:"}</span>
                      <strong className="text-sm text-amber-300">{formatPrice(selectedOrder.monthlyPayment || 0, true, language)}/{language === 'ru' ? 'мес' : 'oy'}</strong>
                    </div>
                  </div>
                </div>

                {/* Items in Contract */}
                <div className="space-y-2">
                  <span className="font-bold text-gray-700 dark:text-slate-300 block uppercase tracking-wider text-[11px]">
                    {language === 'ru' ? 'Товары в договоре' : 'Shartnomadagi tovarlar'} ({selectedOrder.items?.length || 0}):
                  </span>
                  <div className="divide-y divide-gray-100 dark:divide-slate-800 border border-gray-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    {selectedOrder.items?.map((item, i) => (
                      <div key={i} className="p-3 bg-white dark:bg-slate-900/50 flex justify-between items-center">
                        <div>
                          <span className="font-bold text-gray-900 dark:text-white block">{item.title}</span>
                          <span className="text-gray-400 text-[11px]">{item.quantity || 1} {language === 'ru' ? 'шт' : 'dona'} • {formatPrice(item.price, true, language)}</span>
                        </div>
                        <div className="text-right">
                          <span className="font-extrabold text-gray-900 dark:text-white block">{formatPrice((Number(item.price) || 0) * (Number(item.quantity) || 1), true, language)}</span>
                          {!!item.monthlyPayment && (
                            <span className="text-[10px] text-purple-600 dark:text-purple-300 font-bold">
                              {formatPrice(item.monthlyPayment, true, language)}/{language === 'ru' ? 'мес' : 'oy'}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Status action buttons */}
                <div className="pt-2 flex flex-wrap gap-2">
                  <motion.button
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={() => {
                      updateOrderStatus(selectedOrder.id, 'scoring_approved');
                      setSelectedOrder({ ...selectedOrder, status: 'scoring_approved' });
                      addToast(language === 'ru' ? 'Договор успешно подтвержден!' : 'Shartnoma tasdiqlandi!', 'success');
                    }}
                    className="flex-1 py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl flex items-center justify-center gap-1.5 shadow-sm"
                  >
                    <Check className="w-4 h-4" />
                    <span>{language === 'ru' ? 'Одобрить' : 'Tasdiqlash'}</span>
                  </motion.button>

                  <motion.button
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={() => {
                      updateOrderStatus(selectedOrder.id, 'delivered');
                      setSelectedOrder({ ...selectedOrder, status: 'delivered' });
                      addToast(language === 'ru' ? "Статус заказа обновлен на 'Доставлено'!" : "Shartnoma 'Yetkazildi' holatiga o'tkazildi!", 'info');
                    }}
                    className="flex-1 py-2.5 px-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl flex items-center justify-center gap-1.5 shadow-sm"
                  >
                    <Package className="w-4 h-4" />
                    <span>{language === 'ru' ? 'Доставлено' : 'Yetkazildi'}</span>
                  </motion.button>

                  <motion.button
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={() => {
                      if (!window.confirm(language === 'ru' ? `Удалить договор ${selectedOrder.contractNumber || selectedOrder.id}?` : `${selectedOrder.contractNumber || selectedOrder.id} shartnomasini o'chirishni tasdiqlaysizmi?`)) return;
                      deleteOrder(selectedOrder.id);
                      setSelectedOrder(null);
                    }}
                    className="py-2.5 px-4 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 hover:bg-rose-100 rounded-xl font-bold flex items-center justify-center gap-1.5"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>{language === 'ru' ? 'Удалить' : "O'chirish"}</span>
                  </motion.button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 4. EDIT PRODUCT MODAL (SUPABASE CONNECTED) */}
      <AnimatePresence>
        {editingProduct && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              transition={{ type: 'spring', damping: 25, stiffness: 350 }}
              className="w-full max-w-xl bg-white dark:bg-slate-800 rounded-3xl border border-gray-200 dark:border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            >
              {/* Header */}
              <div className="p-5 border-b border-gray-100 dark:border-slate-700 flex items-center justify-between bg-gray-50/60 dark:bg-slate-900/60">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-purple-100 dark:bg-purple-950/60 text-uzum-primary dark:text-purple-300 flex items-center justify-center font-bold">
                    <Pencil className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-gray-900 dark:text-white">
                      {language === 'ru' ? "Редактирование товара" : "Mahsulotni tahrirlash"}
                    </h3>
                    <p className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
                      ● {language === 'ru' ? "Сразу обновляется в базе Supabase Cloud" : "Supabase Cloud bazasida darhol yangilanadi"}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingProduct(null)}
                  className="p-2 rounded-xl text-gray-400 hover:text-gray-600 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Form Body */}
              <form onSubmit={handleSaveEditedProduct} className="p-5 space-y-4 overflow-y-auto">
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                    {language === 'ru' ? "Название товара *" : "Mahsulot nomi *"}
                  </label>
                  <input
                    type="text"
                    required
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-gray-900 dark:text-white text-xs font-medium focus:ring-2 focus:ring-purple-500 outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                      {language === 'ru' ? "Цена (сум) *" : "Narxi (so'm) *"}
                    </label>
                    <input
                      type="text"
                      required
                      value={editPrice}
                      onChange={(e) => setEditPrice(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-gray-900 dark:text-white text-xs font-medium focus:ring-2 focus:ring-purple-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                      {language === 'ru' ? "Исходная цена (без скидки)" : "Asl narxi (chegirmasiz)"}
                    </label>
                    <input
                      type="text"
                      value={editOriginalPrice}
                      onChange={(e) => setEditOriginalPrice(e.target.value)}
                      placeholder={language === 'ru' ? "Необязательно" : "Ixtiyoriy"}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-gray-900 dark:text-white text-xs font-medium focus:ring-2 focus:ring-purple-500 outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                    {language === 'ru' ? "Категория *" : "Kategoriya *"}
                  </label>
                  <CustomSelect
                    value={editCategoryId}
                    onChange={setEditCategoryId}
                    options={CATEGORIES.map(c => ({ value: c.id, label: c.name }))}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                    {language === 'ru' ? "Ссылка на основное фото (URL)" : "Asosiy rasm havolasi (URL)"}
                  </label>
                  <input
                    type="text"
                    value={editImage}
                    onChange={(e) => setEditImage(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-gray-900 dark:text-white text-xs font-medium focus:ring-2 focus:ring-purple-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                    {language === 'ru' ? "Описание" : "Tavsif"}
                  </label>
                  <textarea
                    rows={3}
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-gray-900 dark:text-white text-xs font-medium focus:ring-2 focus:ring-purple-500 outline-none resize-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-gray-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={editHasZeroDown}
                      onChange={(e) => setEditHasZeroDown(e.target.checked)}
                      className="w-4 h-4 text-purple-600 rounded"
                    />
                    <span>{language === 'ru' ? "Рассрочка 0-0-12 без первого взноса" : "0-0-12 Boshlang'ich to'lovsiz nasiya"}</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-gray-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={editInStock}
                      onChange={(e) => setEditInStock(e.target.checked)}
                      className="w-4 h-4 text-emerald-600 rounded"
                    />
                    <span>{language === 'ru' ? "В наличии" : "Omborda mavjud"}</span>
                  </label>
                </div>

                {/* Footer Buttons */}
                <div className="pt-3 border-t border-gray-100 dark:border-slate-700 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setEditingProduct(null)}
                    className="px-4 py-2.5 rounded-xl bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-slate-200 font-bold text-xs hover:bg-gray-200 transition-colors cursor-pointer"
                  >
                    {language === 'ru' ? "Отмена" : "Bekor qilish"}
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingProduct}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 text-white font-extrabold text-xs shadow-md shadow-purple-500/25 hover:brightness-110 transition-all flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    {isSavingProduct ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    <span>{language === 'ru' ? "Сохранить (Supabase и кэш)" : "Saqlash (Supabase & Kesh)"}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
