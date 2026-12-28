import type { Metadata } from 'next';
import HubHome from '@/components/hub/HubHome';

export const metadata: Metadata = { title: 'Stikaboom' };

export default function Page() {
  return <HubHome />;
}
