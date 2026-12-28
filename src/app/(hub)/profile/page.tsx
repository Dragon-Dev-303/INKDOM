import type { Metadata } from 'next';
import ProfileScreen from '@/components/hub/ProfileScreen';

export const metadata: Metadata = { title: 'Profile · Stikaboom' };

export default function Page() {
  return <ProfileScreen />;
}
