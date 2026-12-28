import type { Metadata } from 'next';
import AccountScreen from '@/components/account/AccountScreen';

export const metadata: Metadata = { title: 'Account · Stikaboom' };

export default function Page() {
  return <AccountScreen />;
}
