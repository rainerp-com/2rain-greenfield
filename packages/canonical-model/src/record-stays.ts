/**
 * RECORD-TREE-4: from the changes of one link of one record, the stays it tells
 * of. A change the platform did not record leaves a stay whose beginning or end
 * is not known; it is said so and never guessed.
 */
export interface LinkStep {
  readonly at: string;
  /** What the link led to before and after; null for nothing. */
  readonly from: string | null;
  readonly to: string | null;
}
export interface Stay {
  readonly place: string;
  /** Null: it was not recorded when. */
  readonly from: string | null;
  readonly until: string | null | 'now';
}

/** `steps` in the order they were stored; `now`: what the link leads to today. */
export function staysOf(
  steps: readonly LinkStep[],
  now: string | null,
): readonly Stay[] {
  const stays: Stay[] = [];
  let at: { readonly place: string | null; readonly since: string | null } = {
    place: steps[0]?.from ?? null,
    since: null,
  };
  const leave = (until: Stay['until']) => {
    if (at.place !== null)
      stays.push({ place: at.place, from: at.since, until });
  };
  for (const step of steps) {
    if (at.place !== step.from) {
      leave(null);
      at = { place: step.from, since: null };
    }
    // A change of something else that names the link again moves nothing.
    if (step.to === step.from) continue;
    leave(step.at);
    at = { place: step.to, since: step.at };
  }
  if (at.place !== now) {
    leave(null);
    at = { place: now, since: null };
  }
  leave('now');
  return stays;
}

/** What is there now first, then what left last; a stay nobody saw end stands
 * by its beginning. */
export const newestStayFirst = (a: Stay, b: Stay): number => {
  const key = ({ from, until }: Stay) =>
    until === 'now' ? '~' : (until ?? from ?? '');
  const [x, y] = [key(a), key(b)];
  if (x !== y) return x < y ? 1 : -1;
  const [f, g] = [a.from ?? '', b.from ?? ''];
  return f === g ? 0 : f < g ? 1 : -1;
};

/** One stay as a person may be told it. */
export interface ToldStay extends Stay {
  readonly entityId: string;
  readonly trees: readonly string[];
  /** Null where this person may not open the other record now. */
  readonly name: string | null;
}
export interface RecordStays {
  readonly stays: readonly ToldStay[];
  /** More of what this person may see stands behind these. */
  readonly older: boolean;
  /** So many records were asked for that the rest was not looked at. */
  readonly stopped: boolean;
  /** Links this person is not shown on a type were passed over. */
  readonly passed: boolean;
  readonly zone: string;
}
