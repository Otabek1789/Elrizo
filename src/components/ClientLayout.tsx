'use client';

import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from '@/lib/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { Header } from './Header';
import { Footer } from './Footer';
import { MobileBottomNav } from './MobileBottomNav';
import { CartDrawer } from './CartDrawer';
import { AuthModal } from './AuthModal';
import { LoginRequiredModal } from './LoginRequiredModal';
import { CitySelectModal } from './CitySelectModal';
import { InfoModal } from './InfoModal';
import { InstallmentCalculator } from './InstallmentCalculator';
import { ProductComparisonModal } from './ProductComparisonModal';
import { ComparisonBar } from './ComparisonBar';
import { OrderTrackingModal } from './OrderTrackingModal';
import { AbandonedCartModal } from './AbandonedCartModal';
import { ScrollToTopButton } from './ScrollFeatures';
import { TelegramFloatingButton } from './TelegramFloatingButton';
import { useStore } from '../store/useStore';
import { supabase, establishServerSession } from '../lib/supabase';
import { User } from '../types';
import { CheckCircle, Info, AlertTriangle, AlertCircle, X } from 'lucide-react';

interface ClientLayoutProps {
  children: React.ReactNode;
}

export const ClientLayout: React.FC<ClientLayoutProps> = ({ children }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const [mounted, setMounted] = useState(false);

  const {
    calculatorProduct,
    isCalculatorOpen,
    closeCalculator,
    toasts,
    removeToast,
    initSupabaseCheck,
    fetchProductsFromCloud,
  } = useStore();

  useEffect(() => {
    // Preview domenlardan (masalan, elrizonasiya-4odv1hyx6-otabek1789s-projects.vercel.app)
    // rasmiy domen https://elrizonasiya.vercel.app ga avtomatik yo'naltirish
    if (typeof window !== 'undefined' && window.location.hostname.includes('otabek1789s-projects.vercel.app')) {
      const canonicalTarget = `https://elrizonasiya.vercel.app${window.location.pathname}${window.location.search}${window.location.hash}`;
      window.location.replace(canonicalTarget);
      return;
    }

    setMounted(true);
    initSupabaseCheck();
    fetchProductsFromCloud();

    // URL dan referal kodini (?ref=...) o'qib saqlab qo'yish
    if (typeof window !== 'undefined') {
      try {
        const params = new URLSearchParams(window.location.search);
        const refParam = params.get('ref');
        if (refParam && refParam.trim()) {
          useStore.getState().setReferredByCode(refParam.trim());
        }
      } catch (e) {}
    }

    // PWA Service Worker ro'yxatdan o'tkazish
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }

    // Supabase OAuth (Google) orqali kirganda sessiyani avtomatik qabul qilish
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT' || !session?.user) {
        return;
      }

      // Agar SIGNED_IN bo'lsa (foydalanuvchi hozirgina Google orqali kirdi), albatta uni tizimga kiritamiz
      // va eski "chiqish" belgisini tozalaymiz!
      if (event === 'SIGNED_IN') {
        if (typeof window !== 'undefined') {
          localStorage.removeItem('elrizo_user_logged_out');
        }
      } else if (typeof window !== 'undefined' && localStorage.getItem('elrizo_user_logged_out') === 'true') {
        // Faqat passiv / eski sessiyani avtomatik yuklamaslik uchun
        return;
      }

      if (session?.user) {
        const email = session.user.email || '';
        const meta = session.user.user_metadata || {};
        const fullName = meta.full_name || meta.name || email.split('@')[0];

        const currentUser = useStore.getState().user;
        if (!currentUser || currentUser.email !== email) {
          // Server sessiyasini ochish: rolni (admin/user) faqat server belgilaydi
          void establishServerSession(session.access_token).then((server) => {
          if (!server.ok) return;
          const isAdmin = server.role === 'admin';
          const userObj: User = {
            id: session.user.id || (isAdmin ? 'admin-otabek' : `usr-${Date.now()}`),
            fullName: isAdmin ? "Otabek Jo'rayev (Bosh Administrator)" : fullName,
            email: email,
            phone: session.user.phone || meta.phone || '+998 90 123 45 67',
            isVerified: true,
            scoringLimit: 0,
            usedLimit: 0,
            isAdmin,
            role: isAdmin ? 'admin' : 'user',
            cashbackBalance: currentUser?.cashbackBalance ?? 0,
          };

          useStore.setState({ user: userObj });
          if (typeof window !== 'undefined') {
            localStorage.removeItem('elrizo_user_logged_out');
          }

          const currentLang = useStore.getState().language;
          useStore.getState().addToast(
            isAdmin
              ? (currentLang === 'ru'
                  ? 'Добро пожаловать, Главный Администратор! (Google)'
                  : 'Xush kelibsiz, Bosh Administrator! (Google)')
              : (currentLang === 'ru'
                  ? `Добро пожаловать, ${userObj.fullName}! (через Google)`
                  : `Xush kelibsiz, ${userObj.fullName}! (Google orqali kirdingiz)`),
            'success'
          );
          });
        }
      }
    });

    // Telegram bot webhookini tashqi xizmatlar (masalan panel.void.ltd) buzishidan avtomatik himoyalash
    const keepBotWebhookLocked = () => {
      fetch('/api/telegram').catch(() => {});
    };
    keepBotWebhookLocked();
    const tgWebhookLockInterval = setInterval(keepBotWebhookLocked, 60000);

    return () => {
      subscription.unsubscribe();
      clearInterval(tgWebhookLockInterval);
    };
  }, [initSupabaseCheck, navigate]);

  // Dark rejim butunlay olib tashlangan - har doim yorug' (Light) rejimni kafolatlash
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.remove('dark');
    }
  }, []);

  // <html lang> atributini tanlangan til bilan sinxron ushlab turish (SEO, ekran o'quvchilar, formatPrice)
  const language = useStore((s) => s.language);
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language === 'ru' ? 'ru' : 'uz';
    }
  }, [language]);

  // Har qanday usul bilan kirilgandan so'ng (email, Google, Telegram) keshbek va buyurtmalarni serverdan olish
  const accountEmail = useStore((s) => s.user?.email);
  useEffect(() => {
    if (accountEmail) void useStore.getState().syncAccountFromServer();
  }, [accountEmail]);

  // Har safar sahifa o'zgarganda yuqoriga aylantirish
  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo(0, 0);
    }
  }, [location.pathname]);

  const isAdminPage = location.pathname.startsWith('/admin');
  const isAuthPage = location.pathname === '/login' || location.pathname === '/auth';
  const isTgPage = location.pathname.startsWith('/tg') || location.pathname.startsWith('/webapp');

  return (
    <div
      className={`flex flex-col w-full max-w-full overflow-x-hidden bg-[#F8F9FA] text-gray-900 relative selection:bg-purple-200 selection:text-purple-900 ${
        isAdminPage ? 'h-screen overflow-hidden' : 'min-h-screen'
      }`}
    >
      {/* Global Header (Admin panel, Login yoki Telegram Mini App da bo'lmaganda) */}
      {!isAdminPage && !isAuthPage && !isTgPage && <Header />}

      {/* Main Content */}
      <main
        className={
          isAdminPage
            ? 'flex-1 h-full overflow-hidden'
            : isTgPage
            ? 'flex-1 w-full'
            : 'flex-1 w-full max-w-full overflow-x-hidden pb-20 md:pb-0'
        }
      >
        {children}
      </main>

      {/* Global Footer */}
      {!isAdminPage && !isAuthPage && !isTgPage && <Footer />}

      {/* Suzuvchi Telegram Bot Tugmasi (@elrizo_bot) & Tepaga Qaytish */}
      {!isAdminPage && !isTgPage && <TelegramFloatingButton />}
      {!isAdminPage && !isTgPage && <ScrollToTopButton />}

      {/* Mobil Pastki Navigatsiya */}
      {!isAdminPage && !isAuthPage && !isTgPage && <MobileBottomNav />}

      {/* Global Modallar & Mini-Drawerlar */}
      {!isTgPage && mounted && (
        <>
          <CartDrawer />
          <AuthModal />
          <LoginRequiredModal />
          <CitySelectModal />
          <ProductComparisonModal />
          <ComparisonBar />
          <OrderTrackingModal />
          <AbandonedCartModal />
          <InfoModal />

          {/* Global Tezkor Nasiya Kalkulyatori Modali */}
          {isCalculatorOpen && calculatorProduct && (
            <InstallmentCalculator
              product={calculatorProduct}
              isModal={true}
              onClose={closeCalculator}
            />
          )}
        </>
      )}

      {/* Toast Bildirishnomalar Animatsiyasi - o'ng tomon pastda */}
      {mounted && (
        <div className="fixed bottom-20 md:bottom-6 right-4 z-50 flex flex-col gap-2 max-w-sm pointer-events-none">
          <AnimatePresence>
            {toasts.map((t) => (
              <motion.div
                key={t.id}
                initial={{ opacity: 0, y: 25, x: 25, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, x: 0, scale: 1 }}
                exit={{ opacity: 0, y: 20, x: 15, scale: 0.95 }}
                transition={{ duration: 0.25, ease: 'easeOut' }}
                className="pointer-events-auto bg-gray-950/95 text-white px-4 py-3 rounded-2xl shadow-2xl flex items-center justify-between gap-3 text-xs backdrop-blur-md border border-white/10"
              >
                <div className="flex items-center gap-2.5">
                  {t.type === 'success' && <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />}
                  {t.type === 'error' && <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />}
                  {t.type === 'warning' && <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />}
                  {t.type === 'info' && <Info className="w-4 h-4 text-blue-400 shrink-0" />}
                  <span className="font-medium">{t.message}</span>
                </div>
                <button
                  type="button"
                  onClick={() => removeToast(t.id)}
                  aria-label={language === 'ru' ? 'Закрыть' : 'Yopish'}
                  className="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
};

