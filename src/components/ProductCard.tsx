'use client';
import React, { useState } from 'react';
import { useNavigate, Link } from '@/lib/navigation';
import { Heart, Star, ShoppingBag, Calculator, Zap, Scale, Send, Sparkles } from 'lucide-react';
import { Product } from '../types';
import { useStore } from '../store/useStore';
import { calculateMonthlyPaymentQuick, formatPrice } from '../utils/calculator';
import { useTranslation } from '../utils/translations';
import { sendProductToTelegram } from '../utils/telegramBot';

interface ProductCardProps {
  product: Product;
  onClick?: (product: Product) => void;
  onInstallmentClick?: (product: Product) => void;
  onAddToCart?: (product: Product) => void;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  onClick,
  onInstallmentClick,
  onAddToCart,
}) => {
  const navigate = useNavigate();
  const {
    toggleFavorite,
    isFavorite,
    addToCart,
    openCalculator,
    comparisonList,
    addToComparison,
    removeFromComparison,
    user,
    addToast,
  } = useStore();
  const { t, language } = useTranslation();

  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const favorite = isFavorite(product.id);
  const isCompared = comparisonList.includes(product.id);

  // 12 oylik nasiya to'lovi
  // Mahsulot sahifasidagi bilan bir xil: 0-0-12 bo'lmagan tovarlarda ustama hisobga olinadi
  const monthlyPayment = calculateMonthlyPaymentQuick(product.price, 12, product.hasZeroDown !== false);
  const isOutOfStock = product.inStock === false || (typeof product.stockCount === 'number' && product.stockCount <= 0);

  const handleCardClick = () => {
    if (onClick) {
      onClick(product);
      return;
    }
    navigate(`/product/${product.id}`);
  };

  const handleAddToCart = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onAddToCart) {
      onAddToCart(product);
      return;
    }
    addToCart(product, 12, 'installment');
  };

  const handleBuyOnInstallment = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onInstallmentClick) {
      onInstallmentClick(product);
      return;
    }
    openCalculator(product);
  };

  const [isSendingTg, setIsSendingTg] = useState(false);

  const handleSendProductToTelegram = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isSendingTg) return;
    setIsSendingTg(true);
    try {
      const res = await sendProductToTelegram(product, { user });
      if (res.success) {
        addToast(`«${product.title}» ${t('telegramProductSent')}`, 'success');
      } else {
        addToast(res.message, 'error');
      }
    } catch {
      addToast(language === 'ru' ? 'Не удалось отправить в Telegram' : "Telegramga yuborib bo'lmadi", 'error');
    } finally {
      setIsSendingTg(false);
    }
  };

  const handleToggleFavorite = (e: React.MouseEvent) => {
    e.stopPropagation();
    toggleFavorite(product.id);
  };

  const handleToggleComparison = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isCompared) {
      removeFromComparison(product.id);
    } else {
      addToComparison(product.id);
    }
  };

  const [imageError, setImageError] = useState(false);
  const fallbackImg = '/products/placeholder.svg';
  const currentImg = !imageError && product.images && product.images.length > 0
    ? (product.images[activeImageIndex] || product.images[0] || fallbackImg)
    : fallbackImg;

  return (
    <div
      onClick={handleCardClick}
      className="group bg-white rounded-2xl sm:rounded-3xl border border-gray-200/70 hover:border-purple-300 shadow-sm hover:shadow-card-hover hover:-translate-y-1 transition-all duration-150 flex flex-col justify-between overflow-hidden cursor-pointer relative"
    >
      {/* Top Image Section - Tovar yozuvlar ostida qolib ketmasligi uchun yuqoridan qulay joy qoldirilgan */}
      <div 
        className="relative w-full aspect-[4/4.2] overflow-hidden bg-gray-50 flex items-center justify-center pt-8 pb-3 px-4 sm:px-5"
        onMouseEnter={() => {
          if (product.images && product.images.length > 1) setActiveImageIndex(1);
        }}
        onMouseLeave={() => {
          setActiveImageIndex(0);
        }}
      >
        <img
          src={currentImg}
          alt={product.title}
          onError={() => {
            // Hover paytidagi 2-rasm buzuq bo'lsa — asosiy rasmga qaytamiz, faqat asosiy rasm buzuq bo'lsa placeholder
            if (activeImageIndex > 0) setActiveImageIndex(0);
            else setImageError(true);
          }}
          className="w-full h-full object-contain object-center group-hover:scale-105 transition-transform duration-300"
          loading="lazy"
        />

        {/* Action Buttons: Favorite, Compare & Telegram */}
        <div className="absolute top-2.5 right-2.5 flex flex-col gap-1.5 z-10">
          <button
            type="button"
            onClick={handleToggleFavorite}
            className="p-1.5 sm:p-2 rounded-full bg-white/95 hover:bg-white text-gray-400 hover:text-rose-500 transition-all duration-150 hover:scale-110 active:scale-90 shadow-sm cursor-pointer"
            title={t('addToFavoritesTitle')}
            aria-label={t('addToFavoritesTitle')}
            aria-pressed={favorite}
          >
            <Heart
              className={`w-4 h-4 transition-colors ${
                favorite ? 'fill-rose-500 text-rose-500' : ''
              }`}
            />
          </button>

          <button
            type="button"
            onClick={handleToggleComparison}
            className={`p-1.5 sm:p-2 rounded-full transition-all duration-150 hover:scale-110 active:scale-90 shadow-sm cursor-pointer ${
              isCompared
                ? 'bg-primary-600 text-white shadow-md shadow-primary-500/30'
                : 'bg-white/95 hover:bg-white text-gray-400 hover:text-primary-600'
            }`}
            title={isCompared ? t('productCompareRemoveTooltip') : t('productCompareAddTooltip')}
            aria-label={isCompared ? t('productCompareRemoveTooltip') : t('productCompareAddTooltip')}
            aria-pressed={isCompared}
          >
            <Scale className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleSendProductToTelegram}
            disabled={isSendingTg}
            className="p-1.5 sm:p-2 rounded-full bg-white/95 hover:bg-sky-50 text-sky-500 hover:text-sky-600 transition-all duration-150 hover:scale-110 active:scale-90 shadow-sm cursor-pointer"
            title={t('telegramSendProduct')}
            aria-label={t('telegramSendProduct')}
          >
            <Send className={`w-4 h-4 -rotate-12 ${isSendingTg ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Badges - Gorizontal qatorda, mahsulotni to'smaydigan qilib yuqori qismga ixcham joylashtirilgan */}
        <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 z-10 pointer-events-none">
          {isOutOfStock ? (
            <span className="inline-flex items-center gap-1 bg-gray-800/90 text-white text-[10px] font-extrabold px-2 py-0.5 rounded-md shadow-sm">
              {t('soonInStockBadge')}
            </span>
          ) : (
            <>
              {product.hasZeroDown && (
                <span 
                  className="inline-flex items-center gap-1 bg-emerald-600 text-white text-[10px] font-extrabold px-2 py-0.5 rounded-md shadow-sm tracking-wide"
                >
                  <Zap className="w-2.5 h-2.5 fill-white" />
                  <span>0-0-12</span>
                </span>
              )}
              {(product.discountPercentage || 0) > 0 && (
                <span className="inline-flex items-center justify-center bg-rose-500 text-white text-[10px] font-extrabold px-1.5 py-0.5 rounded-md shadow-sm">
                  -{product.discountPercentage}%
                </span>
              )}
            </>
          )}
        </div>

        {/* Quick Calculator Trigger on Image Hover */}
        <div className="absolute bottom-2 left-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
          <button
            type="button"
            onClick={handleBuyOnInstallment}
            className="w-full py-2 bg-black/85 hover:bg-black text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 transition-all duration-150 active:scale-[0.98] shadow-lg cursor-pointer"
          >
            <Calculator className="w-3.5 h-3.5 text-yellow-400" />
            <span>{t('calculatorTitle')}</span>
          </button>
        </div>
      </div>

      {/* Content Section */}
      <div className="p-3 sm:p-4 flex flex-col flex-1 justify-between gap-2.5 sm:gap-3">
        <div>
          {/* Hafta taklifi nishoni - tovarni to'smaydigan qilib sarlavha tepasiga joylashtirildi */}
          {product.isWeeklyOffer && (
            <div className="mb-1.5">
              <span className="inline-flex items-center gap-1 bg-amber-500 text-white text-[10px] font-extrabold px-2 py-0.5 rounded-md shadow-sm w-fit">
                <Sparkles className="w-2.5 h-2.5 fill-white" />
                <span>{t('weeklyOfferBadge')}</span>
              </span>
            </div>
          )}
          {/* Title */}
          {onClick ? (
            <div
              onClick={handleCardClick}
              className="block group-hover:text-uzum-primary transition-colors cursor-pointer"
            >
              <h3 
                className="text-xs sm:text-sm font-semibold text-gray-800 line-clamp-2 leading-snug"
                title={product.title}
              >
                {product.title}
              </h3>
            </div>
          ) : (
            <Link
              to={`/product/${product.id}`}
              onClick={(e) => e.stopPropagation()}
              className="block group-hover:text-uzum-primary transition-colors no-underline"
            >
              <h3 
                className="text-xs sm:text-sm font-semibold text-gray-800 line-clamp-2 leading-snug"
                title={product.title}
              >
                {product.title}
              </h3>
            </Link>
          )}

          {/* Rating & Reviews */}
          <div className="flex items-center gap-1.5 mt-1.5">
            <div className="flex items-center text-amber-500">
              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
              <span className="text-xs font-bold text-gray-700 ml-1">{product.rating}</span>
            </div>
            <span className="text-[11px] text-gray-400 font-medium">({product.reviewsCount} {t('reviewsCount')})</span>
          </div>
        </div>

        {/* Pricing Block */}
        <div className="space-y-1.5">
          {/* Oylik to'lov - Uzum uslubidagi ajralib turuvchi binafsharang fonli yorliq */}
          <div 
            className="bg-purple-100/90 text-uzum-dark px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-xl flex items-center justify-between border border-purple-200/60 shadow-xs transition-transform duration-150 hover:scale-[1.01]"
          >
            <span className="text-[10px] sm:text-[11px] font-bold text-purple-700">{t('monthlyLabel')}</span>
            <span className="text-xs sm:text-sm font-black text-uzum-primary tracking-tight">
              {formatPrice(monthlyPayment, true, language)}{t('perMonth')}
            </span>
          </div>

          {/* Original and Current Total Price */}
          <div className="pt-0.5">
            {!!product.originalPrice && product.originalPrice > product.price && (
              <span className="text-[10px] sm:text-[11px] text-gray-400 line-through mr-1.5 sm:mr-2 font-medium">
                {formatPrice(product.originalPrice, true, language)}
              </span>
            )}
            <div className="text-xs sm:text-base font-black text-gray-900 leading-tight">
              {formatPrice(product.price, true, language)}
            </div>
          </div>
        </div>

        {/* Action Buttons: Savatga qo'shish & Muddatli to'lovga olish */}
        {isOutOfStock ? (
          <div className="pt-1">
            <button
              type="button"
              disabled
              onClick={(e) => e.stopPropagation()}
              className="w-full py-2 px-3 rounded-xl bg-gray-100 text-gray-400 text-xs font-bold border border-gray-200 cursor-not-allowed"
            >
              {t('outOfStockBtn')}
            </button>
          </div>
        ) : (
        <div className="grid grid-cols-2 gap-1.5 sm:gap-2 pt-1">
          <button
            id={`btn-add-cart-${product.id}`}
            type="button"
            onClick={handleAddToCart}
            className="flex items-center justify-center gap-1 py-2 px-1 sm:px-2 rounded-xl bg-purple-50 hover:bg-purple-100 text-uzum-primary text-[11px] sm:text-xs font-bold transition-all duration-150 hover:scale-[1.03] active:scale-95 border border-purple-200/60 cursor-pointer"
            title={t('toCartBtn')}
          >
            <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t('toCartBtn')}</span>
          </button>

          <button
            id={`btn-installment-${product.id}`}
            type="button"
            onClick={handleBuyOnInstallment}
            className="flex items-center justify-center py-2 px-1 sm:px-2 rounded-xl bg-uzum-primary hover:bg-uzum-hover text-white text-[11px] sm:text-xs font-black transition-all duration-150 hover:scale-[1.03] active:scale-95 shadow-sm shadow-purple-500/25 cursor-pointer"
            title={t('toInstallmentBtn')}
          >
            <span className="truncate">{t('toInstallmentBtn')}</span>
          </button>
        </div>
        )}
      </div>
    </div>
  );
};
