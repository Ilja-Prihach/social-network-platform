import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Reset Password',
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
  description: 'Password reset page',
};

export { CreatePasswordPage as default } from './ui/CreatePasswordPage';
