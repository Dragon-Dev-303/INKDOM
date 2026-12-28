'use client';

import { useCallback, useEffect, useState } from 'react';
import { Tabs } from '../hub/Tabs';
import { HubPage } from '../hub/ui';
import HighlightsTab from './HighlightsTab';
import OverviewTab from './OverviewTab';
import PaymentsTab from './PaymentsTab';
import PlayersTab from './PlayersTab';
import { AuditTab, FeedbackTab, MatchesTab } from './RecordsTabs';
import PowerTab from './PowerTab';
import ServerTab from './ServerTab';
import SettingsTab from './SettingsTab';
import StatsTab from './StatsTab';

export type AdminTab = 'overview' | 'stats' | 'players' | 'payments' | 'matches' | 'feedback' | 'server' | 'settings' | 'power' | 'highlights' | 'audit';
const TABS: { id: AdminTab; label: string }[] = [
  { id: 'overview', label: '📊 Overview' },
  { id: 'stats', label: '📈 Statistics' },
  { id: 'players', label: '👥 Players' },
  { id: 'payments', label: '💳 Payments' },
  { id: 'matches', label: '⚔️ Matches' },
  { id: 'feedback', label: '📝 Feedback' },
  { id: 'server', label: '🌐 Live server' },
  { id: 'settings', label: '🎛️ Game settings' },
  { id: 'power', label: '💪 Power' },
  { id: 'highlights', label: '✨ Highlights' },
  { id: 'audit', label: '📜 Audit log' },
];
const isTab = (v: string | null): v is AdminTab => TABS.some((t) => t.id === v);

/** Admin panel (INKDOM_Admin_Plan.md §7). The page only renders for admins; every API call re-checks. */
export default function AdminScreen({ adminEmail }: { adminEmail: string }) {
  const [tab, setTabState] = useState<AdminTab>('overview');

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('tab');
    if (isTab(t)) setTabState(t); // eslint-disable-line react-hooks/set-state-in-effect -- restore tab from the URL
  }, []);

  const setTab = useCallback((t: AdminTab) => {
    setTabState(t);
    const url = new URL(window.location.href);
    if (t === 'overview') url.searchParams.delete('tab');
    else url.searchParams.set('tab', t);
    window.history.replaceState(null, '', url);
  }, []);

  return (
    <HubPage featureId="admin" lead={<>Signed in as <strong>{adminEmail}</strong>. Every action asks for confirmation and is written to the audit log.</>}>
      <Tabs<AdminTab> label="Admin sections" value={tab} onChange={setTab} tabs={TABS}>
        {tab === 'overview' && <OverviewTab go={setTab} />}
        {tab === 'stats' && <StatsTab />}
        {tab === 'players' && <PlayersTab />}
        {tab === 'payments' && <PaymentsTab />}
        {tab === 'matches' && <MatchesTab />}
        {tab === 'feedback' && <FeedbackTab />}
        {tab === 'server' && <ServerTab />}
        {tab === 'settings' && <SettingsTab />}
        {tab === 'power' && <PowerTab />}
        {tab === 'highlights' && <HighlightsTab />}
        {tab === 'audit' && <AuditTab />}
      </Tabs>
    </HubPage>
  );
}
