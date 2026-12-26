import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Statistics',
  description: 'Current posts, followers, likes and comments for your account.',
};

export { StatisticsPage as default } from './ui/StatisticsPage';
