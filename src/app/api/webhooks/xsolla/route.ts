import { NextResponse } from 'next/server';
import { handleXsollaWebhook, xsollaReply } from '@/lib/server/payments/core';
import { SupabasePaymentStore } from '@/lib/server/payments/store';
import { verifyXsolla, xsollaSandbox } from '@/lib/server/payments/xsolla';
import { getSupabaseAdmin } from '@/lib/server/supabaseAdmin';

const reply = (status: number, body: unknown) =>
  status === 204 ? new NextResponse(null, { status: 204 }) : NextResponse.json(body, { status });

/**
 * POST /api/webhooks/xsolla — signed Xsolla webhooks (Authorization: Signature sha1(body + secret)).
 * 204 = accepted. 400 tells Xsolla to cancel (unknown order, wrong amount). 500 makes Xsolla retry.
 */
export async function POST(req: Request) {
  const secret = process.env.XSOLLA_WEBHOOK_SECRET;
  const db = getSupabaseAdmin();
  if (!secret || !db) return reply(503, { error: { code: 'NOT_CONFIGURED', message: 'Xsolla webhooks are not configured' } });

  const raw = await req.text();
  if (raw.length > 100_000) return reply(413, { error: { code: 'INVALID_PARAMETER', message: 'Payload too large' } });
  const body = verifyXsolla(raw, req.headers.get('authorization'), secret);
  if (!body) return reply(400, { error: { code: 'INVALID_SIGNATURE', message: 'Invalid signature' } });

  try {
    const result = await handleXsollaWebhook(body, new SupabasePaymentStore(db), { sandbox: xsollaSandbox() });
    if (result.outcome === 'amount_mismatch' || result.outcome === 'unknown_payment') {
      console.warn(`xsolla ${String(body.notification_type)}: ${result.outcome}`, result.paymentId ?? '');
    }
    const r = xsollaReply(result.outcome);
    return reply(r.status, r.body);
  } catch (e) {
    console.error('xsolla webhook failed:', e instanceof Error ? e.message : e);
    return reply(500, { error: { code: 'SERVER_ERROR', message: 'Processing failed' } });
  }
}
