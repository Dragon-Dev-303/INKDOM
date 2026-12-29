'use client';

import Link from 'next/link';
import { useState } from 'react';
import { senderName } from '@/lib/brand';
import { services } from '@/services';
import type { InboxData, InboxMessage, MessageKind } from '@/meta/types';
import { fmtDateTime, fmtRelative } from './format';
import { useAction, useNow, useService } from './hooks';
import { Chip, Empty, ErrorNote, HubPage, Loading, Panel, ResultLine } from './ui';

export const MESSAGE_KINDS: Record<MessageKind, { label: string; icon: string }> = {
  system: { label: 'System', icon: '⚙' }, team: { label: 'Team', icon: '🛡' }, siege: { label: 'Siege', icon: '⚔' }, reward: { label: 'Reward', icon: '🎁' }, diplomacy: { label: 'Alliances', icon: '🤝' }, direct: { label: 'Direct', icon: '✉' },
};
type Filter = 'all' | 'unread' | MessageKind;
const changed = () => window.dispatchEvent(new Event('inkdom:inbox-changed'));

export default function InboxScreen() {
  const [res, reload] = useService('inbox', () => services.inbox());
  return (
    <HubPage featureId="inbox">
      {res.status === 'loading' && <Loading />}
      {res.status === 'error' && <ErrorNote {...res} from="/inbox" />}
      {res.status === 'ready' && <Inbox data={res.data} reload={() => { reload(); changed(); }} />}
    </HubPage>
  );
}

function Inbox({ data, reload }: { data: InboxData; reload: () => void }) {
  const [filter, setFilter] = useState<Filter>('all');
  const [openId, setOpenId] = useState<number | null>(null);
  const [write, setWrite] = useState<{ to: string; reply: InboxMessage | null; subject: string; body: string } | null>(null);
  const act = useAction();
  const now = useNow();
  const { messages } = data;
  const shown = messages.filter((m) => (filter === 'all' ? true : filter === 'unread' ? !m.read_at : m.kind === filter));
  const open = messages.find((m) => m.id === openId) ?? null;
  const select = (m: InboxMessage) => {
    setOpenId(m.id);
    setWrite(null);
    if (!m.read_at) void services.readMessage(m.id).then(reload, () => {});
  };
  const run = (job: () => Promise<unknown>, done: string) => act.run(job, done).then((ok) => { if (ok) reload(); return ok; });

  return (
    <div className="hub-stack">
      <ResultLine result={act.result} onClose={act.clear} />
      <div className="hub-row spread">
        <div className="segmented" role="group" aria-label="Filter messages">
          {(['all', 'unread', ...Object.keys(MESSAGE_KINDS)] as Filter[]).map((f) => (
            <button key={f} className={`btn small${filter === f ? ' active' : ''}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {f === 'all' ? 'All' : f === 'unread' ? `Unread (${data.unread})` : `${MESSAGE_KINDS[f].icon} ${MESSAGE_KINDS[f].label}`}
            </button>
          ))}
        </div>
        <div className="hub-row">
          {data.unread > 0 && <button className="btn small" disabled={act.busy} onClick={() => void run(() => services.readMessage(null), 'All messages are marked as read.')}>Mark all as read</button>}
          <button className="btn small primary" onClick={() => setWrite({ to: '', reply: null, subject: '', body: '' })}>Write a message</button>
        </div>
      </div>
      <div className="hub-inbox">
        <div>
          {shown.length === 0 ? <Empty title={messages.length ? 'Nothing here' : 'No messages yet'} /> : (
            <ul className="hub-msg-list" aria-label="Messages">
              {shown.map((m) => (
                <li key={m.id}>
                  <button className={`hub-msg${m.read_at ? '' : ' unread'}${m.id === openId ? ' selected' : ''}`} onClick={() => select(m)} aria-current={m.id === openId ? 'true' : undefined}>
                    <span aria-hidden="true" style={{ fontSize: 18 }}>{MESSAGE_KINDS[m.kind].icon}</span>
                    <span className="hub-msg-body">
                      <span className="hub-msg-subject">{m.read_at ? '' : <span className="sr-unread">Unread: </span>}{m.subject}</span>
                      <span className="hub-msg-meta">{senderName(m.from_name)}{now ? ` · ${fmtRelative(m.created_at, now)}` : ''}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {write ? (
          <Panel title={write.reply ? `Answer ${write.reply.from_name}` : 'New message'} icon="✉">
            <form onSubmit={(e) => {
              e.preventDefault();
              void act.run(() => services.sendMessage(write.reply ? { reply: write.reply.id } : { name: write.to }, write.subject, write.body), 'Message sent.').then((ok) => ok && setWrite(null));
            }}>
              {!write.reply && <div className="hub-field"><label htmlFor="msg-to">Username</label><input id="msg-to" className="hub-input" required maxLength={20} value={write.to} onChange={(e) => setWrite({ ...write, to: e.target.value })} autoFocus /></div>}
              <div className="hub-field"><label htmlFor="msg-s">Subject</label><input id="msg-s" className="hub-input" required maxLength={100} value={write.subject} onChange={(e) => setWrite({ ...write, subject: e.target.value })} /></div>
              <div className="hub-field"><label htmlFor="msg-b">Text</label><textarea id="msg-b" className="hub-textarea" required maxLength={2000} rows={6} value={write.body} onChange={(e) => setWrite({ ...write, body: e.target.value })} autoFocus={!!write.reply} /></div>
              <div className="hub-row"><button className="btn primary" disabled={act.busy}>Send</button><button type="button" className="btn" onClick={() => setWrite(null)}>Cancel</button></div>
            </form>
          </Panel>
        ) : (
          <Panel title={open?.subject ?? 'No message selected'} icon={open ? MESSAGE_KINDS[open.kind].icon : '✉'}>
            {open ? (
              <article aria-live="polite">
                <div className="hub-row" style={{ marginBottom: 10 }}><Chip>{MESSAGE_KINDS[open.kind].label}</Chip><span className="muted small">From {senderName(open.from_name)} · {fmtDateTime(open.created_at)}</span></div>
                <p style={{ lineHeight: 1.6, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{open.body}</p>
                <div className="hub-row">
                  {open.action_href && <Link href={open.action_href} className="btn primary small">{open.action_label}</Link>}
                  {open.can_reply && <button className="btn small" onClick={() => setWrite({ to: '', reply: open, subject: (/^re:/i.test(open.subject) ? open.subject : `Re: ${open.subject}`).slice(0, 100), body: '' })}>Answer</button>}
                  <button className="btn small" disabled={act.busy} onClick={() => void run(() => services.deleteMessage(open.id), 'Message deleted.')}>Delete</button>
                  {open.can_reply && <button className="btn small" disabled={act.busy} onClick={() => void run(() => services.block({ message: open.id }, true), `${open.from_name} cannot write to you any more.`)}>Block</button>}
                  {open.can_reply && <Link className="btn small" href={`/help?report=${encodeURIComponent(open.from_name)}`}>Report</Link>}
                </div>
              </article>
            ) : <p className="muted">Select a message to read it.</p>}
          </Panel>
        )}
      </div>
      {data.blocked.length > 0 && (
        <div className="hub-chips">Blocked: {data.blocked.map((b) => <Chip key={b.id}>{b.name} <button className="link small" onClick={() => void run(() => services.block({ name: b.id }, false), `${b.name} can write to you again.`)}>unblock</button></Chip>)}</div>
      )}
    </div>
  );
}
