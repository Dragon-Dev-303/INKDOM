import type { Metadata } from 'next';
import TutorialScreen from '@/components/hub/TutorialScreen';

export const metadata: Metadata = { title: 'Training · Stikaboom' };

export default function Page() {
  return <TutorialScreen />;
}
