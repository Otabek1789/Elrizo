// Telegram Web App SDK Helper

declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        ready: () => void;
        expand: () => void;
        close: () => void;
        enableClosingConfirmation: () => void;
        disableClosingConfirmation: () => void;
        isExpanded: boolean;
        viewportHeight: number;
        viewportStableHeight: number;
        headerColor: string;
        backgroundColor: string;
        setHeaderColor: (color: string) => void;
        setBackgroundColor: (color: string) => void;
        platform: string;
        version?: string;
        isVersionAtLeast?: (version: string) => boolean;
        initData: string;
        initDataUnsafe?: {
          query_id?: string;
          user?: {
            id: number;
            first_name: string;
            last_name?: string;
            username?: string;
            language_code?: string;
            photo_url?: string;
          };
          auth_date?: string;
          hash?: string;
        };
        MainButton: {
          text: string;
          color: string;
          textColor: string;
          isVisible: boolean;
          isActive: boolean;
          isProgressVisible: boolean;
          setText: (text: string) => void;
          onClick: (callback: () => void) => void;
          offClick: (callback: () => void) => void;
          show: () => void;
          hide: () => void;
          enable: () => void;
          disable: () => void;
          showProgress: (leaveActive?: boolean) => void;
          hideProgress: () => void;
        };
        BackButton: {
          isVisible: boolean;
          onClick: (callback: () => void) => void;
          offClick: (callback: () => void) => void;
          show: () => void;
          hide: () => void;
        };
        HapticFeedback: {
          impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
          notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
          selectionChanged: () => void;
        };
        openLink: (url: string) => void;
        openTelegramLink: (url: string) => void;
        showAlert: (message: string, callback?: () => void) => void;
        showConfirm: (message: string, callback?: (confirmed: boolean) => void) => void;
      };
    };
  }
}

export function isInsideTelegram(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.Telegram?.WebApp?.initData ||
    (window.Telegram?.WebApp?.platform && window.Telegram?.WebApp?.platform !== 'unknown')
  );
}

/** Telegram imzolagan initData satri — server buyurtma egasini shu orqali tekshiradi */
export function getTelegramInitData(): string {
  if (typeof window === 'undefined') return '';
  return window.Telegram?.WebApp?.initData || '';
}

export function getTelegramWebAppUser() {
  if (typeof window === 'undefined') return null;
  return window.Telegram?.WebApp?.initDataUnsafe?.user || null;
}

export function initTelegramWebApp() {
  if (typeof window === 'undefined') return;
  try {
    const tg = window.Telegram?.WebApp;
    if (tg) {
      tg.ready();
      tg.expand();
      try {
        tg.setHeaderColor('#640199');
        tg.setBackgroundColor('#f8fafc');
      } catch {}
    }
  } catch (err) {
    console.warn("Telegram WebApp init warning:", err);
  }
}

/**
 * showAlert/showConfirm faqat Telegram ichida va Bot API 6.2+ da ishlaydi.
 * Oddiy brauzerda (skript yuklangan, lekin Telegram yo'q) ular "WebAppMethodUnsupported" xatosini tashlaydi.
 */
function canUseTgPopups(): boolean {
  if (typeof window === 'undefined') return false;
  const tg = window.Telegram?.WebApp;
  if (!tg || !tg.initData) return false;
  try {
    return typeof tg.isVersionAtLeast === 'function' ? tg.isVersionAtLeast('6.2') : true;
  } catch {
    return false;
  }
}

/** Telegram native alert; ishlamasa false qaytaradi (chaqiruvchi o'zi fallback ko'rsatadi) */
export function tgAlert(message: string): boolean {
  if (!canUseTgPopups()) return false;
  try {
    window.Telegram!.WebApp!.showAlert(message);
    return true;
  } catch {
    // Masalan, boshqa popup ochiq bo'lsa "WebAppPopupOpened" xatosi
    return false;
  }
}

/** Telegram native tasdiqlash oynasi; Telegram tashqarisida window.confirm ishlatiladi */
export function tgConfirm(message: string): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (canUseTgPopups()) {
    return new Promise((resolve) => {
      try {
        window.Telegram!.WebApp!.showConfirm(message, (confirmed) => resolve(Boolean(confirmed)));
      } catch {
        resolve(window.confirm(message));
      }
    });
  }
  return Promise.resolve(window.confirm(message));
}

export function tgHaptic(type: 'light' | 'medium' | 'heavy' | 'success' | 'error' = 'light') {
  if (typeof window === 'undefined') return;
  try {
    const haptic = window.Telegram?.WebApp?.HapticFeedback;
    if (!haptic) return;

    if (type === 'success' || type === 'error') {
      haptic.notificationOccurred(type);
    } else {
      haptic.impactOccurred(type);
    }
  } catch {}
}
