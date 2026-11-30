import type { Metadata } from 'next';
import { ProfileDetailsPage } from './ui/ProfileDetailsPage';

export function generateMetadata(): Metadata {
  return {
    title: 'Profile',
    robots: { index: false, follow: false },
  };
}

export default ProfileDetailsPage;
