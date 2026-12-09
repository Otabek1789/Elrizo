'use client';
import React from 'react';
import { useLocation, useNavigate, Link } from '@/lib/navigation';
import { motion } from 'framer-motion';
import { 
  Home, 
  LayoutGrid, 
  Heart, 
  ShoppingCart,
  User as UserIcon
} from 'lucide-react';
import { useStore } from '../store/useStore';
import { formatPrice } from '../utils/calculator';
import { useTranslation } from '../utils/translations';

export const MobileBottomNav: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { 
    favorites, 
    cart, 
    user,
    openCart, 
    getCartItemsCount,
    getCartTotal
  } = useStore();
  const { t, language } = useTranslation();

  const cartCount = getCartItemsCount();
  const cartTotal = getCartTotal();
  const favoritesCount = favorites.length;

  const currentPath = location.pathname;
  const isCatalogPath = currentPath.startsWith('/catalog') || currentPath.startsWith('/products');

  return (
    <nav 
      aria-label={language === 'ru' ? 'Нижняя мобильная навигация' : 'Mobil pastki navigatsiya'}
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border-t border-gray-200 dark:border-slate-800 shadow-[0_-4px_20px_rgba(0,0,0,0.06)] px-2 py-1.5 transition-colors"
      style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 6px)' }}
    >
      <div className="grid grid-cols-5 items-center gap-1 max-w-md mx-auto">
        {/* 1. Asosiy (Home) */}
        <Link
          to="/"
          className={`flex flex-col items-center justify-center py-1 px-1 rounded-xl transition-all ${
            currentPath === '/' 
              ? 'text-uzum-primary dark:text-purple-400 font-extrabold' 
              : 'text-gray-500 dark:text-gray-400 font-medium hover:text-gray-900 dark:hover:text-white'
          }`}
        >
          <div className="relative">
            <Home className={`w-5 h-5 ${currentPath === '/' ? 'stroke-[2.5]' : 'stroke-2'}`} />
            {currentPath === '/' && (
              <motion.div 
                layoutId="bottomNavIndicator"
                className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-uzum-primary dark:bg-purple-400"
              />
            )}
          </div>
          <span className="text-[10px] mt-1 tracking-tight truncate">
            {t('home')}
          </span>
        </Link>

        {/* 2. Katalog */}
        <Link
          to="/catalog"
          className={`flex flex-col items-center justify-center py-1 px-1 rounded-xl transition-all ${
            currentPath.startsWith('/catalog') || currentPath.startsWith('/products')
              ? 'text-uzum-primary dark:text-purple-400 font-extrabold' 
              : 'text-gray-500 dark:text-gray-400 font-medium hover:text-gray-900 dark:hover:text-white'
          }`}
        >
          <div className="relative">
            <LayoutGrid className={`w-5 h-5 ${isCatalogPath ? 'stroke-[2.5]' : 'stroke-2'}`} />
            {isCatalogPath && (
              <motion.div 
                layoutId="bottomNavIndicator"
                className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-uzum-primary dark:bg-purple-400"
              />
            )}
          </div>
          <span className="text-[10px] mt-1 tracking-tight truncate">
            {t('catalog')}
          </span>
        </Link>

        {/* 3. Sevimlilar (Favorites) */}
        <Link
          to="/favorites"
          className={`flex flex-col items-center justify-center py-1 px-1 rounded-xl transition-all ${
            currentPath === '/favorites' 
              ? 'text-uzum-primary dark:text-purple-400 font-extrabold' 
              : 'text-gray-500 dark:text-gray-400 font-medium hover:text-gray-900 dark:hover:text-white'
          }`}
          title={t('favorites')}
        >
          <div className="relative">
            <Heart className={`w-5 h-5 ${currentPath === '/favorites' ? 'fill-rose-500 text-rose-500 stroke-[2.5]' : (favoritesCount > 0 ? 'fill-rose-500 text-rose-500 stroke-2' : 'stroke-2')}`} />
            {favoritesCount > 0 && (
              <span className="absolute -top-1.5 -right-2 min-w-[15px] h-[15px] px-0.5 bg-rose-500 text-white text-[9px] font-black rounded-full flex items-center justify-center shadow-xs">
                {favoritesCount}
              </span>
            )}
            {currentPath === '/favorites' && (
              <motion.div 
                layoutId="bottomNavIndicator"
                className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-uzum-primary dark:bg-purple-400"
              />
            )}
          </div>
          <span className="text-[10px] mt-1 tracking-tight truncate">
            {t('favorites')}
          </span>
        </Link>

        {/* 4. Savat (Cart) */}
        <Link
          to="/cart"
          className={`flex flex-col items-center justify-center py-1 px-1 rounded-xl transition-all ${
            currentPath === '/cart'
              ? 'text-uzum-primary dark:text-purple-400 font-extrabold'
              : 'text-gray-700 dark:text-gray-300 font-medium hover:text-uzum-primary dark:hover:text-purple-300'
          } relative group`}
          title={t('cart')}
        >
          <div className="relative">
            <ShoppingCart className={`w-5 h-5 ${currentPath === '/cart' ? 'stroke-[2.5]' : 'stroke-2'} group-active:scale-95 transition-transform`} />
            {cartCount > 0 && (
              <span className="absolute -top-1.5 -right-2 min-w-[15px] h-[15px] px-0.5 bg-uzum-primary text-white text-[9px] font-black rounded-full flex items-center justify-center shadow-xs">
                {cartCount}
              </span>
            )}
            {currentPath === '/cart' && (
              <motion.div 
                layoutId="bottomNavIndicator"
                className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-uzum-primary dark:bg-purple-400"
              />
            )}
          </div>
          <span className="text-[10px] mt-1 tracking-tight truncate font-bold">
            {cartTotal > 0 ? formatPrice(cartTotal, false, language) : t('cart')}
          </span>
        </Link>

        {/* 5. Kirish / Profil (User / Login Tab) */}
        <Link
          to={user ? (user.isAdmin ? '/admin' : '/profile') : '/login'}
          className={`flex flex-col items-center justify-center py-1 px-1 rounded-xl transition-all ${
            currentPath === '/login' || currentPath === '/auth' || currentPath === '/profile' || currentPath.startsWith('/admin')
              ? 'text-uzum-primary dark:text-purple-400 font-extrabold' 
              : 'text-gray-500 dark:text-gray-400 font-medium hover:text-gray-900 dark:hover:text-white'
          }`}
          title={user ? t('myProfile') : t('enter')}
        >
          <div className="relative">
            <UserIcon className={`w-5 h-5 ${(currentPath === '/login' || currentPath === '/profile' || currentPath.startsWith('/admin')) ? 'stroke-[2.5]' : 'stroke-2'}`} />
            {(currentPath === '/login' || currentPath === '/profile' || currentPath.startsWith('/admin')) && (
              <motion.div 
                layoutId="bottomNavIndicator"
                className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-uzum-primary dark:bg-purple-400"
              />
            )}
            {!user && (
              <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-uzum-primary dark:bg-purple-400 animate-pulse" />
            )}
          </div>
          <span className={`text-[10px] mt-1 tracking-tight truncate font-bold ${!user ? 'text-uzum-primary dark:text-purple-300' : ''}`}>
            {user ? t('myProfile') : t('enter')}
          </span>
        </Link>
      </div>
    </nav>
  );
};
