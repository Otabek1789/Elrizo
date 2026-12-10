'use client';
import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, Link, Navigate } from '@/lib/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Mail, 
  Lock, 
  User as UserIcon, 
  Phone, 
  Eye, 
  EyeOff, 
  ArrowLeft, 
  ArrowRight,
  Crown,
  ChevronRight,
  AlertCircle,
  X,
  Loader2,
  Send,
  ExternalLink
} from 'lucide-react';
import { useStore } from '../store/useStore';
import { ADMIN_EMAIL, establishServerSession, supabase, verifyAdminPassword } from '../lib/supabase';
import { User } from '../types';
import { useTranslation } from '../utils/translations';
import { TELEGRAM_BOT_USERNAME } from '../utils/telegramBot';
import { Logo } from '../components/Logo';
import '../styles/auth103.css';

// Telegram deep-link tokeni: taxmin qilib bo'lmaydigan bo'lishi kerak (Math.random emas)
const newTelegramAuthToken = (): string => {
  const bytes = new Uint8Array(12);
  globalThis.crypto.getRandomValues(bytes);
  return 'auth_' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
};

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, logoutUser, addToast } = useStore();
  const { t, language } = useTranslation();

  // 103 Rejimi (Sign In vs Sign Up)
  const [isSignUpMode, setIsSignUpMode] = useState(false);

  // Sign In ma'lumotlari
  const [signInEmail, setSignInEmail] = useState('');
  const [signInPassword, setSignInPassword] = useState('');
  const [showSignInPassword, setShowSignInPassword] = useState(false);

  // Sign Up ma'lumotlari
  const [signUpName, setSignUpName] = useState('');
  const [signUpEmail, setSignUpEmail] = useState('');
  const [signUpPhone, setSignUpPhone] = useState('+998 ');
  const [signUpPassword, setSignUpPassword] = useState('');
  const [showSignUpPassword, setShowSignUpPassword] = useState(false);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isOAuthLoading, setIsOAuthLoading] = useState(false);
  const [isTelegramModalOpen, setIsTelegramModalOpen] = useState(false);
  const [telegramUsername, setTelegramUsername] = useState('');
  const [telegramStep, setTelegramStep] = useState<'start' | 'username' | 'code'>('start');
  const [telegramCode, setTelegramCode] = useState('');
  // Tasdiqlash kodi brauzerga kelmaydi: server imzolagan challenge saqlanadi
  const [telegramChallenge, setTelegramChallenge] = useState('');
  const [isSendingTgCode, setIsSendingTgCode] = useState(false);
  const [isNotInBot, setIsNotInBot] = useState(false);
  const [telegramChatId, setTelegramChatId] = useState<string | null>(null);
  const [telegramError, setTelegramError] = useState<string | null>(null);
  const [telegramSessionToken, setTelegramSessionToken] = useState<string>(() =>
    newTelegramAuthToken()
  );
  const [isVerifyingTgCode, setIsVerifyingTgCode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // SSR va birinchi client render bir xil bo'lishi uchun (persist qilingan user faqat mountdan keyin hisobga olinadi)
  const [mounted, setMounted] = useState(false);
  // Google OAuth callback faqat bir marta qayta ishlanishi uchun (til o'zgarganda effekt qayta ishga tushadi)
  const oauthHandledRef = useRef(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const openTelegramModal = () => {
    const token = newTelegramAuthToken();
    setTelegramSessionToken(token);
    setTelegramStep('start');
    setTelegramCode('');
    setTelegramError(null);
    setIsNotInBot(false);
    setIsTelegramModalOpen(true);
  };

  // Telegram botga start bosilganini backend orqali real vaqtda tekshirish (faqat start bosilgandagina keyingi oynaga o'tadi)
  useEffect(() => {
    if (!isTelegramModalOpen || telegramStep !== 'start' || !telegramSessionToken) {
      return;
    }

    let isMounted = true;
    const pollInterval = setInterval(async () => {
      try {
        const res = await fetch(`/api/telegram?check_auth=${encodeURIComponent(telegramSessionToken)}`);
        if (!res.ok) return;
        const data = await res.json();
        if (!isMounted) return;

        if (data?.started && data.ok) {
          if (data.username) {
            setTelegramUsername(data.username);
          } else if (data.firstName) {
            setTelegramUsername(data.firstName);
          }
          if (data.challenge) {
            setTelegramChallenge(data.challenge);
          }
          if (data.chatId) {
            setTelegramChatId(data.chatId);
          }
          setTelegramError(null);
          setTelegramStep('code');
          addToast(
            language === 'ru'
              ? 'Бот успешно запущен! Проверочный код отправлен вам в Telegram.'
              : "Telegram botga start berildi! 4 xonali tasdiqlash kodi Telegramingizga yuborildi.",
            'success'
          );
        }
      } catch (err) {
        // silent polling catch
      }
    }, 1200);

    return () => {
      isMounted = false;
      clearInterval(pollInterval);
    };
  }, [isTelegramModalOpen, telegramStep, telegramSessionToken, language, addToast]);

  // Google OAuth callback / sessiyani tekshirish
  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (oauthHandledRef.current) return;

    const checkOAuthCallback = async () => {
      try {
        const searchParams = new URLSearchParams(window.location.search);
        const code = searchParams.get('code');
        const error = searchParams.get('error');
        const errorDesc = searchParams.get('error_description');

        if (error || errorDesc || code || window.location.hash.includes('access_token')) {
          oauthHandledRef.current = true;
        }

        if (error || errorDesc) {
          console.error("OAuth redirect error:", error, errorDesc);
          const msg = errorDesc || error || (language === 'ru' ? 'Ошибка входа через Google' : 'Google orqali kirishda xatolik yuz berdi');
          setErrorMessage(msg);
          addToast(msg, 'error');
          return;
        }

        // Agar URL da code bo'lsa yoki hash da access_token bo'lsa
        if (code || window.location.hash.includes('access_token')) {
          setIsOAuthLoading(true);

          let userSession = null;
          // 1. Agar code mavjud bo'lsa, kodni sessiyaga almashtirish
          if (code) {
            try {
              const { data, error: exchangeErr } = await supabase.auth.exchangeCodeForSession(code);
              if (!exchangeErr && data?.session?.user) {
                userSession = data.session;
              }
            } catch (e) {
              console.warn("exchangeCodeForSession already consumed or not required:", e);
            }
          }

          // 2. Agar exchangeCodeForSession bilan olinmagan bo'lsa, getSession tekshirish
          if (!userSession) {
            const { data: { session } } = await supabase.auth.getSession();
            if (session?.user) {
              userSession = session;
            }
          }

          if (userSession?.user) {
            localStorage.removeItem('elrizo_user_logged_out');
            const authUser = userSession.user;
            const email = authUser.email || '';
            const server = await establishServerSession(userSession.access_token);
            if (!server.ok) {
              const msg = language === 'ru' ? 'Не удалось открыть сессию. Попробуйте снова.' : "Sessiyani ochib bo'lmadi. Qayta urinib ko'ring.";
              setErrorMessage(msg);
              addToast(msg, 'error');
              return;
            }
            const isAdmin = server.role === 'admin';
            const meta = authUser.user_metadata || {};
            const fullName = meta.full_name || meta.name || email.split('@')[0];

            const userObj: User = {
              id: authUser.id || (isAdmin ? 'admin-otabek' : `usr-${Date.now()}`),
              fullName: isAdmin ? "Otabek Jo'rayev (Bosh Administrator)" : fullName,
              email: email,
              // Soxta raqam qo'yilmaydi (checkout'da SMS kod begona raqamga ketardi); profil serverdan to'ldiriladi
              phone: authUser.phone || meta.phone || '',
              isVerified: true,
              scoringLimit: 0,
              usedLimit: 0,
              isAdmin,
              role: isAdmin ? 'admin' : 'user',
              // Keshbek balansi serverdan keladi (syncAccountFromServer) — oldingi foydalanuvchinikini olmaymiz
              cashbackBalance: 0,
            };

            useStore.setState({ user: userObj, isAuthOpen: false });
            addToast(
              language === 'ru'
                ? `Добро пожаловать, ${userObj.fullName}! (через Google)`
                : `Xush kelibsiz, ${userObj.fullName}! (Google orqali kirdingiz)`,
              'success'
            );
            // URL tozalash
            try {
              window.history.replaceState({}, document.title, window.location.pathname);
            } catch (e) {}
            navigate(isAdmin ? '/admin' : '/');
            return;
          }
        }
      } catch (err: any) {
        console.error("OAuth callback check error:", err);
      } finally {
        setIsOAuthLoading(false);
      }
    };

    checkOAuthCallback();
  }, [language, addToast, navigate]);

  // Agar allaqachon kirgan bo'lsa darhol tegishli sahifaga yo'naltirish (tizimdan chiqish holatida bo'lmasa)
  if (mounted && user && localStorage.getItem('elrizo_user_logged_out') !== 'true') {
    return <Navigate to={user.isAdmin ? '/admin' : '/'} replace />;
  }

  // 1. Kirish (Sign in) — OTP shart emas, to'g'ridan-to'g'ri kirish
  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (isSubmitting) return;

    const cleanEmail = signInEmail.trim().toLowerCase();
    if (!cleanEmail || !signInPassword) {
      setErrorMessage(t('checkoutFillRequired'));
      return;
    }

    setIsSubmitting(true);
    try {
    const isAdmin = cleanEmail === ADMIN_EMAIL.toLowerCase();

    // Administrator tekshiruvi: faqat belgilangan parol bilan
    if (typeof window !== 'undefined') {
      localStorage.removeItem('elrizo_user_logged_out');
    }

    if (isAdmin) {
      if (!(await verifyAdminPassword(signInPassword))) {
        setErrorMessage(
          language === 'ru' 
            ? 'Неверный пароль администратора!' 
            : "Administrator paroli noto'g'ri kiritildi!"
        );
        return;
      }

      // ADMIN PANELGA TO'G'RIDAN-TO'G'RI KIRISH
      const adminUser: User = {
        id: 'admin-otabek',
        fullName: "Otabek Jo'rayev (Bosh Administrator)",
        email: ADMIN_EMAIL,
        phone: '',
        isVerified: true,
        scoringLimit: 0,
        usedLimit: 0,
        isAdmin: true,
        role: 'admin',
        cashbackBalance: 0,
      };

      if (typeof window !== 'undefined') {
        localStorage.removeItem('elrizo_user_logged_out');
      }
      useStore.setState({ user: adminUser, isAuthOpen: false });
      addToast(
        language === 'ru' 
          ? 'Добро пожаловать, Главный Администратор!' 
          : "Xush kelibsiz, Bosh Administrator!", 
        'success'
      );
      navigate('/admin');
      return;
    }

    // ODDIY FOYDALANUVCHI: parol Supabase Auth orqali haqiqatan tekshiriladi
    const result = await useStore.getState().loginWithEmail(cleanEmail, signInPassword);
    if (!result.success) {
      // Xato matni store tanlangan tilda (uz/ru) qaytaradi
      setErrorMessage(
        result.error ||
          (language === 'ru' ? 'Неверный email или пароль' : "Email yoki parol noto'g'ri")
      );
      return;
    }
    navigate('/');
    } catch (err) {
      console.error('Sign in error:', err);
      setErrorMessage(language === 'ru' ? 'Ошибка соединения. Попробуйте снова.' : "Ulanishda xatolik. Qayta urinib ko'ring.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // 2. Ro'yxatdan o'tish (Sign up) — OTP shart emas, to'g'ridan-to'g'ri ro'yxatdan o'tish
  const handleSignUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (isSubmitting) return;

    const cleanEmail = signUpEmail.trim().toLowerCase();
    if (!signUpName.trim() || !cleanEmail || !signUpPassword) {
      setErrorMessage(t('checkoutFillRequired'));
      return;
    }

    // Telefon: +998 XX XXX XX XX (12 raqam, 998 bilan boshlanadi)
    const phoneDigits = signUpPhone.replace(/\D/g, '');
    if (!/^998\d{9}$/.test(phoneDigits)) {
      setErrorMessage(
        language === 'ru'
          ? 'Введите номер телефона в формате +998 XX XXX XX XX'
          : "Telefon raqamini +998 XX XXX XX XX formatida kiriting"
      );
      return;
    }
    const normalizedPhone = `+998 ${phoneDigits.slice(3, 5)} ${phoneDigits.slice(5, 8)} ${phoneDigits.slice(8, 10)} ${phoneDigits.slice(10, 12)}`;

    // Supabase kamida 6 belgili parol talab qiladi — aks holda tushunarsiz xato qaytardi
    if (cleanEmail !== ADMIN_EMAIL.toLowerCase() && signUpPassword.length < 6) {
      setErrorMessage(
        language === 'ru'
          ? 'Пароль должен содержать не менее 6 символов'
          : "Parol kamida 6 ta belgidan iborat bo'lishi kerak"
      );
      return;
    }

    setIsSubmitting(true);
    try {
    const isAdmin = cleanEmail === ADMIN_EMAIL.toLowerCase();

    if (typeof window !== 'undefined') {
      localStorage.removeItem('elrizo_user_logged_out');
    }

    if (isAdmin) {
      if (!(await verifyAdminPassword(signUpPassword))) {
        setErrorMessage(
          language === 'ru' 
            ? 'Неверный пароль администратора!' 
            : "Administrator paroli noto'g'ri kiritildi!"
        );
        return;
      }

      const adminUser: User = {
        id: 'admin-otabek',
        fullName: signUpName.trim() || "Otabek Jo'rayev (Bosh Administrator)",
        email: ADMIN_EMAIL,
        phone: normalizedPhone,
        isVerified: true,
        scoringLimit: 0,
        usedLimit: 0,
        isAdmin: true,
        role: 'admin',
        cashbackBalance: 0,
      };

      if (typeof window !== 'undefined') {
        localStorage.removeItem('elrizo_user_logged_out');
      }
      useStore.setState({ user: adminUser, isAuthOpen: false });
      addToast(
        language === 'ru' 
          ? 'Добро пожаловать, Главный Администратор!' 
          : "Xush kelibsiz, Bosh Administrator!", 
        'success'
      );
      navigate('/admin');
      return;
    }

    const result = await useStore.getState().loginWithEmail(cleanEmail, signUpPassword);
    if (!result.success) {
      setErrorMessage(
        result.error ||
          (language === 'ru'
            ? 'Ошибка регистрации. Проверьте пароль или подтвердите email по ссылке из письма.'
            : "Ro'yxatdan o'tishda xatolik")
      );
      return;
    }
    // "Xush kelibsiz" toast'i allaqachon chiqdi — ikkinchi "profil saqlandi" toast'i kerak emas
    useStore.getState().updateUserProfile({ fullName: signUpName.trim(), phone: normalizedPhone }, { silent: true });
    navigate('/');
    } catch (err) {
      console.error('Sign up error:', err);
      setErrorMessage(language === 'ru' ? 'Ошибка соединения. Попробуйте снова.' : "Ulanishda xatolik. Qayta urinib ko'ring.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Google OAuth orqali kirish (Google haqiqiy oynasi ochiladi va akkaunt tanlanadi)
  const handleGoogleLogin = async () => {
    try {
      setIsOAuthLoading(true);
      setErrorMessage(null);

      // Foydalanuvchi Google tugmasini bosganda chiqish belgisini darhol tozalash
      if (typeof window !== 'undefined') {
        localStorage.removeItem('elrizo_user_logged_out');
      }

      const redirectBase = typeof window !== 'undefined'
        ? window.location.origin
        : 'https://elrizonasiya.vercel.app';

      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${redirectBase}/login`,
          queryParams: {
            access_type: 'offline',
            prompt: 'select_account',
          },
        },
      });

      if (error) {
        console.error("Google auth error:", error);
        const localizedMsg = language === 'ru'
          ? "Вход через Google еще не включен в консоли Supabase. Пожалуйста, включите провайдер Google."
          : "Google orqali kirish Supabase panelida hali yoqilmagan. Iltimos, Supabase'da Google providerni faollashtiring.";

        setErrorMessage(localizedMsg);
        addToast(localizedMsg, 'info');
      }
    } catch (err: any) {
      console.error("Google login catch:", err);
      const errTxt = language === 'ru'
        ? "Произошла ошибка при подключении к Google."
        : "Google tizimiga ulanishda xatolik yuz berdi.";
      setErrorMessage(errTxt);
      addToast(errTxt, 'error');
    } finally {
      setIsOAuthLoading(false);
    }
  };

  // 1-bosqich: Telegram username orqali botdan foydalanuvchini topish va kod yuborish
  const handleRequestTelegramCode = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanTg = telegramUsername.trim().replace(/^@/, '');
    if (!cleanTg) {
      setTelegramError(
        language === 'ru'
          ? 'Пожалуйста, введите ваш @username или ID в Telegram'
          : "Iltimos, Telegram profilingiz (@username) yoki ID raqamingizni kiriting!"
      );
      return;
    }

    setIsSendingTgCode(true);
    setTelegramError(null);
    setIsNotInBot(false);

    try {
      // Kodni server yaratadi va Telegramga yuboradi (brauzer kodni ko'rmaydi)
      const res = await fetch('/api/auth/telegram/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanTg }),
      });
      const data = await res.json().catch(() => null);

      if (res.status === 429) {
        setTelegramError(
          language === 'ru'
            ? 'Слишком много попыток. Попробуйте через несколько минут.'
            : "Juda ko'p urinish. Bir necha daqiqadan so'ng qayta urinib ko'ring."
        );
        return;
      }

      if (data?.ok && data.challenge) {
        setTelegramChallenge(data.challenge);
        setTelegramCode('');
        setIsNotInBot(false);
        setTelegramStep('code');
        addToast(
          language === 'ru'
            ? `4-значный код подтверждения отправлен на аккаунт @${cleanTg} через бот @${TELEGRAM_BOT_USERNAME}`
            : `@${cleanTg} hisobingizga @${TELEGRAM_BOT_USERNAME} orqali 4 xonali tasdiqlash kodi yuborildi!`,
          'info'
        );
      } else {
        // Foydalanuvchi botga hali start bermagan yoki kod yuborilmadi
        setIsNotInBot(true);
        setTelegramError(
          language === 'ru'
            ? `Пользователь @${cleanTg} еще не запустил бот! Перейдите в бот @${TELEGRAM_BOT_USERNAME} и нажмите «Start».`
            : `Ushbu @${cleanTg} Telegram hisobi hali @${TELEGRAM_BOT_USERNAME} botimizga start bermagan! Botga kirib «Start» bosing.`
        );
      }
    } catch (err: any) {
      console.error("Telegram code request error:", err);
      setIsNotInBot(true);
      setTelegramError(
        language === 'ru'
          ? "Ошибка связи с Telegram. Пожалуйста, откройте бот и нажмите /start."
          : "Foydalanuvchini aniqlashda xatolik yuz berdi. Iltimos botga o'tib /start bosing."
      );
    } finally {
      setIsSendingTgCode(false);
    }
  };

  // 2-bosqich: Telegram kodini yoki admin parolini tekshirish va tizimga kirish
  const handleVerifyTelegramCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setTelegramError(null);

    if (isVerifyingTgCode) return;

    const cleanInputCode = telegramCode.trim();
    if (!cleanInputCode) {
      setTelegramError(language === 'ru' ? 'Пожалуйста, введите проверочный код!' : "Iltimos, tasdiqlash kodini kiriting!");
      return;
    }

    const cleanTg = telegramUsername.trim().replace(/^@/, '').toLowerCase();
    const isYahyo = cleanTg === 'yahyo0526';

    if (!telegramChallenge) {
      setTelegramError(language === 'ru' ? 'Сначала запросите код.' : "Avval tasdiqlash kodini so'rang.");
      return;
    }

    let verifyRes: Response;
    let verifyData: any = null;
    setIsVerifyingTgCode(true);
    try {
      verifyRes = await fetch('/api/auth/telegram/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challenge: telegramChallenge, code: cleanInputCode }),
      });
      verifyData = await verifyRes.json().catch(() => null);
    } catch (err) {
      console.error('Telegram verify error:', err);
      setTelegramError(language === 'ru' ? 'Ошибка соединения. Попробуйте снова.' : "Ulanishda xatolik. Qayta urinib ko'ring.");
      return;
    } finally {
      setIsVerifyingTgCode(false);
    }

    if (!verifyRes.ok || !verifyData?.ok) {
      const expired =
        verifyData?.error === 'expired' ||
        verifyData?.error === 'too_many_attempts' ||
        verifyRes.status === 429;
      setTelegramError(
        expired
          ? (language === 'ru' ? 'Срок действия кода истёк. Запросите новый код.' : "Kod muddati tugadi yoki urinishlar soni oshdi. Yangi kod so'rang.")
          : (language === 'ru' ? 'Неверный проверочный код!' : "Tasdiqlash kodi noto'g'ri kiritildi!")
      );
      return;
    }

    // Rolni faqat server belgilaydi
    const isAdmin = verifyData.role === 'admin';

    // Kod yoki parol to'g'ri kiritildi!
    if (typeof window !== 'undefined') {
      localStorage.removeItem('elrizo_user_logged_out');
    }

    if (isAdmin) {
      const adminUser: User = {
        id: isYahyo ? 'admin-yahyo' : 'admin-otabek',
        fullName: isYahyo ? "Yahyo (@yahyo0526 - Administrator)" : "Otabek Jo'rayev (Bosh Administrator)",
        email: ADMIN_EMAIL,
        phone: '',
        isVerified: true,
        scoringLimit: 0,
        usedLimit: 0,
        isAdmin: true,
        role: 'admin',
        cashbackBalance: 0,
      };
      useStore.setState({ user: adminUser, isAuthOpen: false });
      addToast(
        language === 'ru' 
          ? `Добро пожаловать через Telegram, ${isYahyo ? 'Администратор @yahyo0526' : 'Главный Администратор'}!` 
          : `Telegram orqali xush kelibsiz, ${isYahyo ? 'Administrator @yahyo0526' : 'Bosh Administrator'}!`, 
        'success'
      );
      setIsTelegramModalOpen(false);
      navigate('/admin');
      return;
    }

    const userIdentifier = cleanTg || telegramChatId || 'user';
    const tgUser: User = {
      id: `tg-${userIdentifier}-${Date.now()}`,
      fullName: cleanTg ? `@${cleanTg}` : (telegramUsername || (language === 'ru' ? 'Пользователь Telegram' : 'Telegram Foydalanuvchisi')),
      email: verifyData.email || `${userIdentifier}@telegram.org`,
      // Soxta raqam qo'yilmaydi — telefon profil/checkout'da foydalanuvchining o'zi tomonidan kiritiladi
      phone: '',
      isVerified: true,
      scoringLimit: 0,
      usedLimit: 0,
      isAdmin: false,
      role: 'user',
      cashbackBalance: 0,
    };
    useStore.setState({ user: tgUser, isAuthOpen: false });
    addToast(
      language === 'ru'
        ? `${tgUser.fullName}! Вы успешно вошли через Telegram`
        : `${tgUser.fullName}! Telegram orqali muvaffaqiyatli kirdingiz`,
      'success'
    );
    setIsTelegramModalOpen(false);
    navigate('/');
  };

  // Ijtimoiy tarmoqlar (Google & Telegram) tugmalari bloki
  const renderSocialButtons = () => (
    <div className="w-full max-w-[380px] mt-2">
      <div className="flex items-center my-3">
        <div className="flex-1 border-t border-gray-200 dark:border-slate-700" />
        <span className="px-3 text-[11px] text-gray-400 font-semibold uppercase tracking-wider">{t('loginOrSocial')}</span>
        <div className="flex-1 border-t border-gray-200 dark:border-slate-700" />
      </div>

      <div className="flex items-center justify-center gap-3 w-full">
        {/* Haqiqiy Google bilan kirish tugmasi */}
        <button 
          type="button" 
          onClick={handleGoogleLogin}
          disabled={isOAuthLoading}
          className="flex-1 h-11 px-3 rounded-2xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-gray-50 dark:hover:bg-slate-700/80 shadow-xs flex items-center justify-center gap-2 transition-all hover:scale-[1.02] active:scale-[0.98] text-xs font-bold text-gray-700 dark:text-slate-200 cursor-pointer disabled:opacity-50"
          title={language === 'ru' ? 'Войти через аккаунт Google' : 'Google hisobi orqali kirish'}
        >
          {isOAuthLoading ? (
            <Loader2 className="w-4 h-4 animate-spin text-uzum-primary" />
          ) : (
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
            </svg>
          )}
          <span>Google</span>
        </button>

        {/* Telegram orqali kirish tugmasi */}
        <button 
          type="button" 
          onClick={openTelegramModal}
          className="flex-1 h-11 px-3 rounded-2xl border border-sky-200 dark:border-sky-900/60 bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-100 dark:hover:bg-sky-900/60 shadow-xs flex items-center justify-center gap-2 transition-all hover:scale-[1.02] active:scale-[0.98] text-xs font-bold text-sky-700 dark:text-sky-300 cursor-pointer"
          title={language === 'ru' ? 'Быстрый вход через Telegram' : 'Telegram orqali tezkor kirish'}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            className="w-4 h-4 text-[#229ED9] fill-current shrink-0"
            style={{ width: '16px', height: '16px', minWidth: '16px', minHeight: '16px' }}
          >
            <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.75-.55 2.92-1.27 4.86-2.11 5.83-2.52 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .38z"/>
          </svg>
          <span>Telegram</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className={`auth-103-container ${isSignUpMode ? 'sign-up-mode' : ''}`}>
      {/* Yuqori orqaga qaytish tugmasi */}
      <Link 
        to="/" 
        replace
        onClick={() => window.scrollTo(0, 0)}
        className="absolute top-3.5 left-3.5 sm:top-5 sm:left-5 z-20 flex items-center gap-1.5 sm:gap-2 text-xs font-bold text-gray-700 dark:text-slate-200 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl shadow-sm hover:text-uzum-primary dark:hover:text-purple-300 hover:bg-white dark:hover:bg-slate-800 transition-colors border border-gray-200/80 dark:border-slate-700 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span className="hidden sm:inline">{t('loginBackHome')}</span>
      </Link>

      <div className="auth-103-forms-container">
        {/* Mobil qurilmalar uchun Logo va Tab Switcher (Desktopda yashirin: md:hidden) */}
        <div className="md:hidden auth-103-mobile-only w-full flex flex-col items-center mb-4">
          <div className="mb-3 scale-95">
            <Logo size="md" />
          </div>

          <div className="flex items-center bg-gray-100 dark:bg-slate-800 p-1 rounded-2xl w-full max-w-[360px] border border-gray-200/80 dark:border-slate-700 shadow-xs">
            <button
              type="button"
              onClick={() => {
                setIsSignUpMode(false);
                setErrorMessage(null);
              }}
              className={`flex-1 py-2.5 rounded-xl font-black text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                !isSignUpMode
                  ? 'bg-uzum-primary text-white shadow-md'
                  : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              <span>{t('loginSignInTab')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsSignUpMode(true);
                setErrorMessage(null);
              }}
              className={`flex-1 py-2.5 rounded-xl font-black text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                isSignUpMode
                  ? 'bg-uzum-primary text-white shadow-md'
                  : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              <span>{t('loginSignUpTab')}</span>
            </button>
          </div>
        </div>

        <div className="auth-103-signin-signup">

          {/* 1. SIGN IN FORMASI */}
          <form onSubmit={handleSignInSubmit} className="auth-103-form sign-in-form">
            <div className="text-center mb-2">
              <h2 className="auth-103-title">{t('loginTitle')}</h2>
              <p className="text-xs text-gray-500 dark:text-slate-400 font-medium">
                {t('loginSubtitle')}
              </p>
            </div>

            {errorMessage && (
              <div className="w-full max-w-[400px] mb-2 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            <div className="auth-103-input-field">
              <Mail className="w-5 h-5 text-gray-400 shrink-0" />
              <input
                type="email"
                required
                value={signInEmail}
                onChange={(e) => setSignInEmail(e.target.value)}
                placeholder={t('authEmailLabel')}
              />
            </div>

            <div className="auth-103-input-field">
              <Lock className="w-5 h-5 text-gray-400 shrink-0" />
              <input
                type={showSignInPassword ? 'text' : 'password'}
                required
                value={signInPassword}
                onChange={(e) => setSignInPassword(e.target.value)}
                placeholder={t('authPasswordLabel')}
              />
              <button
                type="button"
                onClick={() => setShowSignInPassword(!showSignInPassword)}
                className="text-gray-400 hover:text-gray-600 p-1 cursor-pointer"
                aria-label={language === 'ru' ? (showSignInPassword ? 'Скрыть пароль' : 'Показать пароль') : (showSignInPassword ? 'Parolni yashirish' : "Parolni ko'rsatish")}
              >
                {showSignInPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            <button type="submit" className="auth-103-btn disabled:opacity-60" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{t('loginSignInTab')}</span>
            </button>

            {renderSocialButtons()}

            {/* Mobil rejimda ro'yxatdan o'tishga o'tish havolasi */}
            <div className="md:hidden mt-4 text-center pb-2">
              <span className="text-xs text-gray-500 dark:text-slate-400">
                {t('loginNewUserQ')}{' '}
              </span>
              <button
                type="button"
                onClick={() => {
                  setIsSignUpMode(true);
                  setErrorMessage(null);
                }}
                className="font-extrabold text-xs text-uzum-primary dark:text-purple-400 hover:underline cursor-pointer ml-1"
              >
                {t('loginSignUpTab')}
              </button>
            </div>
          </form>

          {/* 2. SIGN UP FORMASI */}
          <form onSubmit={handleSignUpSubmit} className="auth-103-form sign-up-form">
            <div className="text-center mb-2">
              <h2 className="auth-103-title">{t('loginSignUpTab')}</h2>
              <p className="text-xs text-gray-500 dark:text-slate-400 font-medium">
                {t('loginSubtitle')}
              </p>
            </div>

            {errorMessage && (
              <div className="w-full max-w-[400px] mb-2 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            <div className="auth-103-input-field">
              <UserIcon className="w-5 h-5 text-gray-400 shrink-0" />
              <input
                type="text"
                required
                value={signUpName}
                onChange={(e) => setSignUpName(e.target.value)}
                placeholder={t('loginFullNameLabel')}
              />
            </div>

            <div className="auth-103-input-field">
              <Mail className="w-5 h-5 text-gray-400 shrink-0" />
              <input
                type="email"
                required
                value={signUpEmail}
                onChange={(e) => setSignUpEmail(e.target.value)}
                placeholder={t('authEmailLabel')}
              />
            </div>

            <div className="auth-103-input-field">
              <Phone className="w-5 h-5 text-gray-400 shrink-0" />
              <input
                type="tel"
                required
                value={signUpPhone}
                onChange={(e) => setSignUpPhone(e.target.value)}
                placeholder={t('loginPhoneLabel')}
              />
            </div>

            <div className="auth-103-input-field">
              <Lock className="w-5 h-5 text-gray-400 shrink-0" />
              <input
                type={showSignUpPassword ? 'text' : 'password'}
                required
                value={signUpPassword}
                onChange={(e) => setSignUpPassword(e.target.value)}
                placeholder={t('authPasswordLabel')}
              />
              <button
                type="button"
                onClick={() => setShowSignUpPassword(!showSignUpPassword)}
                className="text-gray-400 hover:text-gray-600 p-1 cursor-pointer"
                aria-label={language === 'ru' ? (showSignUpPassword ? 'Скрыть пароль' : 'Показать пароль') : (showSignUpPassword ? 'Parolni yashirish' : "Parolni ko'rsatish")}
              >
                {showSignUpPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            <button type="submit" className="auth-103-btn disabled:opacity-60" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{t('loginCreateAccountBtn')}</span>
            </button>

            {renderSocialButtons()}

            {/* Mobil rejimda kirishga o'tish havolasi */}
            <div className="md:hidden mt-4 text-center pb-2">
              <span className="text-xs text-gray-500 dark:text-slate-400">
                {t('loginExistingUserQ')}{' '}
              </span>
              <button
                type="button"
                onClick={() => {
                  setIsSignUpMode(false);
                  setErrorMessage(null);
                }}
                className="font-extrabold text-xs text-uzum-primary dark:text-purple-400 hover:underline cursor-pointer ml-1"
              >
                {t('loginSignInTab')}
              </button>
            </div>
          </form>

        </div>
      </div>

      {/* 103 PANELS KONTEYNERI (Chap va O'ng Panel Slidlari) */}
      <div className="auth-103-panels-container">
        {/* Chap Panel */}
        <div className="auth-103-panel auth-103-left-panel">
          <div className="auth-103-content">
            <h3>{t('loginNewUserQ')}</h3>
            <p>
              {t('loginNewUserText')}
            </p>
            <button 
              className="auth-103-btn transparent" 
              onClick={() => {
                setIsSignUpMode(true);
                setErrorMessage(null);
              }}
            >
              {t('loginSignUpTab')}
            </button>
          </div>
          <img src="/auth/log.svg" className="auth-103-image" alt="ELRIZO" />
        </div>

        {/* O'ng Panel */}
        <div className="auth-103-panel auth-103-right-panel">
          <div className="auth-103-content">
            <h3>{t('loginExistingUserQ')}</h3>
            <p>
              {t('loginExistingUserText')}
            </p>
            <button 
              className="auth-103-btn transparent" 
              onClick={() => {
                setIsSignUpMode(false);
                setErrorMessage(null);
              }}
            >
              {t('loginSignInTab')}
            </button>
          </div>
          <img src="/auth/register.svg" className="auth-103-image" alt="ELRIZO" />
        </div>
      </div>

      {/* TELEGRAM ORQALI KIRISH MODALI */}
      <AnimatePresence>
        {isTelegramModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
            <motion.div 
              role="dialog"
              aria-modal="true"
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="w-full max-w-sm sm:max-w-md bg-white dark:bg-slate-900 rounded-3xl pt-10 pb-5 px-5 sm:pt-11 sm:pb-6 sm:px-6 border border-sky-100 dark:border-slate-800 shadow-2xl text-center space-y-4 relative overflow-hidden"
            >
              <button
                type="button"
                onClick={() => {
                  setIsTelegramModalOpen(false);
                  setTelegramStep('start');
                  setTelegramCode('');
                  setTelegramError(null);
                  setIsNotInBot(false);
                }}
                className="absolute top-3.5 right-3.5 sm:top-4 sm:right-4 w-8 h-8 flex items-center justify-center text-gray-400 hover:text-gray-700 dark:hover:text-white rounded-full hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors cursor-pointer z-20"
                aria-label={language === 'ru' ? 'Закрыть' : 'Yopish'}
              >
                <X className="w-4 h-4" />
              </button>

              {/* Telegram Icon (Centered, no wide background bar to collide with X button) */}
              <div className="w-12 h-12 rounded-2xl bg-[#229ED9] text-white flex items-center justify-center mx-auto shadow-md shadow-sky-500/25">
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  className="w-6 h-6 fill-current shrink-0"
                  style={{ width: '24px', height: '24px', minWidth: '24px', minHeight: '24px' }}
                >
                  <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.75-.55 2.92-1.27 4.86-2.11 5.83-2.52 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .38z"/>
                </svg>
              </div>

              <div>
                <h3 className="text-lg sm:text-xl font-black text-gray-900 dark:text-white">
                  {language === 'ru' ? 'Вход через Telegram' : 'Telegram orqali kirish'}
                </h3>
                <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">
                  {language === 'ru' 
                    ? 'Безопасный вход по 4-значному коду' 
                    : '4 xonali bir martalik kod orqali tezkor va xavfsiz kirish'}
                </p>
              </div>

              {/* Qadamlar ko'rsatkichi (3 bosqichli) */}
              <div className="flex items-center justify-center gap-1.5 pt-1 pb-1">
                {[
                  { step: 'start', label: language === 'ru' ? '1. Старт бота' : '1. Botga start' },
                  { step: 'username', label: '2. Username' },
                  { step: 'code', label: language === 'ru' ? '3. Код / Пароль' : '3. Kod / Parol' }
                ].map((s, idx) => {
                  const isActive = telegramStep === s.step;
                  const isDone = 
                    (s.step === 'start' && (telegramStep === 'username' || telegramStep === 'code')) ||
                    (s.step === 'username' && telegramStep === 'code');
                  return (
                    <div key={s.step} className="flex items-center gap-1.5">
                      <span className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full transition-all ${
                        isActive 
                          ? 'bg-[#229ED9] text-white shadow-xs' 
                          : isDone
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                            : 'bg-gray-100 dark:bg-slate-800 text-gray-400 dark:text-slate-500'
                      }`}>
                        {s.label}
                      </span>
                      {idx < 2 && <span className="text-gray-300 dark:text-slate-700 text-xs">→</span>}
                    </div>
                  );
                })}
              </div>

              {/* 1-BOSQICH: FAQAT BOTGA START BERISH OYNASI */}
              {telegramStep === 'start' && (
                <div className="space-y-4 pt-1">
                  <div className="bg-gradient-to-br from-sky-50 via-sky-50/70 to-blue-50/50 dark:from-sky-950/40 dark:via-sky-900/20 dark:to-slate-800/60 border-2 border-sky-200 dark:border-sky-800/80 rounded-2xl p-4 sm:p-5 text-left space-y-3.5 shadow-sm">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-[#229ED9] text-white tracking-wide shadow-xs">
                        {language === 'ru' ? 'Шаг 1' : '1-qadam'}
                      </span>
                      <span className="text-[11px] font-bold text-sky-700 dark:text-sky-300 font-mono">
                        @{TELEGRAM_BOT_USERNAME}
                      </span>
                    </div>

                    <div>
                      <h4 className="text-sm font-black text-gray-900 dark:text-white">
                        {language === 'ru' 
                          ? 'Сначала нужно запустить Telegram бот' 
                          : 'Avval Telegram botimizga start bering'}
                      </h4>
                      <p className="text-xs leading-relaxed text-gray-600 dark:text-slate-300 mt-1.5">
                        {language === 'ru'
                          ? 'Нажмите синюю кнопку ниже, перейдите в бот и нажмите «Start». Как только вы нажмете «Start», бот отправит вам 4-значный проверочный код, а сайт автоматически перейдет к вводу кода:'
                          : "Quyidagi ko'k tugmani bosib botimizga kiring va «Start» bosing. Start bosishingiz bilan bot sizga 4 xonali kod yuboradi, sayt esa buni backend orqali bilib avtomatik keyingi oynaga o'tadi:"}
                      </p>
                    </div>

                    {/* TELEGRAM BOTGA O'TISH TUGMASI (Deep link orqali) */}
                    <a
                      id="btn-goto-telegram-bot-step1"
                      href={`https://t.me/${TELEGRAM_BOT_USERNAME}?start=${telegramSessionToken}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-3.5 px-4 rounded-xl bg-[#229ED9] hover:bg-[#1C8EC7] active:scale-[0.98] text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all shadow-md shadow-sky-500/25 cursor-pointer"
                    >
                      <svg
                        width="18"
                        height="18"
                        viewBox="0 0 24 24"
                        className="w-[18px] h-[18px] fill-current shrink-0"
                        style={{ width: '18px', height: '18px', minWidth: '18px', minHeight: '18px' }}
                      >
                        <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.75-.55 2.92-1.27 4.86-2.11 5.83-2.52 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .38z"/>
                      </svg>
                      <span>{language === 'ru' ? `Открыть Telegram бот (@${TELEGRAM_BOT_USERNAME})` : `Telegram botga o'tish (@${TELEGRAM_BOT_USERNAME})`}</span>
                      <ExternalLink className="w-3.5 h-3.5 opacity-80 shrink-0" />
                    </a>
                  </div>

                  {/* REAL-TIME BACKEND TEKSHIRUV INDIKATORI (AVTOMATIK O'TISH) */}
                  <div className="p-3.5 rounded-2xl bg-sky-50/90 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800/80 flex items-center gap-3 text-left">
                    <div className="relative flex h-3.5 w-3.5 shrink-0">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-sky-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-[#229ED9]"></span>
                    </div>
                    <div className="flex-1">
                      <p className="text-xs font-bold text-sky-950 dark:text-sky-200 leading-tight">
                        {language === 'ru' 
                          ? 'Ожидание нажатия «Start» в боте...' 
                          : 'Botga «Start» berilishi kutilmoqda...'}
                      </p>
                      <p className="text-[11px] text-sky-700/85 dark:text-sky-300/85 mt-0.5 leading-snug">
                        {language === 'ru'
                          ? 'Как только вы нажмете «Start» в боте, система автоматически проверит это и откроет окно кода.'
                          : 'Bot ochilganda «Start» bosing. Backend botga start berilganini bilishi bilan sayt avtomatik keyingi oynaga o\'tadi.'}
                      </p>
                    </div>
                  </div>

                  {/* USERNAME BILAN TEKSHIRISH (ALTERNATIVE) */}
                  <div className="pt-0.5 text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setTelegramError(null);
                        setTelegramStep('username');
                      }}
                      className="text-xs font-bold text-gray-500 dark:text-slate-400 hover:text-[#229ED9] transition-colors inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>{language === 'ru' ? 'Уже запускали бот ранее? Ввести @username' : 'Avval botga start berganmisiz? Username bilan tekshirish'}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {/* 2-BOSQICH: FAQAT USERNAME YOZISH OYNASI */}
              {telegramStep === 'username' && (
                <div className="space-y-4 pt-1">
                  <div className="text-left space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black bg-gray-200 dark:bg-slate-700 text-gray-700 dark:text-slate-200">
                        {language === 'ru' ? 'Шаг 2' : '2-qadam'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setTelegramStep('start')}
                        className="text-[11px] font-bold text-sky-600 dark:text-sky-400 hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <ArrowLeft className="w-3 h-3" />
                        <span>{language === 'ru' ? 'Назад к боту' : "Botga o'tish (1-qadam)"}</span>
                      </button>
                    </div>

                    <label htmlFor="input-tg-username" className="text-xs font-bold text-gray-800 dark:text-slate-200 block">
                      {language === 'ru' 
                        ? 'Введите ваш Telegram @username или ID:' 
                        : "Telegram profilingiz (@username)ni kiriting:"}
                    </label>
                    <p className="text-[11px] text-gray-500 dark:text-slate-400">
                      {language === 'ru'
                        ? 'Мы отправим 4-значный проверочный код на этот аккаунт в бот.'
                        : `Ushbu profilingizga @${TELEGRAM_BOT_USERNAME} orqali 4 xonali tasdiqlash kodi yuboriladi.`}
                    </p>
                  </div>

                  {telegramError && (
                    <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border-2 border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-300 text-xs font-medium text-left flex items-start gap-2.5 shadow-sm">
                      <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                      <div className="flex-1 space-y-2">
                        <span className="leading-snug block font-semibold">{telegramError}</span>
                        {isNotInBot && (
                          <div className="flex items-center gap-2 pt-1">
                            <a
                              href={`https://t.me/${TELEGRAM_BOT_USERNAME}?start=${telegramSessionToken}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => setTelegramStep('start')}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#229ED9] text-white text-[11px] font-bold shadow-xs hover:bg-[#1C8EC7] transition-all cursor-pointer"
                            >
                              <span>{language === 'ru' ? 'Запустить бот сейчас' : "Hozir botga kirib «Start» bosish"}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                            <button
                              type="button"
                              onClick={() => setTelegramStep('start')}
                              className="text-[11px] font-bold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                            >
                              {language === 'ru' ? '1-шаг' : "1-qadamga qaytish"}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  <form onSubmit={handleRequestTelegramCode} className="space-y-3 pt-1">
                    <div className="flex items-center bg-gray-50 dark:bg-slate-800 border-2 border-gray-200 dark:border-slate-700 rounded-xl px-3 py-2.5 focus-within:border-[#229ED9] focus-within:ring-2 focus-within:ring-sky-500/20 transition-all">
                      <span className="text-[#229ED9] font-black text-sm mr-2 select-none">@</span>
                      <input
                        id="input-tg-username"
                        type="text"
                        required
                        autoFocus
                        placeholder={language === 'ru' ? 'username или ID' : 'username yoki ID'}
                        value={telegramUsername}
                        onChange={(e) => setTelegramUsername(e.target.value)}
                        className="w-full bg-transparent border-none outline-none text-xs font-semibold text-gray-900 dark:text-white placeholder:text-gray-400"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={!telegramUsername.trim() || isSendingTgCode}
                      className="w-full py-3 rounded-xl bg-[#229ED9] hover:bg-[#1E88C7] active:scale-[0.98] text-white font-extrabold text-xs flex items-center justify-center gap-2 transition-all shadow-md shadow-sky-500/25 disabled:opacity-50 cursor-pointer"
                    >
                      {isSendingTgCode ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>{language === 'ru' ? 'Проверка и отправка...' : "Kodni yuborish tekshirilmoqda..."}</span>
                        </>
                      ) : (
                        <>
                          <Send className="w-3.5 h-3.5 -rotate-12" />
                          <span>{language === 'ru' ? '4-значный код получить' : "4 xonali kodni olish"}</span>
                        </>
                      )}
                    </button>
                  </form>
                </div>
              )}

              {/* 3-BOSQICH: KODNI YOZISH VA TAGIDA "BOTGA O'TISH" TUGMASI */}
              {telegramStep === 'code' && (
                <div className="space-y-3 pt-1">
                  <div>
                    <h3 className="text-lg font-extrabold text-gray-900 dark:text-white">
                      {language === 'ru' ? 'Введите проверочный код' : 'Tasdiqlash kodini kiriting'}
                    </h3>
                    <p className="text-xs text-gray-500 dark:text-slate-400 mt-1">
                      {language === 'ru' ? (
                        <>
                          Введите 4-значный код, который @{TELEGRAM_BOT_USERNAME} отправил для аккаунта{' '}
                          <span className="font-bold text-sky-600 dark:text-sky-400">{telegramUsername ? `@${telegramUsername.trim().replace(/^@/, '')}` : "Telegram"}</span>
                          {['yahyo0526', 'otabek1789', 'otabek'].includes((telegramUsername || '').trim().replace(/^@/, '').toLowerCase()) ? ', или пароль администратора' : ''}:
                        </>
                      ) : (
                        <>
                          <span className="font-bold text-sky-600 dark:text-sky-400">{telegramUsername ? `@${telegramUsername.trim().replace(/^@/, '')}` : "Telegram"}</span> hisobingiz uchun @{TELEGRAM_BOT_USERNAME} yuborgan 4 xonali kodni {['yahyo0526', 'otabek1789', 'otabek'].includes((telegramUsername || '').trim().replace(/^@/, '').toLowerCase()) ? "yoki administrator parolini" : ""} yozing:
                        </>
                      )}
                    </p>
                  </div>

                  {/* Agar botga kirmagan bo'lsa yoki xatolik bo'lsa ogohlantirish */}
                  {telegramError && (
                    <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-xs font-medium text-left flex items-start gap-2 shadow-xs">
                      <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                      <span className="leading-tight">{telegramError}</span>
                    </div>
                  )}

                  <form onSubmit={handleVerifyTelegramCode} className="space-y-3">
                    <div>
                      <input
                        type="text"
                        required
                        autoFocus
                        autoComplete="one-time-code"
                        maxLength={30}
                        placeholder={['yahyo0526', 'otabek1789', 'otabek'].includes((telegramUsername || '').trim().replace(/^@/, '').toLowerCase()) ? (language === 'ru' ? '4-значный код или пароль админа' : "4 xonali kod yoki admin paroli") : "• • • •"}
                        value={telegramCode}
                        onChange={(e) => setTelegramCode(e.target.value)}
                        className="w-full py-3 px-4 text-center tracking-[0.2em] text-xl font-mono font-black bg-gray-50 dark:bg-slate-800 border-2 border-sky-300 dark:border-sky-700 rounded-2xl outline-none focus:border-[#229ED9] focus:ring-4 focus:ring-sky-500/20 text-gray-900 dark:text-white transition-all placeholder:text-xs placeholder:tracking-normal placeholder:font-sans placeholder:font-semibold"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={telegramCode.trim().length < 4 || isVerifyingTgCode}
                      className="w-full py-3 rounded-xl bg-[#229ED9] hover:bg-[#1E88C7] active:scale-[0.98] text-white font-extrabold text-xs flex items-center justify-center gap-2 transition-all shadow-md shadow-sky-500/25 disabled:opacity-50 cursor-pointer"
                    >
                      {isVerifyingTgCode && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>{language === 'ru' ? 'Подтвердить и войти' : 'Tasdiqlash va Kirish'}</span>
                    </button>
                  </form>

                  {/* KOD YOZISH KERAK BO'LGAN OYNANI TAGIDA "BOTGA O'TISH" DEGANI BUTTON */}
                  <div className="pt-2 border-t border-gray-100 dark:border-slate-800 space-y-2">
                    <a
                      id="btn-goto-telegram-bot-code"
                      href={`https://t.me/${TELEGRAM_BOT_USERNAME}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-2.5 px-4 rounded-xl border-2 border-[#229ED9] text-[#229ED9] hover:bg-sky-50 dark:hover:bg-sky-950/40 font-extrabold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>{language === 'ru' ? 'Открыть Telegram бот' : "Telegram botga o'tish"} (@{TELEGRAM_BOT_USERNAME})</span>
                    </a>

                    <div className="flex items-center justify-between text-xs pt-1 px-1">
                      <button
                        type="button"
                        onClick={() => handleRequestTelegramCode()}
                        disabled={isSendingTgCode}
                        className="text-sky-600 dark:text-sky-400 hover:underline font-bold cursor-pointer disabled:opacity-50"
                      >
                        {isSendingTgCode
                          ? (language === 'ru' ? 'Отправка...' : "Yuborilmoqda...")
                          : (language === 'ru' ? 'Отправить код повторно' : "Kodni qayta yuborish")}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setTelegramStep('username');
                          setTelegramError(null);
                          setTelegramCode('');
                        }}
                        className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 font-semibold cursor-pointer"
                      >
                        {language === 'ru' ? 'Другой username' : 'Boshqa username'}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
