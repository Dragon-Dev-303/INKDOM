'use client';

import { useCallback, useEffect, useState } from 'react';
import { Tabs } from '../hub/Tabs';
import { HubPage } from '../hub/ui';
import type { StaffRole } from '@/lib/admin/rules';
import { EconomyTab, MessagesTab, PricesTab } from './ContentTabs';
import CountriesTab from './CountriesTab';
import EventsTab from './EventsTab';
import HighlightsTab from './HighlightsTab';
import PromosTab from './PromosTab';
import ReferralsTab from './ReferralsTab';
import ReportsTab from './ReportsTab';
import TeamsTab from './TeamsTab';
import WorldTab from './WorldTab';
import OverviewTab from './OverviewTab';
import PaymentsTab from './PaymentsTab';
import PlayersTab from './PlayersTab';
import { AuditTab, FeedbackTab, MatchesTab } from './RecordsTabs';
import PowerTab from './PowerTab';
import ServerTab from './ServerTab';
import SettingsTab from './SettingsTab';
import StatsTab from './StatsTab';

export type AdminTab = 'promos' | 'referrals' | 'reports' | 'teams' | 'world' | 'events' | 'prices' | 'economy' | 'messages' | 'overview' | 'stats' | 'countries' | 'players' | 'payments' | 'matches' | 'feedback' | 'server' | 'settings' | 'power' | 'highlights' | 'audit';
const TABS: { id: AdminTab; label: string; /** Moderators see it too. */ all?: boolean }[] = [
  { id: 'overview', label: '📊 Overview', all: true },
  { id: 'stats', label: '📈 Statistics' },
  { id: 'players', label: '👥 Players', all: true },
  { id: 'countries', label: '🌍 Countries' },
  { id: 'reports', label: '🚩 Reports', all: true },
  { id: 'payments', label: '💳 Payments' },
  { id: 'matches', label: '⚔️ Matches', all: true },
  { id: 'feedback', label: '📝 Feedback', all: true },
  { id: 'promos', label: '📢 Promo codes' },
  { id: 'referrals', label: '🎉 Invitations' },
  { id: 'teams', label: '🛡️ Teams' },
  { id: 'world', label: '🗺️ World' },
  { id: 'events', label: '📅 Events' },
  { id: 'messages', label: '📣 Messages' },
  { id: 'prices', label: '🏷️ Prices' },
  { id: 'economy', label: '◆ Economy' },
  { id: 'server', label: '🌐 Live server', all: true },
  { id: 'settings', label: '🎛️ Game settings' },
  { id: 'power', label: '💪 Power' },
  { id: 'highlights', label: '✨ Highlights' },
  { id: 'audit', label: '📜 Audit log' },
];
const tabsFor = (role: StaffRole) => TABS.filter((t) => role === 'admin' || t.all);

/** Admin panel (INKDOM_Admin_Plan.md §7). The page only renders for admins; every API call re-checks. */
export default function AdminScreen({ adminEmail, role }: { adminEmail: string; role: StaffRole }) {
  const tabs = tabsFor(role);
  const [tab, setTabState] = useState<AdminTab>('overview');
  const [country, setCountry] = useState('');

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('tab');
    if (tabsFor(role).some((x) => x.id === t)) setTabState(t as AdminTab); // eslint-disable-line react-hooks/set-state-in-effect -- restore tab from the URL
  }, [role]);

  const setTab = useCallback((t: AdminTab) => {
    setTabState(t);
    const url = new URL(window.location.href);
    if (t === 'overview') url.searchParams.delete('tab');
    else url.searchParams.set('tab', t);
    window.history.replaceState(null, '', url);
  }, []);

  return (
    <HubPage featureId="admin" lead={<>Signed in as <strong>{adminEmail}</strong>{role === 'moderator' && ' (moderator: you can look up players, handle reports, kick and suspend)'}. Every action asks for confirmation and is written to the audit log.</>}>
      <Tabs<AdminTab> label="Admin sections" value={tab} onChange={setTab} tabs={tabs}>
        {tab === 'overview' && <OverviewTab go={setTab} role={role} />}
        {tab === 'stats' && <StatsTab />}
        {tab === 'players' && <PlayersTab key={country} country={country} onCountry={setCountry} />}
        {tab === 'countries' && <CountriesTab show={(c) => { setCountry(c); setTab('players'); }} />}
        {tab === 'reports' && <ReportsTab />}
        {tab === 'promos' && <PromosTab />}
        {tab === 'referrals' && <ReferralsTab />}
        {tab === 'teams' && <TeamsTab />}
        {tab === 'world' && <WorldTab />}
        {tab === 'events' && <EventsTab />}
        {tab === 'messages' && <MessagesTab />}
        {tab === 'prices' && <PricesTab />}
        {tab === 'economy' && <EconomyTab />}
        {tab === 'payments' && <PaymentsTab />}
        {tab === 'matches' && <MatchesTab />}
        {tab === 'feedback' && <FeedbackTab />}
        {tab === 'server' && <ServerTab role={role} />}
        {tab === 'settings' && <SettingsTab />}
        {tab === 'power' && <PowerTab />}
        {tab === 'highlights' && <HighlightsTab />}
        {tab === 'audit' && <AuditTab />}
      </Tabs>
    </HubPage>
  );
}
