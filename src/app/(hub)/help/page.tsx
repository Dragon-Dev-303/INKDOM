import type { Metadata } from 'next';
import HelpScreen from '@/components/hub/HelpScreen';

export const metadata: Metadata = { title: 'Help · Stikaboom' };

export default function Page() {
  return <HelpScreen />;
}
