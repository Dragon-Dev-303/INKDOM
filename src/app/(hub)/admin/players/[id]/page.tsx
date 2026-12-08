import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import PlayerDetail from '@/components/admin/PlayerDetail';
import { Loading } from '@/components/hub/ui';
import { UUID_RE } from '@/lib/admin/rules';
import { getAdminUser } from '@/lib/server/admin/access';

export const metadata: Metadata = { title: 'Player · Admin · Inkdom', robots: { index: false, follow: false } };

type Params = Promise<{ id: string }>;

async function Gate({ params }: { params: Params }) {
  const [admin, { id }] = await Promise.all([getAdminUser(), params]);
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
