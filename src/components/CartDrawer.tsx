'use client';
import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from '@/lib/navigation';
import { usePathname } from 'next/navigation';
import { X, Trash2, ShoppingBag, ArrowRight, CreditCard, Tag, Check, Sparkles, Send, RefreshCw } from 'lucide-react';
import { useStore } from '../store/useStore';
import { formatPrice, calculateMonthlyPaymentQuick } from '../utils/calculator';
import { useTranslation } from '../utils/translations';
import { sendCartToTelegram } from '../utils/telegramBot';

export const CartDrawer: React.FC = () => {
  const navigate = useNavigate();
  const [promoInput, setPromoInput] = useState('');
  const {
    cart,
    isCartOpen,
    closeCart,
    removeFromCart,
    updateQuantity,
    getCartTotal,
    getCartMonthlyTotal,
    appliedPromoCode,
    applyPromoCode,
    removePromoCode,
    isPromoCodeUsedByUser,
    getDiscountAmount,
    getFinalTotal,
    getFinalMonthlyTotal,
    getCashbackDiscount,
    user,
    openLoginRequiredModal,
    addToast,
    products,
  } = useStore();
  const { t, language } = useTranslation();

  const [isSendingTg, setIsSendingTg] = useState(false);

  // Sahifa o'zgarganda (masalan, brauzerning "orqaga" tugmasi) drawer ochiq qolib ketmasligi uchun
  const pathname = usePathname();
  useEffect(() => {
    if (useStore.getState().isCartOpen) closeCart();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  const handleSendCartToTelegram = async () => {
    if (isSendingTg) return;
    setIsSendingTg(true);
    try {
      const res = await sendCartToTelegram(cart, useStore.getState().getFinalTotal(), user);
      if (res.success) {
        addToast(t('telegramSentSuccess'), 'success');
      } else {
        addToast(res.message, 'error');
      }
    } catch {
      addToast(
        language === 'ru' ? 'Ошибка отправки в Telegram. Попробуйте ещё раз.' : "Telegramga yuborishda xatolik. Qayta urinib ko'ring.",
        'error'
      );
    } finally {
      setIsSendingTg(false);
    }
  };

  // Drawer ochiq bo'lganda: Escape bilan yopish va fon scrollini bloklash
  useEffect(() => {
    if (!isCartOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeCart();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [isCartOpen, closeCart]);

  // Savat summasi promokodning minimal summasidan kamaysa — promokodni bekor qilish
  const cartTotalForPromo = getCartTotal();
  useEffect(() => {
    const state = useStore.getState();
    const promo = state.appliedPromoCode;
    const currentTotal = state.getCartTotal();
    if (promo?.minOrderAmount && currentTotal > 0 && currentTotal < promo.minOrderAmount) {
      state.removePromoCode();
    }
  }, [cartTotalForPromo, appliedPromoCode]);

  if (!isCartOpen) return null;

  const total = getCartTotal();
  const discountAmount = getDiscountAmount();
  const finalTotal = getFinalTotal();
  const finalMonthlyTotal = getFinalMonthlyTotal();
  const cashbackDiscount = getCashbackDiscount();

  const handleApplyPromo = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = promoInput.trim().toUpperCase();
    if (!clean) return;

    if (isPromoCodeUsedByUser(clean, user?.phone)) {
      addToast(t('promoAlreadyUsedToast'), 'warning');
      return;
    }

    const res = applyPromoCode(clean, user?.phone);
    if (res.success) {
      setPromoInput('');
    }
  };

  const handleCheckout = () => {
    if (!user) {
      closeCart();
      openLoginRequiredModal();
      return;
    }
    closeCart();
    navigate('/checkout');
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden animate-in fade-in duration-200" role="dialog" aria-modal="true" aria-label={t('cart')}>
      {/* Backdrop */}
      <div
        onClick={closeCart}
        className="absolute inset-0 bg-black/50 backdrop-blur-sm transition-opacity"
      />

      {/* Drawer Panel */}
      <div className="absolute inset-y-0 right-0 max-w-full flex pl-10">
        <div className="w-screen max-w-md bg-white dark:bg-slate-800 shadow-2xl flex flex-col justify-between text-gray-900 dark:text-gray-100 transition-colors">
          {/* Header */}
          <div className="p-4 sm:p-5 border-b border-gray-100 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-5 h-5 text-uzum-primary dark:text-purple-400" />
              <h2 className="text-base font-bold text-gray-900 dark:text-white">{t('cart')}</h2>
              <span className="text-xs text-gray-400 dark:text-gray-500 font-semibold">({cart.length} {t('itemsUnit')})</span>
            </div>
            <button
              onClick={closeCart}
              aria-label={language === 'ru' ? 'Закрыть' : 'Yopish'}
              className="p-2 text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-slate-800 rounded-full transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Cart Items List */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {cart.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-3">
                <div className="w-16 h-16 rounded-full bg-purple-50 dark:bg-purple-950/50 text-uzum-primary dark:text-purple-300 flex items-center justify-center">
                  <ShoppingBag className="w-8 h-8" />
                </div>
                <h3 className="text-base font-bold text-gray-800 dark:text-gray-200">{t('cartEmpty')}</h3>
                <p className="text-xs text-gray-400 dark:text-gray-500 max-w-xs">
                  {t('emptyCartNotice')}
                </p>
                <button
                  onClick={closeCart}
                  className="mt-2 px-5 py-2 bg-uzum-primary text-white text-xs font-bold rounded-xl hover:bg-uzum-hover transition-colors shadow-sm"
                >
                  {t('startShopping')}
                </button>
              </div>
            ) : (
              cart.map((item) => {
                const itemMonthly = calculateMonthlyPaymentQuick(item.product.price, item.selectedInstallmentMonths || 12, item.product.hasZeroDown !== false);
                const liveStock = products.find((p) => p.id === item.product.id)?.stockCount ?? item.product.stockCount;
                const atStockLimit = typeof liveStock === 'number' && item.quantity >= liveStock;
                return (
                  <div
                    key={item.product.id}
                    className="p-3 bg-gray-50/80 dark:bg-slate-900/80 rounded-2xl border border-gray-100 dark:border-slate-800 flex gap-3 relative group"
                  >
                    <Link
                      to={`/product/${item.product.id}`}
                      onClick={closeCart}
                      className="shrink-0"
                    >
                      <img
                        src={item.product.images?.[0] || '/products/placeholder.svg'}
                        alt={item.product.title}
                        onError={(e) => { (e.currentTarget as HTMLImageElement).src = '/products/placeholder.svg'; }}
                        className="w-16 h-16 object-contain rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-1 hover:scale-105 transition-transform"
                      />
                    </Link>

                    <div className="flex-1 min-w-0 flex flex-col justify-between">
                      <div className="pr-6">
                        <Link
                          to={`/product/${item.product.id}`}
                          onClick={closeCart}
                          className="hover:text-uzum-primary dark:hover:text-purple-400 transition-colors block"
                        >
                          <h4 className="text-xs font-semibold text-gray-900 dark:text-white line-clamp-2 leading-tight">
                            {item.product.title}
                          </h4>
                        </Link>
                        <div className="text-xs font-extrabold text-uzum-primary dark:text-purple-400 mt-1">
                          {formatPrice(item.product.price, true, language)}
                        </div>
                        <div className="text-[10px] text-purple-700 dark:text-purple-300 font-bold bg-purple-100/70 dark:bg-purple-950/60 px-1.5 py-0.5 rounded w-fit mt-0.5">
                          {t('monthlyLabel')} {formatPrice(itemMonthly, true, language)} {t('perMonth')}
                        </div>
                      </div>

                      {/* Quantity & Delete */}
                      <div className="flex items-center justify-between mt-2 pt-2 border-t border-gray-200/60 dark:border-slate-800">
                        <div className="flex items-center border border-gray-200 dark:border-slate-700 rounded-lg overflow-hidden bg-white dark:bg-slate-800">
                          <button
                            onClick={() => updateQuantity(item.product.id, item.quantity - 1)}
                            aria-label={language === 'ru' ? 'Уменьшить количество' : 'Miqdorni kamaytirish'}
                            className="px-2 py-0.5 text-xs text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-700 font-bold"
                          >
                            -
                          </button>
                          <span className="px-2.5 py-0.5 text-xs font-bold text-gray-800 dark:text-white">
                            {item.quantity}
                          </span>
                          <button
                            onClick={() => updateQuantity(item.product.id, item.quantity + 1)}
                            aria-label={language === 'ru' ? 'Увеличить количество' : 'Miqdorni oshirish'}
                            disabled={atStockLimit}
                            className="px-2 py-0.5 text-xs text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-700 font-bold disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            +
                          </button>
                        </div>

                        <button
                          onClick={() => removeFromCart(item.product.id)}
                          className="p-1.5 text-gray-400 hover:text-rose-500 rounded-lg hover:bg-white dark:hover:bg-slate-800 transition-colors"
                          title={language === 'ru' ? 'Удалить' : "O'chirish"}
                          aria-label={language === 'ru' ? 'Удалить' : "O'chirish"}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer & Checkout button */}
          {cart.length > 0 && (
            <div className="p-4 sm:p-5 border-t border-gray-100 dark:border-slate-800 bg-gray-50/50 dark:bg-slate-900/60 space-y-3.5">
              {/* Promo Code Input or Applied Badge */}
              <div className="p-3 bg-white dark:bg-slate-800 rounded-2xl border border-gray-200/80 dark:border-slate-700/70 shadow-xs space-y-2">
                {appliedPromoCode ? (
                  <div className="flex items-center justify-between p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-emerald-100 dark:bg-emerald-900/60 flex items-center justify-center shrink-0 text-emerald-600 dark:text-emerald-400">
                        <Tag className="w-3.5 h-3.5" />
                      </div>
                      <div className="truncate">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-black text-emerald-800 dark:text-emerald-300 uppercase">
                            {appliedPromoCode.code}
                          </span>
                          <span className="text-[10px] font-black px-1.5 py-0.2 rounded bg-emerald-200/70 dark:bg-emerald-800/80 text-emerald-900 dark:text-emerald-100">
                            {appliedPromoCode.discountType === 'percentage'
                              ? `-${appliedPromoCode.discountValue}%`
                              : `-${formatPrice(appliedPromoCode.discountValue, true, language)}`}
                          </span>
                        </div>
                        <p className="text-[10px] text-emerald-600 dark:text-emerald-400 truncate">
                          {appliedPromoCode.description}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={removePromoCode}
                      className="p-1 text-gray-400 hover:text-rose-500 rounded-lg hover:bg-white dark:hover:bg-slate-800 transition-colors shrink-0"
                      title={t('removePromoBtn')}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleApplyPromo} className="space-y-2">
                    <div className="flex items-center gap-1.5">
                      <Tag className="w-3.5 h-3.5 text-uzum-primary dark:text-purple-400 shrink-0" />
                      <span className="text-xs font-bold text-gray-700 dark:text-slate-200">{t('promoCodeTitle')}</span>
                    </div>

                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={promoInput}
                        onChange={(e) => setPromoInput(e.target.value)}
                        placeholder="WELCOME10, ELRIZO15"
                        className="flex-1 px-3 py-1.5 text-xs font-mono uppercase rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900 text-gray-900 dark:text-white outline-none focus:border-uzum-primary focus:ring-1 focus:ring-purple-300 dark:focus:ring-purple-900"
                      />
                      <button
                        type="submit"
                        disabled={!promoInput.trim()}
                        className="px-3.5 py-1.5 bg-uzum-primary hover:bg-uzum-hover disabled:opacity-40 text-white font-bold text-xs rounded-xl transition-colors shadow-xs shrink-0"
                      >
                        {t('applyPromoBtn')}
                      </button>
                    </div>

                    {/* Quick clickable chips */}
                    <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                      <span className="text-[10px] text-gray-400 dark:text-slate-500">{t('availablePromosHint')}</span>
                      {[
                        { code: 'WELCOME10', label: 'WELCOME10 (-10%)' },
                        { code: 'ELRIZO15', label: 'ELRIZO15 (-15%)' },
                      ].map((chip) => {
                        const isUsed = isPromoCodeUsedByUser(chip.code, user?.phone);
                        return (
                          <button
                            key={chip.code}
                            type="button"
                            onClick={() => applyPromoCode(chip.code, user?.phone)}
                            disabled={isUsed}
                            className={`px-2 py-0.5 rounded-md font-mono text-[10px] font-bold border transition-colors flex items-center gap-1 ${
                              isUsed
                                ? 'bg-gray-100 dark:bg-slate-800 text-gray-400 dark:text-slate-500 line-through opacity-60 border-gray-200 dark:border-slate-700 cursor-not-allowed'
                                : 'bg-purple-50 dark:bg-purple-950/60 text-uzum-primary dark:text-purple-300 border-purple-200 dark:border-purple-800 hover:bg-purple-100 dark:hover:bg-purple-900/60 cursor-pointer'
                            }`}
                            title={isUsed ? t('promoAlreadyUsedToast') : undefined}
                          >
                            <span>{chip.label}</span>
                            {isUsed && (
                              <span className="text-[9px] font-sans no-underline font-normal text-rose-500">
                                ({t('promoAlreadyUsedBadge')})
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[10px] text-gray-400 dark:text-slate-500 pt-0.5">
                      ℹ️ {t('promoOneTimeRuleNotice')}
                    </p>
                  </form>
                )}
              </div>

              {/* Price Calculations */}
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between text-gray-500 dark:text-gray-400">
                  <span>{t('totalProducts')}</span>
                  <span className={`font-semibold ${discountAmount + cashbackDiscount > 0 ? 'line-through text-gray-400 dark:text-slate-500' : 'text-gray-800 dark:text-white'}`}>
                    {formatPrice(total, true, language)}
                  </span>
                </div>

                {discountAmount > 0 && (
                  <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-bold">
                    <span className="flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5" />
                      {t('promoDiscount')} ({appliedPromoCode?.code}):
                    </span>
                    <span>-{formatPrice(discountAmount, true, language)}</span>
                  </div>
                )}

                {cashbackDiscount > 0 && (
                  <div className="flex justify-between text-amber-600 font-bold">
                    <span>{t('cashbackDiscountLabel')}:</span>
                    <span>-{formatPrice(cashbackDiscount, true, language)}</span>
                  </div>
                )}

                <div className="flex justify-between text-uzum-primary dark:text-purple-300 font-bold text-sm bg-purple-50 dark:bg-purple-950/60 p-2.5 rounded-xl border border-purple-100 dark:border-purple-900/40">
                  <span>{t('installmentMonthly')}</span>
                  <span>{formatPrice(finalMonthlyTotal, true, language)} {t('perMonth')}</span>
                </div>
              </div>

              <button
                id="cart-checkout-btn"
                onClick={handleCheckout}
                className="w-full py-3.5 bg-gradient-to-r from-uzum-primary to-purple-700 hover:from-uzum-hover hover:to-purple-800 text-white font-extrabold text-sm rounded-xl transition-all shadow-md shadow-purple-500/25 flex items-center justify-center gap-2 active:scale-95 cursor-pointer"
              >
                <span>{t('proceedToCheckoutBtn')} ({formatPrice(finalTotal, true, language)})</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                id="cart-send-telegram-btn"
                type="button"
                disabled={isSendingTg}
                onClick={handleSendCartToTelegram}
                className="w-full py-2.5 bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/40 dark:hover:bg-sky-900/60 text-sky-700 dark:text-sky-300 font-bold text-xs rounded-xl transition-all border border-sky-200 dark:border-sky-800 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {isSendingTg ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>{t('telegramProductSending')}</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5 -rotate-12" />
                    <span>{t('telegramSendCart')}</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
