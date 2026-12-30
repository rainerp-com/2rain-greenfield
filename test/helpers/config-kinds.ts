/**
 * CONFIG-1 section 3: for every kind of change Customize has, does what it
 * writes state its needs and gives already, or has a hand to do it? Decided by
 * a script, not by a list: each part of `part-pairs-parts.ts` is added to a
 * company, and the check is asked which places of the new design no block
 * speaks for. `node --import tsx test/helpers/config-kinds.ts` prints it.
 */
import {
  checkConfig,
  unstated,
} from '../../packages/canonical-model/src/config-check.js';
import { ASKS_NOTHING } from '../../packages/canonical-model/src/config-blocks.js';
import { BLOCKS, CARRIER_KINDS } from './block-pairs.js';
import type { Row } from './company-rule-fixture.js';
import { companyAuthored } from './part-pairs-company.js';
import { NO_PART, PARTS } from './part-pairs-parts.js';
import { orderOf, tryParts } from './part-pairs-run.js';

/**
 * Places nobody has stated yet, each with what it would take. The check says
 * "not known" for a design that has one. Whoever states one takes it off; a new
 * one is red until it is stated, or stands here by somebody's decision.
 */
export const BY_HAND: Readonly<Record<string, string>> = {
  billingPlans: 'engine: what a price rule needs of a record before it bills',
  companyBudget: 'which accounts a budget is read against',
  connectorBindings: 'an outside service that fills an address',
  costObjects: 'engine: what a posting has to name',
  customerLinks: 'a customer who answers over a link; it ends by itself',
  documentFields: 'a file or a signature: who gives it, and in which stage',
  documentTaxes: 'engine: the tax code of a line before it is issued',
  dueRules: 'engine: what makes something due again',
  fileImports: 'which boxes a file fills in',
  ledgerDimensions: 'engine: a name on an entry',
  lineFills: 'a button that fills in lines from another record',
  meterReadings: 'engine: a reading needs its record, day and number',
  monthlyBooks: 'which totals are booked each month',
  openItemApplications: 'engine: what using a payment needs',
  openItemPostings: 'engine: accounts for each role before Issue',
  openItems: 'engine: what Issue and Void ask for',
  'operations.opens': 'a step that opens a record: its required values',
  'operations.workLog': 'engine: what a log entry needs',
  orderedCosts: 'shows a figure of two documents',
  outsidePages: 'what a customer sees and may press',
  outsideViews: 'what a customer sees, and in which stages',
  ownCompanyBills: 'engine: a bill between two companies of one owner',
  partnerCodes: 'a code that has to be known of a partner',
  postingRules: 'engine: which values a posting needs',
  progressLinks: 'a count: a line may not take more than is left',
  progressMeasures: 'a count: what is left, and of what',
  recordCopies: 'a button that copies a record: its required values',
  recordFollowers: 'a record that moves when another one does',
  roleReads: 'what a role does not see, and so cannot fill in',
  stepDeadlines: 'by when a stage has to be done',
  timeClockRules: 'engine: what a clock asks for',
  'formulaRules.taken': 'a total that other records may not take more of',
};

type Stands =
  | 'states itself'
  /** It says who and when; what the engine asks inside is BEHAVE-1's. */
  | 'inside open'
  | 'by hand'
  | 'not tried';
export interface KindStands {
  readonly kind: string;
  readonly block: string;
  readonly stands: Stands;
  /** What is open: in every choice of it, or in some. */
  readonly places: readonly string[];
}

export function kindsStand(): {
  readonly kinds: readonly KindStands[];
  /** Places that no block states and nobody decided to leave. */
  readonly unknown: readonly string[];
} {
  /** For each kind, what is newly open in each part that carries it. */
  const of = new Map<string, (readonly string[])[]>();
  const unknown = new Set<string>();
  const open = (design: Row) => {
    const places = new Set(unstated(design).map(({ subject }) => subject));
    for (const place of places) if (!(place in BY_HAND)) unknown.add(place);
    return new Map(
      checkConfig(design)
        .findings.filter(
          ({ answer, question }) =>
            answer === 'notKnown' && question === 'open',
        )
        .map(({ subject, story }) =>
          places.has(subject)
            ? ([subject, rowsAt(design, subject)] as const)
            : ([`inside ${subject}`, story] as const),
        ),
    );
  };
  const rowsAt = (design: Row, place: string) => {
    const [section, key] = place.split('.');
    const rows = design[section!];
    return JSON.stringify(
      Array.isArray(rows) && key
        ? (rows as Row[]).filter((row) => row[key] !== undefined)
        : rows,
    );
  };
  const start = open(companyAuthored());
  for (const part of PARTS) {
    const order = orderOf(part);
    if (typeof order === 'string') continue;
    const before = order.length > 1 ? tryParts(order.slice(0, -1)) : undefined;
    const after = tryParts([part], before);
    if (after.stage !== 'worked') throw new Error(`${part.id}: ${after.said!}`);
    const had = before?.authored ? open(before.authored) : start;
    const now = [...open(after.authored!)].flatMap(([place, what]) =>
      had.get(place) === what ? [] : [place],
    );
    for (const kind of part.kinds) of.set(kind, [...(of.get(kind) ?? []), now]);
  }
  const kinds = Object.entries(BLOCKS).flatMap(([block, { kinds }]) =>
    kinds.map((kind): KindStands => {
      const tried = of.get(kind);
      // A part may carry several kinds: this one is open only where every part
      // that has it is.
      const least = tried?.reduce((a, b) => (b.length < a.length ? b : a));
      return {
        kind,
        block,
        stands: !least
          ? 'not tried'
          : !least.length
            ? 'states itself'
            : least.every((place) => place.startsWith('inside '))
              ? 'inside open'
              : 'by hand',
        places: least?.length ? least : [...new Set((tried ?? []).flat())],
      };
    }),
  );
  return { kinds, unknown: [...unknown] };
}
if (process.argv[1]?.endsWith('config-kinds.ts')) {
  const { kinds, unknown } = kindsStand();
  for (const { kind, block, stands, places } of kinds)
    console.log(
      [stands, block, kind, places.join(', ') || (NO_PART[kind] ?? '')].join(
        ' | ',
      ),
    );
  const count = (stands: string) =>
    kinds.filter((one) => one.stands === stands).length;
  console.log(
    `${String(kinds.length)} kinds and ${String(CARRIER_KINDS.length)} carrier: ${String(count('states itself'))} state themselves, ${String(count('inside open'))} but for the inside of their engine, ${String(count('by hand'))} by hand, ${String(count('not tried'))} not tried; sections that ask nothing: ${String(Object.keys(ASKS_NOTHING).length)}; places nobody knows: ${unknown.join(', ') || 'none'}`,
  );
  process.exit(0);
}
