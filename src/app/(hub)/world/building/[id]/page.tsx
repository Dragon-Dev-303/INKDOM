import type { Metadata } from 'next';
import { Suspense } from 'react';
import BuildingScreen from '@/components/hub/BuildingScreen';
import { Loading } from '@/components/hub/ui';
import { worldDef } from '@/meta/world';

export const metadata: Metadata = { title: 'Building · Stikaboom' };

type Params = Promise<{ id: string }>;

/** Prerender every known id (cacheComponents needs at least one); unknown ids render on demand. */
export async function generateStaticParams() {
  const ids = worldDef('prime')!.buildings.map((b) => b.id);
  return ids.map((id) => ({ id }));
}

async function FromParams({ params }: { params: Params }) {
  const { id } = await params;
  return <BuildingScreen id={decodeURIComponent(id)} />;
}

export default function Page({ params }: { params: Params }) {
  return (
    <Suspense fallback={<div className="hub-page"><Loading /></div>}>
      <FromParams params={params} />
    </Suspense>
  );
}
