'use client';

import { useRef, useState, useSyncExternalStore } from 'react';
import { useToast } from '@/components/toast';
import { GOALS } from '@/lib/goal';
import { isBgmMuted, isSoundMuted, setBgmMuted, setSoundMuted, startBgm } from '@/lib/sound';
import { saveSettingsAction } from './actions';

const soundListeners = new Set<() => void>();
const subscribeSound = (cb: () => void) => {
  soundListeners.add(cb);
  return () => {
    soundListeners.delete(cb);
  };
};
const emitSoundChange = () => soundListeners.forEach(cb => cb());

type Values = { goal: number; hideScores: boolean; timeZone: string };

// Every change is saved at once. The values on screen are the learner's own, not the props, so a page
// refresh after a save cannot put an older value back under her finger.
export function SettingsForm({ initial, zones }: { initial: Values; zones: string[] }) {
  const [values, setValues] = useState(initial);
  const latest = useRef(initial);
  const stored = useRef(initial);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const { show, toast } = useToast();
  const soundMuted = useSyncExternalStore(subscribeSound, isSoundMuted, () => false);
  const bgmMuted = useSyncExternalStore(subscribeSound, isBgmMuted, () => false);

  const toggleSound = (enabled: boolean) => {
    setSoundMuted(!enabled);
    emitSoundChange();
  };

  const toggleBgm = (enabled: boolean) => {
    setBgmMuted(!enabled);
    if (enabled) void startBgm();
    emitSoundChange();
  };

  // One save at a time, in the order of the taps, so a slow earlier one cannot land after a later one.
  function change(patch: Partial<Values>) {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setValues(next);
    queue.current = queue.current.then(async () => {
      const ok = await saveSettingsAction(next).catch(() => false);
      if (ok) {
        stored.current = next;
        if (latest.current === next) show('Saved');
      } else {
        latest.current = stored.current;
        setValues(stored.current);
        show('Could not save. Please try again.');
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <fieldset className="card flex flex-col gap-2 px-4 py-3">
        <legend className="sr-only">Daily goal</legend>
        <b>Daily goal</b>
        <div className="choices">
          {GOALS.map(g => (
            <label key={g.minutes} className="choice">
              <input type="radio" name="goal" checked={values.goal === g.minutes} onChange={() => change({ goal: g.minutes })} />
              <span className="radio-dot" aria-hidden="true" />
              <span>{g.name}</span><span className="sub ml-auto text-sm font-normal">{g.minutes} min a day</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="card flex min-h-11 items-center gap-3 px-4 py-3">
        <label htmlFor="hide-scores" className="min-w-0 flex-1"><b>Hide scores</b><br /><small className="sub">Show how it went, without the numbers.</small></label>
        <span className="text-sm font-extrabold" aria-hidden="true">{values.hideScores ? 'On' : 'Off'}</span>
        <input id="hide-scores" type="checkbox" role="switch" className="switch" checked={values.hideScores} onChange={event => change({ hideScores: event.target.checked })} />
      </div>
      <div className="card flex min-h-11 items-center gap-3 px-4 py-3">
        <label htmlFor="sound-effects" className="min-w-0 flex-1"><b>Sound effects</b><br /><small className="sub">Play button, card, and answer sounds.</small></label>
        <span className="text-sm font-extrabold" aria-hidden="true">{soundMuted ? 'Off' : 'On'}</span>
        <input id="sound-effects" type="checkbox" role="switch" className="switch" checked={!soundMuted} onChange={event => toggleSound(event.target.checked)} />
      </div>
      <div className="card flex min-h-11 items-center gap-3 px-4 py-3">
        <label htmlFor="background-music" className="min-w-0 flex-1"><b>Background music</b><br /><small className="sub">Play ambient music while studying.</small></label>
        <span className="text-sm font-extrabold" aria-hidden="true">{bgmMuted ? 'Off' : 'On'}</span>
        <input id="background-music" type="checkbox" role="switch" className="switch" checked={!bgmMuted} onChange={event => toggleBgm(event.target.checked)} />
      </div>
      <label className="card flex flex-col gap-2 px-4 py-3">
        <b>Time zone</b>
        <select value={values.timeZone} onChange={event => change({ timeZone: event.target.value })} className="min-h-11 rounded-xl border-2 border-(--border-default) bg-(--bg-surface) px-2">
          {zones.map(z => <option key={z} value={z}>{z.replaceAll('_', ' ')}</option>)}
        </select>
      </label>
      {toast}
    </div>
  );
}
