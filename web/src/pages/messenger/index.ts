import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Messenger',
  description: 'Personal conversations and messages',
};

export { MessengerPage as default } from './ui/MessengerPage';
