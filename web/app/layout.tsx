import type { PropsWithChildren } from 'react';
import type { Metadata } from 'next';
import { THEME_BOOTSTRAP } from '@/shared/lib/theme/preference';

export const metadata: Metadata = {
  title: 'Social Network',
  description: 'Social Network AI',
};

export default function RootLayout({ children }: PropsWithChildren) {
  return (
    <html lang="en" data-web-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
