'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { DEFAULT_SQUAD, type BotTypeId } from '@/game/config/botTypes';
import { TUNING } from '@/game/config/tuning';
import { loadSquad, saveSquad } from '@/game/fighterPref';
import SquadPicker from '../modes/SquadPicker';
import { HubPage, Loading, Panel } from './ui';

/** Bot types and the squad this browser takes into every local battle. */
export default function HangarScreen() {
  const [squad, setSquad] = useState<BotTypeId[] | null>(null);
  const [status, setStatus] = useState('');
  useEffect(() => {
    // Browser storage is read after mount so the first render matches the server's HTML.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSquad(loadSquad());
  }, []);
  const update = (s: BotTypeId[]) => {
    setSquad(s);
    setStatus(saveSquad(s) ? 'Squad saved.' : 'This browser blocks storage, so the squad was not saved.');
  };
  return (
    <HubPage featureId="hangar">
      {!squad ? <Loading /> : (
        <Panel
          title="Your squad"
          icon="🤖"
          actions={
            <div className="hub-row">
              <span className="muted small" role="status">{status}</span>
              <button className="btn small" onClick={() => update([...DEFAULT_SQUAD])}>Reset</button>
              <Link href="/play?mode=siege" className="btn primary small">Fight</Link>
            </div>
          }
        >
          <p className="muted small">
            Select a slot, then a bot type. Three bots start each battle at your side; the last slot is the first of the {TUNING.reinforcements.perMatch} bots
            you can call during it. Changes save by themselves and are preselected before every match on this device.
          </p>
          <SquadPicker squad={squad} team="ATTACKER" onChange={update} />
        </Panel>
      )}
    </HubPage>
  );
}
