/**
 * PARTS-2, TRIAL, NOT TO SHIP (docs/execution/packets/PARTS-2-design.md): what a
 * release would say of the parts that are not of every company. In the trial the
 * test says it; the program names no part, type or company.
 */
export interface TrialPart {
  readonly partId: string;
  readonly label: string;
  /** Its acts: all of them, and those that end something. One that is not named
   * as an ending starts something. */
  readonly acts: readonly string[];
  readonly finishes: readonly string[];
  readonly reads: readonly string[];
  readonly boxes: readonly {
    readonly fieldId: string;
    readonly label: string;
    readonly fill?: string;
  }[];
}
export type PartState = 'there' | 'ending' | 'away';
export const trialParts: TrialPart[] = [];
/** Of these companies, in which this part stands and how: one statement. */
export const trialReads: {
  states?: (
    view: unknown,
    companies: readonly string[],
    parts: readonly string[],
  ) => Promise<
    readonly {
      readonly company: string;
      readonly part: string;
      readonly state: PartState;
    }[]
  >;
  asked: number;
} = { asked: 0 };

type States = Awaited<ReturnType<NonNullable<typeof trialReads.states>>>;
const once = new WeakMap<object, Promise<States>>();

/** The companies whose rows a read may show, before the scope of the read is given
 * out. The first read of a request asks for every part and every company of the
 * person; all others of that request read the answer. Null: it is of no part. */
export async function companiesWithPart(
  view: object,
  queryId: string,
  companies: readonly string[],
): Promise<readonly string[] | null> {
  const parts = trialParts.filter(({ reads }) => reads.includes(queryId));
  if (!parts.length) return null;
  // A read that cannot be answered refuses: no answer is never "there".
  if (!trialReads.states) throw new Error('The parts could not be read.');
  let asked = once.get(view);
  if (!asked) {
    trialReads.asked += 1;
    asked = trialReads.states(
      view,
      companies,
      trialParts.map(({ partId }) => partId),
    );
    once.set(view, asked);
  }
  const states = await asked;
  return companies.filter((one) =>
    states.some(
      ({ company, part, state }) =>
        company === one &&
        state !== 'away' &&
        parts.some(({ partId }) => partId === part),
    ),
  );
}
