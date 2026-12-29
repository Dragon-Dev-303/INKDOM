'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import {
  COSMETIC_SLOTS, COSMETICS, POINT_PACKS, RARITY_COLORS, SLOT_LABELS, findItem, formatUsd, packBonusPct, packPoints, priceOf,
  type CosmeticItem, type Loadout, type PointPack,
} from '@/game/config/shop';
import {
  PAY_METHODS, PROVIDER_LABELS, buyItem, equipItem, signOut, startCheckout,
  type AccountState, type BankDetailLine, type BankInstructions, type PayMethod,
} from '@/lib/account/api';
import CosmeticPreview from './CosmeticPreview';
import { fx } from './fx/fx';
import { GameIcon } from './fx/GameIcon';
import { GameDialog } from './hub/RewardDialog';
import { MenuCard } from './screens';

export interface CheckoutNotice { kind: 'info' | 'success' | 'error'; text: string }

type Tab = 'points' | 'cosmetics' | 'history';

const fmt = (n: number) => n.toLocaleString('en-US');
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** Points shop (INKDOM_Payments_Plan.md §8): buy packs (card/wallet or crypto), buy and equip cosmetics, history. */
export function ShopScreen(props: {
  account: AccountState;
  notice: CheckoutNotice | null;
  onAccountChange: (a: AccountState) => void;
  onRefresh: () => Promise<unknown>;
  onBack: () => void;
}) {
  const { account } = props;
  const [tab, setTab] = useState<Tab>('points');
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<CheckoutNotice | null>(null);
  const [packId, setPackId] = useState<string>(POINT_PACKS[1]?.id ?? POINT_PACKS[0].id);
  const [bank, setBank] = useState<BankInstructions | null>(null);
  /** Just bought: shown big before the player goes on. */
  const [unlocked, setUnlocked] = useState<CosmeticItem | null>(null);
  const shown = message ?? props.notice;

  if (!account.signedIn) {
    return (
      <MenuCard onBack={props.onBack} narrow>
        <h2>Shop</h2>
        <SignInPanel account={account} />
        <div className="row"><button className="btn" onClick={props.onBack}>BACK</button></div>
      </MenuCard>
    );
  }

  const balance = account.balance ?? 0;
  const owned = new Set(account.owned ?? []);
  const loadout: Loadout = account.loadout ?? {};

  const selected = POINT_PACKS.find((p) => p.id === packId);
  // The server only sends a sale that is running now, and checks the price again.
  const sale = account.sale ?? null;
  const cost = (p: PointPack) => sale?.prices[p.id] ?? p.priceCents;
  const firstPct = account.firstBuyPct ?? 0;
  const extra = (p: PointPack) => Math.floor((packPoints(p) * firstPct) / 100);
  const methods = PAY_METHODS.filter((m) => account.providers[m.id]);

  const pay = async (method: PayMethod) => {
    if (!selected) return;
    setBusy(`pay:${method}`);
    setMessage({ kind: 'info', text: method === 'bank' ? 'Creating your transfer reference…' : 'Opening secure checkout…' });
    const r = await startCheckout(method, selected.id, cost(selected));
    if (!r.ok) {
      setMessage({ kind: 'error', text: r.error });
      setBusy(null);
    } else if (r.bank) {
      setBank(r.bank);
      setMessage(null);
      setBusy(null);
      void props.onRefresh();
    }
  };

  const buy = async (item: CosmeticItem) => {
    setBusy(item.id);
    const r = await buyItem(item.id, priceOf(item, account.catalog));
    if (r.ok) {
      props.onAccountChange({ ...account, balance: r.balance, owned: [...owned, item.id] });
      setMessage({ kind: 'success', text: `${item.name} unlocked! Equip it below.` });
      setUnlocked(item);
      void props.onRefresh();
    } else {
      setMessage({ kind: 'error', text: r.status === 402 ? `Not enough points: ${item.name} costs ${fmt(priceOf(item, account.catalog))}. Get points in the first tab.` : r.error });
    }
    setBusy(null);
  };

  const equip = async (item: CosmeticItem | null, slot: CosmeticItem['slot']) => {
    setBusy(`equip:${slot}`);
    const r = await equipItem(slot, item?.id ?? null);
    if (r.ok) {
      props.onAccountChange({ ...account, loadout: r.loadout });
      setMessage(null);
    } else setMessage({ kind: 'error', text: r.error });
    setBusy(null);
  };

  return (
    <MenuCard onBack={props.onBack}>
      <div className="shop-head">
        <h2>Shop</h2>
        <div className="wallet">
          <span className="points-badge">◆ {fmt(balance)}</span>
          <span className="muted small">{account.email}</span>
          <button className="link small" onClick={async () => { await signOut(); await props.onRefresh(); }}>Sign out</button>
        </div>
      </div>

      <div className="segmented tabs" role="tablist">
        {(['points', 'cosmetics', 'history'] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={`btn${tab === t ? ' active' : ''}`} onClick={() => { setTab(t); setMessage(null); }} data-autofocus={t === 'points' ? true : undefined}>
            {t === 'points' ? 'Get points' : t === 'cosmetics' ? 'Cosmetics' : 'History'}
          </button>
        ))}
      </div>

      {shown && <div className={`notice ${shown.kind}`} role="status">{shown.text}</div>}
      {balance < 0 && <div className="notice error">Your balance is negative after a refund or chargeback. Spending is paused until it is positive again.</div>}

      {tab === 'points' && (
        <>
          {sale && <div className="notice success" role="status">🎉 <b>{sale.title}</b>: lower prices until {when(sale.endsAt)}.</div>}
          {firstPct > 0 && <div className="notice info" role="status">🎁 Your first purchase brings <b>{firstPct}% extra points</b>.</div>}
          <div className="pack-grid" role="radiogroup" aria-label="Point packs">
            {POINT_PACKS.map((p, n) => (
              <button
                type="button" role="radio" aria-checked={packId === p.id} key={p.id}
                className={`pack${packId === p.id ? ' selected' : ''}`} onClick={() => { setPackId(p.id); setBank(null); }}
              >
                {p.bonusPoints > 0 && <span className="bonus">+{packBonusPct(p)}% bonus</span>}
                <span className="pack-gems" aria-hidden="true">{Array.from({ length: n + 1 }, (_, g) => <GameIcon key={g} name="gem" size={46 + (n - g) * 3} className={`g${g}`} />)}</span>
                <span className="pack-points">◆ {fmt(packPoints(p))}</span>
                {extra(p) > 0 && <span className="small plus">+ ◆ {fmt(extra(p))} first purchase</span>}
                <span className="pack-price">{cost(p) < p.priceCents && <><s className="muted small">{formatUsd(p.priceCents)}</s> </>}{formatUsd(cost(p))}</span>
              </button>
            ))}
          </div>

          {bank ? (
            <BankPanel bank={bank} onClose={() => setBank(null)} />
          ) : methods.length === 0 ? (
            <div className="notice">Payments are not configured on this server yet.</div>
          ) : (
            <div className="pay-methods">
              <h3>Pay {selected ? formatUsd(cost(selected)) : ''} with</h3>
              {methods.map((m) => (
                <button key={m.id} type="button" className={`pay-method${m.id === 'xsolla' ? ' featured' : ''}`} disabled={busy !== null || !selected} onClick={() => pay(m.id)}>
                  <span className="pay-label">{m.label}{m.tag && <span className="pay-tag">{m.tag}</span>}</span>
                  <span className="muted small">{busy === `pay:${m.id}` ? 'Opening…' : m.detail}</span>
                </button>
              ))}
            </div>
          )}

          <p className="muted small center">
            Points buy cosmetic items, teams and private worlds, and give no advantage in a fight. Points have no cash value and are non-refundable except where required by law.
            Crypto is credited after network confirmation (usually 5–60 minutes); bank transfers when the money arrives (usually 1–3 business days).
          </p>
        </>
      )}

      {tab === 'cosmetics' && (
        <div className="cosmetics">
          <div className="loadout-preview">
            <CosmeticPreview loadout={loadout} size={126} />
            <div className="muted small">Your boss in battle</div>
          </div>
          <div className="slots">
            {COSMETIC_SLOTS.map((slot) => (
              <section key={slot}>
                <h3>{SLOT_LABELS[slot]}</h3>
                <div className="item-grid">
                  <div className={`item${!loadout[slot] ? ' equipped' : ''}`}>
                    <div className="item-name">Default</div>
                    <button className="btn small" disabled={!loadout[slot] || busy !== null} onClick={() => equip(null, slot)}>
                      {!loadout[slot] ? 'Equipped' : 'Use default'}
                    </button>
                  </div>
                  {COSMETICS.filter((c) => c.slot === slot && (owned.has(c.id) || !account.catalog?.hidden.includes(c.id))).map((item) => {
                    const has = owned.has(item.id);
                    const price = priceOf(item, account.catalog);
                    const on = loadout[slot] === item.id;
                    return (
                      <div key={item.id} className={`item${on ? ' equipped' : ''}`} data-rarity={item.rarity} style={{ '--rare': RARITY_COLORS[item.rarity] } as CSSProperties}>
                        <CosmeticPreview loadout={{ [slot]: item.id }} size={92} />
                        <div className="item-name">{item.name}</div>
                        <div className="rarity" style={{ color: RARITY_COLORS[item.rarity] }}>{item.rarity}</div>
                        <div className="muted tiny">{item.description}</div>
                        {has ? (
                          <button className="btn small" disabled={on || busy !== null} onClick={() => equip(item, slot)}>{on ? 'Equipped' : 'Equip'}</button>
                        ) : (
                          <button className="btn small primary" disabled={busy !== null || balance < price} onClick={() => buy(item)} title={balance < price ? 'Not enough points' : undefined}>
                            {busy === item.id ? '…' : <>◆ {fmt(price)}{price < item.price && <> <s className="tiny">{fmt(item.price)}</s></>}</>}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        </div>
      )}

      {tab === 'history' && <History account={account} />}
      {unlocked && <Unlock item={unlocked} onEquip={() => { void equip(unlocked, unlocked.slot); setUnlocked(null); }} onClose={() => setUnlocked(null)} />}

      <div className="row spread">
        <button className="btn" onClick={props.onBack}>BACK</button>
        <button className="btn" onClick={() => void props.onRefresh()}>Refresh</button>
      </div>
    </MenuCard>
  );
}

/** The new item turns up in a wheel of light. */
function Unlock({ item, onEquip, onClose }: { item: CosmeticItem; onEquip: () => void; onClose: () => void }) {
  useEffect(() => { fx.sound('captured'); fx.confetti(); }, []);
  return (
    <GameDialog title="New item!" onClose={onClose}>
      <div className="unlock" style={{ '--rare': RARITY_COLORS[item.rarity] } as CSSProperties}>
        <div className="unlock-stage"><CosmeticPreview loadout={{ [item.slot]: item.id }} size={170} /></div>
        <strong>{item.name}</strong>
        <span className="rarity" style={{ color: RARITY_COLORS[item.rarity] }}>{item.rarity}</span>
        <div className="row"><button className="btn primary big" onClick={onEquip}>Wear it now</button></div>
      </div>
    </GameDialog>
  );
}

function History({ account }: { account: AccountState }) {
  const [openRef, setOpenRef] = useState<string | null>(null);
  const payments = account.payments ?? [];
  const open = payments.find((p) => p.id === openRef && p.reference);
  const ledger = account.ledger ?? [];
  const statusLabel = (s: string, ps: string | null) =>
    s === 'pending' && ps?.startsWith('np:') ? `pending (${ps.slice(3).replace('_', ' ')})`
      : s === 'pending' && ps === 'bank:awaiting_transfer' ? 'awaiting transfer' : s;
  return (
    <div className="history">
      <h3>Payments</h3>
      {payments.length === 0 ? <p className="muted small">No payments yet.</p> : (
        <table className="keys">
          <tbody>
            {payments.map((p) => (
              <tr key={p.id}>
                <td>{when(p.created_at)}</td>
                <td>
                  {PROVIDER_LABELS[p.provider] ?? p.provider}
                  {p.provider === 'bank' && p.reference && (p.status === 'pending' || p.status === 'expired') && (
                    <button className="link small" onClick={() => setOpenRef(openRef === p.id ? null : p.id)}>{openRef === p.id ? 'hide' : 'how to pay'}</button>
                  )}
                </td>
                <td>◆ {fmt(p.points)}{p.bonus_points ? ` + ${fmt(p.bonus_points)}` : ''}</td>
                <td>{formatUsd(p.amount_cents)}</td>
                <td className={`status ${p.status}`}>{statusLabel(p.status, p.provider_status)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {open && (
        <BankPanel
          bank={{ reference: open.reference!, amountCents: open.amount_cents, currency: open.currency, points: open.points, details: account.bankDetails ?? [], expiresInDays: 0 }}
          onClose={() => setOpenRef(null)}
        />
      )}
      <h3>Points activity</h3>
      {ledger.length === 0 ? <p className="muted small">No activity yet.</p> : (
        <table className="keys">
          <tbody>
            {ledger.map((l) => (
              <tr key={l.id}>
                <td>{when(l.created_at)}</td>
                <td>{l.note ? l.note : l.reason === 'spend' ? `Bought ${findItem(l.item_id)?.name ?? l.item_id}` : l.reason === 'purchase' ? 'Points purchase' : l.reason === 'refund' ? 'Refund' : 'Adjustment'}</td>
                <td className={l.delta > 0 ? 'plus' : 'minus'}>{l.delta > 0 ? '+' : ''}{fmt(l.delta)}</td>
                <td className="muted">balance {fmt(l.balance_after)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/** Signed-out state: send the player to the account page (sign in or create an account). */
export function SignInPanel({ account }: { account: AccountState }) {
  if (!account.authEnabled) {
    return <div className="notice">Accounts are not configured on this server yet, so the shop is unavailable. The game itself is free to play.</div>;
  }
  return (
    <div className="signin">
      <p className="muted">Sign in to buy points and cosmetics. Playing stays free, no account needed.</p>
      <a className="btn primary" href="/account" data-autofocus>Sign in</a>
      <a className="btn" href="/account?view=signup">Create an account</a>
    </div>
  );
}

/** Bank transfer instructions: where to send the money and the reference that identifies the player. */
function BankPanel({ bank, onClose }: { bank: BankInstructions; onClose: () => void }) {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      window.setTimeout(() => setCopied(null), 1500);
    } catch {
      /* clipboard blocked: the value is still selectable */
    }
  };
  const lines: BankDetailLine[] = [
    { label: 'Amount', value: `${(bank.amountCents / 100).toFixed(2)} ${bank.currency.toUpperCase()}` },
    ...bank.details,
  ];
  return (
    <div className="bank-panel" role="region" aria-label="Bank transfer instructions">
      <h3>Bank transfer · ◆ {fmt(bank.points)}</h3>
      <p className="small">Send <b>exactly {(bank.amountCents / 100).toFixed(2)} {bank.currency.toUpperCase()}</b> and put this reference in the payment message / reference field:</p>
      <button type="button" className="bank-ref" onClick={() => copy('Reference', bank.reference)} title="Copy reference">
        {bank.reference} <span className="muted small">{copied === 'Reference' ? 'copied' : 'copy'}</span>
      </button>
      <table className="keys">
        <tbody>
          {lines.map((l) => (
            <tr key={l.label}>
              <td className="muted">{l.label}</td>
              <td><code>{l.value}</code></td>
              <td><button type="button" className="link small" onClick={() => copy(l.label, l.value)}>{copied === l.label ? 'copied' : 'copy'}</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small">
        Your points arrive automatically when the transfer is received (usually 1–3 business days). Without the reference we cannot match your payment.
        {bank.expiresInDays > 0 && ` The reference stays valid for ${bank.expiresInDays} days; a late transfer is still credited.`}
        {' '}Track it under History.
      </p>
      <div className="row"><button type="button" className="btn small" onClick={onClose}>Done</button></div>
    </div>
  );
}
