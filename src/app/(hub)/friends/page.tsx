import type { Metadata } from 'next';
import FriendsScreen from '@/components/hub/FriendsScreen';

export const metadata: Metadata = { title: 'Invite friends · Inkdom' };

export default function Page() {
  return <FriendsScreen />;
}
