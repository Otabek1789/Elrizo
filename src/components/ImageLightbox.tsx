'use client';
import React, { useEffect, useState } from 'react';
import { X, ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from 'lucide-react';
import { useStore } from '../store/useStore';

interface ImageLightboxProps {
  images: string[];
  initialIndex?: number;
  isOpen: boolean;
  onClose: () => void;
  alt?: string;
}

export const ImageLightbox: React.FC<ImageLightboxProps> = ({
  images,
  initialIndex = 0,
  isOpen,
  onClose,
  alt = 'Product preview',
}) => {
  const isRu = useStore((s) => s.language) === 'ru';
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    // Indeks rasmlar sonidan oshib ketmasligi uchun cheklanadi
    const safeIndex = initialIndex >= 0 && initialIndex < images.length ? initialIndex : 0;
    setCurrentIndex(safeIndex);
    setZoomed(false);
  }, [initialIndex, isOpen, images.length]);

  // Ochiq bo'lganda fon sahifa scrollini bloklash
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' && images.length > 1) {
        setCurrentIndex((prev) => (prev + 1) % images.length);
        setZoomed(false);
      }
      if (e.key === 'ArrowLeft' && images.length > 1) {
        setCurrentIndex((prev) => (prev - 1 + images.length) % images.length);
        setZoomed(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, images.length, onClose]);

  if (!isOpen || images.length === 0) return null;

  const activeImg = images[currentIndex] || images[0];

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/90 backdrop-blur-sm flex flex-col justify-between p-4 animate-in fade-in duration-150"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      {/* Top Toolbar */}
      <div
        className="flex items-center justify-between text-white max-w-6xl w-full mx-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="text-xs font-mono font-bold text-white/75 bg-white/10 px-3 py-1.5 rounded-full">
          {currentIndex + 1} / {images.length}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setZoomed((z) => !z)}
            className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
            aria-label={zoomed ? (isRu ? 'Уменьшить' : 'Kichraytirish') : (isRu ? 'Увеличить' : 'Kattalashtirish')}
          >
            {zoomed ? <ZoomOut className="w-5 h-5" /> : <ZoomIn className="w-5 h-5" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-white/10 hover:bg-rose-500/80 text-white transition-colors cursor-pointer"
            aria-label={isRu ? 'Закрыть' : 'Yopish'}
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Image Stage */}
      <div
        className="relative flex-1 flex items-center justify-center max-w-5xl w-full mx-auto overflow-hidden my-3"
        onClick={(e) => e.stopPropagation()}
      >
        {images.length > 1 && (
          <button
            type="button"
            onClick={() => {
              setCurrentIndex((prev) => (prev - 1 + images.length) % images.length);
              setZoomed(false);
            }}
            className="absolute left-2 sm:left-4 z-10 p-2.5 rounded-full bg-white/15 hover:bg-white/30 text-white transition-colors cursor-pointer"
            aria-label={isRu ? 'Предыдущее фото' : 'Oldingi rasm'}
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
        )}

        <div
          onClick={() => setZoomed((z) => !z)}
          className={`max-h-[72vh] max-w-full flex items-center justify-center rounded-2xl bg-white p-3 sm:p-6 shadow-2xl transition-transform duration-300 ${
            zoomed ? 'scale-150 cursor-zoom-out' : 'scale-100 cursor-zoom-in'
          }`}
        >
          <img
            src={activeImg}
            alt={alt}
            onError={(e) => {
              const img = e.currentTarget;
              if (!img.src.endsWith('/products/placeholder.svg')) img.src = '/products/placeholder.svg';
            }}
            className="max-h-[65vh] w-auto object-contain select-none"
          />
        </div>

        {images.length > 1 && (
          <button
            type="button"
            onClick={() => {
              setCurrentIndex((prev) => (prev + 1) % images.length);
              setZoomed(false);
            }}
            className="absolute right-2 sm:right-4 z-10 p-2.5 rounded-full bg-white/15 hover:bg-white/30 text-white transition-colors cursor-pointer"
            aria-label={isRu ? 'Следующее фото' : 'Keyingi rasm'}
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        )}
      </div>

      {/* Thumbnails */}
      {images.length > 1 && (
        <div
          className="flex items-center justify-center gap-2 overflow-x-auto pb-1 max-w-3xl mx-auto"
          onClick={(e) => e.stopPropagation()}
        >
          {images.map((img, idx) => (
            <button
              key={idx}
              type="button"
              aria-label={`${alt} — ${idx + 1}`}
              onClick={() => {
                setCurrentIndex(idx);
                setZoomed(false);
              }}
              className={`w-14 h-14 rounded-xl bg-white p-1 border-2 overflow-hidden shrink-0 transition-all cursor-pointer ${
                idx === currentIndex ? 'border-uzum-primary ring-2 ring-purple-400 scale-105' : 'border-transparent opacity-60 hover:opacity-100'
              }`}
            >
              <img src={img} alt="" className="w-full h-full object-contain" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
