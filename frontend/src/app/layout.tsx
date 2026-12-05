import type { Metadata } from 'next';
import { Oswald, Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { RadioProvider } from '@/contexts/RadioContext';

const oswald = Oswald({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-display',
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-body',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-mono',
});

export const metadata: Metadata = {
  title: 'Underground 027 — Tattoo Studio, Barbearia & Cultura Urbana',
  description:
    'Casa de tatuagem autoral, barbearia de precisão, cultura urbana e rádio ao vivo em um só endereço.',
  keywords: ['tattoo', 'tatuagem', 'barbearia', 'barber', 'underground 027', 'estúdio'],
  openGraph: {
    title: 'Underground 027 — Tattoo Studio, Barbearia & Cultura Urbana',
    description: 'Arte na pele, precisão no corte e som autoral.',
    type: 'website',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="pt-BR"
      className={`${oswald.variable} ${plusJakarta.variable} ${jetbrainsMono.variable}`}
    >
      <body>
        <RadioProvider>{children}</RadioProvider>
      </body>
    </html>
  );
}
