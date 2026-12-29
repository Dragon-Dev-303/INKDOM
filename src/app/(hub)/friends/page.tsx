import type { Metadata } from 'next';
import FriendsScreen from '@/components/hub/FriendsScreen';

export const metadata: Metadata = { title: 'Invite friends · Stikaboom' };

export default function Page() {
  return <FriendsScreen />;
}
