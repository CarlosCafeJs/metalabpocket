import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import './desktop-sync.css';
import './presentations.css';
import './class-files.css';
import './gameflows.css';
import './gameflows-neobrutalist.css';
import './neopop.css';

export const metadata: Metadata = {
  title: {
    default: 'CaféFlow Lab',
    template: '%s · CaféFlow Lab'
  },
  applicationName: 'CaféFlow Lab',
  description: 'Ambiente educacional protegido para aprender fazendo, com atividades, simuladores e colaboração por turma.',
  icons: { icon: '/branding/cafeflow-logo-neon.png' }
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#4930F4'
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
