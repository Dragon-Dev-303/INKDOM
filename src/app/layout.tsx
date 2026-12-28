import type { Metadata, Viewport } from 'next';
import { AccountProvider } from '@/lib/account/AccountContext';
import Intro from '@/components/fx/Intro';
import { INTRO_SCRIPT } from '@/components/fx/introStore';
import MenuFx from '@/components/fx/MenuFx';
import { bodyFont, displayFont } from './fonts';
import './globals.css';

export const metadata: Metadata = {
  title: 'Stikaboom',
  description: 'Stickman building sieges: fight as a boss, command a squad, capture the rooftop flag. Local and online.',
};

export const viewport: Viewport = {
  themeColor: '#0d0f15',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${displayFont.variable} ${bodyFont.variable}`} suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: INTRO_SCRIPT }} />
        <AccountProvider><Intro />{children}</AccountProvider>
        <MenuFx />
      </body>
    </html>
  );
}
