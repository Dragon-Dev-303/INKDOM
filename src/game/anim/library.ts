import type { Pose } from '../render/rig';
import { AUTHORED_CLIPS } from './authored';
import { POSE_KEYS, type Clip, type ClipKey, type StrikeLimb } from './clips';
import { MOCAP_ATTRIBUTION, MOCAP_CLIPS, type MocapClip } from './data/mocap.generated';

/**
 * Clip library: authored strikes first (clean, exaggerated stick-fighter poses), then the
 * motion-capture clips (tools/mocap → data/mocap.generated.ts). Mocap projected to 2D reads
 * mushy on a thin figure; it is still used for the breathing guard stance.
 * Swapping or adding motion is a data change only.
 */
const cache = new Map<string, Clip>();

/**
 * Mocap clips whose striking limb must read as fully straight at impact (authored clips set
 * `snap` themselves). Hooks, uppercuts and knees are bent by design and are left alone.
 */
const SNAP_CLIPS = new Set(['jab', 'cross', 'overhand', 'lunge_punch', 'front_kick', 'roundhouse', 'side_kick', 'flying_kick']);

/**
 * Mocap tracks → clip keys. Every 60 fps frame is kept and interpolated linearly: the data is
 * already smooth, and easing between dense keys would stop the limb at every frame (stutter).
 */
function fromMocap(m: MocapClip): Clip {
  const keys: ClipKey[] = [];
  const last = m.length - 1;
  for (let i = 0; i <= last; i++) {
    const pose: Partial<Pose> = {};
    for (const k of POSE_KEYS) {
      const track = (m.tracks as Record<string, number[] | undefined>)[k];
      if (track && Number.isFinite(track[i])) pose[k] = track[i];
    }
    keys.push({ t: last > 0 ? i / last : 0, pose, ease: 'linear' });
  }
  const contact = last > 0 ? m.contact / last : 0;
  // Active phase ≈ 3 source frames around the peak.
  const release = Math.min(1, contact + 3 / Math.max(1, last));
  const loop = m.id.endsWith('_idle');
  return {
    id: m.id, keys, contact, release, loop,
    source: `CMU mocap subject ${m.source.subject} trial ${m.source.trial} (${m.source.motion})`,
    anchor: !loop && m.contact > 0,
    snap: SNAP_CLIPS.has(m.id) ? (m.limb as StrikeLimb) : undefined,
  };
}

export function getClip(id: string): Clip | null {
  const hit = cache.get(id);
  if (hit) return hit;
  const mocap = MOCAP_CLIPS[id];
  const authored = AUTHORED_CLIPS[id];
  const clip = mocap && (!authored || authored.loop) ? fromMocap(mocap) : authored ?? null;
  if (clip) cache.set(id, clip);
  return clip;
}

export const hasMocap = (id: string) => Boolean(MOCAP_CLIPS[id]);
export const mocapClipIds = () => Object.keys(MOCAP_CLIPS);
export const allClipIds = () => [...new Set([...Object.keys(AUTHORED_CLIPS), ...Object.keys(MOCAP_CLIPS)])];
export { MOCAP_ATTRIBUTION };
