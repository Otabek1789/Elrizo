'use client';
import React from 'react';

export const ProductCardSkeleton: React.FC = () => (
  <div className="bg-white rounded-2xl sm:rounded-3xl border border-gray-200/70 shadow-sm flex flex-col justify-between overflow-hidden animate-pulse">
    <div className="w-full aspect-[4/4.2] bg-gray-100 relative">
      <div className="absolute top-2.5 left-2.5 h-4 w-14 bg-gray-200 rounded-md" />
      <div className="absolute top-2.5 right-2.5 flex flex-col gap-1.5">
        <div className="w-7 h-7 rounded-full bg-gray-200" />
        <div className="w-7 h-7 rounded-full bg-gray-200" />
      </div>
    </div>
    <div className="p-3 sm:p-4 space-y-3">
      <div className="space-y-1.5">
        <div className="h-3.5 bg-gray-200 rounded w-11/12" />
        <div className="h-3.5 bg-gray-200 rounded w-3/4" />
        <div className="h-3 bg-gray-100 rounded w-1/3 mt-1" />
      </div>
      <div className="space-y-1.5">
        <div className="h-7 bg-purple-100/70 rounded-xl w-full" />
        <div className="h-4 bg-gray-200 rounded w-1/2" />
      </div>
      <div className="grid grid-cols-2 gap-1.5 sm:gap-2 pt-1">
        <div className="h-8 bg-gray-100 rounded-xl" />
        <div className="h-8 bg-purple-200/70 rounded-xl" />
      </div>
    </div>
  </div>
);

export const ProductGridSkeleton: React.FC<{ count?: number; columnsClass?: string }> = ({
  count = 5,
  columnsClass = 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4',
}) => (
  <div className={columnsClass} aria-hidden="true">
    {Array.from({ length: count }).map((_, idx) => (
      <ProductCardSkeleton key={idx} />
    ))}
  </div>
);
