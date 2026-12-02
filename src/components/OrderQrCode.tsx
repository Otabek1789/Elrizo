'use client';
import React, { useMemo } from 'react';

interface OrderQrCodeProps {
  value: string;
  size?: number;
  label?: string;
}

const SIZE = 21;

function isFinderCell(r: number, c: number): boolean | null {
  const corners: Array<[number, number]> = [
    [0, 0],
    [0, SIZE - 7],
    [SIZE - 7, 0],
  ];
  for (const [sr, sc] of corners) {
    if (r >= sr && r < sr + 7 && c >= sc && c < sc + 7) {
      const lr = r - sr;
      const lc = c - sc;
      if (lr === 0 || lr === 6 || lc === 0 || lc === 6) return true;
      if (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4) return true;
      return false;
    }
    // 1-cell quiet separator around finder pattern
    if (r >= sr - 1 && r <= sr + 7 && c >= sc - 1 && c <= sc + 7) {
      return false;
    }
  }
  return null;
}

/**
 * Deterministic SVG QR-style matrix generated offline from order contract/ID.
 */
export const OrderQrCode: React.FC<OrderQrCodeProps> = ({ value, size = 128, label }) => {
  const matrix = useMemo(() => {
    let seed = 2166136261;
    for (let i = 0; i < value.length; i++) {
      seed ^= value.charCodeAt(i);
      seed = Math.imul(seed, 16777619);
    }

    const nextBit = (idx: number) => {
      let x = seed ^ (idx * 0x9e3779b9);
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      return (x & 1) === 1;
    };

    const grid: boolean[][] = [];
    for (let r = 0; r < SIZE; r++) {
      const row: boolean[] = [];
      for (let c = 0; c < SIZE; c++) {
        const finder = isFinderCell(r, c);
        if (finder !== null) {
          row.push(finder);
        } else if (r === 6 || c === 6) {
          row.push((r + c) % 2 === 0);
        } else {
          row.push(nextBit(r * SIZE + c + 17));
        }
      }
      grid.push(row);
    }
    return grid;
  }, [value]);

  return (
    <div className="inline-flex flex-col items-center gap-1.5 bg-white p-2.5 rounded-2xl border border-gray-200 shadow-xs">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${SIZE + 2} ${SIZE + 2}`}
        role="img"
        aria-label={label || `QR ${value}`}
        className="block rounded-lg"
      >
        <rect x={0} y={0} width={SIZE + 2} height={SIZE + 2} fill="#FFFFFF" />
        {matrix.map((row, r) =>
          row.map((filled, c) =>
            filled ? (
              <rect
                key={`${r}-${c}`}
                x={c + 1}
                y={r + 1}
                width={1}
                height={1}
                rx={0.18}
                fill="#111827"
              />
            ) : null
          )
        )}
      </svg>
      {label && (
        <span className="text-[10px] font-mono font-black text-gray-800 tracking-wider">
          {label}
        </span>
      )}
    </div>
  );
};
