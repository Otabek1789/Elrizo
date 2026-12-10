import React, { Suspense } from 'react';
import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import Script from 'next/script';
import { Analytics } from '@vercel/analytics/next';
import { ClientLayout } from '@/components/ClientLayout';
import '@/index.css';

const inter = Inter({
  subsets: ['latin', 'cyrillic'],
  display: 'swap',
  variable: '--font-inter',
});


export const metadata: Metadata = {
  metadataBase: new URL('https://elrizonasiya.vercel.app'),
  verification: {
    google: 'A7cQcwhLON-3ImF-jSMHe-sxJwha-QZvrW5oqxoHCa4',
  },
  title: {
    default: 'ELRIZO - Siz rozi — biz rozi! | 0-0-12 Halol Nasiya Savdo',
    template: '%s | ELRIZO',
  },
  description: "ELRIZO NASIYA SAVDO — 0-0-12 Halol va qulay nasiya savdo do'koni. O'zbekiston bo'ylab 24 soatda bepul yetkazib berish va 1 yillik rasmiy kafolat.",
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'ELRIZO',
  },
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/favicon.png', type: 'image/png' },
    ],
  },
  openGraph: {
    title: 'ELRIZO - Siz rozi — biz rozi! | 0-0-12 Halol Nasiya Savdo',
    description: "0% Boshlang'ich to'lov, 0% ustama bilan 12 oygacha halol nasiya savdo.",
    url: 'https://elrizonasiya.vercel.app',
    siteName: 'ELRIZO Nasiya Savdo',
    locale: 'uz_UZ',
    type: 'website',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#7000FF',
};

const themeInitScript = `
  try {
    document.documentElement.classList.remove('dark');
    const stored = localStorage.getItem('elrizo_store_v3') || localStorage.getItem('elrizo_nasiya_storage');
    if (stored) {
      const parsed = JSON.parse(stored);
      if (parsed?.state) {
        parsed.state.theme = 'light';
        if (parsed.state.language === 'en') {
          parsed.state.language = 'uz';
        }
        if (parsed.state.language) {
          document.documentElement.lang = parsed.state.language;
        }
        localStorage.setItem('elrizo_store_v3', JSON.stringify(parsed));
      }
    }
  } catch (e) {}
`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="uz" className={inter.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="bg-[#F8F9FA] text-[#1F2937] font-sans antialiased selection:bg-purple-200 selection:text-purple-900">
        <Script
          src="https://telegram.org/js/telegram-web-app.js"
          strategy="beforeInteractive"
        />
        <Suspense fallback={null}>
          <ClientLayout>{children}</ClientLayout>
        </Suspense>
        <Analytics />
      </body>
    </html>
  );
}

