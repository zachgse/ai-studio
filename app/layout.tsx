import { Dela_Gothic_One, M_PLUS_Rounded_1c } from 'next/font/google';
import type { Metadata } from 'next';
import './globals.css';

const disp = Dela_Gothic_One({ weight: '400', preload: false, variable: '--fd', display: 'swap' });
const body = M_PLUS_Rounded_1c({ weight: ['500', '700', '800'], preload: false, variable: '--fb', display: 'swap' });

export const metadata: Metadata = {
  title: 'Claude Studio',
  description: 'A local UI for Claude Code, with Weeblet as your single agent.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${disp.variable} ${body.variable}`}>
      <body>{children}</body>
    </html>
  );
}
