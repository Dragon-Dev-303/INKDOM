import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';
import AdminScreen from '@/components/admin/AdminScreen';
import { Loading } from '@/components/hub/ui';
import { getStaffUser } from '@/lib/server/admin/access';

export const metadata: Metadata = { title: 'Admin · Stikaboom', robots: { index: false, follow: false } };

/** Server-side gate: non-admins get the 404 page, so the panel is not advertised. */
async function Gate() {
  await connection(); // never rendered ahead of time
  const admin = await getStaffUser();
  if (!admin) notFound();
  return <AdminScreen adminEmail={admin.email} role={admin.role} />;
}

export default function Page() {
  return (
    <Suspense fallback={<div className="hub-page"><Loading /></div>}>
      <Gate />
    </Suspense>
  );
}
