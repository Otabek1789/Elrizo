'use client';
import React, { useState, useMemo, useEffect } from 'react';
import { useParams, useNavigate, Link } from '@/lib/navigation';
import { 
  Star, 
  Heart, 
  Share2, 
  Truck, 
  ShieldCheck, 
  RotateCcw, 
  Check, 
  ShoppingBag, 
  CreditCard, 
  ChevronRight, 
  Scale,
  ThumbsUp,
  Send,
  CheckCircle2,
  HardDrive,
  Palette,
  RefreshCw,
  Camera,
  X,
  ZoomIn,
  HelpCircle,
  Clock,
  Image as ImageIcon
} from 'lucide-react';
import { useStore } from '../store/useStore';
import { formatPrice, calculateMonthlyPaymentQuick } from '../utils/calculator';
import { InstallmentCalculator } from '../components/InstallmentCalculator';
import { ProductCard } from '../components/ProductCard';
import { ImageLightbox } from '../components/ImageLightbox';
import { useTranslation, getCategoryTitle } from '../utils/translations';
import { sendProductToTelegram } from '../utils/telegramBot';
import { DEFAULT_PRODUCT_COLORS } from '../data/mockReviews';
import { getStorageOptions, isPhoneProduct as checkIsPhoneProduct } from '../utils/productVariants';
import { ProductGridSkeleton } from '../components/ProductCardSkeleton';
import type { Product } from '../types';

const SPEC_KEY_MAP: Record<string, string> = {
  'Brend': 'Бренд',
  'Ekran': 'Экран',
  'Protsessor': 'Процессор',
  'Xotira': 'Память',
  'Kamera': 'Камера',
  'Asosiy kamera': 'Основная камера',
  'Batareya': 'Аккумулятор',
  'Kafolat': 'Гарантия',
  'Zaryadlash': 'Зарядка',
  'Himoya': 'Защита',
  'Korpus': 'Корпус',
  'Sensorlar': 'Датчики',
  'Chip': 'Чип',
  'Shovqin so\'ndirish': 'Шумоподавление',
  'Komplekt': 'Комплектация',
  'Ekran o\'lchami': 'Размер экрана',
  'Ruxsat': 'Разрешение',
  'Hajmi': 'Объем',
  'Tizim': 'Система',
  'Kompressor': 'Компрессор',
  'Yuklash sig\'imi': 'Загрузка',
  'Siqish tezligi': 'Скорость отжима',
  'Dvigatel': 'Двигатель',
  'Material': 'Материал',
  'Quvvat': 'Мощность',
  'Datchik': 'Датчик',
  'Dasturlar': 'Программы',
  'Filtr': 'Фильтр',
  'Xona maydoni': 'Площадь помещения',
  'Bosim': 'Давление',
  'Kapuchinator': 'Капучинатор',
  'Harorat': 'Температура',
  'Pichoqlar': 'Лезвия',
  'Funktsiyalar': 'Функции',
  'Pik toki': 'Пиковый ток',
  'Maksimal quvvat': 'Максимальная мощность',
  'Nominal quvvat': 'Номинальная мощность',
  'Turi': 'Тип',
  'O\'rnatish': 'Установка',
  'Dasta': 'Ручка',
  'Qo\'shimcha': 'Дополнительно',
};

export const ProductDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const products = useStore((s) => s.products);
  const selectedProductId = useStore((s) => s.selectedProductId);
  const isCloudSyncing = useStore((s) => s.isCloudSyncing);
  const { t, language } = useTranslation();
  const [hasMounted, setHasMounted] = useState(false);
  useEffect(() => setHasMounted(true), []);

  // URL dagi id ustuvor; topilmasa boshqa (birinchi) mahsulotni ko'rsatib yubormaymiz
  let targetId: string | null = selectedProductId;
  if (id) {
    try {
      targetId = decodeURIComponent(String(id));
    } catch {
      targetId = String(id);
    }
  }
  const product = targetId ? products.find((p) => p.id === targetId) : undefined;

  if (!product) {
    // Bulutdan (Supabase) mahsulotlar hali yuklanayotgan bo'lishi mumkin
    if (!hasMounted || isCloudSyncing) {
      return (
        <div className="max-w-7xl mx-auto px-4 py-6 pb-24 md:pb-8">
          <ProductGridSkeleton count={4} />
        </div>
      );
    }
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center space-y-4 pb-24 md:pb-16">
        <h1 className="text-2xl font-black text-gray-900">
          {language === 'ru' ? 'Товар не найден' : 'Mahsulot topilmadi'}
        </h1>
        <p className="text-sm text-gray-500">
          {language === 'ru'
            ? 'Запрашиваемый товар удалён или временно недоступен.'
            : "Qidirilgan mahsulot o'chirilgan yoki vaqtincha mavjud emas."}
        </p>
        <Link
          to="/catalog"
          className="inline-flex px-6 py-3 rounded-2xl bg-uzum-primary hover:bg-uzum-hover text-white font-extrabold text-sm transition-colors"
        >
          {t('goToCatalog')}
        </Link>
      </div>
    );
  }

  // key: boshqa mahsulotga o'tilganda barcha lokal holat (rasm, rang, xotira, miqdor, forma) toza boshlanadi
  return <ProductDetailContent key={product.id} product={product} />;
};

const ProductDetailContent: React.FC<{ product: Product }> = ({ product }) => {
  const navigate = useNavigate();

  const {
    products,
    navigateToCategory,
    toggleFavorite,
    isFavorite,
    addToCart,
    addToast,
    user,
    openLoginRequiredModal,
    comparisonList,
    addToComparison,
    removeFromComparison,
    openComparisonModal,
    reviews,
    addReview,
    questions,
    addProductQuestion,
    recentlyViewedIds,
    addRecentlyViewed,
  } = useStore();
  const { t, language } = useTranslation();

  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [imageError, setImageError] = useState(false);
  const fallbackDetailImg = '/products/placeholder.svg';
  const [quantity, setQuantity] = useState(1);
  const [activeTab, setActiveTab] = useState<'specs' | 'description' | 'reviews' | 'questions'>('specs');

  // Lightbox state (#5)
  const [lightboxState, setLightboxState] = useState<{ images: string[]; index: number } | null>(null);

  // Recently Viewed tracking + reset UI state when switching products (#3)
  useEffect(() => {
    if (product?.id) {
      addRecentlyViewed(product.id);
      setSelectedImageIndex(0);
      setImageError(false);
      setQuantity(1);
      setActiveTab('specs');
      setLightboxState(null);
    }
  }, [product?.id, addRecentlyViewed]);

  // Ushbu tovar smartfon/telefon ekanligini aniqlash (Faqat telefonlarda rang va xotira varianti bo'ladi)
  // Noutbuklar va boshqa tovarlar (Tefal, maishiy texnika va h.k.) uchun rang/xotira bloklari umuman chiqmaydi!
  // Qoida src/utils/productVariants.ts da — server ham buyurtma narxini shu bo'yicha tekshiradi
  const isPhoneProduct = useMemo(() => checkIsPhoneProduct(product), [product]);

  // Telefon brendiga mos keladigan haqiqiy ranglar
  const availableColors = useMemo(() => {
    if (!isPhoneProduct) return [];
    if (product.colors && product.colors.length > 0) return product.colors;
    const titleLower = (product.title || '').toLowerCase();
    if (titleLower.includes('iphone') || titleLower.includes('apple')) {
      return [
        { name: 'Natural Titanium', hex: '#9A9590' },
        { name: 'Black Titanium', hex: '#2B2B2B' },
        { name: 'White Titanium', hex: '#F2F1ED' },
        { name: 'Desert Titanium', hex: '#C5B5A5' },
      ];
    }
    if (titleLower.includes('samsung') || titleLower.includes('galaxy')) {
      return [
        { name: 'Titanium Gray', hex: '#878681' },
        { name: 'Titanium Black', hex: '#282828' },
        { name: 'Titanium Violet', hex: '#59536B' },
        { name: 'Titanium Yellow', hex: '#E8DFB8' },
      ];
    }
    if (titleLower.includes('xiaomi') || titleLower.includes('redmi')) {
      return [
        { name: 'Midnight Black', hex: '#1C1C1E' },
        { name: 'Aurora Purple', hex: '#6D5BA3' },
        { name: 'Moonlight White', hex: '#F5F5F7' },
        { name: 'Ocean Blue', hex: '#3A6B88' },
      ];
    }
    return [
      { name: language === 'ru' ? 'Черный (Black)' : 'Qora (Black)', hex: '#1C1C1E' },
      { name: language === 'ru' ? 'Белый (White)' : 'Oq (White)', hex: '#F5F5F7' },
      { name: language === 'ru' ? 'Синий (Blue)' : "Ko'k (Blue)", hex: '#3A6B88' },
      { name: language === 'ru' ? 'Серый (Gray)' : 'Kulrang (Gray)', hex: '#8E8E93' },
    ];
  }, [isPhoneProduct, product.colors, product.title, language]);

  const availableStorage = useMemo(() => getStorageOptions(product), [product]);

  // Tanlov indeks/o'lcham bo'yicha saqlanadi: til almashganda (rang nomlari tarjima qilinadi) yoki
  // mahsulotlar bulutdan qayta yuklanganda foydalanuvchi tanlovi birinchi variantga qaytib ketmaydi
  const [selectedColorIdx, setSelectedColorIdx] = useState(0);
  const [selectedStorageSize, setSelectedStorageSize] = useState<string | null>(null);
  const selectedColor = availableColors[selectedColorIdx] || availableColors[0] || null;
  const selectedStorage =
    availableStorage.find((opt) => opt.size === selectedStorageSize) || availableStorage[0] || null;

  // Rangga biriktirilgan rasmlar bo'lsa (colors[].images / colors[].image) — galereya shu rangdan boshlanadi
  const galleryImages = useMemo(() => {
    const base = (product.images || []).filter(Boolean);
    const color = selectedColor as { image?: string; images?: string[] } | null;
    const colorImgs = (color?.images && color.images.length > 0
      ? color.images
      : color?.image
      ? [color.image]
      : []
    ).filter(Boolean);
    if (colorImgs.length === 0) return base;
    return [...colorImgs, ...base.filter((img) => !colorImgs.includes(img))];
  }, [product.images, selectedColor]);

  // Dynamic price based on selected storage (faqat telefonlar uchun)
  const effectivePrice = isPhoneProduct && selectedStorage?.priceOffset
    ? product.price + selectedStorage.priceOffset
    : product.price;

  const effectiveOriginalPrice = product.originalPrice
    ? (isPhoneProduct && selectedStorage?.priceOffset ? product.originalPrice + selectedStorage.priceOffset : product.originalPrice)
    : undefined;

  const monthlyPayment = calculateMonthlyPaymentQuick(effectivePrice, 12, product.hasZeroDown !== false);

  const favorite = isFavorite(product.id);
  const isCompared = comparisonList.includes(product.id);

  // Reviews state for this product
  const productReviews = reviews[product.id] || [];
  const [newReviewRating, setNewReviewRating] = useState(5);
  const [newReviewAuthor, setNewReviewAuthor] = useState(user?.fullName || '');
  const [newReviewComment, setNewReviewComment] = useState('');
  const [newReviewImages, setNewReviewImages] = useState<string[]>([]);
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [likedReviews, setLikedReviews] = useState<Record<string, boolean>>({});

  // Q&A state (#5)
  const productQuestions = questions[product.id] || [];
  const [newQuestionAuthor, setNewQuestionAuthor] = useState(user?.fullName || '');
  const [newQuestionText, setNewQuestionText] = useState('');

  // Related & Recently Viewed products
  const relatedProducts = products
    .filter((p) => p.id !== product.id && p.categoryId === product.categoryId)
    .slice(0, 4);

  const recentlyViewedProducts = recentlyViewedIds
    .filter((rid) => rid !== product.id)
    .map((rid) => products.find((p) => p.id === rid))
    .filter((p): p is NonNullable<typeof p> => Boolean(p))
    .slice(0, 4);

  // Tanlangan rang/xotira bilan sozlangan mahsulot (savat, Telegram va kalkulyator uchun yagona manba)
  const configuredItemTitle = isPhoneProduct && selectedStorage && selectedColor
    ? `${product.title} (${selectedStorage.size}, ${selectedColor.name})`
    : product.title;
  const configuredProduct = {
    ...product,
    price: effectivePrice,
    originalPrice: effectiveOriginalPrice,
    title: configuredItemTitle,
  };

  // Omborda mavjud sonidan ko'p qo'shib bo'lmaydi (savatdagi miqdor ham hisobga olinadi)
  const hasStockLimit = typeof product.stockCount === 'number';
  const exceedsStock = () => {
    if (!hasStockLimit) return false;
    const inCartQty = useStore.getState().cart.find((item) => item.product.id === product.id)?.quantity || 0;
    if (inCartQty + quantity > product.stockCount) {
      addToast(
        language === 'ru'
          ? `На складе доступно только ${product.stockCount} шт.`
          : `Omborda faqat ${product.stockCount} dona mavjud`,
        'warning'
      );
      return true;
    }
    return false;
  };

  const handleAddToCart = () => {
    if (!user) {
      openLoginRequiredModal();
      return;
    }
    if (exceedsStock()) return;
    addToCart(configuredProduct, 12, 'full', quantity);
  };

  const handleBuyInstallment = () => {
    if (!user) {
      openLoginRequiredModal();
      return;
    }
    if (exceedsStock()) {
      // Tovar savatda allaqachon bor bo'lsa — mavjud miqdor bilan rasmiylashtirishga o'tamiz
      if (useStore.getState().cart.some((item) => item.product.id === product.id)) navigate('/checkout');
      return;
    }
    addToCart(configuredProduct, 12, 'installment', quantity);
    // Omborda yo'q bo'lsa addToCart savatga qo'shmaydi — checkoutga o'tmaymiz
    if (!useStore.getState().cart.some((item) => item.product.id === product.id)) return;
    navigate('/checkout');
  };

  const handleToggleComparison = () => {
    if (isCompared) {
      removeFromComparison(product.id);
      addToast(
        language === 'ru'
          ? 'Товар удален из сравнения' : 'Taqqoslashdan olib tashlandi',
        'info'
      );
    } else {
      // addToComparison o'zi natija haqida xabar beradi (qo'shildi / allaqachon bor / 4 tadan oshdi)
      addToComparison(product.id);
    }
  };

  const handleShare = async () => {
    try {
      if (!navigator.clipboard) throw new Error('Clipboard API unavailable');
      await navigator.clipboard.writeText(window.location.href);
      addToast(t('linkCopied'), 'info');
    } catch {
      addToast(
        language === 'ru' ? 'Не удалось скопировать ссылку' : "Havolani nusxalab bo'lmadi",
        'error'
      );
    }
  };

  const [isSendingToTelegram, setIsSendingToTelegram] = useState(false);

  const handleSendToTelegram = async () => {
    if (isSendingToTelegram) return;
    setIsSendingToTelegram(true);
    try {
      const res = await sendProductToTelegram(configuredProduct, {
        color: isPhoneProduct && selectedColor ? selectedColor.name : undefined,
        storage: isPhoneProduct && selectedStorage ? selectedStorage.size : undefined,
        price: effectivePrice,
        monthlyPayment: monthlyPayment,
        user: user,
        quantity: quantity,
      });

      if (res.success) {
        addToast(`«${product.title}» ${t('telegramProductSent')}`, 'success');
      } else {
        addToast(res.message, 'error');
      }
    } catch {
      addToast(
        language === 'ru' ? 'Ошибка отправки в Telegram. Попробуйте ещё раз.' : "Telegramga yuborishda xatolik. Qayta urinib ko'ring.",
        'error'
      );
    } finally {
      setIsSendingToTelegram(false);
    }
  };

  const handleSubmitReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newReviewComment.trim()) {
      addToast(
        language === 'ru'
          ? 'Пожалуйста, введите текст отзыва' : 'Iltimos, sharh matnini kiriting',
        'warning'
      );
      return;
    }
    setIsSubmittingReview(true);
    setTimeout(() => {
      addReview(product.id, {
        userName: newReviewAuthor.trim() || (language === 'ru' ? 'Покупатель' : 'Mijoz'),
        rating: newReviewRating,
        comment: newReviewComment.trim(),
        images: newReviewImages,
      });
      setNewReviewComment('');
      setNewReviewImages([]);
      setIsSubmittingReview(false);
      // Muvaffaqiyat xabarini addReview o'zi ko'rsatadi (ikki marta chiqmasligi uchun bu yerda yo'q)
    }, 400);
  };

  const toggleReviewLike = (reviewId: string) => {
    setLikedReviews(prev => ({ ...prev, [reviewId]: !prev[reviewId] }));
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-4 sm:py-6 pb-24 md:pb-8 space-y-8 animate-in fade-in duration-300">
      {/* Breadcrumb Navigation */}
      <nav className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400 overflow-x-auto pb-1 no-scrollbar">
        <Link
          to="/"
          className="hover:text-uzum-primary dark:hover:text-purple-400 transition-colors shrink-0"
        >
          {t('home')}
        </Link>
        <ChevronRight className="w-3.5 h-3.5 shrink-0 text-gray-400 dark:text-slate-600" />
        <Link
          to={`/catalog?category=${product.categoryId}`}
          onClick={() => navigateToCategory(product.categoryId)}
          className="hover:text-uzum-primary dark:hover:text-purple-400 transition-colors shrink-0 no-underline"
        >
          {getCategoryTitle(product.categoryId, language)}
        </Link>
        <ChevronRight className="w-3.5 h-3.5 shrink-0 text-gray-400 dark:text-slate-600" />
        <span className="text-gray-900 dark:text-white font-medium truncate max-w-xs">{product.title}</span>
      </nav>

      {/* Main Product Showcase Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Image Gallery (5 cols) */}
        <div className="lg:col-span-5 flex flex-col-reverse sm:flex-row gap-3">
          {/* Thumbnails */}
          <div className="flex sm:flex-col gap-2 overflow-x-auto sm:overflow-y-auto sm:max-h-[480px] no-scrollbar">
            {galleryImages.map((img, idx) => (
              <button
                key={`${img}-${idx}`}
                type="button"
                aria-label={`${product.title} — ${idx + 1}`}
                onClick={() => {
                  setSelectedImageIndex(idx);
                  setImageError(false);
                }}
                className={`w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden border-2 transition-all shrink-0 bg-white dark:bg-slate-800 p-1 ${
                  selectedImageIndex === idx
                    ? 'border-uzum-primary shadow-sm ring-2 ring-purple-100 dark:ring-purple-900/50'
                    : 'border-gray-200 dark:border-slate-800 hover:border-gray-300 opacity-80'
                }`}
              >
                <img 
                  src={img} 
                  alt="" 
                  onError={(e) => { (e.currentTarget as HTMLImageElement).src = fallbackDetailImg; }}
                  className="w-full h-full object-contain p-1 rounded-lg" 
                />
              </button>
            ))}
          </div>

          {/* Main Big Image (Click to Zoom Lightbox) */}
          <div
            onClick={() => {
              const gallery = !imageError && galleryImages.length > 0 ? galleryImages : [fallbackDetailImg];
              setLightboxState({ images: gallery, index: selectedImageIndex });
            }}
            className="group/img flex-1 relative aspect-square bg-white dark:bg-slate-800/90 rounded-2xl border border-gray-200 dark:border-slate-800 overflow-hidden flex items-center justify-center shadow-sm cursor-zoom-in"
          >
            <img
              src={!imageError && galleryImages.length > 0 ? (galleryImages[selectedImageIndex] || galleryImages[0] || fallbackDetailImg) : fallbackDetailImg}
              alt={product.title}
              onError={() => setImageError(true)}
              className="w-full h-full object-contain pt-10 pb-4 px-6 transition-all duration-300 group-hover/img:scale-[1.03]"
            />

            <span className="absolute bottom-3 right-3 px-2.5 py-1 rounded-full bg-black/65 text-white text-[10px] font-bold flex items-center gap-1 opacity-80 sm:opacity-0 group-hover/img:opacity-100 transition-opacity pointer-events-none">
              <ZoomIn className="w-3 h-3" />
              <span>{t('zoomImageHint')}</span>
            </span>

            {/* Badges - Gorizontal qatorda, mahsulotni to'smaydi */}
            <div className="absolute top-3 left-3 flex items-center gap-2 z-10 pointer-events-none">
              {product.hasZeroDown && (
                <span className="inline-flex items-center gap-1 bg-emerald-600 text-white text-xs font-bold px-2.5 py-1 rounded-lg shadow-sm w-fit">
                  0-0-12 {t('zeroDownBadge')}
                </span>
              )}
              {(product.discountPercentage || 0) > 0 && (
                <span className="inline-flex items-center justify-center bg-rose-500 text-white text-xs font-bold px-2.5 py-0.5 rounded-lg shadow-sm w-fit">
                  -{product.discountPercentage}%
                </span>
              )}
            </div>

            {/* Top Right Actions: Compare, Favorite & Share */}
            <div className="absolute top-3 right-3 flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
              {/* Compare Button */}
              <button
                type="button"
                aria-pressed={isCompared}
                aria-label={isCompared ? t('productCompareRemoveTooltip') : t('productCompareAddTooltip')}
                onClick={handleToggleComparison}
                className={`p-2.5 rounded-full shadow-sm border transition-all ${
                  isCompared
                    ? 'bg-primary-600 text-white border-primary-600 ring-2 ring-primary-300'
                    : 'bg-white/90 dark:bg-slate-700/90 hover:bg-white text-gray-500 hover:text-primary-600 dark:text-slate-300 dark:hover:text-primary-400 border-gray-200/60 dark:border-slate-700'
                }`}
                title={isCompared 
                  ? (language === 'ru' ? "Удалить из сравнения" : "Taqqoslashdan o'chirish") 
                  : (language === 'ru' ? "Добавить к сравнению" : "Taqqoslashga qo'shish")
                }
              >
                <Scale className="w-4 h-4" />
              </button>

              <button
                type="button"
                aria-label={t('shareBtn')}
                onClick={handleShare}
                className="p-2.5 rounded-full bg-white/90 dark:bg-slate-700/90 hover:bg-white text-gray-500 hover:text-gray-900 dark:text-slate-300 dark:hover:text-white shadow-sm border border-gray-200/60 dark:border-slate-700 transition-colors"
                title={t('shareBtn')}
              >
                <Share2 className="w-4 h-4" />
              </button>

              <button
                type="button"
                aria-label={t('addToFavoritesTitle')}
                aria-pressed={favorite}
                onClick={() => toggleFavorite(product.id)}
                className="p-2.5 rounded-full bg-white/90 dark:bg-slate-700/90 hover:bg-white text-gray-400 hover:text-rose-500 dark:text-slate-300 dark:hover:text-rose-400 shadow-sm border border-gray-200/60 dark:border-slate-700 transition-colors"
                title={t('addToFavoritesTitle')}
              >
                <Heart className={`w-4 h-4 ${favorite ? 'fill-rose-500 text-rose-500' : ''}`} />
              </button>
            </div>
          </div>
        </div>

        {/* Center / Right Column: Product Info & Purchase Actions (7 cols) */}
        <div className="lg:col-span-7 space-y-6">
          <div>
            {/* Rating and SKU */}
            <div className="flex items-center justify-between text-xs text-gray-500 dark:text-slate-400 mb-2">
              <div className="flex items-center gap-2">
                <div className="flex items-center text-amber-500">
                  <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                  <span className="font-bold text-gray-800 dark:text-slate-200 ml-1">{product.rating}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('reviews')}
                  className="hover:underline text-primary-600 dark:text-primary-400 font-medium"
                >
                  ({productReviews.length || product.reviewsCount} {t('reviewsCount')})
                </button>
                <span className="text-gray-300 dark:text-slate-700">•</span>
                {product.inStock === false || product.stockCount <= 0 ? (
                  <span className="text-rose-700 font-semibold bg-rose-50 px-2 py-0.5 rounded-md">
                    {t('soonInStockBadge')}
                  </span>
                ) : (
                  <span className="text-emerald-700 dark:text-emerald-400 font-medium bg-emerald-50 dark:bg-emerald-500/10 px-2 py-0.5 rounded-md">
                    {t('inStock')} {product.stockCount} {t('stockLeft')}
                  </span>
                )}
              </div>
              <span className="text-gray-400 dark:text-slate-500">{t('skuLabel')} {product.sku}</span>
            </div>

            {/* Product Title */}
            <h1 className="text-xl sm:text-2xl md:text-3xl font-extrabold text-gray-900 dark:text-white leading-tight">
              {product.title}
            </h1>
          </div>

          {/* Color Selection Swatches (Faqat telefon/smartfonlar uchun) */}
          {isPhoneProduct && availableColors.length > 0 && selectedColor && (
            <div className="space-y-2.5 p-4 rounded-2xl bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300">
                  <Palette className="w-4 h-4 text-primary-500" />
                  <span>{t('productSelectColor')}</span>
                </div>
                <span className="text-xs font-semibold text-primary-600 dark:text-primary-400">
                  {selectedColor.name}
                </span>
              </div>

              <div className="flex items-center gap-3 flex-wrap">
                {availableColors.map((color, idx) => {
                  const isSelected = selectedColor.name === color.name;
                  return (
                    <button
                      key={idx}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        setSelectedColorIdx(idx);
                        setSelectedImageIndex(0);
                        setImageError(false);
                      }}
                      className={`group relative flex items-center gap-2 p-1.5 rounded-xl border-2 transition-all cursor-pointer ${
                        isSelected
                          ? 'border-primary-600 bg-primary-50/50 dark:bg-primary-950/30 ring-2 ring-primary-500/20'
                          : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 bg-white dark:bg-slate-900'
                      }`}
                    >
                      <span
                        className="w-6 h-6 rounded-lg shadow-inner border border-black/10 shrink-0"
                        style={{ backgroundColor: color.hex }}
                      />
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-300 pr-1.5">
                        {color.name}
                      </span>
                      {isSelected && (
                        <Check className="w-3.5 h-3.5 text-primary-600 dark:text-primary-400" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Storage / Memory Selection Chips (Faqat telefon/smartfonlar uchun) */}
          {isPhoneProduct && availableStorage.length > 0 && selectedStorage && (
            <div className="space-y-2.5 p-4 rounded-2xl bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300">
                  <HardDrive className="w-4 h-4 text-indigo-500" />
                  <span>{t('productStorageSize')}</span>
                </div>
                <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                  {selectedStorage.size}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {availableStorage.map((opt, idx) => {
                  const isSelected = selectedStorage.size === opt.size;
                  return (
                    <button
                      key={idx}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setSelectedStorageSize(opt.size)}
                      className={`py-2 px-3 rounded-xl border-2 text-center transition-all cursor-pointer ${
                        isSelected
                          ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/40 text-indigo-900 dark:text-indigo-200 font-bold ring-2 ring-indigo-500/20 shadow-sm'
                          : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 text-slate-700 dark:text-slate-300 font-medium bg-white dark:bg-slate-900'
                      }`}
                    >
                      <div className="text-sm font-bold">{opt.size}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        {(opt.priceOffset || 0) === 0 ? t('productBaselineStorage') : `+${((opt.priceOffset || 0) / 1000000).toFixed(1)} ${t('mln')}`}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Special Nasiya Highlight Card */}
          <div className="bg-gradient-to-r from-purple-900 to-indigo-900 text-white rounded-2xl p-4 sm:p-5 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="text-[11px] font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                <CreditCard className="w-4 h-4" />
                {t('elrizoBenefit')}
              </div>
              <div className="text-2xl sm:text-3xl font-black text-white mt-1">
                {formatPrice(monthlyPayment, true, language)}
                <span className="text-sm font-normal text-purple-200">{t('perMonth')}</span>
              </div>
              <p className="text-xs text-purple-200 mt-1">
                {t('elrizoBenefitDesc')}
              </p>
            </div>
            <div className="shrink-0 bg-white/10 backdrop-blur-md border border-white/20 p-3 rounded-xl text-center">
              <span className="text-[10px] text-purple-200 block uppercase">{t('maxMonths')}</span>
              <strong className="text-base text-amber-300 font-extrabold">{product.maxMonths} {t('monthsUnit')}</strong>
            </div>
          </div>

          {/* Pricing & Quantity Section */}
          <div className="bg-white dark:bg-slate-800/90 p-5 rounded-2xl border border-gray-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-wrap items-baseline gap-3">
              <span className="text-3xl font-black text-gray-900 dark:text-white">
                {formatPrice(effectivePrice, true, language)}
              </span>
              {effectiveOriginalPrice && (
                <span className="text-sm text-gray-400 dark:text-slate-500 line-through">
                  {formatPrice(effectiveOriginalPrice, true, language)}
                </span>
              )}
              {(product.discountPercentage || 0) > 0 && effectiveOriginalPrice && (
                <span className="bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-xs font-bold px-2 py-0.5 rounded-md">
                  {t('yourSaving')} {formatPrice(effectiveOriginalPrice - effectivePrice, true, language)}
                </span>
              )}
            </div>

            {/* Quantity selector */}
            <div className="flex items-center gap-3">
              <span className="text-xs font-bold text-gray-600 dark:text-slate-300">{t('quantityLabel')}</span>
              <div className="flex items-center border border-gray-200 dark:border-slate-800 rounded-xl overflow-hidden bg-gray-50 dark:bg-slate-900">
                <button
                  type="button"
                  aria-label="-1"
                  onClick={() => setQuantity(Math.max(1, quantity - 1))}
                  className="px-3 py-1.5 text-gray-600 dark:text-slate-300 hover:bg-gray-200 dark:hover:bg-slate-800 font-bold transition-colors"
                >
                  -
                </button>
                <span className="px-4 py-1.5 text-sm font-bold text-gray-800 dark:text-white bg-white dark:bg-slate-800">
                  {quantity}
                </span>
                <button
                  type="button"
                  aria-label="+1"
                  onClick={() => setQuantity(hasStockLimit ? Math.max(1, Math.min(product.stockCount, quantity + 1)) : quantity + 1)}
                  className="px-3 py-1.5 text-gray-600 dark:text-slate-300 hover:bg-gray-200 dark:hover:bg-slate-800 font-bold transition-colors"
                >
                  +
                </button>
              </div>
            </div>

            {/* CTAs: Savatga qo'shish & Nasiyaga olish */}
            {product.inStock === false || product.stockCount <= 0 ? (
              <div className="pt-2">
                <button
                  type="button"
                  disabled
                  className="w-full py-3.5 px-4 rounded-xl bg-gray-100 text-gray-400 font-bold text-sm border border-gray-200 cursor-not-allowed"
                >
                  {t('outOfStockBtn')}
                </button>
              </div>
            ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <button
                id="detail-btn-cart"
                onClick={handleAddToCart}
                className="py-3.5 px-4 rounded-xl border-2 border-uzum-primary text-uzum-primary hover:bg-purple-50 dark:hover:bg-purple-950/30 font-bold text-sm transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>{t('addToCartFull')}</span>
              </button>

              <button
                id="detail-btn-installment"
                onClick={handleBuyInstallment}
                className="py-3.5 px-4 rounded-xl bg-uzum-primary hover:bg-uzum-hover text-white font-extrabold text-sm shadow-md shadow-purple-500/25 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <CreditCard className="w-4 h-4 text-amber-300" />
                <span>{t('buyOnInstallmentFull')}</span>
              </button>
            </div>
            )}

            {/* Telegram Botga Yuborish Tugmasi (1-klikda) */}
            <button
              id="detail-btn-telegram"
              type="button"
              disabled={isSendingToTelegram}
              onClick={handleSendToTelegram}
              className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-[#229ED9] via-[#2AABEE] to-[#38b6f5] hover:from-[#1b8bc2] hover:to-[#229ED9] text-white font-black text-sm shadow-md shadow-sky-500/25 transition-all flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60"
            >
              {isSendingToTelegram ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>{t('telegramProductSending')}</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4 -rotate-12" />
                  <span>{t('telegramSendProduct')}</span>
                </>
              )}
            </button>
          </div>

          {/* Delivery & Assurance Perks */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3 bg-gray-50 dark:bg-slate-800/60 rounded-xl border border-gray-200/80 dark:border-slate-800 flex items-center gap-3">
              <Truck className="w-5 h-5 text-uzum-primary shrink-0" />
              <div className="text-xs">
                <span className="font-bold text-gray-900 dark:text-white block">{t('fastDeliveryTitle')}</span>
                <span className="text-gray-500 dark:text-slate-400">{t('fastDeliveryDesc')}</span>
              </div>
            </div>

            <div className="p-3 bg-gray-50 dark:bg-slate-800/60 rounded-xl border border-gray-200/80 dark:border-slate-800 flex items-center gap-3">
              <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
              <div className="text-xs">
                <span className="font-bold text-gray-900 dark:text-white block">{t('officialWarrantyTitle')}</span>
                <span className="text-gray-500 dark:text-slate-400">{t('officialWarrantyDesc')}</span>
              </div>
            </div>

            <div className="p-3 bg-gray-50 dark:bg-slate-800/60 rounded-xl border border-gray-200/80 dark:border-slate-800 flex items-center gap-3">
              <RotateCcw className="w-5 h-5 text-indigo-600 shrink-0" />
              <div className="text-xs">
                <span className="font-bold text-gray-900 dark:text-white block">{t('easyReturnTitle')}</span>
                <span className="text-gray-500 dark:text-slate-400">{t('easyReturnDesc')}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Embedded Dynamic Installment Calculator Component */}
      <div className="mt-8">
        <h2 className="text-lg sm:text-xl font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
          <span>{t('installmentScheduleTitle')}</span>
        </h2>
        <InstallmentCalculator product={configuredProduct} />
      </div>

      {/* Product Details Tabs (Specs, Description, Real Customer Reviews) */}
      <div className="bg-white dark:bg-slate-800/90 rounded-2xl border border-gray-200 dark:border-slate-800 p-6 space-y-6">
        <div className="flex border-b border-gray-200 dark:border-slate-800 gap-6 text-sm font-bold overflow-x-auto no-scrollbar">
          <button
            onClick={() => setActiveTab('specs')}
            className={`pb-3 border-b-2 transition-colors shrink-0 ${
              activeTab === 'specs'
                ? 'border-uzum-primary text-uzum-primary dark:text-purple-400'
                : 'border-transparent text-gray-500 dark:text-slate-400 hover:text-gray-800 dark:hover:text-white'
            }`}
          >
            {t('specsTab')}
          </button>
          <button
            onClick={() => setActiveTab('description')}
            className={`pb-3 border-b-2 transition-colors shrink-0 ${
              activeTab === 'description'
                ? 'border-uzum-primary text-uzum-primary dark:text-purple-400'
                : 'border-transparent text-gray-500 dark:text-slate-400 hover:text-gray-800 dark:hover:text-white'
            }`}
          >
            {t('descTab')}
          </button>
          <button
            onClick={() => setActiveTab('reviews')}
            className={`pb-3 border-b-2 transition-colors flex items-center gap-2 shrink-0 ${
              activeTab === 'reviews'
                ? 'border-uzum-primary text-uzum-primary dark:text-purple-400'
                : 'border-transparent text-gray-500 dark:text-slate-400 hover:text-gray-800 dark:hover:text-white'
            }`}
          >
            <span>{t('reviewsTab')}</span>
            <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700 text-xs font-semibold">
              {productReviews.length || product.reviewsCount}
            </span>
          </button>
          <button
            onClick={() => setActiveTab('questions')}
            className={`pb-3 border-b-2 transition-colors flex items-center gap-2 shrink-0 ${
              activeTab === 'questions'
                ? 'border-uzum-primary text-uzum-primary'
                : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}
          >
            <span>{t('questionsTab')}</span>
            <span className="px-2 py-0.5 rounded-full bg-purple-50 text-uzum-primary text-xs font-semibold">
              {productQuestions.length}
            </span>
          </button>
        </div>

        {activeTab === 'specs' && (
          <div className="max-w-2xl">
            <div className="divide-y divide-gray-100">
              {Object.entries(product.specs || {}).map(([key, value]) => (
                <div key={key} className="py-3 flex justify-between text-xs sm:text-sm">
                  <span className="text-gray-500 font-medium">
                    {language === 'ru' && SPEC_KEY_MAP[key] ? SPEC_KEY_MAP[key] : key}
                  </span>
                  <span className="text-gray-900 font-semibold text-right">{value}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'description' && (
          <div className="text-sm text-gray-700 dark:text-slate-300 leading-relaxed max-w-3xl space-y-3">
            <p>{product.description}</p>
          </div>
        )}

        {/* Feature 1: Real Customer Reviews & Ratings */}
        {activeTab === 'reviews' && (
          <div className="space-y-8 max-w-4xl">
            {/* Overall Rating & Breakdown Card */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 p-6 bg-slate-50 dark:bg-slate-900/60 rounded-2xl border border-slate-200 dark:border-slate-700">
              {/* Score summary */}
              <div className="text-center md:border-r border-slate-200 dark:border-slate-800 md:pr-6 flex flex-col justify-center items-center">
                <div className="text-5xl font-black text-slate-900 dark:text-white">
                  {product.rating}
                </div>
                <div className="flex text-amber-400 my-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Star
                      key={star}
                      className={`w-5 h-5 ${star <= Math.round(product.rating) ? 'fill-current' : 'text-slate-300 dark:text-slate-600'}`}
                    />
                  ))}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {productReviews.length || product.reviewsCount} {t('productVerifiedReviewsCount')}
                </p>
                <div className="mt-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{t('productRecommendRate')}</span>
                </div>
              </div>

              {/* Star distribution bars */}
              <div className="md:col-span-2 space-y-2 flex flex-col justify-center">
                {[5, 4, 3, 2, 1].map((star) => {
                  // Haqiqiy sharhlar asosida taqsimot (oldin qattiq yozilgan soxta foizlar edi)
                  const count = productReviews.filter((r) => Math.round(r.rating) === star).length;
                  const pct = productReviews.length > 0 ? Math.round((count / productReviews.length) * 100) : 0;
                  return { star, pct, count };
                }).map((row) => (
                  <div key={row.star} className="flex items-center gap-3 text-xs">
                    <span className="w-6 font-medium text-slate-600 dark:text-slate-400 flex items-center gap-1">
                      {row.star} <Star className="w-3 h-3 fill-amber-400 text-amber-400 inline" />
                    </span>
                    <div className="flex-1 h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                      <div 
                        className="h-full bg-amber-400 rounded-full" 
                        style={{ width: `${row.pct}%` }}
                      />
                    </div>
                    <span className="w-8 text-right text-slate-400 font-mono">
                      {row.pct}%
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Leave a Review Form */}
            <div className="p-6 bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-4 shadow-sm">
              <h4 className="font-bold text-base text-slate-900 dark:text-white flex items-center gap-2">
                <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
                <span>{t('productLeaveReview')}</span>
              </h4>

              <form onSubmit={handleSubmitReview} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Rating Stars Selector */}
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                      {t('productYourRate')}
                    </label>
                    <div className="flex items-center gap-2">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <button
                          key={s}
                          type="button"
                          aria-label={`${s} / 5`}
                          aria-pressed={s === newReviewRating}
                          onClick={() => setNewReviewRating(s)}
                          className="p-1 hover:scale-110 transition-transform"
                        >
                          <Star
                            className={`w-6 h-6 transition-colors ${
                              s <= newReviewRating
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-slate-300 dark:text-slate-600'
                            }`}
                          />
                        </button>
                      ))}
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-300 ml-2">
                        {newReviewRating === 5 ? t('productRatingGreat') : newReviewRating === 4 ? t('productRatingGood') : newReviewRating === 3 ? t('productRatingAverage') : t('productRatingPoor')}
                      </span>
                    </div>
                  </div>

                  {/* Name Input */}
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                      {t('productYourName')}
                    </label>
                    <input
                      type="text"
                      value={newReviewAuthor}
                      onChange={(e) => setNewReviewAuthor(e.target.value)}
                      placeholder={t('productYourNamePlaceholder')}
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:ring-2 focus:ring-primary-500 focus:outline-none dark:text-white"
                    />
                  </div>
                </div>

                {/* Comment Textarea */}
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    {t('productReviewText')}
                  </label>
                  <textarea
                    rows={3}
                    value={newReviewComment}
                    onChange={(e) => setNewReviewComment(e.target.value)}
                    placeholder={t('productReviewPlaceholder')}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:ring-2 focus:ring-primary-500 focus:outline-none dark:text-white resize-none"
                  />
                </div>

                {/* Photo attachment */}
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-dashed border-gray-300 text-xs text-gray-600 hover:border-uzum-primary hover:text-uzum-primary transition-colors cursor-pointer">
                    <Camera className="w-3.5 h-3.5" />
                    <span>{language === 'ru' ? 'Добавить фото (до 3)' : "Rasm biriktirish (3 tagacha)"}</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        const files = Array.from(e.target.files || []);
                        files.slice(0, Math.max(0, 3 - newReviewImages.length)).forEach((file) => {
                          const reader = new FileReader();
                          reader.onload = () => {
                            if (typeof reader.result === 'string') {
                              setNewReviewImages(prev => prev.length < 3 ? [...prev, reader.result as string] : prev);
                            }
                          };
                          reader.readAsDataURL(file);
                        });
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {newReviewImages.map((img, i) => (
                    <div key={i} className="relative w-10 h-10 rounded-lg overflow-hidden border border-gray-200 bg-gray-50">
                      <img src={img} alt="" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setNewReviewImages(prev => prev.filter((_, idx) => idx !== i))}
                        className="absolute top-0 right-0 bg-black/60 text-white p-0.5 rounded-bl-md hover:bg-rose-600 cursor-pointer"
                        aria-label={language === 'ru' ? 'Удалить фото' : "Rasmni o'chirish"}
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={isSubmittingReview}
                    className="flex items-center gap-2 px-6 py-2.5 bg-primary-600 hover:bg-primary-700 text-white rounded-xl text-xs font-bold shadow-md shadow-primary-500/20 transition-all disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{isSubmittingReview ? t('productPublishingReview') : t('productPublishReview')}</span>
                  </button>
                </div>
              </form>
            </div>

            {/* Reviews List */}
            <div className="space-y-4">
              <h4 className="font-bold text-sm text-slate-900 dark:text-white">
                {t('productCustomerReviews')} ({productReviews.length})
              </h4>

              {productReviews.length === 0 ? (
                <div className="text-center py-8 text-slate-400 text-xs">
                  {t('productNoReviewsYet')}
                </div>
              ) : (
                productReviews.map((rev) => {
                  const isLiked = likedReviews[rev.id];
                  const likes = (rev.likesCount || 0) + (isLiked ? 1 : 0);

                  return (
                    <div
                      key={rev.id}
                      className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/60 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          {/* Avatar Initials */}
                          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-primary-500 to-indigo-600 text-white font-bold text-xs flex items-center justify-center shadow-sm">
                            {(rev.userName || '?').slice(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-sm text-slate-900 dark:text-white">
                                {rev.userName}
                              </span>
                              {rev.verifiedPurchase && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 rounded-md">
                                  <CheckCircle2 className="w-3 h-3" />
                                  {t('productVerifiedPurchase')}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 mt-0.5">
                              <div className="flex text-amber-400">
                                {[1, 2, 3, 4, 5].map((s) => (
                                  <Star
                                    key={s}
                                    className={`w-3 h-3 ${s <= rev.rating ? 'fill-current' : 'text-slate-300 dark:text-slate-600'}`}
                                  />
                                ))}
                              </div>
                              <span className="text-[11px] text-slate-400 font-mono">
                                {rev.createdAt ? new Date(rev.createdAt).toLocaleDateString(language === 'ru' ? 'ru-RU' : 'uz-UZ') : t('productRecentTime')}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Like button */}
                        <button
                          type="button"
                          onClick={() => toggleReviewLike(rev.id)}
                          className={`flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg border transition-colors ${
                            isLiked
                              ? 'border-primary-500 bg-primary-50 dark:bg-primary-950 text-primary-600 font-semibold'
                              : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-700'
                          }`}
                        >
                          <ThumbsUp className="w-3.5 h-3.5" />
                          <span>{likes}</span>
                        </button>
                      </div>

                      <p className="text-xs sm:text-sm text-slate-700 leading-relaxed pl-12">
                        {rev.comment}
                      </p>

                      {/* Photo Reviews Gallery */}
                      {rev.images && rev.images.length > 0 && (
                        <div className="flex gap-2 pl-12 pt-1">
                          {rev.images.map((imgUrl, idx) => (
                            <img
                              key={idx}
                              src={imgUrl}
                              alt={product.title}
                              onClick={() => setLightboxState({ images: rev.images!, index: idx })}
                              className="w-16 h-16 rounded-xl object-contain bg-slate-50 border border-slate-200 p-1 cursor-zoom-in hover:scale-105 transition-transform"
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Feature #5: Product Questions & Answers (Savol-javob) */}
        {activeTab === 'questions' && (
          <div className="space-y-6 max-w-4xl">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newQuestionText.trim()) {
                  addToast(
                    language === 'ru' ? 'Введите текст вопроса' : 'Iltimos, savolingizni kiriting',
                    'warning'
                  );
                  return;
                }
                addProductQuestion(
                  product.id,
                  newQuestionAuthor.trim() || (language === 'ru' ? 'Покупатель' : 'Mijoz'),
                  newQuestionText.trim()
                );
                setNewQuestionText('');
                addToast(
                  language === 'ru'
                    ? 'Ваш вопрос отправлен специалисту ELRIZO!'
                    : "Savolingiz yuborildi! Mutaxassis tez orada javob beradi.",
                  'success'
                );
              }}
              className="p-5 bg-slate-50 rounded-2xl border border-slate-200 space-y-3"
            >
              <h4 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-uzum-primary" />
                <span>{t('askQuestionTitle')}</span>
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  value={newQuestionAuthor}
                  onChange={(e) => setNewQuestionAuthor(e.target.value)}
                  placeholder={t('productYourNamePlaceholder')}
                  className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 outline-none focus:border-uzum-primary"
                />
                <input
                  type="text"
                  value={newQuestionText}
                  onChange={(e) => setNewQuestionText(e.target.value)}
                  placeholder={t('askQuestionPlaceholder')}
                  className="sm:col-span-2 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 outline-none focus:border-uzum-primary"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-5 py-2 bg-uzum-primary hover:bg-uzum-hover text-white text-xs font-bold rounded-xl shadow-sm transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{t('submitQuestionBtn')}</span>
                </button>
              </div>
            </form>

            {productQuestions.length === 0 ? (
              <div className="text-center py-8 text-xs text-slate-400">
                {t('noQuestionsYet')}
              </div>
            ) : (
              <div className="space-y-3">
                {productQuestions.map((q) => (
                  <div key={q.id} className="p-4 rounded-2xl border border-slate-200 bg-white space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-xs font-bold text-slate-900">{q.userName}</span>
                        <p className="text-sm font-semibold text-slate-800 mt-1">{q.question}</p>
                      </div>
                      <span className="text-[11px] text-slate-400 font-mono shrink-0">
                        {new Date(q.createdAt).toLocaleDateString(language === 'ru' ? 'ru-RU' : 'uz-UZ')}
                      </span>
                    </div>

                    {q.answer ? (
                      <div className="p-3.5 rounded-xl bg-purple-50/70 border border-purple-100 space-y-1">
                        <div className="flex items-center gap-1.5 text-[11px] font-black text-uzum-primary">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          <span>{t('officialAnswerBadge')}</span>
                        </div>
                        <p className="text-xs text-slate-700 leading-relaxed">{q.answer}</p>
                      </div>
                    ) : (
                      <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-700 bg-amber-50 px-2.5 py-1 rounded-lg">
                        <Clock className="w-3 h-3" />
                        <span>{t('awaitingAnswerBadge')}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Related Products Carousel */}
      {relatedProducts.length > 0 && (
        <div className="space-y-4 pt-4">
          <h2 className="text-lg sm:text-xl font-bold text-gray-900 dark:text-white">
            {t('similarProducts')}
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {relatedProducts.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </div>
      )}

      {/* Recently Viewed Products (#3) */}
      {recentlyViewedProducts.length > 0 && (
        <div className="space-y-4 pt-4">
          <h2 className="text-lg sm:text-xl font-bold text-gray-900 flex items-center gap-2">
            <Clock className="w-5 h-5 text-amber-500" />
            <span>{t('recentlyViewedTitle')}</span>
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {recentlyViewedProducts.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </div>
      )}

      {/* Image Zoom Lightbox Modal (#5) */}
      <ImageLightbox
        images={lightboxState?.images || []}
        initialIndex={lightboxState?.index || 0}
        isOpen={Boolean(lightboxState)}
        onClose={() => setLightboxState(null)}
        alt={product.title}
      />
    </div>
  );
};
