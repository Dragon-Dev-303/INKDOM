import { json } from '@/lib/server/http';
import { syncBankTransfers, verifyWiseWebhook, wiseConfigured } from '@/lib/server/payments/bank';
import { SupabasePaymentStore } from '@/lib/server/payments/store';
import { getSupabaseAdmin } from '@/lib/server/supabaseAdmin';

/**
 * POST /api/webhooks/wise — Wise balance webhooks (balances#update or balances#credit), signed with
 * RSA-SHA256 (X-Signature-SHA256). The event says only that money arrived, so we read the balance
 * statement and match deposits to open bank payments by their reference.
 */
export async function POST(req: Request) {
  const db = getSupabaseAdmin();
  if (!wiseConfigured() || !process.env.WISE_WEBHOOK_PUBLIC_KEY || !db) return json({ error: 'Wise webhooks are not configured' }, 503);

  const raw = await req.text();
  if (raw.length > 50_000) return json({ error: 'Payload too large' }, 413);
  if (!verifyWiseWebhook(raw, req.headers.get('x-signature-sha256'))) return json({ error: 'Invalid signature' }, 400);
  if (req.headers.get('x-test-notification') === 'true') return json({ received: true, test: true });

  let event: { event_type?: string; data?: { transaction_type?: string } };
  try {
    event = JSON.parse(raw);
  } catch {
    return json({ error: 'Invalid JSON' }, 400);
  }
  const type = event.event_type ?? '';
  const isCredit = type === 'balances#credit' || (type === 'balances#update' && event.data?.transaction_type === 'credit');
  if (!isCredit) return json({ received: true, outcome: 'ignored' });

  try {
    const r = await syncBankTransfers(new SupabasePaymentStore(db));
    if (r.wise === 'error') {
      console.error('wise sync failed:', r.error);
      return json({ error: 'Sync failed' }, 500);
    }
    return json({ received: true, credited: r.credited.length });
  } catch (e) {
    console.error('wise webhook failed:', e instanceof Error ? e.message : e);
    return json({ error: 'Processing failed' }, 500);
  }
}
