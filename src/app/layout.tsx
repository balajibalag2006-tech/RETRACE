import type { Metadata, Viewport } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import './globals.css';
import { ServiceWorkerRegister } from '@/components/pwa/ServiceWorkerRegister';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'RETRACE — Universal Digital Trace & History Intelligence Platform',
  description: 'Reconstruct what happened. Connect authorized sources, preserve cryptographic evidence, discover relationships, and reconstruct digital history with permission-first provenance.',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: '/favicon.ico',
    apple: '/icons/icon-192.png',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'RETRACE',
  },
};

export const viewport: Viewport = {
  themeColor: '#090b10',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} dark h-full antialiased`}>
      <body className="min-h-full bg-[#08090d] text-[#f3f4f6] flex flex-col font-sans selection:bg-emerald-500/20 selection:text-emerald-200">
        <ServiceWorkerRegister />
        {children}
      </body>
    </html>
  );
}

