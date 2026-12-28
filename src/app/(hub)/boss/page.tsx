import type { Metadata } from 'next';
import BossScreen from '@/components/hub/BossScreen';

export const metadata: Metadata = { title: 'Boss editor · Stikaboom' };

export default function Page() {
  return <BossScreen />;
}
