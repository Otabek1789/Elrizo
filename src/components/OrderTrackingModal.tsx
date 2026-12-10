'use client';
import React, { useState, useEffect } from 'react';
import { 
  X, 
  Search, 
  Package, 
  Truck, 
  CheckCircle2, 
  Clock, 
  FileText, 
  ShieldCheck, 
  MapPin, 
  Phone, 
  User, 
  Download,
  AlertCircle
} from 'lucide-react';
import { useStore } from '../store/useStore';
import { useTranslation } from '../utils/translations';
import { generateAndPrintContract } from '../lib/pdfContractGenerator';
import { formatPrice } from '../utils/calculator';
import { OrderQrCode } from './OrderQrCode';
import type { Order, Product } from '../types';

interface TrackingStatusStep {
  title: string;
  desc: string;
  date: string;
  status: 'completed' | 'current' | 'pending';
}

interface MockOrderTrackingData {
  orderNumber: string;
  buyerName: string;
  buyerPhone: string;
  pinfl: string;
  address: string;
  city: string;
  date: string;
  totalAmount: number;
  months: number;
  monthlyPayment: number;
  items: Array<{
    title: string;
    quantity: number;
    price: number;
    image: string;
  }>;
  currentStepIndex: number;
  steps: TrackingStatusStep[];
  courierName?: string;
  courierPhone?: string;
  estimatedDelivery?: string;
  pickupOtp?: string;
  /** Haqiqiy buyurtma: to'lov turi, holati va yaratilgan sanasi (shartnoma uchun) */
  paymentMode?: Order['paymentMode'];
  status?: Order['status'];
  createdAtIso?: string;
}

const STEP_TRANSLATIONS: Record<string, { titleRu: string; descRu: string }> = {
  'Ariza qabul qilindi': { titleRu: 'Заявка принята', descRu: 'Автоматически подтверждено скорингом' },
  'Nasiya shartnomasi imzolandi': { titleRu: 'Договор рассрочки подписан', descRu: 'Подтверждено одноразовым кодом из SMS' },
  'Omborda qadoqlanmoqda': { titleRu: 'Упаковывается на складе', descRu: 'Подготовлено к отправке после контроля качества' },
  'Kuryer yo\'lda': { titleRu: 'Курьер в пути', descRu: 'Курьерская служба доставляет ваш заказ' },
  'Topshirildi': { titleRu: 'Доставлено', descRu: 'Покупатель получил товар' },
  'Ariza yuborildi': { titleRu: 'Заявка отправлена', descRu: 'Скоринг рассматривается' },
  'Nasiya shartnomasi': { titleRu: 'Договор рассрочки', descRu: 'Подписано через SMS' },
  'Omborda tayyorlanmoqda': { titleRu: 'Готовится на складе', descRu: 'Контроль качества' },
  'Yetkazib berish': { titleRu: 'Доставка', descRu: 'Курьер в пути' },
  'Shartnoma rasmiylashtirildi': { titleRu: 'Договор оформлен', descRu: 'Код договора принят' },
  'Viloyatga jo\'natildi': { titleRu: 'Отправлено в регион', descRu: 'Направлено на региональный склад' },
  'Buyurtma tasdiqlandi': { titleRu: 'Заказ подтверждён', descRu: 'Оформлен с полной оплатой' },
  'Bekor qilindi': { titleRu: 'Отменён', descRu: 'Заказ был отменён' },
};

// Demo buyurtmalardagi o'zbekcha matnlarning ruscha tarjimasi (sana/manzil/kuryer)
const DEMO_TEXT_RU: Record<string, string> = {
  'Taxminan bugun 18:30': 'Примерно сегодня 18:30',
  'Kutilmoqda': 'Ожидается',
  'Bugun, 18:30 gacha': 'Сегодня, до 18:30',
  '21-Oktabr, 14:00 gacha': '21 октября, до 14:00',
  'Toshkent shahri': 'г. Ташкент',
  'Samarqand shahri': 'г. Самарканд',
  'Sardor Qodirov (Express Kuryer)': 'Сардор Кодиров (Экспресс-курьер)',
};

const localizeDemoText = (text: string | undefined, language: string): string => {
  if (!text) return '';
  if (language !== 'ru') return text;
  if (DEMO_TEXT_RU[text]) return DEMO_TEXT_RU[text];
  return text.replace(/^(\d{1,2})-Okt\b/, '$1 окт');
};

const DEMO_ORDERS: Record<string, MockOrderTrackingData> = {
  'ELR-849201': {
    orderNumber: 'ELR-849201',
    buyerName: 'Otabek Mirzayev',
    buyerPhone: '+998 (90) 123-45-67',
    pinfl: '31204984500012',
    address: 'Amir Temur shoh ko\'chasi, 42-uy',
    city: 'Toshkent shahri',
    date: '2026-10-19',
    totalAmount: 14500000,
    months: 12,
    monthlyPayment: 1450000,
    items: [
      {
        title: 'iPhone 15 Pro Max 256GB Natural Titanium',
        quantity: 1,
        price: 14500000,
        image: '/products/prod-001.webp',
      }
    ],
    currentStepIndex: 3,
    steps: [
      { title: 'Ariza qabul qilindi', desc: 'Scoring tizimi orqali avtomatik tasdiqlandi', date: '19-Okt, 11:20', status: 'completed' },
      { title: 'Nasiya shartnomasi imzolandi', desc: 'SMS orqali bir martalik kod bilan tasdiqlandi', date: '19-Okt, 11:25', status: 'completed' },
      { title: 'Omborda qadoqlanmoqda', desc: 'Sifat nazoratidan o\'tkazilib jo\'natishga tayyorlandi', date: '20-Okt, 09:10', status: 'completed' },
      { title: 'Kuryer yo\'lda', desc: 'Tezkor kuryerlik xizmati buyurtmangizni yetkazmoqda', date: '20-Okt, 14:40', status: 'current' },
      { title: 'Topshirildi', desc: 'Mijoz tovarlarni qabul qildi', date: 'Taxminan bugun 18:30', status: 'pending' },
    ],
    courierName: 'Sardor Qodirov (Express Kuryer)',
    courierPhone: '+998 97 780-45-12',
    estimatedDelivery: 'Bugun, 18:30 gacha',
    pickupOtp: '4829',
  },
  'ELR-731904': {
    orderNumber: 'ELR-731904',
    buyerName: 'Dilshod Normurodov',
    buyerPhone: '+998 (93) 987-65-43',
    pinfl: '32008945600021',
    address: 'Buyuk Ipak Yo\'li, 18-uy',
    city: 'Samarqand shahri',
    date: '2026-10-18',
    totalAmount: 8200000,
    months: 6,
    monthlyPayment: 1571666,
    items: [
      {
        title: 'Sony PlayStation 5 Slim Digital Edition',
        quantity: 1,
        price: 8200000,
        image: '/products/prod-007.webp',
      }
    ],
    currentStepIndex: 2,
    steps: [
      { title: 'Ariza qabul qilindi', desc: 'Scoring tasdiqlandi', date: '18-Okt, 16:00', status: 'completed' },
      { title: 'Shartnoma rasmiylashtirildi', desc: 'Shartnoma kodi qabul qilindi', date: '18-Okt, 16:05', status: 'completed' },
      { title: 'Omborda qadoqlanmoqda', desc: 'Markaziy ombordan tayyorlanmoqda', date: '19-Okt, 10:15', status: 'current' },
      { title: 'Viloyatga jo\'natildi', desc: 'Samarqand viloyati omboriga yo\'l oldi', date: 'Kutilmoqda', status: 'pending' },
      { title: 'Topshirildi', desc: 'Buyurtma topshiriladi', date: '21-Okt', status: 'pending' },
    ],
    estimatedDelivery: '21-Oktabr, 14:00 gacha',
    pickupOtp: '4829',
  }
};

// Haqiqiy buyurtmani ko'rinish ma'lumotiga aylantirish. Har renderda joriy til bilan chaqiriladi —
// til almashtirilganda matnlar ham yangilanadi (avval qidiruv paytidagi tilda "qotib" qolardi).
const buildTrackingFromOrder = (
  realOrder: Order,
  language: string,
  products: Product[]
): MockOrderTrackingData => {
  const ru = language === 'ru';
  const isCancelled = realOrder.status === 'cancelled';
  const isApproved = realOrder.status === 'scoring_approved' || realOrder.status === 'processing' || realOrder.status === 'delivered' || realOrder.status === 'paid';
  const isDelivered = realOrder.status === 'delivered' || realOrder.status === 'paid';
  const isInstallment = realOrder.paymentMode !== 'full';
  const months = realOrder.installmentMonths || 12;
  const created = realOrder.createdAt ? new Date(realOrder.createdAt) : null;
  const createdValid = created && !Number.isNaN(created.getTime()) ? created : null;

  return {
    orderNumber: realOrder.contractNumber || realOrder.id,
    buyerName: realOrder.customerName || (ru ? 'Клиент' : 'Mijoz'),
    buyerPhone: realOrder.customerPhone || '',
    // Haqiqiy buyurtmada JShShIR bo'lmasa, shartnomaga soxta raqam yozilmasin
    pinfl: realOrder.pinfl || '',
    // Manzil buyurtmada allaqachon "Shahar, manzil" ko'rinishida saqlanadi
    address: realOrder.deliveryAddress || '',
    city: '',
    date: createdValid ? createdValid.toLocaleDateString(ru ? 'ru-RU' : 'uz-UZ') : (ru ? 'Сегодня' : 'Bugun'),
    totalAmount: realOrder.totalPrice,
    months: isInstallment ? months : 0,
    monthlyPayment: isInstallment ? (realOrder.monthlyPayment || Math.round(realOrder.totalPrice / months)) : 0,
    items: realOrder.items.map((item) => {
      const product = products.find((p) => p.id === item.productId);
      return {
        title: item.title,
        quantity: item.quantity,
        price: item.price,
        // Buyurtma qatorida rasm saqlanmaydi — katalogdagi mahsulot rasmidan olinadi
        image: product?.images?.[0] || '/products/placeholder.svg',
      };
    }),
    currentStepIndex: isDelivered ? 4 : isApproved ? 3 : 1,
    steps: isCancelled
      ? [
          { title: 'Ariza yuborildi', desc: "Scoring ko'rib chiqilmoqda", date: ru ? 'Отправлено' : 'Yuborilgan', status: 'completed' },
          { title: 'Bekor qilindi', desc: 'Buyurtma bekor qilindi', date: '', status: 'current' },
        ]
      : [
          { title: 'Ariza yuborildi', desc: "Scoring ko'rib chiqilmoqda", date: ru ? 'Отправлено' : 'Yuborilgan', status: 'completed' },
          isInstallment
            ? { title: 'Nasiya shartnomasi', desc: 'SMS orqali imzolangan', date: ru ? 'Сегодня' : 'Bugun', status: isApproved ? 'completed' : 'current' }
            : { title: 'Buyurtma tasdiqlandi', desc: "To'liq to'lov bilan rasmiylashtirildi", date: ru ? 'Сегодня' : 'Bugun', status: isApproved ? 'completed' : 'current' },
          { title: 'Omborda tayyorlanmoqda', desc: 'Sifat nazorati', date: ru ? 'Сегодня' : 'Bugun', status: isApproved ? 'completed' : 'pending' },
          { title: 'Yetkazib berish', desc: "Kuryer yo'lda", date: ru ? 'Сегодня' : 'Bugun', status: isApproved && !isDelivered ? 'current' : isDelivered ? 'completed' : 'pending' },
          { title: 'Topshirildi', desc: 'Mijoz qabul qildi', date: isDelivered ? (ru ? 'Завершено' : 'Tugallangan') : (ru ? 'Ожидается' : 'Kutilmoqda'), status: isDelivered ? 'completed' : 'pending' },
        ],
    // Jonli kuryer bloki faqat buyurtma haqiqatan yetkazilayotganda ko'rsatiladi
    courierName: isApproved && !isDelivered && !isCancelled ? 'ELRIZO Express Courier' : undefined,
    courierPhone: '+998 71 200-45-45',
    estimatedDelivery: ru ? 'В течение 1-2 рабочих дней' : '1-2 ish kuni ichida',
    // Haqiqiy buyurtmada OTP bo'lmasa, soxta kod ko'rsatilmasin
    pickupOtp: realOrder.courierOtp,
    paymentMode: realOrder.paymentMode,
    status: realOrder.status,
    createdAtIso: createdValid ? createdValid.toISOString() : undefined,
  };
};

type TrackingSource = { kind: 'demo'; key: string } | { kind: 'real'; order: Order };

export const OrderTrackingModal: React.FC = () => {
  const { isOrderTrackingOpen, closeOrderTracking, orders, products, addToast } = useStore();
  const { t, language } = useTranslation();
  const [searchInput, setSearchInput] = useState('');
  const [activeSource, setActiveSource] = useState<TrackingSource | null>(null);
  const [notFound, setNotFound] = useState(false);
  // "Topilmadi" xabarida yozilayotgan matn emas, qidirilgan so'rov ko'rsatiladi
  const [lastQuery, setLastQuery] = useState('');

  const activeOrder: MockOrderTrackingData | null = !activeSource
    ? null
    : activeSource.kind === 'demo'
    ? DEMO_ORDERS[activeSource.key] || null
    : buildTrackingFromOrder(activeSource.order, language, products);
  const fullAddress = activeOrder
    ? [localizeDemoText(activeOrder.city, language), activeOrder.address].filter(Boolean).join(', ')
    : '';
  const isCancelledOrder = activeOrder?.status === 'cancelled';
  const setDemoOrder = (key: string) => {
    setSearchInput(key);
    setActiveSource({ kind: 'demo', key });
    setNotFound(false);
  };

  // Escape tugmasi bilan yopish
  useEffect(() => {
    if (!isOrderTrackingOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeOrderTracking();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOrderTrackingOpen, closeOrderTracking]);

  if (!isOrderTrackingOpen) return null;

  const L = (text: string | undefined) => localizeDemoText(text, language);

  const handleSearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const query = searchInput.trim().toUpperCase();
    if (!query) return;

    setLastQuery(searchInput.trim());

    // Check predefined mock demo
    if (DEMO_ORDERS[query]) {
      setActiveSource({ kind: 'demo', key: query });
      setNotFound(false);
      return;
    }

    // Check real orders in store (telefon bo'yicha qidiruv faqat raqamlar bo'yicha: "+998 90 123" == "99890123")
    const queryDigits = query.replace(/\D/g, '');
    const realOrder = orders.find(o =>
      (o.contractNumber && o.contractNumber.toUpperCase().includes(query)) ||
      (o.id || '').toUpperCase().includes(query) ||
      (queryDigits.length >= 7 && (o.customerPhone || '').replace(/\D/g, '').includes(queryDigits))
    );

    if (realOrder) {
      setActiveSource({ kind: 'real', order: realOrder });
      setNotFound(false);
      return;
    }

    setNotFound(true);
    setActiveSource(null);
  };

  const handleDownloadPdf = () => {
    if (!activeOrder) return;
    const isFull = activeOrder.paymentMode === 'full';
    const opened = generateAndPrintContract({
      id: activeOrder.orderNumber,
      contractNumber: activeOrder.orderNumber,
      // Shartnoma sanasi va to'lov grafigi buyurtma sanasidan hisoblanadi (bugungi kundan emas)
      createdAt: activeOrder.createdAtIso || (activeSource?.kind === 'demo' ? `${activeOrder.date}T12:00:00` : new Date().toISOString()),
      customerName: activeOrder.buyerName,
      customerPhone: activeOrder.buyerPhone,
      deliveryAddress: fullAddress,
      pinfl: activeOrder.pinfl,
      totalPrice: activeOrder.totalAmount,
      paymentMode: isFull ? 'full' : 'installment',
      installmentMonths: isFull ? undefined : activeOrder.months,
      monthlyPayment: isFull ? undefined : activeOrder.monthlyPayment,
      status: activeOrder.status || 'scoring_approved',
      items: activeOrder.items.map((i, idx) => ({
        productId: `item-${idx}`,
        title: i.title,
        price: i.price,
        quantity: i.quantity,
      })),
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={closeOrderTracking}
    >
      <div
        role="dialog"
        aria-modal="true" 
        className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-3xl max-h-[92vh] overflow-hidden flex flex-col animate-in zoom-in-95 duration-200"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-gradient-to-r from-slate-50 via-white to-primary-50/30 dark:from-slate-900 dark:to-slate-800">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-primary-100 dark:bg-primary-950/60 text-primary-600 dark:text-primary-400 flex items-center justify-center shadow-inner shrink-0">
              <Truck className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base sm:text-lg text-slate-900 dark:text-white">
                {t('trackModalTitle')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('trackModalSubtitle')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={closeOrderTracking}
            aria-label={t('trackModalCloseBtn')}
            className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search Bar */}
        <div className="p-4 sm:p-6 pb-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50">
          <form onSubmit={handleSearch} className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-5 h-5 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchInput}
                onChange={e => setSearchInput(e.target.value)}
                placeholder={t('trackModalSearchPlaceholder')}
                className="w-full pl-11 pr-4 py-3 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium focus:ring-2 focus:ring-primary-500 focus:outline-none dark:text-white"
              />
            </div>
            <button
              type="submit"
              className="px-4 sm:px-6 py-3 bg-primary-600 hover:bg-primary-700 text-white rounded-xl font-semibold text-sm transition-colors shadow-md shadow-primary-500/20 shrink-0"
            >{t('trackModalSubmitBtn')}</button>
          </form>

          {/* Quick Demo Chips */}
          <div className="flex items-center gap-2 mt-3 text-xs text-slate-500 dark:text-slate-400 overflow-x-auto">
            <span>{t('trackModalDemoTitle')}</span>
            <button
              type="button"
              onClick={() => setDemoOrder('ELR-849201')}
              className="px-2.5 py-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg font-mono text-[11px] text-primary-600 dark:text-primary-400 hover:border-primary-400 transition"
            >
              ELR-849201 ({language === 'ru' ? "В пути" : "Yo'lda"})
            </button>
            <button
              type="button"
              onClick={() => setDemoOrder('ELR-731904')}
              className="px-2.5 py-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg font-mono text-[11px] text-primary-600 dark:text-primary-400 hover:border-primary-400 transition"
            >
              ELR-731904 ({language === 'ru' ? "На складе" : "Omborda"})
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {notFound ? (
            <div className="text-center py-12">
              <div className="w-16 h-16 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-500 mx-auto flex items-center justify-center mb-4">
                <AlertCircle className="w-8 h-8" />
              </div>
              <h4 className="font-semibold text-slate-900 dark:text-white text-base mb-1">
                {t('trackModalNotFound')}
              </h4>
              <p className="text-sm text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                {language === 'ru' 
                  ? `Договор с номером "${lastQuery}" не найден. Проверьте номер или выберите демо-заказ.` 
                  : `"${lastQuery}" raqamli shartnoma mavjud emas. Iltimos raqamni to'g'ri kiritganingizni tekshiring yoki yuqoridagi namunalarni tanlang.`}
              </p>
            </div>
          ) : activeOrder ? (
            <>
              {/* Order summary card */}
              <div className="bg-gradient-to-br from-primary-50/50 to-indigo-50/30 dark:from-slate-800/60 dark:to-slate-800/30 rounded-2xl p-5 border border-primary-100 dark:border-slate-700 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    {isCancelledOrder ? (
                      <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-700">
                        {language === 'ru' ? 'Заказ отменён' : 'Buyurtma bekor qilingan'}
                      </span>
                    ) : (
                      <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400">
                        {activeOrder.paymentMode === 'full'
                          ? (language === 'ru' ? 'Активный заказ' : 'Faol buyurtma')
                          : t('trackModalActiveContract')}
                      </span>
                    )}
                    <span className="text-xs text-slate-500 font-mono">
                      № {activeOrder.orderNumber}
                    </span>
                  </div>
                  <h4 className="font-bold text-slate-900 dark:text-white text-lg">
                    {formatPrice(activeOrder.totalAmount, true, language)}
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {activeOrder.paymentMode === 'full'
                      ? (language === 'ru' ? 'Полная оплата' : "To'liq to'lov")
                      : <>
                          {t('trackModalInstallmentDesc')} {language === 'ru'
                            ? `в течение ${activeOrder.months} мес. по ${formatPrice(activeOrder.monthlyPayment, true, 'ru')}/мес`
                            : `${activeOrder.months} oy davomida har oy ${formatPrice(activeOrder.monthlyPayment, false)} so'mdan`}
                        </>}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  className="flex items-center gap-2 px-4 py-2.5 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 shadow-sm transition-all hover:scale-[1.02]"
                >
                  <Download className="w-4 h-4 text-primary-500" />
                  <span>{t('trackModalDownloadPdf')}</span>
                </button>
              </div>

              {/* Delivery progress timeline */}
              <div>
                <h5 className="font-semibold text-sm text-slate-900 dark:text-white mb-4 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-primary-500" />
                  {t('trackModalDeliverySteps')}
                </h5>

                <div className="relative pl-6 space-y-6 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-700">
                  {activeOrder.steps.map((step, index) => {
                    const isDone = step.status === 'completed';
                    const isCurrent = step.status === 'current';

                    return (
                      <div key={index} className="relative flex items-start gap-4">
                        {/* Dot indicator */}
                        <div 
                          className={`absolute -left-6 top-1 w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all ${
                            isDone 
                              ? 'bg-emerald-500 border-emerald-500 text-white' 
                              : isCurrent 
                              ? 'bg-primary-600 border-white dark:border-slate-900 ring-4 ring-primary-100 dark:ring-primary-950 text-white animate-pulse' 
                              : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-transparent'
                          }`}
                        >
                          {isDone && <CheckCircle2 className="w-3.5 h-3.5" />}
                        </div>

                        {/* Step content */}
                        <div className="flex-1">
                          <div className="flex items-center justify-between">
                            <span className={`text-sm font-semibold ${
                              isCurrent ? 'text-primary-600' : isDone ? 'text-slate-800' : 'text-slate-400'
                            }`}>
                              {language === 'ru' && STEP_TRANSLATIONS[step.title]?.titleRu ? STEP_TRANSLATIONS[step.title].titleRu : step.title}
                            </span>
                            <span className="text-[11px] text-slate-400 font-mono">
                              {L(step.date)}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {language === 'ru' && STEP_TRANSLATIONS[step.title]?.descRu ? STEP_TRANSLATIONS[step.title].descRu : step.desc}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Interactive Live GPS Courier Route Map */}
              {activeOrder.courierName && (
                <div className="rounded-2xl border border-blue-200 bg-gradient-to-b from-blue-50/70 to-indigo-50/50 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-blue-900 flex items-center gap-1.5">
                      <Truck className="w-4 h-4 text-blue-600" />
                      <span>{t('trackCourierLiveTitle')}</span>
                    </span>
                    <span className="text-[11px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full border border-emerald-300">
                      {language === 'ru' ? 'В пути онлайн' : 'Jonli harakatda'}
                    </span>
                  </div>

                  {/* Stylized Interactive Map Canvas */}
                  <div className="relative h-32 rounded-xl bg-slate-900 overflow-hidden flex items-center justify-center border border-slate-700 shadow-inner">
                    {/* Simulated Map Streets & Grid */}
                    <div className="absolute inset-0 opacity-20 bg-[radial-gradient(#3b82f6_1px,transparent_1px)] [background-size:16px_16px]" />
                    <svg className="absolute inset-0 w-full h-full" xmlns="http://www.w3.org/2000/svg">
                      <path
                        d="M 40 80 Q 150 20 260 70 T 380 40"
                        fill="none"
                        stroke="#38bdf8"
                        strokeWidth="3"
                        strokeDasharray="6 6"
                      />
                    </svg>

                    {/* Start Warehouse Pin */}
                    <div className="absolute left-8 top-16 flex flex-col items-center">
                      <div className="w-6 h-6 rounded-full bg-purple-600 text-white flex items-center justify-center text-[10px] font-bold shadow-lg">
                        <Package className="w-3.5 h-3.5" />
                      </div>
                      <span className="text-[9px] text-white/80 font-mono mt-0.5">
                        {language === 'ru' ? 'Склад' : 'Ombor'}
                      </span>
                    </div>

                    {/* Courier Moving Indicator */}
                    <div className="absolute left-1/2 top-10 -translate-x-1/2 flex flex-col items-center">
                      <div className="w-8 h-8 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-lg ring-4 ring-emerald-500/30">
                        <Truck className="w-4 h-4" />
                      </div>
                      <span className="text-[10px] text-emerald-300 font-bold font-mono mt-0.5">
                        {language === 'ru' ? 'Курьер (Spark)' : 'Kuryer (Spark)'}
                      </span>
                    </div>

                    {/* Destination Customer Pin */}
                    <div className="absolute right-8 top-6 flex flex-col items-center">
                      <div className="w-6 h-6 rounded-full bg-rose-500 text-white flex items-center justify-center text-[10px] font-bold shadow-lg">
                        <MapPin className="w-3.5 h-3.5" />
                      </div>
                      <span className="text-[9px] text-white/80 font-mono mt-0.5">
                        {language === 'ru' ? 'Клиент' : 'Mijoz'}
                      </span>
                    </div>

                    <div className="absolute bottom-2 left-3 right-3 flex justify-between text-[11px] font-mono text-white/90 bg-black/60 px-3 py-1 rounded-lg backdrop-blur-sm">
                      <span>{t('trackCourierDistance')} <strong className="text-emerald-400">2.4 km</strong></span>
                      <span>{t('trackCourierEta')} <strong className="text-sky-300">{language === 'ru' ? '~18 мин' : '~18 daqiqa'}</strong></span>
                    </div>
                  </div>

                  {/* Courier contact buttons */}
                  <div className="flex gap-2">
                    <a
                      href={`tel:${(activeOrder.courierPhone || '').replace(/[^\d+]/g, '')}`}
                      className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 transition-colors shadow-sm"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>{t('trackCourierCallBtn')}</span>
                    </a>
                    <a
                      href="https://t.me/elrizo_support"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 py-2 bg-blue-500 hover:bg-blue-600 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 transition-colors shadow-sm"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>{t('trackCourierTgBtn')}</span>
                    </a>
                  </div>
                </div>
              )}

              {/* Courier and address details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 mb-2">
                    <User className="w-4 h-4 text-primary-500" />
                    <span>{t('trackModalRecipient')}</span>
                  </div>
                  <p className="text-sm font-semibold text-slate-800">
                    {activeOrder.buyerName}
                  </p>
                  <p className="text-xs text-slate-500 flex items-center gap-1 mt-1">
                    <Phone className="w-3 h-3" />
                    {activeOrder.buyerPhone}
                  </p>
                  <p className="text-xs text-slate-500 flex items-center gap-1 mt-1">
                    <MapPin className="w-3 h-3 text-red-400" />
                    {fullAddress || '—'}
                  </p>
                </div>

                {activeOrder.courierName && (
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 mb-2">
                      <Truck className="w-4 h-4 text-emerald-500" />
                      <span>{t('trackModalResponsibleCourier')}</span>
                    </div>
                    <p className="text-sm font-semibold text-slate-800">
                      {L(activeOrder.courierName)}
                    </p>
                    <p className="text-xs text-slate-500 flex items-center gap-1 mt-1">
                      <Phone className="w-3 h-3" />
                      {activeOrder.courierPhone}
                    </p>
                    <p className="text-xs text-emerald-600 font-medium mt-1">
                      {language === 'ru' ? 'Ожидаемое время:' : 'Kutilayotgan vaqt:'} {L(activeOrder.estimatedDelivery)}
                    </p>
                  </div>
                )}
              </div>

              {/* Kuryerga topshirish OTP xavfsizlik kodi va QR-kod (#6) */}
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-2 flex-1">
                  <div>
                    <h5 className="font-bold text-xs uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-amber-600" />
                      <span>{t('trackCourierOtpTitle')}</span>
                    </h5>
                    <p className="text-[11px] text-amber-700 mt-0.5">
                      {t('trackCourierOtpDesc')}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-2xl font-black font-mono tracking-widest text-amber-900 bg-amber-200/80 px-4 py-1.5 rounded-xl border border-amber-300">
                      {activeOrder.pickupOtp || '— — — —'}
                    </span>
                    <span className="text-[11px] text-amber-800 font-semibold">
                      {t('orderQrDesc')}
                    </span>
                  </div>
                </div>
                <div className="shrink-0 self-center sm:self-auto">
                  <OrderQrCode value={activeOrder.orderNumber} size={96} label={activeOrder.orderNumber} />
                </div>
              </div>

              {/* Items in order */}
              <div>
                <h5 className="font-semibold text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-3">
                  {t('trackModalItemsTitle')} ({activeOrder.items.length})
                </h5>
                <div className="space-y-2">
                  {activeOrder.items.map((item, i) => (
                    <div 
                      key={i} 
                      className="flex items-center gap-3 p-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-800"
                    >
                      <img 
                        src={item.image} 
                        alt={item.title} 
                        className="w-12 h-12 object-contain rounded-lg bg-slate-50 dark:bg-slate-700 p-1"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">
                          {item.title}
                        </p>
                        <p className="text-xs text-slate-400">
                          {item.quantity} {language === 'ru' ? 'шт' : 'dona'} × {formatPrice(item.price, true, language)}
                        </p>
                      </div>
                      <span className="font-semibold text-sm text-slate-900 dark:text-white shrink-0">
                        {formatPrice(item.quantity * item.price, true, language)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div className="text-center py-12 sm:py-16">
              <div className="w-16 h-16 rounded-2xl bg-purple-50 dark:bg-slate-800 text-uzum-primary dark:text-purple-300 mx-auto flex items-center justify-center mb-4 shadow-inner">
                <Package className="w-8 h-8" />
              </div>
              <h4 className="font-bold text-slate-900 dark:text-white text-base mb-1">
                {t('trackModalTitle')}
              </h4>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                {t('trackModalSubtitle')}
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
            <span>{t('trackModalGuaranteedSystem')}</span>
          </div>
          <button
            type="button"
            onClick={closeOrderTracking}
            className="px-5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-xl transition"
          >{t('trackModalCloseBtn')}</button>
        </div>
      </div>
    </div>
  );
};
