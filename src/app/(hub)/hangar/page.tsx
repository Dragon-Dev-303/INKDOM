import type { Metadata } from 'next';
import HangarScreen from '@/components/hub/HangarScreen';

export const metadata: Metadata = { title: 'Bot hangar · Stikaboom' };

export default function Page() {
  return <HangarScreen />;
}
