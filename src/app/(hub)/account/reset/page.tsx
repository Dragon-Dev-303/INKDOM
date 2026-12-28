import type { Metadata } from 'next';
import ResetPassword from '@/components/account/ResetPassword';

export const metadata: Metadata = { title: 'Reset password · Stikaboom' };

export default function Page() {
  return <ResetPassword />;
}
