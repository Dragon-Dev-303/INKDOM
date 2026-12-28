import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';
import PlayerDetail from '@/components/admin/PlayerDetail';
import { Loading } from '@/components/hub/ui';
import { UUID_RE } from '@/lib/admin/rules';
import { getStaffUser } from '@/lib/server/admin/access';

export const metadata: Metadata = { title: 'Player · Admin · Stikaboom', robots: { index: false, follow: false } };

type Params = Promise<{ id: string }>;

async function Gate({ params }: { params: Params }) {
  await connection(); // never rendered ahead of time
  const [admin, { id }] = await Promise.all([getStaffUser(), params]);
  const userId = decodeURIComponent(id);
  if (!admin || !UUID_RE.test(userId)) notFound();
  return <PlayerDetail id={userId.toLowerCase()} />;
}

export default function Page({ params }: { params: Params }) {
  return (
    <Suspense fallback={<div className="hub-page"><Loading /></div>}>
      <Gate params={params} />
    </Suspense>
  );
}
