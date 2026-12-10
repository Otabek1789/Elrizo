'use client';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, Link } from '@/lib/navigation';
import { 
  CreditCard, 
  ShieldCheck, 
  CheckCircle2, 
  ArrowRight, 
  ArrowLeft, 
  Lock, 
  Smartphone, 
  UserCheck, 
  AlertCircle, 
  FileText, 
  Check, 
  Loader2, 
  Building2, 
  Sparkles,
  ShoppingBag,
  Tag,
  X,
  Download,
  ExternalLink,
  Truck,
  Banknote,
  MapPin,
  Camera,
  Scan
} from 'lucide-react';
import { useStore } from '../store/useStore';
import { formatPrice, calculateMonthlyPaymentQuick, calculateInstallment, addMonthsToDate } from '../utils/calculator';
import { PaymentMode, ScoringResult, Order, OrderItem } from '../types';
import { useTranslation } from '../utils/translations';
import { sendOrderConfirmedSms } from '../lib/smsService';
import { requestPhoneOtp, verifyPhoneOtp } from '../lib/supabase';
import { CustomSelect } from '../components/CustomSelect';
import { UZBEKISTAN_REGIONS } from '../data/regions';
import { generateAndPrintContract } from '../lib/pdfContractGenerator';
import { generatePaymentLink, openPaymentCheckout, isPaymentProviderConfigured } from '../lib/paymentService';
import { AddressMapModal } from '../components/AddressMapModal';

// O'zbekiston mobil raqami: +998 XX XXX XX XX (12 raqam, 998 bilan boshlanadi) yoki 9 xonali mahalliy format
const isValidUzPhone = (raw: string): boolean => {
  const digits = (raw || '').replace(/\D/g, '');
  return /^998\d{9}$/.test(digits) || /^\d{9}$/.test(digits);
};
// JShShIR (PINFL) — aynan 14 ta raqam
const isValidPinfl = (raw: string): boolean => /^\d{14}$/.test((raw || '').trim());
// Pasport / ID-karta: 2 ta lotin harfi + 7 ta raqam (masalan: AA 1234567)
const isValidPassport = (raw: string): boolean => /^[A-Z]{2}\s?\d{7}$/i.test((raw || '').trim());

export const Checkout: React.FC = () => {
  const navigate = useNavigate();
  const {
    cart,
    user,
    getCartTotal,
    getCartMonthlyTotal,
    clearCart,
    addToast,
    addOrder,
    appliedPromoCode,
    applyPromoCode,
    removePromoCode,
    isPromoCodeUsedByUser,
    getDiscountAmount,
    useCashbackInCheckout,
    toggleUseCashbackInCheckout,
    getCashbackDiscount,
    openLoginRequiredModal,
    selectedCity,
    openOrderTracking,
  } = useStore();
  const { t, language } = useTranslation();

  // Akkauntga kirmagan bo'lsa, xarid qilishga ruxsat bermaslik
  useEffect(() => {
    if (!user) {
      openLoginRequiredModal();
      navigate('/');
    }
  }, [user, navigate, openLoginRequiredModal]);

  const totalAmount = getCartTotal();
  const discountAmount = getDiscountAmount();
  const cashbackDiscount = getCashbackDiscount();
  const priceAfterPromo = Math.max(0, totalAmount - discountAmount);
  const finalTotal = Math.max(0, priceAfterPromo - cashbackDiscount);

  // Savatdagi tanlangan muddat bo'yicha boshlang'ich qiymat
  const initialMonths = (cart[0]?.selectedInstallmentMonths as 3 | 6 | 12 | 24) || 12;
  const [selectedMonths, setSelectedMonths] = useState<3 | 6 | 12 | 24>(initialMonths);

  // Savatdagi mahsulotlarning eng qisqa maxMonths chekloviga ko'ra ruxsat etilgan muddatlar
  // (kalkulyatordagi kabi: masalan, 6 oygacha ruxsat etilgan tovar 24 oyga rasmiylashtirilmasin)
  const allowedMonths = useMemo(() => {
    const limit = cart.reduce((min, item) => Math.min(min, item.product?.maxMonths || 24), 24);
    const list = ([3, 6, 12, 24] as const).filter((m) => m <= limit);
    return list.length > 0 ? list : ([3] as const);
  }, [cart]);

  useEffect(() => {
    if (cart.length > 0 && !(allowedMonths as readonly number[]).includes(selectedMonths)) {
      setSelectedMonths(allowedMonths[allowedMonths.length - 1]);
    }
  }, [allowedMonths, selectedMonths, cart.length]);

  // Tanlangan muddat (selectedMonths) bo'yicha joriy oylik to'lovni 0-0-12 Halol shartida aniq hisoblash
  const currentTenureMonthly = useMemo(() => {
    return cart.reduce((sum, item) => {
      const isZero = item.product?.hasZeroDown !== false;
      const singleMonthly = calculateMonthlyPaymentQuick(item.product.price, selectedMonths, isZero);
      return sum + singleMonthly * item.quantity;
    }, 0);
  }, [cart, selectedMonths]);

  const finalMonthlyTotal = useMemo(() => {
    if (totalAmount <= 0) return 0;
    const ratio = finalTotal / totalAmount;
    return Math.round(currentTenureMonthly * ratio);
  }, [currentTenureMonthly, finalTotal, totalAmount]);

  const [promoInput, setPromoInput] = useState('');
  const [promoError, setPromoError] = useState('');

  // Rejim: to'liq to'lash yoki nasiyaga rasmiylashtirish
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('installment');

  // Nasiya bosqichlari: 1: Shaxsiy ma'lumotlar, 2: SMS OTP, 3: Skoring va Karta, 4: Muvaffaqiyat
  const [currentStep, setCurrentStep] = useState<number>(1);

  // Form maydonlari
  const [formData, setFormData] = useState({
    fullName: user?.fullName || '',
    pinfl: user?.passportOrPinfl || '',
    passportSeries: '',
    phone: user?.phone || '',
    // Qiymat UZBEKISTAN_REGIONS[].shortUz bilan mos bo'lishi kerak (aks holda select bo'sh ko'rinadi)
    city: selectedCity ? `${selectedCity}` : 'Toshkent',
    address: '',
    deliveryNotes: '',
    cardNumber: '',
    cardExpiry: '',
    otpCode: '',
  });

  // Xarita orqali manzil tanlash modal oynasi
  const [isMapModalOpen, setIsMapModalOpen] = useState<boolean>(false);

  const handleAddressFromMap = (selectedAddress: string, detectedCity?: string) => {
    setFormData((prev) => ({
      ...prev,
      address: selectedAddress,
      ...(detectedCity ? { city: detectedCity } : {}),
    }));
  };

  // Auto-debit va MyID biometrik holat
  const [isAutoDebitEnabled, setIsAutoDebitEnabled] = useState<boolean>(true);
  const [isMyIdModalOpen, setIsMyIdModalOpen] = useState<boolean>(false);
  const [myIdScanProgress, setMyIdScanProgress] = useState<number>(0);
  const [isMyIdScanning, setIsMyIdScanning] = useState<boolean>(false);
  const [isMyIdVerified, setIsMyIdVerified] = useState<boolean>(false);

  // Barcha simulyatsiya taymerlari (unmount yoki bekor qilishda tozalanadi)
  const myIdIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const scoringTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const isPlacingOrderRef = useRef(false);

  const stopMyIdScan = () => {
    if (myIdIntervalRef.current) {
      clearInterval(myIdIntervalRef.current);
      myIdIntervalRef.current = null;
    }
  };

  const handleStartMyIdScan = () => {
    if (myIdIntervalRef.current) return; // ikki marta bosilishdan himoya
    setIsMyIdScanning(true);
    let progress = 15;
    setMyIdScanProgress(progress);
    // Side-effectlar setState updater ichida emas (StrictMode'da ikki marta chaqirilib, toast takrorlanardi)
    myIdIntervalRef.current = setInterval(() => {
      progress = Math.min(100, progress + 25);
      setMyIdScanProgress(progress);
      if (progress >= 100) {
        stopMyIdScan();
        setIsMyIdScanning(false);
        setIsMyIdVerified(true);
        setIsMyIdModalOpen(false);
        addToast(t('checkoutMyIdVerified'), 'success');
        setFormData((p) => ({
          ...p,
          pinfl: p.pinfl || '31204984500012',
        }));
      }
    }, 400);
  };

  // MyID oynasini Escape bilan yopish (skanerlash to'xtatiladi)
  useEffect(() => {
    if (!isMyIdModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      stopMyIdScan();
      setIsMyIdModalOpen(false);
      setIsMyIdScanning(false);
      setMyIdScanProgress(0);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isMyIdModalOpen]);

  useEffect(() => {
    return () => {
      stopMyIdScan();
      scoringTimersRef.current.forEach(clearTimeout);
      scoringTimersRef.current = [];
    };
  }, []);

  // Skoring simulyatsiya holati
  const [isScoringChecking, setIsScoringChecking] = useState<boolean>(false);
  // Matn emas, tarjima kaliti saqlanadi — til almashtirilganda bosqich matni ham yangilanadi
  const [scoringProgressKey, setScoringProgressKey] = useState<
    'checkoutScoringStep1' | 'checkoutScoringStep2' | 'checkoutScoringStep3' | null
  >(null);
  // To'liq to'lov tugmalari uchun yuklanish holati (ikki marta bosishdan himoya isPlacingOrderRef'da)
  const [isPlacingOrder, setIsPlacingOrder] = useState<boolean>(false);
  const [scoringResult, setScoringResult] = useState<ScoringResult | null>(null);

  // SMS OTP holati. Kod serverda yaratiladi va tekshiriladi: brauzerda faqat imzolangan challenge turadi.
  // demoOtpCode — faqat SMS provayderi ulanmagan (demo) rejimda server qaytargan kod.
  const [otpChallenge, setOtpChallenge] = useState<string>('');
  const [demoOtpCode, setDemoOtpCode] = useState<string | null>(null);
  const [phoneVerification, setPhoneVerification] = useState<string>('');
  const [isSendingSms, setIsSendingSms] = useState<boolean>(false);
  const [isVerifyingOtp, setIsVerifyingOtp] = useState<boolean>(false);
  const isRealSmsDelivered = Boolean(otpChallenge) && demoOtpCode === null;

  // Online to'lov tizimi (Uzum Pay, Payme, Click, Naqd)
  const [selectedOnlineProvider, setSelectedOnlineProvider] = useState<'uzumpay' | 'payme' | 'click' | 'cash'>('payme');
  const [completedOrder, setCompletedOrder] = useState<Order | null>(null);
  const [lastPaymentUrl, setLastPaymentUrl] = useState<string>('');
  const [isPaymentSuccessUrl, setIsPaymentSuccessUrl] = useState<boolean>(false);
  // Qaysi onlayn to'lov tizimlari haqiqatan ulangan (merchant ID sozlangan). SSR'da hammasi false.
  const [providerReady, setProviderReady] = useState<Record<'uzumpay' | 'payme' | 'click', boolean>>({
    uzumpay: false,
    payme: false,
    click: false,
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const ready = {
        uzumpay: isPaymentProviderConfigured('uzumpay'),
        payme: isPaymentProviderConfigured('payme'),
        click: isPaymentProviderConfigured('click'),
      };
      setProviderReady(ready);
      if (params.get('payment') === 'success') {
        // To'lov shlyuzidan qaytish faqat to'liq (online) to'lovda bo'ladi — nasiya bloklari ko'rsatilmasin
        setPaymentMode('full');
        setIsPaymentSuccessUrl(true);
        setCurrentStep(4);
      } else if (!ready.payme) {
        // Standart tanlov (Payme) ulanmagan: ulangan birinchi usulga, bo'lmasa naqd pulga o'tamiz
        setSelectedOnlineProvider(ready.click ? 'click' : 'cash');
      }
    }
  }, []);

  // MUHIM: barcha hook'lar quyidagi erta `return`dan OLDIN bo'lishi kerak (aks holda savat bo'shaganda
  // "Rendered fewer hooks than expected" xatosi bilan sahifa yiqiladi).

  // Agar kiritilgan telefon raqam avval ushbu promokoddan foydalangan bo'lsa, uni avtomatik bekor qilish
  useEffect(() => {
    if (appliedPromoCode && formData.phone) {
      if (isPromoCodeUsedByUser(appliedPromoCode.code, formData.phone)) {
        removePromoCode();
        const msg = t('promoAlreadyUsedToast');
        setPromoError(msg);
        addToast(msg, 'warning');
      }
    }
  }, [formData.phone, appliedPromoCode, isPromoCodeUsedByUser, removePromoCode, t, addToast]);

  // Savat summasi promokodning minimal buyurtma summasidan kamaysa — promokodni bekor qilish
  useEffect(() => {
    const state = useStore.getState();
    const promo = state.appliedPromoCode;
    const currentTotal = state.getCartTotal();
    if (promo?.minOrderAmount && currentTotal > 0 && currentTotal < promo.minOrderAmount) {
      state.removePromoCode();
    }
  }, [totalAmount, appliedPromoCode]);

  // Agar savat bo'sh bo'lsa
  if (cart.length === 0 && currentStep !== 4) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-16 h-16 rounded-full bg-purple-50 dark:bg-purple-950/50 text-uzum-primary dark:text-purple-400 flex items-center justify-center mx-auto">
          <ShoppingBag className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold text-gray-800 dark:text-white">{t('checkoutEmptyTitle')}</h2>
        <p className="text-sm text-gray-500 dark:text-slate-400">
          {t('checkoutEmptyDesc')}
        </p>
        <button
          onClick={() => navigate('/')}
          className="mt-4 px-6 py-2.5 bg-uzum-primary text-white font-bold rounded-xl hover:bg-uzum-hover transition-colors shadow-md"
        >
          {t('checkoutBackToCatalog')}
        </button>
      </div>
    );
  }

  // SMS yuborish (Haqiqiy provayder va avtomatik kod bilan)
  const handleProceedToOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSendingSms) return;
    if (!formData.fullName.trim() || !formData.pinfl.trim() || !formData.phone.trim() || !formData.address.trim()) {
      addToast(t('checkoutFillRequired'), 'warning');
      return;
    }
    if (!isValidPinfl(formData.pinfl)) {
      addToast(
        language === 'ru' ? 'ПИНФЛ должен состоять ровно из 14 цифр' : "JShShIR (PINFL) aynan 14 ta raqamdan iborat bo'lishi kerak",
        'warning'
      );
      return;
    }
    if (!isValidPassport(formData.passportSeries)) {
      addToast(
        language === 'ru' ? 'Введите серию и номер паспорта в формате AA 1234567' : 'Pasport seriya va raqamini AA 1234567 formatida kiriting',
        'warning'
      );
      return;
    }
    if (!isValidUzPhone(formData.phone)) {
      addToast(
        language === 'ru' ? 'Введите корректный номер телефона: +998 XX XXX XX XX' : "To'g'ri telefon raqamini kiriting: +998 XX XXX XX XX",
        'warning'
      );
      return;
    }

    if (await sendOtp()) setCurrentStep(2);
  };

  // Tasdiqlash kodini server orqali yuborish (birinchi marta va "qayta yuborish")
  const sendOtp = async (): Promise<boolean> => {
    if (isSendingSms) return false;
    const ru = language === 'ru';
    setIsSendingSms(true);
    try {
      const res = await requestPhoneOtp(formData.phone);
      if (!res.ok) {
        const msg =
          res.error === 'too_many_requests'
            ? ru ? 'Слишком много запросов. Попробуйте через несколько минут.' : "Juda ko'p urinish. Bir necha daqiqadan so'ng qayta urinib ko'ring."
            : res.error === 'unauthorized'
            ? ru ? 'Сессия истекла. Войдите в аккаунт снова.' : 'Sessiya tugagan. Akkauntga qaytadan kiring.'
            : res.error === 'invalid_phone'
            ? ru ? 'Введите корректный номер телефона: +998 XX XXX XX XX' : "To'g'ri telefon raqamini kiriting: +998 XX XXX XX XX"
            : ru ? 'Не удалось отправить SMS. Попробуйте ещё раз.' : "SMS yuborib bo'lmadi. Qayta urinib ko'ring.";
        addToast(msg, 'error');
        if (res.error === 'unauthorized') openLoginRequiredModal();
        return false;
      }
      setOtpChallenge(res.challenge);
      setDemoOtpCode(res.demoCode ?? null);
      setPhoneVerification('');
      setFormData((f) => ({ ...f, otpCode: '' }));
      addToast(
        res.demoCode
          ? ru ? `Код подтверждения для ${formData.phone}: ${res.demoCode}` : `${formData.phone} raqamiga tasdiqlash kodi: ${res.demoCode}`
          : ru ? `На номер ${formData.phone} отправлено SMS с кодом` : `${formData.phone} raqamiga SMS kod yuborildi`,
        res.demoCode ? 'info' : 'success'
      );
      return true;
    } catch {
      addToast(ru ? 'Не удалось отправить SMS. Попробуйте ещё раз.' : "SMS yuborib bo'lmadi. Qayta urinib ko'ring.", 'error');
      return false;
    } finally {
      setIsSendingSms(false);
    }
  };

  // SMS tekshirish
  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isVerifyingOtp) return;
    const ru = language === 'ru';
    const cleanOtp = formData.otpCode.trim();
    if (!/^\d{4}$/.test(cleanOtp)) {
      addToast(ru ? 'Введите 4-значный код' : '4 xonali kodni kiriting', 'warning');
      return;
    }
    setIsVerifyingOtp(true);
    try {
      const res = await verifyPhoneOtp(otpChallenge, cleanOtp);
      if (!res.ok) {
        addToast(
          res.error === 'expired'
            ? ru ? 'Срок действия кода истёк. Отправьте код повторно.' : "Kodning muddati tugagan. Kodni qayta yuboring."
            : res.error === 'too_many_requests'
            ? ru ? 'Слишком много попыток. Отправьте новый код.' : "Urinishlar juda ko'p. Yangi kod yuboring."
            : ru ? 'Неверный код. Проверьте SMS и попробуйте снова.' : "Noto'g'ri SMS kod. SMS xabarni tekshirib, qayta kiriting.",
          'error'
        );
        return;
      }
      setPhoneVerification(res.verification);
      setCurrentStep(3);
      addToast(t('checkoutSmsVerified'), 'success');
    } catch {
      addToast(ru ? 'Ошибка сети. Попробуйте ещё раз.' : "Tarmoq xatosi. Qayta urinib ko'ring.", 'error');
    } finally {
      setIsVerifyingOtp(false);
    }
  };

  // 3-Bosqich: Skoring tekshirish (Simulyatsiya)
  const handleStartScoring = () => {
    // Buyurtma ikki marta yaratilmasligi uchun
    if (isScoringChecking || isPlacingOrderRef.current) return;
    isPlacingOrderRef.current = true;
    setIsScoringChecking(true);
    setScoringProgressKey('checkoutScoringStep1');

    scoringTimersRef.current.push(setTimeout(() => {
      setScoringProgressKey('checkoutScoringStep2');
    }, 1300));

    scoringTimersRef.current.push(setTimeout(() => {
      setScoringProgressKey('checkoutScoringStep3');
    }, 2600));

    scoringTimersRef.current.push(setTimeout(async () => {
      scoringTimersRef.current = [];
      setIsScoringChecking(false);
      const contractNumber = `ELR-${Math.floor(100000 + Math.random() * 900000)}`;

      setScoringResult({
        status: 'approved',
        score: 795,
        approvedLimit: 25000000,
        decisionMessage: t('checkoutScoringApproved'),
        contractNumber,
      });

      // Buyurtmani LocalStorage va Supabase-ga saqlash
      const newInstallmentOrder: Order = {
        id: `ord-${Date.now()}`,
        contractNumber,
        customerName: formData.fullName,
        customerPhone: formData.phone,
        pinfl: formData.pinfl,
        deliveryAddress: `${formData.city}, ${formData.address}`,
        totalPrice: finalTotal,
        monthlyPayment: finalMonthlyTotal,
        paymentMode: 'installment',
        installmentMonths: selectedMonths,
        scoringScore: 795,
        status: 'scoring_approved',
        createdAt: new Date().toISOString(),
        appliedPromoCode: appliedPromoCode?.code,
        discountAmount: discountAmount > 0 ? discountAmount : undefined,
        cashbackSpent: cashbackDiscount > 0 ? cashbackDiscount : undefined,
        autoDebitEnabled: isAutoDebitEnabled,
        courierOtp: Math.floor(1000 + Math.random() * 9000).toString(),
        myIdVerified: isMyIdVerified,
        items: cart.map((c) => ({
          productId: c.product.id,
          title: c.product.title,
          price: c.product.price,
          quantity: c.quantity,
          monthlyPayment: calculateMonthlyPaymentQuick(c.product.price, selectedMonths, c.product?.hasZeroDown !== false),
        })),
      };

      if (!(await submitOrder(newInstallmentOrder, { phoneVerification }))) {
        setScoringResult(null);
        return;
      }
      sendOrderConfirmedSms(formData.phone, contractNumber, finalTotal).catch(() => {});

      setCurrentStep(4);
      clearCart();
    }, 3800));
  };

  // Buyurtmani saqlash. Server summani qayta hisoblaydi: mos kelmasa buyurtma rad etiladi va
  // mijozga sababi ko'rsatiladi (false qaytadi). Tarmoq xatosida ham false qaytadi.
  const submitOrder = async (order: Order, opts?: { phoneVerification?: string }): Promise<boolean> => {
    try {
      await addOrder(order, opts);
    } catch (err: any) {
      if (err?.orderRejected) {
        isPlacingOrderRef.current = false;
        const promoRejected = err.details?.promoRejected;
        if (promoRejected) removePromoCode();
        const ru = language === 'ru';
        if (err.code === 'login_required') {
          addToast(ru ? 'Войдите в аккаунт, чтобы оформить заказ.' : 'Buyurtma berish uchun akkauntga kiring.', 'error');
          openLoginRequiredModal();
          return false;
        }
        if (err.code === 'phone_not_verified') {
          // 30 daqiqalik tasdiq muddati o'tgan — SMS bosqichiga qaytamiz
          setPhoneVerification('');
          setCurrentStep(2);
          addToast(ru ? 'Подтверждение телефона истекло. Отправьте код повторно.' : "Telefon tasdig'i muddati tugagan. Kodni qayta yuboring.", 'error');
          return false;
        }
        if (err.code === 'out_of_stock') {
          addToast(ru ? 'Один из товаров закончился на складе. Удалите его из корзины и оформите заказ снова.' : "Tovarlardan biri omborda qolmagan. Uni savatdan olib tashlab, qayta buyurtma bering.", 'error');
          return false;
        }
        if (err.code === 'network_error' || err.code === 'server_error') {
          addToast(
            ru
              ? 'Не удалось связаться с сервером. Проверьте интернет и попробуйте снова — заказ не оформлен.'
              : "Server bilan bog'lanib bo'lmadi. Internetni tekshirib, qayta urinib ko'ring — buyurtma rasmiylashtirilmadi.",
            'error'
          );
          return false;
        }
        if (err.code === 'insufficient_cashback') {
          if (useCashbackInCheckout) toggleUseCashbackInCheckout();
          void useStore.getState().syncAccountFromServer();
          addToast(ru ? 'Недостаточно кешбэка. Баланс обновлён — оформите заказ снова.' : "Keshbek yetarli emas. Balans yangilandi — qayta buyurtma bering.", 'error');
          return false;
        }
        const message =
          promoRejected === 'promo_already_used'
            ? ru ? 'Этот промокод уже был использован с этим номером. Проверьте итоговую сумму и оформите заказ снова.' : "Bu promokod shu raqam bilan avval ishlatilgan. Yakuniy summani tekshirib, qayta buyurtma bering."
            : promoRejected
            ? ru ? 'Промокод недействителен и был удалён. Проверьте итоговую сумму и оформите заказ снова.' : "Promokod yaroqsiz, u olib tashlandi. Yakuniy summani tekshirib, qayta buyurtma bering."
            : ru ? 'Цены обновились. Обновите страницу, проверьте корзину и оформите заказ снова.' : "Narxlar yangilangan. Sahifani yangilab, savatni tekshiring va qayta buyurtma bering.";
        addToast(message, 'error');
        return false;
      }
      // Kutilmagan xato: buyurtmani muvaffaqiyatli deb ko'rsatmaymiz
      console.error('addOrder error:', err);
      isPlacingOrderRef.current = false;
      addToast(
        language === 'ru' ? 'Не удалось оформить заказ. Попробуйте ещё раз.' : "Buyurtmani rasmiylashtirib bo'lmadi. Qayta urinib ko'ring.",
        'error'
      );
      return false;
    }
    setCompletedOrder(order);
    return true;
  };

  // To'liq to'lov uchun majburiy maydonlarni tekshirish
  const validateFullPaymentForm = (): boolean => {
    if (!formData.fullName.trim() || !formData.phone.trim() || !formData.address.trim()) {
      addToast(t('checkoutFillRequired'), 'warning');
      return false;
    }
    if (!isValidUzPhone(formData.phone)) {
      addToast(
        language === 'ru' ? 'Введите корректный номер телефона: +998 XX XXX XX XX' : "To'g'ri telefon raqamini kiriting: +998 XX XXX XX XX",
        'warning'
      );
      return false;
    }
    return true;
  };

  // To'liq naqd to'lash buyurtmasi
  const handleFullPaymentOrder = async () => {
    if (isPlacingOrderRef.current || !validateFullPaymentForm()) return;
    isPlacingOrderRef.current = true;
    setIsPlacingOrder(true);
    const contractNumber = `ELR-PAY-${Math.floor(100000 + Math.random() * 900000)}`;
    const newFullOrder: Order = {
      id: `ord-${Date.now()}`,
      contractNumber,
      customerName: formData.fullName,
      customerPhone: formData.phone,
      deliveryAddress: `${formData.city}, ${formData.address}`,
      totalPrice: finalTotal,
      paymentMode: 'full',
      status: 'processing',
      createdAt: new Date().toISOString(),
      courierOtp: Math.floor(1000 + Math.random() * 9000).toString(),
      appliedPromoCode: appliedPromoCode?.code,
      discountAmount: discountAmount > 0 ? discountAmount : undefined,
      cashbackSpent: cashbackDiscount > 0 ? cashbackDiscount : undefined,
      items: cart.map((c) => ({
        productId: c.product.id,
        title: c.product.title,
        price: c.product.price,
        quantity: c.quantity,
      })),
    };

    const placed = await submitOrder(newFullOrder);
    setIsPlacingOrder(false);
    if (!placed) return;

    addToast(t('checkoutOrderSuccessToast'), 'success');
    setCurrentStep(4);
    clearCart();
  };

  // Click, Payme yoki Uzum Pay orqali haqiqiy to'lov
  const handleOnlinePaymentCheckout = async (provider: 'click' | 'payme' | 'uzumpay') => {
    if (!isPaymentProviderConfigured(provider)) {
      // Buyurtma yaratilmaydi: aks holda mijoz ishlamaydigan to'lov sahifasiga yuborilardi
      addToast(
        language === 'ru'
          ? 'Этот способ оплаты пока недоступен. Выберите «Наличные».'
          : "Bu to'lov usuli hozircha ishlamayapti. «Naqd pul»ni tanlang.",
        'warning'
      );
      return;
    }
    if (isPlacingOrderRef.current || !validateFullPaymentForm()) return;
    isPlacingOrderRef.current = true;
    setIsPlacingOrder(true);
    const contractNumber = `ELR-PAY-${Math.floor(100000 + Math.random() * 900000)}`;
    const newFullOrder: Order = {
      id: `ord-${Date.now()}`,
      contractNumber,
      customerName: formData.fullName,
      customerPhone: formData.phone,
      deliveryAddress: `${formData.city}, ${formData.address}`,
      totalPrice: finalTotal,
      paymentMode: 'full',
      status: 'processing',
      createdAt: new Date().toISOString(),
      courierOtp: Math.floor(1000 + Math.random() * 9000).toString(),
      appliedPromoCode: appliedPromoCode?.code,
      discountAmount: discountAmount > 0 ? discountAmount : undefined,
      cashbackSpent: cashbackDiscount > 0 ? cashbackDiscount : undefined,
      items: cart.map((c) => ({
        productId: c.product.id,
        title: c.product.title,
        price: c.product.price,
        quantity: c.quantity,
      })),
    };

    const placed = await submitOrder(newFullOrder);
    setIsPlacingOrder(false);
    if (!placed) return;

    const paymentLink = generatePaymentLink(provider, {
      orderId: newFullOrder.id,
      contractNumber,
      amount: finalTotal,
      customerPhone: formData.phone,
    });

    setLastPaymentUrl(paymentLink.paymentUrl);

    addToast(
      language === 'ru'
        ? `Переход на официальную оплату ${provider.toUpperCase()}...`
        : `${provider.toUpperCase()} rasmiy to'lov sahifasiga yo'naltirilmoqda...`,
      'info'
    );

    // Xavfsiz to'lov shlyuziga yo'naltirish
    setTimeout(() => {
      openPaymentCheckout(paymentLink.paymentUrl);
    }, 700);

    setCurrentStep(4);
    clearCart();
  };

  // Rasmiy Nasiya Shartnomasi va Grafikini PDF yuklab olish / chop etish
  const handleDownloadPdfContract = () => {
    const contractNumber = completedOrder?.contractNumber || scoringResult?.contractNumber || 'ELR-748291';
    const contractTotal = completedOrder?.totalPrice || finalTotal;
    const contractMonthly = completedOrder?.monthlyPayment || finalMonthlyTotal;
    const contractMonths = completedOrder?.installmentMonths || selectedMonths;
    const contractMode = completedOrder?.paymentMode || paymentMode;
    const orderItems: OrderItem[] = (completedOrder?.items && completedOrder.items.length > 0)
      ? completedOrder.items
      : [
          { productId: 'item-0', title: language === 'ru' ? 'Товары заказа' : 'Buyurtma tovarlari', price: contractTotal, quantity: 1 }
        ];

    const opened = generateAndPrintContract({
      id: completedOrder?.id || `ord-${Date.now()}`,
      contractNumber,
      createdAt: completedOrder?.createdAt || new Date().toISOString(),
      customerName: completedOrder?.customerName || formData.fullName,
      customerPhone: completedOrder?.customerPhone || formData.phone,
      deliveryAddress: completedOrder?.deliveryAddress || `${formData.city}, ${formData.address}`,
      pinfl: completedOrder?.pinfl || formData.pinfl,
      totalPrice: contractTotal,
      paymentMode: contractMode,
      installmentMonths: contractMonths,
      monthlyPayment: contractMonthly,
      status: completedOrder?.status || 'scoring_approved',
      items: orderItems,
    }, language);
    if (!opened) {
      addToast(
        language === 'ru'
          ? 'Браузер заблокировал новое окно. Разрешите всплывающие окна для этого сайта и попробуйте снова.'
          : "Brauzer yangi oynani blokladi. Ushbu sayt uchun pop-up oynalarga ruxsat bering va qayta urinib ko'ring.",
        'warning'
      );
    }
  };

  const handleApplyPromo = (codeToApply?: string) => {
    const code = (codeToApply || promoInput).trim();
    if (!code) return;
    setPromoError('');

    // Shaxsiy tekshiruv: 1 kishi bitta promokoddan faqat bir marta foydalana oladi
    if (isPromoCodeUsedByUser(code, formData.phone)) {
      const msg = t('promoAlreadyUsedToast');
      setPromoError(msg);
      addToast(msg, 'warning');
      return;
    }

    const res = applyPromoCode(code, formData.phone);
    if (!res.success) {
      const msg = res.message || (
        language === 'ru' ? 'Промокод не найден или срок действия истек' : "Promokod topilmadi yoki muddati o'tgan"
      );
      setPromoError(msg);
      addToast(msg, 'error');
    } else {
      setPromoInput('');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 sm:py-8 pb-24 md:pb-8 space-y-8 animate-in fade-in duration-300">
      {/* Sarlavha */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 dark:text-white">
          {t('checkoutTitle')}
        </h1>
        <p className="text-xs sm:text-sm text-gray-500 dark:text-slate-400 mt-1">
          {t('checkoutSubtitle')}
        </p>
      </div>

      {/* Agar buyurtma yakunlangan bo'lsa (Step 4 Success) */}
      {currentStep === 4 ? (
        <div className="max-w-2xl mx-auto bg-white dark:bg-slate-800 rounded-3xl border border-gray-200 dark:border-slate-700/60 p-8 text-center space-y-6 shadow-card">
          <div className="w-20 h-20 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto shadow-inner animate-bounce">
            <CheckCircle2 className="w-12 h-12" />
          </div>

          <div>
            <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300 uppercase tracking-widest bg-emerald-50 dark:bg-emerald-500/10 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-500/20">
              {paymentMode === 'installment' ? t('checkoutSuccessInstallmentBadge') : t('checkoutSuccessFullBadge')}
            </span>
            <h2 className="text-2xl font-black text-gray-900 dark:text-white mt-3">
              {t('checkoutSuccessTitle')}
            </h2>
            <p className="text-sm text-gray-600 dark:text-slate-300 mt-2">
              {t('checkoutContractNumberLabel')} <strong className="text-uzum-primary dark:text-purple-400">{completedOrder?.contractNumber || scoringResult?.contractNumber || '—'}</strong>
            </p>
          </div>

          {paymentMode === 'installment' && (
            <div className="bg-purple-50 dark:bg-purple-950/40 rounded-2xl p-4 text-left border border-purple-100 dark:border-purple-800/50 space-y-2 text-xs">
              <div className="flex justify-between text-gray-700 dark:text-slate-300">
                <span>{t('checkoutScoringResultLabel')}</span>
                <strong className="text-emerald-700 dark:text-emerald-400 font-bold">{t('checkoutScoringExcellent')}</strong>
              </div>
              <div className="flex justify-between text-gray-700 dark:text-slate-300">
                <span>{t('checkoutApprovedLimitLabel')}</span>
                <strong className="text-uzum-primary dark:text-purple-300 font-bold">{formatPrice(25000000, true, language)}</strong>
              </div>
              <div className="flex justify-between text-gray-700 dark:text-slate-300">
                <span>{t('checkoutFirstPaymentDateLabel')}</span>
                <strong className="text-gray-900 dark:text-white">{addMonthsToDate(completedOrder?.createdAt ? new Date(completedOrder.createdAt) : new Date(), 1)}</strong>
              </div>
              <div className="flex justify-between text-gray-700">
                <span>{t('checkoutDeliveryAddressLabel')}</span>
                <strong className="text-gray-900">{formData.city}, {formData.address}</strong>
              </div>
            </div>
          )}

          {/* Kuryerga topshirish OTP xavfsizlik kodi (soxta kod ko'rsatilmasin — faqat buyurtmada bo'lsa) */}
          {completedOrder?.courierOtp && (
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 text-left space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 text-amber-800">
                <Truck className="w-4 h-4 text-amber-600" />
                {t('trackCourierOtpTitle')}
              </span>
              <span className="text-xl font-black font-mono tracking-widest text-amber-900 bg-amber-200/80 px-3 py-1 rounded-xl border border-amber-300">
                {completedOrder.courierOtp}
              </span>
            </div>
            <p className="text-[11px] text-amber-700">
              {t('trackCourierOtpDesc')}
            </p>
          </div>
          )}

          {/* Auto-Debit holati */}
          {completedOrder?.autoDebitEnabled && (
            <div className="flex items-center gap-2 p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs text-left">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                {language === 'ru' ? (
                  <><strong>Автосписание включено:</strong> ежемесячные платежи будут автоматически списываться с вашей карты в дату платежа.</>
                ) : (
                  <><strong>Auto-debit faollashtirildi:</strong> Oylik to'lovlar har oy to'lov sanasida kartangizdan avtomatik yechiladi.</>
                )}
              </span>
            </div>
          )}

          {/* Agar online to'lov (Payme yoki Click) bo'lsa */}
          {paymentMode === 'full' && selectedOnlineProvider !== 'cash' && (
            <div className="bg-slate-50 dark:bg-slate-900/60 rounded-2xl p-5 text-left border border-slate-200 dark:border-slate-700/60 space-y-3.5 text-xs">
              <div className="flex items-center justify-between border-b border-gray-200 dark:border-slate-700/60 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className={`w-9 h-9 rounded-xl text-white font-black text-xs flex items-center justify-center shadow ${
                    selectedOnlineProvider === 'click' ? 'bg-blue-600' : 'bg-teal-500'
                  }`}>
                    {selectedOnlineProvider === 'click' ? 'CLICK' : selectedOnlineProvider === 'uzumpay' ? 'UZUM' : 'payme'}
                  </div>
                  <div>
                    <div className="font-bold text-gray-900 dark:text-white capitalize text-sm">
                      {language === 'ru' ? 'Оплата через ' : ''}
                      {selectedOnlineProvider === 'click' ? 'Click Up' : selectedOnlineProvider === 'uzumpay' ? 'Uzum Pay' : 'Payme'}
                      {language === 'ru' ? '' : " to'lovi"}
                    </div>
                    <div className="text-[11px] text-gray-500 dark:text-slate-400">
                      {isPaymentSuccessUrl
                        ? (language === 'ru' ? 'Успешно оплачено' : "Muvaffaqiyatli to'landi")
                        : (language === 'ru' ? 'Оплата через официальный платёжный шлюз' : "Rasmiy to'lov shlyuzi orqali to'lov")}
                    </div>
                  </div>
                </div>
                <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                  isPaymentSuccessUrl
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300'
                }`}>
                  {isPaymentSuccessUrl
                    ? (language === 'ru' ? '✓ ОПЛАЧЕНО' : '✓ TO\'LANGAN')
                    : (language === 'ru' ? 'ОЖИДАЕТСЯ' : 'KUTILMOQDA')}
                </span>
              </div>

              {!isPaymentSuccessUrl && lastPaymentUrl && (
                <div className="pt-1 space-y-2">
                  <button
                    type="button"
                    onClick={() => openPaymentCheckout(lastPaymentUrl)}
                    className={`w-full py-3.5 px-4 rounded-xl text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg transition-transform active:scale-98 ${
                      selectedOnlineProvider === 'click'
                        ? 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 shadow-blue-500/25'
                        : 'bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-600 shadow-teal-500/25'
                    }`}
                  >
                    {/* Savat tozalangani uchun summa yakunlangan buyurtmadan olinadi */}
                    <span>
                      {language === 'ru'
                        ? `Оплатить в приложении ${selectedOnlineProvider.toUpperCase()}`
                        : `${selectedOnlineProvider.toUpperCase()} ilovasida to'lash`}{' '}
                      ({formatPrice(completedOrder?.totalPrice ?? finalTotal, true, language)})
                    </span>
                    <ExternalLink className="w-4 h-4" />
                  </button>
                  <p className="text-[11px] text-gray-500 dark:text-slate-400 text-center">
                    {language === 'ru'
                      ? 'Если страница оплаты не открылась автоматически, нажмите кнопку выше'
                      : "Agar to'lov sahifasi avtomatik ochilmagan bo'lsa, yuqoridagi tugmani bosing"}
                  </p>
                </div>
              )}
            </div>
          )}

          <div className="p-4 bg-gray-50 dark:bg-slate-900/60 rounded-2xl text-xs text-gray-500 dark:text-slate-400 border border-gray-200 dark:border-slate-800">
            {t('checkoutCourierNotice')}
          </div>

          <div className="flex flex-col sm:flex-row gap-3 justify-center items-center">
            <button
              onClick={() => navigate('/')}
              className="w-full sm:w-auto py-3 px-5 border border-gray-200 dark:border-slate-700 hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-700 dark:text-slate-200 font-bold text-xs rounded-xl transition-colors"
            >
              {t('checkoutBackToHomeBtn')}
            </button>

            {completedOrder && (
            <button
              onClick={handleDownloadPdfContract}
              className="w-full sm:w-auto py-3 px-5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-bold text-xs rounded-xl transition-all shadow-md shadow-emerald-600/20 flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              <span>{t('trackModalDownloadPdf')}</span>
            </button>
            )}

            <button
              onClick={openOrderTracking}
              className="w-full sm:w-auto py-3 px-5 bg-primary-600 hover:bg-primary-700 text-white font-bold text-xs rounded-xl transition-all shadow-md shadow-primary-500/20 flex items-center justify-center gap-2"
            >
              <Truck className="w-4 h-4" />
              <span>{t('headerTrackOrder')}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Chap Tomon: Formalar va Qadamlar (8 cols) */}
          <div className="lg:col-span-8 space-y-6">
            {/* 1. To'lov Rejimini Tanlash (Tabs) */}
            <div className="bg-white dark:bg-slate-800 p-3 rounded-2xl border border-gray-200 dark:border-slate-700/60 grid grid-cols-2 gap-2 shadow-sm">
              <button
                type="button"
                onClick={() => setPaymentMode('installment')}
                disabled={isScoringChecking}
                className={`py-3 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-all ${
                  paymentMode === 'installment'
                    ? 'bg-uzum-primary text-white shadow-md shadow-purple-500/25'
                    : 'text-gray-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-700/60'
                }`}
              >
                <CreditCard className="w-4 h-4" />
                <span>{t('checkoutTabInstallment')}</span>
                <span className="text-[10px] bg-amber-400 text-purple-950 px-1.5 py-0.5 rounded font-black hidden sm:inline">
                  0-0-12
                </span>
              </button>

              <button
                type="button"
                onClick={() => setPaymentMode('full')}
                disabled={isScoringChecking}
                className={`py-3 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-all ${
                  paymentMode === 'full'
                    ? 'bg-uzum-primary text-white shadow-md shadow-purple-500/25'
                    : 'text-gray-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-700/60'
                }`}
              >
                <Lock className="w-4 h-4" />
                <span>{t('checkoutTabFull')}</span>
              </button>
            </div>

            {/* Agar Nasiya tanlangan bo'lsa: 3-bosqichli Step Wizard */}
            {paymentMode === 'installment' ? (
              <div className="bg-white dark:bg-slate-800 rounded-2xl border border-gray-200 dark:border-slate-700/60 p-6 space-y-6 shadow-sm">
                {/* Step indicator header */}
                <div className="flex items-center justify-between border-b border-gray-100 dark:border-slate-700/60 pb-4">
                  <div className="flex items-center gap-2 sm:gap-4">
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs ${
                      currentStep >= 1 ? 'bg-uzum-primary text-white' : 'bg-gray-100 dark:bg-slate-800 text-gray-400 dark:text-slate-500'
                    }`}>
                      1
                    </div>
                    <span className={`text-xs font-bold hidden sm:inline ${currentStep >= 1 ? 'text-gray-900 dark:text-white' : 'text-gray-400 dark:text-slate-500'}`}>
                      {t('checkoutStep1')}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-gray-300 dark:text-slate-700" />

                    <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs ${
                      currentStep >= 2 ? 'bg-uzum-primary text-white' : 'bg-gray-100 dark:bg-slate-800 text-gray-400 dark:text-slate-500'
                    }`}>
                      2
                    </div>
                    <span className={`text-xs font-bold hidden sm:inline ${currentStep >= 2 ? 'text-gray-900 dark:text-white' : 'text-gray-400 dark:text-slate-500'}`}>
                      {t('checkoutStep2')}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-gray-300 dark:text-slate-700" />

                    <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs ${
                      currentStep >= 3 ? 'bg-uzum-primary text-white' : 'bg-gray-100 dark:bg-slate-800 text-gray-400 dark:text-slate-500'
                    }`}>
                      3
                    </div>
                    <span className={`text-xs font-bold hidden sm:inline ${currentStep >= 3 ? 'text-gray-900 dark:text-white' : 'text-gray-400 dark:text-slate-500'}`}>
                      {t('checkoutStep3')}
                    </span>
                  </div>

                  <span className="text-xs font-semibold text-uzum-primary dark:text-purple-300 bg-purple-50 dark:bg-purple-950/60 px-2.5 py-1 rounded-md">
                    {t('checkoutStepBadge')} {currentStep} / 3
                  </span>
                </div>

                {/* BOSQICH 1: Shaxsiy ma'lumotlar va Nasiya muddati */}
                {currentStep === 1 && (
                  <form onSubmit={handleProceedToOtp} className="space-y-4">
                    {/* Nasiya muddatini tanlash (3, 6, 12, 24 oy) */}
                    <div className="bg-purple-50/70 dark:bg-purple-950/40 p-3.5 sm:p-4 rounded-2xl border border-purple-200/60 dark:border-purple-800/50 space-y-2">
                      <div className="flex items-center justify-between text-xs font-bold text-gray-800 dark:text-purple-200">
                        <span className="flex items-center gap-1.5">
                          <CreditCard className="w-4 h-4 text-uzum-primary dark:text-purple-400" />
                          <span>{language === 'ru' ? 'Срок рассрочки (0-0-12):' : 'Nasiya muddati (0-0-12 Halol):'}</span>
                        </span>
                        <span className="text-uzum-primary dark:text-purple-300 font-extrabold">
                          {selectedMonths} {language === 'ru' ? 'мес' : 'oy'} • {formatPrice(finalMonthlyTotal, true, language)}{t('perMonth')}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {allowedMonths.map((m) => {
                          const isSelected = selectedMonths === m;
                          const mPay = cart.reduce((sum, item) => {
                            const isZero = item.product?.hasZeroDown !== false;
                            return sum + calculateMonthlyPaymentQuick(item.product.price, m, isZero) * item.quantity;
                          }, 0);
                          const mPayDiscounted = totalAmount > 0 ? Math.round(mPay * (finalTotal / totalAmount)) : 0;

                          return (
                            <button
                              key={m}
                              type="button"
                              onClick={() => setSelectedMonths(m)}
                              className={`py-2 px-2 rounded-xl text-center transition-all border cursor-pointer ${
                                isSelected
                                  ? 'bg-uzum-primary text-white border-uzum-primary shadow-sm ring-2 ring-purple-200 dark:ring-purple-900'
                                  : 'bg-white dark:bg-slate-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-slate-700 hover:border-purple-300'
                              }`}
                            >
                              <div className="text-xs font-black">{m} {language === 'ru' ? 'мес' : 'oy'}</div>
                              <div className={`text-[10px] mt-0.5 font-bold ${isSelected ? 'text-purple-100' : 'text-uzum-primary dark:text-purple-400'}`}>
                                {formatPrice(mPayDiscounted, false, language)} {language === 'ru' ? 'сум/мес' : "so'm/oy"}
                              </div>
                              <div className={`text-[9px] mt-0.5 ${isSelected ? 'text-emerald-200' : 'text-emerald-600 dark:text-emerald-400'}`}>
                                0% {language === 'ru' ? 'переплат' : 'ustama'}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                          {t('checkoutFullNameLabel')}
                        </label>
                        <input
                          type="text"
                          required
                          value={formData.fullName}
                          onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-gray-900 dark:text-white text-sm focus:border-uzum-primary focus:ring-2 focus:ring-purple-200 dark:focus:ring-purple-900 outline-none"
                          placeholder={t('checkoutFullNamePlaceholder')}
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                          {t('checkoutPinflLabel')}
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={14}
                          inputMode="numeric"
                          value={formData.pinfl}
                          onChange={(e) => setFormData({ ...formData, pinfl: e.target.value.replace(/\D/g, '').slice(0, 14) })}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-gray-900 dark:text-white text-sm font-mono focus:border-uzum-primary focus:ring-2 focus:ring-purple-200 dark:focus:ring-purple-900 outline-none"
                          placeholder="31204956780012"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                          {t('checkoutPassportLabel')}
                        </label>
                        <input
                          type="text"
                          required
                          value={formData.passportSeries}
                          onChange={(e) => setFormData({ ...formData, passportSeries: e.target.value })}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-gray-900 dark:text-white text-sm uppercase focus:border-uzum-primary focus:ring-2 focus:ring-purple-200 dark:focus:ring-purple-900 outline-none"
                          placeholder="AA 1234567"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                          {t('checkoutPhoneLabel')}
                        </label>
                        <input
                          type="tel"
                          required
                          value={formData.phone}
                          onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-gray-900 dark:text-white text-sm font-mono focus:border-uzum-primary focus:ring-2 focus:ring-purple-200 dark:focus:ring-purple-900 outline-none"
                          placeholder="+998 90 123 45 67"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">
                          {t('checkoutCityLabel')}
                        </label>
                        <CustomSelect
                          value={formData.city}
                          onChange={(val) => setFormData({ ...formData, city: val as string })}
                          buttonClassName="!py-2.5 !px-3.5 rounded-xl border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                          options={UZBEKISTAN_REGIONS.map((r) => ({
                            value: r.shortUz,
                            label: language === 'ru' ? r.nameRu : r.nameUz,
                            badge: r.popular ? (language === 'ru' ? 'Быстро' : 'Tezkor') : undefined,
                          }))}
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="block text-xs font-bold text-gray-700 dark:text-slate-300">
                            {t('checkoutAddressLabel')}
                          </label>
                          <button
                            type="button"
                            onClick={() => setIsMapModalOpen(true)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-bold text-uzum-primary dark:text-purple-400 bg-purple-50 dark:bg-purple-950/60 hover:bg-purple-100 dark:hover:bg-purple-900/50 border border-purple-200 dark:border-purple-800 transition-all shadow-xs group cursor-pointer"
                          >
                            <MapPin className="w-3.5 h-3.5 text-uzum-primary dark:text-purple-400 group-hover:scale-110 transition-transform" />
                            <span>{language === 'ru' ? 'Выбрать на карте' : 'Xaritadan tanlash'}</span>
                          </button>
                        </div>
                        <div className="relative">
                          <input
                            type="text"
                            required
                            value={formData.address}
                            onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                            className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-gray-900 dark:text-white text-sm focus:border-uzum-primary focus:ring-2 focus:ring-purple-200 dark:focus:ring-purple-900 outline-none transition-all"
                            placeholder={t('checkoutAddressPlaceholder')}
                          />
                          <button
                            type="button"
                            onClick={() => setIsMapModalOpen(true)}
                            title={language === 'ru' ? 'Выбрать на карте' : 'Xaritadan tanlash'}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-uzum-primary dark:hover:text-purple-400 transition-colors"
                          >
                            <MapPin className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="p-3 bg-purple-50 dark:bg-purple-950/40 rounded-xl text-xs text-purple-900 dark:text-purple-200 flex items-start gap-2 border border-purple-100 dark:border-purple-800/50">
                      <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        {t('checkoutSecurityNotice')}
                      </span>
                    </div>

                    <button
                      type="submit"
                      disabled={isSendingSms}
                      className="w-full py-3.5 bg-uzum-primary hover:bg-uzum-hover text-white font-extrabold text-sm rounded-xl transition-all shadow-md shadow-purple-500/20 flex items-center justify-center gap-2"
                    >
                      {isSendingSms ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>{language === 'ru' ? 'Отправка SMS...' : 'SMS kod yuborilmoqda...'}</span>
                        </>
                      ) : (
                        <>
                          <span>{t('checkoutNextSmsBtn')}</span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  </form>
                )}

                {/* BOSQICH 2: SMS OTP tasdiqlash */}
                {currentStep === 2 && (
                  <form onSubmit={handleVerifyOtp} className="space-y-5 max-w-md mx-auto text-center py-4">
                    <div className="w-14 h-14 rounded-2xl bg-purple-100 dark:bg-purple-950/60 text-uzum-primary dark:text-purple-300 flex items-center justify-center mx-auto">
                      <Smartphone className="w-7 h-7" />
                    </div>

                    <div>
                      <h3 className="text-lg font-bold text-gray-900 dark:text-white">{t('checkoutSmsTitle')}</h3>
                      <p className="text-xs text-gray-500 dark:text-slate-400 mt-1">
                        {t('checkoutSmsSubtitle')} <strong className="text-gray-800 dark:text-slate-200">{formData.phone}</strong>
                      </p>
                    </div>

                    <div>
                      <input
                        type="text"
                        maxLength={4}
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        autoFocus
                        value={formData.otpCode}
                        onChange={(e) => setFormData({ ...formData, otpCode: e.target.value.replace(/\D/g, '').slice(0, 4) })}
                        aria-label={t('checkoutSmsTitle')}
                        placeholder={demoOtpCode ?? '••••'}
                        className="w-44 mx-auto text-center tracking-[12px] text-2xl font-black py-2.5 rounded-xl border-2 border-uzum-primary bg-white dark:bg-slate-900 text-gray-900 dark:text-white focus:ring-4 focus:ring-purple-100 dark:focus:ring-purple-900 outline-none"
                      />
                      <div className="text-xs font-semibold text-purple-700 dark:text-purple-300 mt-2 flex items-center justify-center gap-1.5">
                        {isRealSmsDelivered ? (
                          <>
                            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                            <span>{language === 'ru' ? 'На ваш телефон отправлено реальное SMS-сообщение' : 'Telefoningizga haqiqiy SMS xabar yuborildi'}</span>
                          </>
                        ) : (
                          <span>{language === 'ru' ? 'Код подтверждения:' : 'Tasdiqlash kodi:'} <strong className="text-amber-600 dark:text-amber-400 font-mono text-sm">{demoOtpCode}</strong></span>
                        )}
                      </div>

                      <div className="mt-2">
                        <button
                          type="button"
                          disabled={isSendingSms}
                          onClick={() => { void sendOtp(); }}
                          className="text-xs text-purple-600 dark:text-purple-400 hover:underline font-bold"
                        >
                          {isSendingSms 
                            ? (language === 'ru' ? 'SMS отправляется...' : 'SMS yuborilmoqda...') 
                            : (language === 'ru' ? 'Отправить код повторно' : 'Kodni qayta yuborish')}
                        </button>
                      </div>
                    </div>

                    <div className="flex gap-3">
                      <button
                        type="button"
                        onClick={() => setCurrentStep(1)}
                        className="flex-1 py-3 border border-gray-300 dark:border-slate-700 text-gray-700 dark:text-slate-300 font-bold text-xs rounded-xl hover:bg-gray-50 dark:hover:bg-slate-800 transition-colors"
                      >
                        {t('checkoutBackBtn')}
                      </button>
                      <button
                        type="submit"
                        disabled={isVerifyingOtp || !otpChallenge}
                        className="flex-1 py-3 bg-uzum-primary hover:bg-uzum-hover text-white font-bold text-xs rounded-xl transition-colors shadow-md shadow-purple-500/20 flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        {isVerifyingOtp && <Loader2 className="w-4 h-4 animate-spin" />}
                        <span>{t('checkoutVerifyBtn')}</span>
                      </button>
                    </div>
                  </form>
                )}

                {/* BOSQICH 3: Karta orqali skoring tekshiruvi (Simulyatsiya) */}
                {currentStep === 3 && (
                  <div className="space-y-6">
                    <div>
                      <h3 className="text-base font-bold text-gray-900 dark:text-white">
                        {t('checkoutCardScoringTitle')}
                      </h3>
                      <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">
                        {t('checkoutCardScoringSubtitle')}
                      </p>
                    </div>

                    {/* MyID Biometrik identifikatsiya bloki */}
                    <div className="p-4 rounded-2xl bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow">
                          <Scan className="w-5 h-5" />
                        </div>
                        <div>
                          <h4 className="text-xs font-bold text-gray-900">{t('checkoutMyIdTitle')}</h4>
                          <p className="text-[11px] text-gray-500">{t('checkoutMyIdSubtitle')}</p>
                        </div>
                      </div>
                      {isMyIdVerified ? (
                        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-100 text-emerald-800 text-xs font-bold rounded-xl border border-emerald-300">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          <span>{t('checkoutMyIdVerified')}</span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setIsMyIdModalOpen(true)}
                          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl shadow transition-all flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <Camera className="w-4 h-4" />
                          <span>{t('checkoutMyIdScanFace')}</span>
                        </button>
                      )}
                    </div>

                    <div className="p-4 rounded-2xl bg-gradient-to-r from-gray-900 via-purple-950 to-indigo-950 text-white shadow-lg space-y-4 max-w-md mx-auto">
                      <div className="flex justify-between items-center text-xs text-purple-200">
                        <span className="font-mono">Uzcard / Humo</span>
                        <Building2 className="w-5 h-5 text-purple-300" />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] text-purple-300 uppercase font-mono">{t('checkoutCardNumberLabel')}</label>
                        <input
                          type="text"
                          value={formData.cardNumber}
                          onChange={(e) => setFormData({ ...formData, cardNumber: e.target.value })}
                          className="w-full bg-black/40 border border-white/20 rounded-lg px-3 py-2 text-white font-mono text-base tracking-wider outline-none focus:border-purple-400"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="text-[10px] text-purple-300 uppercase font-mono">{t('checkoutCardExpiryLabel')}</label>
                          <input
                            type="text"
                            value={formData.cardExpiry}
                            onChange={(e) => setFormData({ ...formData, cardExpiry: e.target.value })}
                            className="w-full bg-black/40 border border-white/20 rounded-lg px-3 py-1.5 text-white font-mono text-sm tracking-widest outline-none focus:border-purple-400"
                          />
                        </div>
                        <div className="text-right flex flex-col justify-end">
                          <span className="text-[10px] text-purple-300 uppercase font-mono">{t('checkoutCardHolderLabel')}</span>
                          <span className="text-xs font-mono font-bold truncate text-white">{formData.fullName.toUpperCase()}</span>
                        </div>
                      </div>
                    </div>

                    {/* Auto-Debit Avtomatik To'lov Sozlamasi */}
                    <div className="p-3.5 bg-gray-50 rounded-xl border border-gray-200 flex items-start gap-3">
                      <input
                        type="checkbox"
                        id="autoDebitCheck"
                        checked={isAutoDebitEnabled}
                        onChange={(e) => setIsAutoDebitEnabled(e.target.checked)}
                        className="mt-1 w-4 h-4 rounded text-uzum-primary focus:ring-uzum-primary cursor-pointer"
                      />
                      <label htmlFor="autoDebitCheck" className="text-xs text-gray-700 cursor-pointer">
                        <span className="font-bold text-gray-900 block">{t('checkoutAutoDebitLabel')}</span>
                        <span className="text-[11px] text-gray-500">{t('checkoutAutoDebitHint')}</span>
                      </label>
                    </div>

                    {/* Skoring tekshirish jarayoni */}
                    {isScoringChecking ? (
                      <div className="p-6 bg-purple-50 dark:bg-purple-950/50 rounded-2xl text-center space-y-3 border border-purple-200 dark:border-purple-800">
                        <Loader2 className="w-8 h-8 text-uzum-primary dark:text-purple-400 animate-spin mx-auto" />
                        <h4 className="text-sm font-bold text-gray-900 dark:text-white">{t('checkoutScoringAnalyzing')}</h4>
                        <p className="text-xs text-purple-700 dark:text-purple-300 font-medium animate-pulse">
                          {scoringProgressKey ? t(scoringProgressKey) : ''}
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <button
                          type="button"
                          onClick={handleStartScoring}
                          className="w-full py-4 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-black text-sm rounded-xl shadow-lg shadow-emerald-600/25 transition-all flex items-center justify-center gap-2 transform active:scale-95"
                        >
                          <Sparkles className="w-5 h-5 text-yellow-300" />
                          <span>{t('checkoutStartScoringBtn')}</span>
                        </button>
                        <p className="text-center text-[11px] text-gray-400 dark:text-slate-500">
                          {t('checkoutScoringDurationNotice')}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              /* Agar To'liq To'lov tanlangan bo'lsa */
              <div className="bg-white dark:bg-slate-800 rounded-2xl border border-gray-200 dark:border-slate-700/60 p-6 space-y-5 shadow-sm">
                <h3 className="text-base font-bold text-gray-900 dark:text-white">
                  {language === 'ru' ? 'Выберите способ оплаты:' : "To'lov usulini tanlang:"}
                </h3>
                
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {/* Uzum Pay */}
                  <button
                    type="button"
                    onClick={() => setSelectedOnlineProvider('uzumpay')}
                    disabled={!providerReady.uzumpay}
                    className={`p-3.5 rounded-2xl border-2 transition-all flex flex-col items-center justify-between text-center relative cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed disabled:grayscale ${
                      selectedOnlineProvider === 'uzumpay'
                        ? 'border-purple-600 bg-purple-50/70 dark:bg-purple-950/50 ring-2 ring-purple-600/30 shadow-md'
                        : 'border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900/60 hover:border-gray-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <div className="w-16 h-10 px-2 rounded-xl bg-white dark:bg-white flex items-center justify-center shadow-xs border border-gray-200 dark:border-slate-300 mb-1.5">
                      <img src="/payments/uzumpay.png" alt="Uzum Pay" className="h-5 w-auto object-contain max-w-full" />
                    </div>
                    <span className="font-extrabold text-xs sm:text-sm text-gray-900 dark:text-white">Uzum Pay</span>
                    <span className="text-[10px] text-purple-600 dark:text-purple-400 font-bold mt-0.5">
                      {!providerReady.uzumpay
                        ? (language === 'ru' ? 'Скоро' : 'Tez kunda')
                        : (language === 'ru' ? 'Быстрая оплата' : "Tezkor to'lov")}
                    </span>
                    {selectedOnlineProvider === 'uzumpay' && (
                      <span className="absolute top-2 right-2 w-4 h-4 rounded-full bg-purple-600 text-white flex items-center justify-center text-[10px] font-bold">
                        ✓
                      </span>
                    )}
                  </button>

                  {/* Payme */}
                  <button
                    type="button"
                    onClick={() => setSelectedOnlineProvider('payme')}
                    disabled={!providerReady.payme}
                    className={`p-3.5 rounded-2xl border-2 transition-all flex flex-col items-center justify-between text-center relative cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed disabled:grayscale ${
                      selectedOnlineProvider === 'payme'
                        ? 'border-teal-500 bg-teal-50/70 dark:bg-teal-950/50 ring-2 ring-teal-500/30 shadow-md'
                        : 'border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900/60 hover:border-gray-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <div className="w-16 h-10 px-2 rounded-xl bg-white dark:bg-white flex items-center justify-center shadow-xs border border-gray-200 dark:border-slate-300 mb-1.5">
                      <img src="/payments/payme.png" alt="Payme" className="h-5 w-auto object-contain max-w-full" />
                    </div>
                    <span className="font-extrabold text-xs sm:text-sm text-gray-900 dark:text-white">Payme</span>
                    <span className="text-[10px] text-teal-600 dark:text-teal-400 font-bold mt-0.5">
                      {providerReady.payme ? 'Uzcard / Humo' : (language === 'ru' ? 'Скоро' : 'Tez kunda')}
                    </span>
                    {selectedOnlineProvider === 'payme' && (
                      <span className="absolute top-2 right-2 w-4 h-4 rounded-full bg-teal-500 text-white flex items-center justify-center text-[10px] font-bold">
                        ✓
                      </span>
                    )}
                  </button>

                  {/* Click */}
                  <button
                    type="button"
                    onClick={() => setSelectedOnlineProvider('click')}
                    disabled={!providerReady.click}
                    className={`p-3.5 rounded-2xl border-2 transition-all flex flex-col items-center justify-between text-center relative cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed disabled:grayscale ${
                      selectedOnlineProvider === 'click'
                        ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/50 ring-2 ring-blue-500/30 shadow-md'
                        : 'border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900/60 hover:border-gray-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <div className="w-16 h-10 px-2 rounded-xl bg-white dark:bg-white flex items-center justify-center shadow-xs border border-gray-200 dark:border-slate-300 mb-1.5">
                      <img src="/payments/click.png" alt="Click" className="h-5 w-auto object-contain max-w-full" />
                    </div>
                    <span className="font-extrabold text-xs sm:text-sm text-gray-900 dark:text-white">Click</span>
                    <span className="text-[10px] text-blue-600 dark:text-blue-400 font-bold mt-0.5">
                      {!providerReady.click
                        ? (language === 'ru' ? 'Скоро' : 'Tez kunda')
                        : (language === 'ru' ? 'Быстрая оплата' : "Tezkor to'lov")}
                    </span>
                    {selectedOnlineProvider === 'click' && (
                      <span className="absolute top-2 right-2 w-4 h-4 rounded-full bg-blue-600 text-white flex items-center justify-center text-[10px] font-bold">
                        ✓
                      </span>
                    )}
                  </button>

                  {/* Qabul qilganda naqd */}
                  <button
                    type="button"
                    onClick={() => setSelectedOnlineProvider('cash')}
                    className={`p-3.5 rounded-2xl border-2 transition-all flex flex-col items-center justify-between text-center relative cursor-pointer ${
                      selectedOnlineProvider === 'cash'
                        ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/50 ring-2 ring-emerald-600/30 shadow-md'
                        : 'border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900/60 hover:border-gray-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <div className="w-16 h-10 px-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 flex items-center justify-center shadow-xs border border-emerald-200 dark:border-emerald-800/60 mb-1.5">
                      <Banknote className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
                    </div>
                    <span className="font-extrabold text-xs sm:text-sm text-gray-900 dark:text-white">
                      {language === 'ru' ? 'Наличные' : 'Naqd pul'}
                    </span>
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold mt-0.5">
                      {language === 'ru' ? 'При получении' : 'Yetkazilganda'}
                    </span>
                    {selectedOnlineProvider === 'cash' && (
                      <span className="absolute top-2 right-2 w-4 h-4 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[10px] font-bold">
                        ✓
                      </span>
                    )}
                  </button>
                </div>

                <div className="space-y-4 pt-2">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">{t('checkoutFullNameLabel')}</label>
                    <input
                      type="text"
                      value={formData.fullName}
                      onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-gray-900 dark:text-white text-sm outline-none focus:border-uzum-primary focus:ring-2 focus:ring-purple-200 dark:focus:ring-purple-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1">{t('checkoutPhoneLabel')}</label>
                    <input
                      type="tel"
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-gray-900 dark:text-white text-sm outline-none focus:border-uzum-primary focus:ring-2 focus:ring-purple-200 dark:focus:ring-purple-900"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-bold text-gray-700 dark:text-slate-300">
                        {t('checkoutAddressLabel')}
                      </label>
                      <button
                        type="button"
                        onClick={() => setIsMapModalOpen(true)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-bold text-uzum-primary dark:text-purple-400 bg-purple-50 dark:bg-purple-950/60 hover:bg-purple-100 dark:hover:bg-purple-900/50 border border-purple-200 dark:border-purple-800 transition-all shadow-xs group cursor-pointer"
                      >
                        <MapPin className="w-3.5 h-3.5 text-uzum-primary dark:text-purple-400 group-hover:scale-110 transition-transform" />
                        <span>{language === 'ru' ? 'Выбрать на карте' : 'Xaritadan tanlash'}</span>
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        type="text"
                        value={formData.address}
                        onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                        placeholder={t('checkoutAddressPlaceholder')}
                        className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-gray-900 dark:text-white text-sm outline-none focus:border-uzum-primary focus:ring-2 focus:ring-purple-200 dark:focus:ring-purple-900 transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setIsMapModalOpen(true)}
                        title={language === 'ru' ? 'Выбрать на карте' : 'Xaritadan tanlash'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-uzum-primary dark:hover:text-purple-400 transition-colors"
                      >
                        <MapPin className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700/60 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                    <ShieldCheck className="w-4 h-4 text-emerald-500" />
                    <span>
                      {language === 'ru' ? 'Выбранный метод оплаты:' : "Tanlangan to'lov usuli:"}{' '}
                      <strong className="uppercase font-bold text-slate-900 dark:text-white">
                        {selectedOnlineProvider === 'cash' 
                          ? (language === 'ru' ? 'Наличные при получении' : 'Qabul qilganda naqd') 
                          : selectedOnlineProvider}
                      </strong>
                    </span>
                  </div>
                  <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                    {selectedOnlineProvider === 'cash' 
                      ? (language === 'ru' ? 'Через курьера' : 'Kuryer orqali') 
                      : (language === 'ru' ? 'Официальный шлюз' : 'Rasmiy Gateway')}
                  </span>
                </div>

                {selectedOnlineProvider === 'cash' ? (
                  <button
                    type="button"
                    onClick={handleFullPaymentOrder}
                    disabled={isPlacingOrder}
                    aria-busy={isPlacingOrder}
                    className="w-full py-4 text-white font-black text-sm rounded-xl transition-all shadow-lg flex items-center justify-center gap-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 shadow-emerald-600/25 transform active:scale-98 disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {isPlacingOrder ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                    <span>
                      {language === 'ru' ? 'Подтвердить заказ' : 'Buyurtmani tasdiqlash'} ({formatPrice(finalTotal, true, language)})
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleOnlinePaymentCheckout(selectedOnlineProvider)}
                    disabled={isPlacingOrder}
                    aria-busy={isPlacingOrder}
                    className={`w-full py-4 text-white font-black text-sm rounded-xl transition-all shadow-lg flex items-center justify-center gap-2 transform active:scale-98 disabled:opacity-60 disabled:cursor-not-allowed ${
                      selectedOnlineProvider === 'click'
                        ? 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 shadow-blue-500/25'
                        : selectedOnlineProvider === 'payme'
                        ? 'bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-600 shadow-teal-500/25'
                        : 'bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-700 shadow-purple-500/25'
                    }`}
                  >
                    <span>
                      {language === 'ru'
                        ? `Оплатить через ${selectedOnlineProvider.toUpperCase()}`
                        : `${selectedOnlineProvider.toUpperCase()} orqali to'lovga o'tish`} ({formatPrice(finalTotal, true, language)})
                    </span>
                    {isPlacingOrder ? <Loader2 className="w-4 h-4 animate-spin" /> : <ExternalLink className="w-4 h-4" />}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* O'ng Tomon: Buyurtma Xulosasi (4 cols) */}
          <div className="lg:col-span-4 bg-white dark:bg-slate-800 rounded-2xl border border-gray-200 dark:border-slate-700/60 p-5 space-y-5 shadow-sm sticky top-24">
            <h3 className="text-base font-bold text-gray-900 dark:text-white border-b border-gray-100 dark:border-slate-700/60 pb-3 flex items-center justify-between">
              <span>{t('checkoutOrderSummaryTitle')}</span>
              <span className="text-xs text-gray-500 dark:text-slate-400 font-normal">{cart.length} {t('itemsUnit')}</span>
            </h3>

            {/* Mahsulotlar ro'yxati */}
            <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
              {cart.map((item) => (
                <div key={item.product.id} className="flex gap-3 text-xs">
                  <img
                    src={item.product.images?.[0] || '/products/placeholder.svg'}
                    alt={item.product.title}
                    className="w-12 h-12 rounded-lg object-contain p-1 border border-gray-200 dark:border-slate-700 shrink-0 bg-white dark:bg-slate-800"
                  />
                  <div className="flex-1 min-w-0">
                    <h4 className="font-medium text-gray-800 dark:text-slate-200 truncate">{item.product.title}</h4>
                    <div className="text-gray-400 dark:text-slate-500 mt-0.5">{item.quantity} x {formatPrice(item.product.price, true, language)}</div>
                    {paymentMode === 'installment' && (
                      <div className="text-[11px] text-uzum-primary dark:text-purple-400 font-bold">
                        {/* Miqdor hisobga olinadi — qatorlar yig'indisi "Oylik to'lov" bilan mos kelishi uchun */}
                        {formatPrice(calculateMonthlyPaymentQuick(item.product.price, selectedMonths, item.product?.hasZeroDown !== false) * item.quantity, true, language)}{t('perMonth')}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Promokod bo'limi */}
            <div className="border-t border-gray-100 dark:border-slate-700/60 pt-3">
              <label className="text-xs font-bold text-gray-700 dark:text-slate-300 flex items-center gap-1.5 mb-2">
                <Tag className="w-3.5 h-3.5 text-uzum-primary dark:text-purple-400" />
                <span>{t('promoCodeTitle')}</span>
              </label>

              {appliedPromoCode ? (
                <div className="flex items-center justify-between p-2.5 rounded-xl bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800/60 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-uzum-primary dark:text-purple-300">{appliedPromoCode.code}</span>
                    <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                      -{appliedPromoCode.discountType === 'percentage' ? `${appliedPromoCode.discountValue}%` : formatPrice(appliedPromoCode.discountValue, true, language)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={removePromoCode}
                    className="p-1 text-gray-400 hover:text-rose-500 transition-colors rounded-lg"
                    title={t('removePromoBtn')}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={promoInput}
                      onChange={(e) => {
                        setPromoInput(e.target.value.toUpperCase());
                        setPromoError('');
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleApplyPromo();
                        }
                      }}
                      placeholder="WELCOME10 / ELRIZO15"
                      className="flex-1 px-3 py-1.5 rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-gray-900 dark:text-white text-xs outline-none focus:border-uzum-primary uppercase font-mono font-bold placeholder:normal-case placeholder:font-normal"
                    />
                    <button
                      type="button"
                      onClick={() => handleApplyPromo()}
                      className="px-3 py-1.5 bg-uzum-primary hover:bg-uzum-hover text-white text-xs font-bold rounded-xl transition-colors shrink-0"
                    >
                      {t('applyPromoBtn')}
                    </button>
                  </div>
                  {promoError && (
                    <p className="text-[11px] text-rose-500 font-medium">{promoError}</p>
                  )}
                  {/* Tavsiya qilinadigan promokod chiplari */}
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {[
                      { code: 'WELCOME10', label: 'WELCOME10 (-10%)' },
                      { code: 'ELRIZO15', label: 'ELRIZO15 (-15%)' },
                    ].map((chip) => {
                      const isUsed = isPromoCodeUsedByUser(chip.code, formData.phone);
                      return (
                        <button
                          key={chip.code}
                          type="button"
                          onClick={() => handleApplyPromo(chip.code)}
                          disabled={isUsed}
                          className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-md transition-colors flex items-center gap-1 ${
                            isUsed
                              ? 'bg-gray-100 dark:bg-slate-800 text-gray-400 dark:text-slate-500 line-through cursor-not-allowed opacity-60 border border-gray-200 dark:border-slate-700'
                              : 'bg-purple-100/70 dark:bg-purple-950/60 text-uzum-primary dark:text-purple-300 hover:bg-purple-200 dark:hover:bg-purple-900/60 border border-purple-200/60 dark:border-purple-800/60 cursor-pointer'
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
                </div>
              )}
            </div>

            {/* Cashback ishlatish */}
            {(user?.cashbackBalance || 0) > 0 && (
              <div className="border-t border-gray-100 dark:border-slate-700/60 pt-3">
                <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-amber-50/70 border border-amber-200/70 cursor-pointer hover:bg-amber-50 transition-colors">
                  <div className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={useCashbackInCheckout}
                      onChange={toggleUseCashbackInCheckout}
                      className="w-4 h-4 accent-uzum-primary rounded cursor-pointer shrink-0"
                    />
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-gray-800 block">{t('useCashbackLabel')}</span>
                      <span className="text-[10px] text-amber-700 font-semibold block">
                        {t('cashbackBalanceLabel')}: {formatPrice(user?.cashbackBalance || 0, true, language)}
                      </span>
                    </div>
                  </div>
                  {cashbackDiscount > 0 && (
                    <span className="text-xs font-black text-emerald-600 shrink-0">
                      -{formatPrice(cashbackDiscount, true, language)}
                    </span>
                  )}
                </label>
              </div>
            )}

            {/* Hisob-kitob qatori */}
            <div className="border-t border-gray-100 dark:border-slate-700/60 pt-3 space-y-2 text-xs text-gray-600 dark:text-slate-300">
              <div className="flex justify-between">
                <span>{t('checkoutItemsPriceLabel')}</span>
                <span className="font-semibold text-gray-900 dark:text-white">{formatPrice(totalAmount, true, language)}</span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-bold">
                  <span>{t('promoDiscount')} ({appliedPromoCode?.code})</span>
                  <span>-{formatPrice(discountAmount, true, language)}</span>
                </div>
              )}
              {cashbackDiscount > 0 && (
                <div className="flex justify-between text-amber-600 font-bold">
                  <span>{t('cashbackDiscountLabel')}</span>
                  <span>-{formatPrice(cashbackDiscount, true, language)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>{t('checkoutDeliveryLabel')}</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">{t('checkoutFreeDeliveryValue')}</span>
              </div>
              {paymentMode === 'installment' && (
                <div className="flex justify-between text-uzum-primary dark:text-purple-400 font-bold">
                  <span>{t('checkoutMonthlyPaymentLabel')}</span>
                  <span>{formatPrice(finalMonthlyTotal, true, language)}{t('perMonth')}</span>
                </div>
              )}
            </div>

            {/* Jami to'lov qutisi */}
            <div className="border-t border-gray-200 dark:border-slate-700/60 pt-4">
              <div className="flex justify-between items-baseline">
                <span className="text-xs font-bold text-gray-700 dark:text-slate-300">{t('checkoutTotalLabel')}</span>
                <div className="text-right">
                  {(discountAmount + cashbackDiscount) > 0 && (
                    <div className="text-[11px] text-gray-400 line-through">
                      {paymentMode === 'installment' ? formatPrice(currentTenureMonthly, true, language) + t('perMonth') : formatPrice(totalAmount, true, language)}
                    </div>
                  )}
                  <span className="text-xl font-black text-gray-900 dark:text-white">
                    {paymentMode === 'installment' ? formatPrice(finalMonthlyTotal, true, language) + t('perMonth') : formatPrice(finalTotal, true, language)}
                  </span>
                </div>
              </div>
              {paymentMode === 'installment' && (
                <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold mt-1 flex items-center gap-1">
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('checkoutZeroDownNotice')}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Xaritadan manzilni interaktiv tanlash modal oynasi */}
      <AddressMapModal
        isOpen={isMapModalOpen}
        onClose={() => setIsMapModalOpen(false)}
        onSelectAddress={handleAddressFromMap}
        initialAddress={formData.address}
        defaultCity={formData.city}
      />

      {/* MyID Biometrik Face-ID Scanner Modali */}
      {isMyIdModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={t('checkoutMyIdTitle')}>
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 text-center space-y-5 shadow-2xl relative animate-in zoom-in-95">
            <button
              type="button"
              onClick={() => { stopMyIdScan(); setIsMyIdModalOpen(false); setIsMyIdScanning(false); setMyIdScanProgress(0); }}
              aria-label={language === 'ru' ? 'Закрыть' : 'Yopish'}
              className="absolute top-4 right-4 p-2 text-gray-400 hover:text-gray-700 rounded-full cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div>
              <span className="text-[10px] font-black tracking-widest uppercase bg-blue-100 text-blue-800 px-3 py-1 rounded-full border border-blue-200">
                MyID Liveness Check
              </span>
              <h3 className="text-lg font-bold text-gray-900 mt-2">{t('checkoutMyIdTitle')}</h3>
              <p className="text-xs text-gray-500 mt-1">{language === 'ru' ? 'Держите лицо внутри отмеченного овала' : 'Yuzingizni belgilangan oval doira ichida tuting'}</p>
            </div>

            {/* Simulyatsiya qilingan kamera oynasi */}
            <div className="relative w-48 h-60 mx-auto rounded-full border-4 border-dashed border-blue-500 bg-gradient-to-b from-gray-100 to-blue-50 flex items-center justify-center overflow-hidden shadow-inner">
              {isMyIdScanning ? (
                <>
                  <div className="absolute inset-0 bg-blue-500/10 animate-pulse" />
                  <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-transparent via-blue-500 to-transparent animate-bounce" />
                  <div className="text-center space-y-2 z-10">
                    <Loader2 className="w-10 h-10 text-blue-600 animate-spin mx-auto" />
                    <span className="text-xs font-bold text-blue-900">{myIdScanProgress}%</span>
                  </div>
                </>
              ) : (
                <div className="text-center space-y-2 text-gray-400">
                  <UserCheck className="w-16 h-16 mx-auto text-blue-400 animate-pulse" />
                  <span className="text-[11px] text-gray-500 block">{language === 'ru' ? 'Смотрите в камеру' : 'Kameraga qarang'}</span>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <button
                type="button"
                disabled={isMyIdScanning}
                onClick={handleStartMyIdScan}
                className="w-full py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-sm rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                {isMyIdScanning ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{t('checkoutMyIdScanning')}</span>
                  </>
                ) : (
                  <>
                    <Scan className="w-4 h-4" />
                    <span>{language === 'ru' ? 'Начать сканирование' : 'Skanerlashni boshlash'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
