import type { Metadata, Viewport } from 'next';
import { Barlow, Barlow_Condensed, Geist_Mono } from 'next/font/google';
import { ServiceWorkerRegister } from '@/components/ServiceWorkerRegister';
import './globals.css';

// Body text: Barlow, a sturdy, slightly sporty sans.
const bodyFont = Barlow({
  variable: '--font-body',
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
});
// Headings and navigation: Barlow Condensed, bold and blocky like the logo lettering.
const displayFont = Barlow_Condensed({
  variable: '--font-display-face',
  subsets: ['latin'],
  weight: ['600', '700', '800'],
});
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'] });

export const metadata: Metadata = {
  title: { default: 'PowerPlan', template: '%s · PowerPlan' },
  description:
    'Build your own workout plan. PowerPlan filters exercises to your goal, equipment and limitations, suggests swaps and tracks your progress.',
  applicationName: 'PowerPlan',
  // Home-screen app on iPhone/iPad (Add to Home Screen). The icon comes from app/apple-icon.png.
  appleWebApp: { capable: true, title: 'PowerPlan', statusBarStyle: 'black' },
};

export const viewport: Viewport = {
  themeColor: '#111113',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html
      lang="en"
      className={`${bodyFont.variable} ${displayFont.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        {children}
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
