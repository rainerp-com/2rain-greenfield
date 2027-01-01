/**
 * SETUP-CHECK-2: every key and every answer of a closed list that a design can
 * have, at every depth, taken from its strict schema and from no example, and how
 * each stands in the check: read by a block, asking nobody for a stated reason,
 * said to be “not known”, or silent (then it is “not known” in the check too, and
 * the list for new work names it). `node --import tsx test/helpers/config-sweep.ts`
 */
import '../../packages/canonical-model/src/config-blocks.js';
import { namedKeys } from '../../packages/canonical-model/src/config-contract.js';
import {
  answerIn,
  keyIn,
  kindIsNew,
  kindsOf,
  type KeyNode,
  type Stands,
} from '../../packages/canonical-model/src/config-keys.js';
import { VersionedAuthoredApplicationPackageSchema } from '../../packages/canonical-model/src/schemas.js';

interface Def {
  readonly type: string;
  readonly innerType?: Zod;
  readonly in?: Zod;
  readonly element?: Zod;
  readonly options?: readonly Zod[];
  readonly items?: readonly Zod[];
  readonly left?: Zod;
  readonly right?: Zod;
  readonly valueType?: Zod;
  readonly values?: readonly unknown[];
  readonly entries?: Readonly<Record<string, unknown>>;
  readonly getter?: () => Zod;
}
interface Zod {
  readonly def: Def;
  readonly shape?: Readonly<Record<string, Zod>>;
}
export interface Swept {
  /** Each key with where it stands, and why where somebody said it. */
  readonly keys: ReadonlyMap<string, Stands | 'silent'>;
  /** Each answer of a closed list, as `place=answer`. */
  readonly answers: ReadonlyMap<string, Stands | 'silent'>;
}

/** What a schema can be, with everything around it taken off. */
function parts(one: Zod, seen = new Set<Zod>()): readonly Zod[] {
  if (seen.has(one)) return [];
  seen.add(one);
  const { def } = one;
  const inner = def.getter ? def.getter() : (def.innerType ?? def.in);
  if (inner) return parts(inner, seen);
  const several = def.options ??
    def.items ?? [
      ...(def.element ? [def.element] : []),
      ...(def.left ? [def.left, def.right!] : []),
    ];
  return several.length ? several.flatMap((some) => parts(some, seen)) : [one];
}
const wordsOf = ({ def }: Zod): readonly string[] =>
  Object.values(def.type === 'enum' ? def.entries! : (def.values ?? [])).filter(
    (value): value is string => typeof value === 'string',
  );
/** One shape by its keys and its own fixed words: a schema that stands inside
 * itself is made anew at each depth. */
const signs = new WeakMap<Zod, string>();
const signOf = (one: Zod): string => {
  const known = signs.get(one);
  if (known !== undefined) return known;
  const sign = Object.entries(one.shape!)
    .map(([key, value]) =>
      value.def.type === 'literal' ? `${key}=${wordsOf(value).join('|')}` : key,
    )
    .sort()
    .join(' ');
  signs.set(one, sign);
  return sign;
};

export function sweep(
  schema: unknown = VersionedAuthoredApplicationPackageSchema,
  tree: KeyNode = namedKeys(),
): Swept {
  const keys = new Map<string, Stands | 'silent'>();
  const answers = new Map<string, Stands | 'silent'>();
  // Seen once as silent anywhere, it is silent.
  const put = (
    into: Map<string, Stands | 'silent'>,
    place: string,
    stands: Stands | 'silent',
  ) => {
    if (into.get(place) !== 'silent') into.set(place, stands);
  };
  const walked = new Map<KeyNode, Set<string>>();
  const visit = (one: Zod, node: KeyNode, place: string): void => {
    if (one.def.type === 'record') {
      const known = walked.get(node) ?? new Set<string>();
      if (known.has('*')) return;
      walked.set(node, known.add('*'));
      const any = keyIn(node, '*', undefined);
      if (any)
        for (const value of parts(one.def.valueType!))
          visit(value, any, `${place}.*`);
      else put(keys, `${place}.*`, 'silent');
      return;
    }
    if (!one.shape) return;
    const sign = signOf(one);
    const seen = walked.get(node) ?? new Set<string>();
    if (seen.has(sign)) return;
    walked.set(node, seen.add(sign));
    const kinds = parts(one.shape.kind ?? one.shape.source ?? one).flatMap(
      wordsOf,
    );
    for (const kind of kinds.length ? kinds : [undefined]) {
      const own = kind === undefined ? undefined : kindsOf(node).get(kind);
      const at = own ? `${place}:${String(kind)}` : place;
      if (own?.stands === 'open' || kindIsNew(node, kind)) {
        put(keys, `${place}:${String(kind)}`, own?.stands ?? 'silent');
        continue;
      }
      for (const [key, value] of Object.entries(one.shape)) {
        const next = keyIn(node, key, kind);
        const here = `${at ? `${at}.` : ''}${key}`;
        put(keys, here, next ? (next.stands ?? 'read') : 'silent');
        if (!next || next.stands === 'open') continue;
        const can = parts(value);
        // A list is closed where no other text may stand there.
        if (
          key !== 'schemaVersion' &&
          !(['kind', 'source'].includes(key) && kindsOf(node).size) &&
          !can.some(({ def }) =>
            ['string', 'template_literal'].includes(def.type),
          )
        )
          for (const word of can.flatMap(wordsOf))
            put(
              answers,
              `${here}=${word}`,
              // A list that is not written down at all is silent.
              !next.answers && !next.openAnswers.size
                ? 'silent'
                : (() => {
                    const how = answerIn(next, word);
                    if (how === 'said') return next.stands ?? 'read';
                    return how === 'new' ? 'silent' : 'open';
                  })(),
            );
        for (const some of can) visit(some, next, here);
      }
    }
  };
  for (const one of parts(schema as Zod)) visit(one, tree, '');
  return { keys, answers };
}
/** What nobody speaks of, not even as “not known, because”. */
export const silentIn = ({ keys, answers }: Swept): readonly string[] =>
  [...keys, ...answers]
    .flatMap(([place, stands]) => (stands === 'silent' ? [place] : []))
    .sort();

if (process.argv[1]?.endsWith('config-sweep.ts')) {
  const swept = sweep();
  for (const [what, all] of Object.entries(swept) as [
    string,
    Swept['keys'],
  ][]) {
    const count = (stands: string) =>
      [...all.values()].filter((one) => one === stands).length;
    console.log(
      `${String(all.size)} ${what}: ${String(count('read'))} read, ${String(count('quiet'))} ask nothing, ${String(count('open'))} not known, ${String(count('silent'))} silent`,
    );
  }
  console.log(silentIn(swept).join('\n'));
  process.exit(0);
}
