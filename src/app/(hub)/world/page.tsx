import type { Metadata } from 'next';
import WorldScreen from '@/components/hub/WorldScreen';

export const metadata: Metadata = { title: 'World map · Stikaboom' };

export default function Page() {
  return <WorldScreen />;
}
