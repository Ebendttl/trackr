import { oldFrom } from './backup';
import { database, type OldWorkout } from './store';

/** Where the two earlier versions of Trackr kept their workouts, in this browser. */
const KEYS = ['trackr-apex-workouts', 'workouts'];

/**
 * Workouts the old Trackr left in this browser. They were typed in by hand, with
 * a distance and a duration and at most a few places tapped on a map. There are
 * no recorded positions, so there is nothing in them to race.
 */
export function findOldWorkouts(storage: Pick<Storage, 'getItem'>): OldWorkout[] {
  const found = new Map<string, OldWorkout>();
  for (const key of KEYS) {
    let all: unknown = null;
    try {
      all = JSON.parse(storage.getItem(key) ?? 'null');
    } catch {
      // Damaged or another app's. Leave it be.
    }
    if (!Array.isArray(all)) continue;
    for (const w of all as Record<string, unknown>[]) {
      const workout = w && oldFrom({ ...w, id: String(w.id ?? ''), kilometres: w.distance, minutes: w.duration, notes: w.notes ?? '' });
      if (workout) found.set(workout.id, workout);
    }
  }
  return [...found.values()].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
}

/** Copies them over. The originals stay where they were. */
export async function bringOver(workouts: readonly OldWorkout[]): Promise<void> {
  const change = (await database()).transaction('old', 'readwrite');
  await Promise.all([...workouts.map((w) => change.store.put(w)), change.done]);
}

export function forgetOldWorkouts(storage: Pick<Storage, 'removeItem'>): void {
  for (const key of KEYS) storage.removeItem(key);
}
