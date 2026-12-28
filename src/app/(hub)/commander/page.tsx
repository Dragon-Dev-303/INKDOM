import type { Metadata } from 'next';
import CommanderScreen from '@/components/hub/CommanderScreen';

export const metadata: Metadata = { title: 'Commander · Stikaboom' };

export default function Page() {
  return <CommanderScreen />;
}
