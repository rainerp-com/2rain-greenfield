/**
 * SETUP-CHECK-1: for every kind of change Customize has, does what it
 * writes state its needs and gives already, or has a hand to do it? Decided by
 * a script, not by a list: each part of `part-pairs-parts.ts` is added to a
 * company, and the check is asked which places of the new design no block
 * speaks for. `node --import tsx test/helpers/config-kinds.ts` prints it.
 */
import {
  checkConfig,
  unstated,
} from '../../packages/canonical-model/src/config-check.js';
import {
  configBlocks,
  namedKeys,
} from '../../packages/canonical-model/src/config-contract.js';
import { unnamedIn } from '../../packages/canonical-model/src/config-keys.js';
import { BLOCKS, CARRIER_KINDS } from './block-pairs.js';
import type { Row } from './company-rule-fixture.js';
import { companyAuthored } from './part-pairs-company.js';
import { NO_PART, PARTS } from './part-pairs-parts.js';
import { orderOf, tryParts } from './part-pairs-run.js';

type Stands =
  | 'states itself'
  /** It says who and when; what the engine asks inside is not. */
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

/** What stands at each place that is not known, however deep. */
function standsAt(design: Row): ReadonlyMap<string, string> {
  const at = new Map<string, unknown[]>();
  unnamedIn(design, namedKeys(), '', (place, what) => {
    const name = place.slice(1);
    at.set(name, [...(at.get(name) ?? []), what]);
  });
  return new Map([...at].map(([place, what]) => [place, JSON.stringify(what)]));
}
export function kindsStand(): {
  readonly kinds: readonly KindStands[];
  /** Places that no block states, not even as “not known, because”. */
  readonly unknown: readonly string[];
} {
  /** For each kind, what is newly open in each part that carries it. */
  const of = new Map<string, (readonly string[])[]>();
  const unknown = new Set<string>();
  const honest = new Set(
    configBlocks().flatMap(({ open }) => Object.keys(open ?? {})),
  );
  const open = (design: Row) => {
    const places = new Set(unstated(design).map(({ subject }) => subject));
    for (const { subject, why } of unstated(design))
      if (!honest.has(subject) && why.startsWith('Nothing says'))
        unknown.add(subject);
    const what = standsAt(design);
    return new Map(
      checkConfig(design)
        .findings.filter(
          ({ answer, question }) =>
            answer === 'notKnown' && question === 'open',
        )
        .map(({ subject, story }) =>
          places.has(subject)
            ? ([subject, what.get(subject) ?? ''] as const)
            : ([`inside ${subject}`, story] as const),
        ),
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
    `${String(kinds.length)} kinds and ${String(CARRIER_KINDS.length)} carrier: ${String(count('states itself'))} state themselves, ${String(count('inside open'))} but for the inside of their engine, ${String(count('by hand'))} by hand, ${String(count('not tried'))} not tried; places nobody knows: ${unknown.join(', ') || 'none'}`,
  );
  process.exit(0);
}
