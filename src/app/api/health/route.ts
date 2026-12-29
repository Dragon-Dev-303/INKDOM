import { connection, NextResponse } from 'next/server';
import { BUILD_VERSION } from '@/game/config/tuning';
import { authConfigured } from '@/lib/server/auth';
import { wiseConfigured } from '@/lib/server/payments/bank';
import { configuredProviders } from '@/lib/server/payments/checkout';
import { getSupabase } from '@/lib/server/supabase';
import { getSupabaseAdmin } from '@/lib/server/supabaseAdmin';
import { vpnCheckOn } from '@/lib/server/visit';

/** GET /api/health — deployment check. Reports which features are configured, never the values. */
export async function GET() {
  await connection();
  const flag = (b: boolean) => (b ? 'configured' : 'not-configured');
  const p = configuredProviders();
  return NextResponse.json({
    ok: true,
    version: BUILD_VERSION,
    storage: flag(Boolean(getSupabase())),
    auth: flag(authConfigured()),
    wallet: flag(Boolean(getSupabaseAdmin())),
    vpnCheck: flag(vpnCheckOn()),
    payments: {
      xsolla: flag(p.xsolla),
      stripe: flag(p.stripe),
      paypal: flag(p.paypal),
      crypto: flag(p.nowpayments),
      bank: flag(p.bank),
      wiseAutoMatch: flag(wiseConfigured()),
    },
  });
}
