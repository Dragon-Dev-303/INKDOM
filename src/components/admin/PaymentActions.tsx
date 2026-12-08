'use client';

import { useState } from 'react';
import { fmtNum } from '../hub/format';
import { paymentActions, type PaymentActionDef } from '@/lib/admin/rules';
import { adminPost, type PaymentRow } from './api';
import { ConfirmDialog, fmtUsd } from './shared';

/** Action buttons for one payment + their confirm dialog. Shared by the payments tab and player page. */
export function PaymentActions({ payment, stripeApi, onDone }: { payment: PaymentRow; stripeApi: boolean; onDone: (text: string) => void }) {
  const [open, setOpen] = useState<PaymentActionDef | null>(null);
  const actions = paymentActions(payment, { stripeApi });
  if (actions.length === 0) return <span className="muted small">—</span>;
  return (
    <>
      <div className="hub-row adm-actions">
        {actions.map((a) => (
          <button key={a.id} className={`btn small ${a.danger ? 'adm-danger' : ''}`} onClick={() => setOpen(a)}>{a.label}</button>
        ))}
      </div>
      {open && (
        <ConfirmDialog
          title={`${open.label}?`}
          danger={open.danger}
          confirmLabel={open.label}
          effect={
            <>
              <p><strong>{fmtUsd(payment.amount_cents)}</strong> · ◆ {fmtNum(payment.points)} points · {payment.provider} · {payment.status}</p>
              <p>{open.effect}</p>
            </>
          }
          note={open.needsNote ? { label: 'Reason', required: true, placeholder: open.id === 'credit' ? 'Confirmed in Stripe: pi_…' : 'Customer request #123' } : undefined}
          onConfirm={async (note) => {
            const r = await adminPost<Record<string, unknown>>(`/api/admin/payments/${payment.id}`, { action: open.id, note });
            if (!r.ok) return r.error;
            const d = r.data;
            onDone(
              open.id === 'refund'
                ? d.providerRefund ? `Refunded through Stripe (${String(d.providerRefund)}); points removed.` : 'Points removed. Return the money in the provider dashboard.'
                : open.id === 'credit' ? (d.credited ? `Credited. New balance ◆ ${fmtNum(Number(d.balance ?? 0))}.` : 'Already credited earlier: nothing changed.')
                : d.changed ? 'Payment closed.' : 'Nothing changed (status moved on meanwhile).',
            );
            return null;
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}
