'use client';
import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Send, MessageCircle, X } from 'lucide-react';
import { useStore } from '../store/useStore';

export const TelegramFloatingButton: React.FC = () => {
  const [showTooltip, setShowTooltip] = useState(false);
  const language = useStore((s) => s.language);

  return (
    <div className="fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-40 flex items-center gap-2">
      {/* Tooltip Popup */}
      <AnimatePresence>
        {showTooltip && (
          <motion.div
            initial={{ opacity: 0, x: 10, scale: 0.95 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 10, scale: 0.95 }}
            transition={{ duration: 0.15 }}
            className="hidden sm:flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-white text-gray-800 shadow-xl border border-sky-200 text-xs font-bold"
          >
            <span className="w-2 h-2 rounded-full bg-sky-500" />
            <span>
              {language === 'ru' 
                ? 'Наш Telegram-бот: @elrizo_bot' 
                : 'Bizning Telegram bot: @elrizo_bot'}
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Action Button */}
      <a
        href="https://t.me/elrizo_bot"
        target="_blank"
        rel="noopener noreferrer"
        onMouseEnter={() => setShowTooltip(true)}
        onMouseLeave={() => setShowTooltip(false)}
        className="relative p-3.5 sm:p-4 rounded-full bg-gradient-to-tr from-[#229ED9] via-[#2AABEE] to-[#39b7f5] text-white shadow-xl shadow-sky-500/35 hover:shadow-sky-500/50 flex items-center justify-center border-2 border-white/50 cursor-pointer group transition-all duration-200 hover:scale-105 hover:-translate-y-0.5 active:scale-95"
        title="Telegram Bot: @elrizo_bot"
        aria-label={language === 'ru' ? 'Наш Telegram-бот: @elrizo_bot' : 'Bizning Telegram bot: @elrizo_bot'}
      >
        {/* Online indicator dot */}
        <span className="absolute -top-0.5 -right-0.5 flex h-3 w-3">
          <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-400 border-2 border-white" />
        </span>

        {/* Telegram paper plane icon */}
        <Send className="w-5 h-5 -rotate-12 group-hover:scale-110 transition-transform" />
      </a>
    </div>
  );
};
