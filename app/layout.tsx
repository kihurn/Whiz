import type { Metadata, Viewport } from 'next';
import { Nunito, Plus_Jakarta_Sans } from 'next/font/google';
import { SwRegister } from '@/components/sw-register';
import { ART } from '@/lib/art';
import './globals.css';

const nunito = Nunito({ subsets: ['latin'], variable: '--font-nunito' });
const jakarta = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--font-jakarta' });

export const metadata: Metadata = {
  title: 'Whiz',
  description: 'A study app built as a study path',
  appleWebApp: { capable: true, title: 'Whiz', statusBarStyle: 'default' },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, maximumScale: 1, userScalable: false, viewportFit: 'cover', themeColor: '#FAF9F5' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${nunito.variable} ${jakarta.variable} h-full antialiased`}>
      <body className="mx-auto flex w-full max-w-[420px] flex-col desk:max-w-none">
        {/* Gradients for all art. Zero size, never display:none, or every reference breaks. */}
        <svg width="0" height="0" className="absolute" aria-hidden="true">
          <defs dangerouslySetInnerHTML={{ __html: ART.defs }} />
        </svg>
        {children}
        <SwRegister />
      </body>
    </html>
  );
}
