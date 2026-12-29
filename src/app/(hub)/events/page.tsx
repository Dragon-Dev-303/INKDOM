import type { Metadata } from 'next';
import EventsScreen from '@/components/hub/EventsScreen';

export const metadata: Metadata = { title: 'Events · Stikaboom' };

export default function Page() {
  return <EventsScreen />;
}
