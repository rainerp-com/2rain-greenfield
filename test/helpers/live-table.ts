/**
 * CHANGE-1, part 1: for every kind of change, on a live design, what a company
 * can do with it afterwards: change it, take it off, add it again; by which
 * change; and what Customize says when not. No list of kinds: the worked cases
 * of the upgrade tests are walked, and what could be sent next is read off the
 * kind's own schema, so next month's kinds are in it by themselves.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

import {
  canonicalize,
  canonicalizeNormalized,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { takenOffOf } from '../../packages/customization/src/change-kinds/index.js';
import {
  applyCustomizationPatches,
  authoredOfStored,
  CustomizationPatchSchema,
  type CustomizationPatch,
  type SingleCustomizationPatch,
} from '../../packages/customization/src/index.js';
import { putAway } from '../../packages/customization/src/put-away.js';
import {
  holdsOnLive,
  workOutLiveChange,
} from '../../packages/customization/src/live-change.js';
import {
  edits,
  ofStore,
  onLive,
  standsAt,
  type LiveEdit,
  type StoredDifference,
} from '../../packages/customization/src/live-edits.js';
import { membersOf } from '../../packages/customization/src/upgrade-answers.js';
import type { LiveChange } from '../../packages/customization/src/what-stands.js';
import { asSeen } from './live-company.js';

export type Json = Record<string, unknown>;
export interface Case {
  readonly source: Json;
  readonly prefix: readonly unknown[];
  readonly change: unknown;
}
type Way =
  { readonly by: string; readonly sends: Json } | { readonly says: string };
export interface Row {
  readonly kind: string;
  /** The smallest thing sent that does it today; or what Customize says. */
  readonly changed: Way;
  readonly takenOff: Way;
  readonly again: { readonly by: string } | { readonly says: string };
  /** With the one general change: whether the design is what it was before; or
   * why it is refused. */
  readonly general: string;
  /** What its own way of taking it off keeps in use, and the general ending
   * would put away: then the kind has to say what ends it (`ends`). */
  readonly keeps?: readonly string[];
  /** What the go-live says where a right or an approval would come back or go:
   * whoever ends such a thing waits for slice 5 of CHANGE-1. */
  readonly opens?: string;
  /** What stays of it for what happened with it (`taken-off.ts`, `ends`). Money,
   * stock and signatures are not ended by the general change before it is said. */
  readonly stays: Stays;
  /** The forms of the kind that are judged otherwise than its plainest one. */
  readonly forms?: Readonly<Record<string, Stays>>;
}
type Stays = 'nothing has to' | 'said' | 'not said yet';

interface Def {
  readonly type: string;
  readonly options?: readonly Schema[];
  readonly in?: Schema;
  readonly innerType?: Schema;
  readonly shape?: Readonly<Record<string, Schema>>;
  readonly values?: readonly unknown[];
  readonly entries?: Readonly<Record<string, unknown>>;
}
interface Schema {
  readonly _zod: { readonly def: Def };
}
const def = (schema: Schema) => schema._zod.def;
const inner = (schema: Schema): { schema: Schema; may: Set<string> } => {
  const may = new Set<string>();
  let at = schema;
  for (;;) {
    const { type, innerType, in: into } = def(at);
    if (type === 'optional' || type === 'nullable') may.add(type);
    const next = innerType ?? (type === 'pipe' ? into : undefined);
    if (!next) return { schema: at, may };
    at = next;
  }
};
const variants = (schema: Schema): readonly Schema[] => {
  const { schema: at } = inner(schema);
  return def(at).type === 'union' ? def(at).options!.flatMap(variants) : [at];
};
const KINDS = variants(CustomizationPatchSchema as never);

/** What could be sent in the place of one value: one step away from it. */
function others(value: unknown, schema: Schema | undefined): unknown[] {
  const told = schema ? inner(schema) : undefined;
  const out: unknown[] = [];
  if (told?.may.has('nullable')) out.push(null);
  if (told?.may.has('optional') && value !== undefined) out.push(undefined);
  for (const one of schema ? variants(schema) : []) {
    const { type, values, entries, shape } = def(one);
    if (type === 'boolean') out.push(true, false);
    if (type === 'literal') out.push(...values!);
    if (type === 'enum') out.push(...Object.values(entries!).slice(0, 6));
    if (type === 'array') out.push([]);
    if (type === 'object' && value && typeof value === 'object') {
      if (!Object.keys(value).every((key) => key in shape!)) continue;
      for (const key of Object.keys(shape!))
        for (const other of others((value as Json)[key], shape![key])) {
          const made = { ...(value as Json), [key]: other };
          if (other === undefined) delete made[key];
          out.push(made);
        }
    }
  }
  if (typeof value === 'number') out.push(value + 1);
  if (typeof value === 'string' && /^[A-Z][^:]*$/u.test(value))
    out.push(`${value} two`);
  if (Array.isArray(value) && value.length > 1) out.push(value.slice(0, -1));
  return out;
}

const bytes = (design: Json) =>
  canonicalizeNormalized(normalizeApplicationPackage(design));
const stored = (design: Json) => {
  const normal = new TextEncoder().encode(bytes(design));
  return { normal, authored: authoredOfStored(normal) };
};
const unasked = () => ({ status: 'bound' }) as never;

/** Every single step away from a change that its own schema takes. */
export function nextOf(change: Json): readonly Json[] {
  const revised =
    'predecessor' in change || typeof change.revisionId === 'string'
      ? { ...change, predecessor: change.setRevision ?? change.revisionId }
      : null;
  const seen = new Set([JSON.stringify(change)]);
  return [change, ...(revised ? [revised] : [])].flatMap((from) =>
    KINDS.filter((kind) => {
      const own = def(kind).shape?.kind;
      return own && others(undefined, own).includes(change.kind);
    }).flatMap((kind) =>
      others(from, kind).flatMap((one) => {
        const read = CustomizationPatchSchema.safeParse(one);
        const text = JSON.stringify(one);
        if (!read.success || seen.has(text)) return [];
        seen.add(text);
        return [one as Json];
      }),
    ),
  );
}

/** What another kind says of the same thing: its own words, and for the rest
 * what the change has under the same name. */
function elsewhere(change: Json): readonly Json[] {
  const has = new Map<string, unknown>();
  const walk = (value: Json) => {
    for (const [key, one] of Object.entries(value)) {
      if (!has.has(key)) has.set(key, one);
      if (one && typeof one === 'object' && !Array.isArray(one))
        walk(one as Json);
    }
  };
  walk(change);
  return KINDS.flatMap((kind) => {
    const made: Json = {};
    for (const [key, schema] of Object.entries(def(kind).shape ?? {})) {
      const { schema: at, may } = inner(schema);
      const { type, values } = def(at);
      if (type === 'literal' && !may.has('optional')) made[key] = values![0];
      else if (has.has(key)) made[key] = has.get(key);
      else if (!may.has('optional')) return [];
    }
    return made.kind !== change.kind &&
      CustomizationPatchSchema.safeParse(made).success
      ? [made]
      : [];
  });
}

/** What names the thing by the ID it got, as the screen of a kind does: that
 * alone, with one more word (take it off), and beside all that it said. */
function byItsId(change: Json, ids: readonly string[]): readonly Json[] {
  const out: Json[] = [];
  for (const kind of KINDS) {
    const { shape = {} } = def(kind);
    if (!shape.kind || !others(undefined, shape.kind).includes(change.kind))
      continue;
    const keys = Object.keys(shape);
    const words = keys.flatMap((key) =>
      others(undefined, shape[key])
        .filter((one) => one !== undefined && key !== 'kind')
        .map((one) => ({ [key]: one })),
    );
    for (const id of ids)
      for (const key of keys) {
        if (change[key] !== undefined) continue;
        const alone = { kind: change.kind, [key]: id };
        const whole = { ...change, [key]: id };
        out.push(
          alone,
          ...words.map((word) => ({ ...alone, ...word })),
          ...(others(whole, kind).filter(
            (one) => (one as Json)[key] === id,
          ) as Json[]),
        );
      }
  }
  const seen = new Set<string>();
  return out.filter((one) => {
    const text = JSON.stringify(one);
    if (seen.has(text) || !CustomizationPatchSchema.safeParse(one).success)
      return false;
    seen.add(text);
    return true;
  });
}

const same2 = (left: unknown, right: unknown) =>
  JSON.stringify(left) === JSON.stringify(right);

const short = (change: Json, next: Json): string => {
  const said = Object.keys({ ...change, ...next }).flatMap((key) =>
    JSON.stringify(change[key]) === JSON.stringify(next[key])
      ? []
      : [`${key}: ${JSON.stringify(next[key])?.slice(0, 60) ?? 'left out'}`],
  );
  return `${String(next.kind)} with ${said.join(', ')}`;
};

/** Whether one place of a design says neither what the change wrote there nor
 * what stood there before it: a later one wrote it. */
const wroteOver = (design: Json, { at, was, now }: LiveEdit) => {
  const says = standsAt(design, at) ?? null;
  const text = (one: unknown) =>
    Array.isArray(one) && !one.length
      ? 'null'
      : canonicalize((one ?? null) as never);
  return (
    text(says) !== text(now) &&
    createHash('sha256')
      .update(canonicalize(says as never))
      .digest('hex') !== was
  );
};
/** A difference on the design it was worked out on, as it goes live. */
function put(
  live: { readonly normal: Uint8Array; readonly authored: Json },
  patch: LiveChange,
) {
  const design = onLive(
    live.authored,
    ofStore(patch.difference as StoredDifference)!,
  );
  assert.ok(design);
  putAway(
    design,
    live.authored,
    JSON.parse(new TextDecoder().decode(live.normal)) as Json,
    patch.old !== undefined,
  );
  return stored(design);
}
/** The fields, links and record types that are not put away. */
const stillUsed = (design: Json): string[] =>
  (
    [
      ['entities', 'entityId'],
      ['fields', 'fieldId'],
      ['relations', 'relationId'],
    ] as const
  ).flatMap(([table, key]) =>
    ((design[table] ?? []) as Json[]).flatMap((row) =>
      row.lifecycle === 'retired' ? [] : [String(row[key])],
    ),
  );
const staysOf = (
  forms: readonly SingleCustomizationPatch[],
  design: Json,
): Stays =>
  !forms.some((one) => holdsOnLive(one))
    ? 'nothing has to'
    : forms.every((one) => {
          const { ends, keepsAtEnd } = takenOffOf(one.kind) as {
            ends?: (patch: never, design: Json) => unknown;
            // CHANGE-VALUES-1: the last answer stays as what somebody typed.
            keepsAtEnd?: (patch: never) => unknown;
          };
          return ends?.(one as never, design) ?? keepsAtEnd?.(one as never);
        })
      ? 'said'
      : 'not said yet';

/** The plainest value that a schema takes, as far as a form is judged by it. */
function plainest(schema: Schema): unknown {
  const { schema: at } = inner(schema);
  const { type, options, values, entries, shape } = def(at);
  if (type === 'union') return plainest(options![0]!);
  if (type === 'literal') return values![0];
  if (type === 'enum') return Object.values(entries!)[0];
  if (type === 'array') return [];
  if (type === 'boolean') return true;
  if (type === 'number') return 1;
  if (type === 'object')
    return Object.fromEntries(
      Object.entries(shape!).flatMap(([key, one]) =>
        inner(one).may.has('optional') ? [] : [[key, plainest(one)]],
      ),
    );
  return 'x';
}
/** Every value one option away from the plainest, with the option's name. */
function options(schema: Schema, deep = 0): (readonly [string, unknown])[] {
  const { schema: at, may } = inner(schema);
  const {
    type,
    options: of,
    values,
    entries,
    shape,
    element,
  } = def(at) as Def & {
    readonly element?: Schema;
  };
  const out: (readonly [string, unknown])[] = [];
  if (may.has('nullable')) out.push([' null', null]);
  if (deep > 3) return out;
  if (type === 'union')
    out.push(
      ...of!.flatMap((one) => [
        ...(def(inner(one).schema).shape?.kind
          ? [
              [
                ` ${String((plainest(one) as Json).kind)}`,
                plainest(one),
              ] as const,
            ]
          : []),
        ...options(one, deep + 1),
      ]),
    );
  const said = values ?? (entries ? Object.values(entries) : []);
  if (said.length > 1)
    out.push(...said.map((one) => [` ${String(one)}`, one] as const));
  if (type === 'boolean') out.push([' true', true], [' false', false]);
  if (type === 'array' && element)
    out.push(
      ['', [plainest(element)]],
      ...options(element, deep + 1).map(
        ([name, one]) => [` one${name}`, [one]] as const,
      ),
    );
  if (type === 'object')
    for (const [key, one] of Object.entries(shape!)) {
      if (key === 'kind') continue;
      const plain = plainest(at) as Json;
      if (inner(one).may.has('optional'))
        out.push([`.${key}`, { ...plain, [key]: plainest(one) }]);
      out.push(
        ...options(one, deep + 1).map(
          ([name, value]) =>
            [`.${key}${name}`, { ...plain, [key]: value }] as const,
        ),
      );
    }
  return out;
}
/** Every form of a kind that differs in one option from a plain one. */
function formsOf(
  kind: string,
): readonly (readonly [string, SingleCustomizationPatch])[] {
  const seen = new Set<string>();
  return KINDS.filter((one) => {
    const own = def(one).shape?.kind;
    return own && others(undefined, own).includes(kind);
  })
    .flatMap((one) => [['', plainest(one)] as const, ...options(one)])
    .flatMap(([name, form]) => {
      if (seen.has(name)) return [];
      seen.add(name);
      return [[name, { ...(form as Json), kind }] as const];
    }) as unknown as readonly (readonly [string, SingleCustomizationPatch])[];
}

export function rowOf(
  kind: string,
  { source, prefix, change }: Case,
  /** What did it when the table was made; absent: it is looked for. */
  pinned?: Row,
): Row {
  const chain = [...prefix, change].map((one) =>
    CustomizationPatchSchema.parse(one),
  );
  const of = (changes: readonly CustomizationPatch[]) => {
    const made = applyCustomizationPatches(source, changes);
    if (made.status !== 'applied')
      throw new Error(`${kind}: ${JSON.stringify(made).slice(0, 300)}`);
    return stored(made.authored);
  };
  const before = chain.length > 1 ? of(chain.slice(0, -1)) : stored(source);
  const live = of(chain);
  const send = (
    next: unknown,
    on = live.authored,
    held: readonly CustomizationPatch[] = chain,
  ) => {
    const read = CustomizationPatchSchema.safeParse(next);
    if (!read.success) return { says: 'It is not a change that can be sent.' };
    try {
      const made = applyCustomizationPatches(
        on,
        [...held, read.data],
        undefined,
        true,
        unasked,
        undefined,
        undefined,
        false,
        held.length,
      );
      if (made.status !== 'applied')
        // A revision gets an ID of its own each time.
        return {
          says: made.message.replaceAll(
            /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gu,
            '<own>',
          ),
        };
      return stored(made.authored);
    } catch (error) {
      return { says: `stops: ${String((error as Error).message)}` };
    }
  };
  const same = (left: Uint8Array, right: Uint8Array) =>
    Buffer.from(left).equals(Buffer.from(right));
  const wrote = edits(live.authored, before.authored);
  /** The IDs of the things it made, those of the design's own tables first. */
  const own = wrote
    .flatMap(({ at }) => {
      const last = at.at(-1);
      const id =
        typeof last === 'object'
          ? /^\w+ ([\w.]+:[\w.-]+)$/u.exec(last.one)
          : null;
      return id ? [{ id: id[1]!, deep: at.length }] : [];
    })
    .sort((left, right) => left.deep - right.deep)
    .map(({ id }) => id)
    .filter((id, index, all) => all.indexOf(id) === index)
    .slice(0, 4);
  /** How much of what the change wrote still stands. */
  const stands = (design: Json) => {
    const text = JSON.stringify(design);
    return wrote.filter((edit) => {
      const last = edit.at.at(-1)!;
      return 'was' in edit && typeof last === 'object'
        ? !last.one.startsWith('{') &&
            text.includes(JSON.stringify(last.one.split(' ')[1]))
        : wroteOver(design, edit);
    }).length;
  };
  /** Whether what the change wrote says something else now. Where it made
   * things of its own, one of those; a second thing beside them, on the same
   * page or in the same list, is no change of the first. */
  const things = wrote.filter(
    (one) =>
      'was' in one && !('now' in one) && typeof one.at.at(-1) === 'object',
  );
  const other = (design: Json) =>
    edits(live.authored, design).some(({ at }) =>
      (things.length ? things : wrote).some((own) =>
        own.at.every((step, index) => same2(step, at[index])),
      ),
    );
  // Of a set, the part that is of this kind.
  const sent = (
    (change as Json).kind === 'changeSet'
      ? ((change as Json).patches as Json[]).findLast(
          (one) => one.kind === kind,
        )
      : change
  ) as Json;
  let changed: Row['changed'] | undefined;
  let takenOff: Row['takenOff'] | undefined;
  let again: Row['again'] | undefined;
  const twice = send(sent);
  if (wrote.length)
    for (const next of pinned
      ? [pinned.changed, pinned.takenOff].flatMap((one) =>
          'sends' in one ? [one.sends] : [],
        )
      : [...nextOf(sent), ...byItsId(sent, own), ...elsewhere(sent)]) {
      if (changed && takenOff) break;
      const made = send(next);
      if ('says' in made) continue;
      if (same(made.normal, live.normal)) continue;
      // Another kind takes it off only where nothing at all is left of it.
      if (
        same(made.normal, before.normal) ||
        (next.kind === sent.kind && stands(made.authored) === 0)
      ) {
        if (takenOff) continue;
        takenOff = { by: short(sent, next), sends: next };
        const back = send(sent, made.authored, [
          ...chain,
          CustomizationPatchSchema.parse(next),
        ]);
        again = 'says' in back ? back : { by: 'the same change' };
      } else if (other(made.authored))
        changed ??= { by: short(sent, next), sends: next };
    }
  // The one general change, by its own rule and no list.
  const patchIds = chain.map(
    (_, index) =>
      `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
  );
  const about = chain.length - 1;
  const ending = workOutLiveChange(
    { kind: 'declareLiveChange', of: patchIds[about]! },
    {
      chain,
      origins: patchIds.map((patchId) => ({ patchId, differentBase: false })),
      answers: [],
      base: before.authored,
      held: about,
      tip: live.normal,
    },
  );
  const ended = 'patch' in ending ? put(live, ending.patch) : null;
  let general = 'refused' in ending ? `refused: ${ending.refused}` : '';
  if (ended) {
    const whole =
      asSeen(ended.authored, before.authored) ===
      asSeen(before.authored, ended.authored);
    const back = send(change, ended.authored, chain.slice(0, -1));
    general = `${whole ? 'ends whole' : 'ends, but something else is left'}; again: ${'says' in back ? back.says : 'yes'}`;
  }
  // What it holds values in, and its own way leaves in use.
  const own_ =
    takenOff && 'sends' in takenOff && takenOff.sends.kind === sent.kind
      ? send(takenOff.sends)
      : null;
  const keeps =
    ended && own_ && !('says' in own_)
      ? stillUsed(own_.authored).filter(
          (id) =>
            !stillUsed(ended.authored).includes(id) &&
            stillUsed(live.authored).includes(id),
        )
      : [];
  const stated = membersOf(chain.at(-1)!).filter((one) => one.kind === kind);
  const stays = staysOf(stated, live.authored);
  const forms = Object.fromEntries(
    formsOf(kind).flatMap(([name, form]) => {
      const judged = staysOf([form], live.authored);
      return judged === staysOf([formsOf(kind)[0]![1]], live.authored)
        ? []
        : [[name, judged]];
    }),
  );
  const none = {
    says:
      'says' in twice
        ? twice.says
        : 'Sent once more it is taken, and nothing of it is another.',
  };
  return {
    kind,
    changed: changed ?? none,
    takenOff: takenOff ?? none,
    again: again ?? { says: 'It is there: nothing took it off.' },
    general,
    ...(keeps.length && { keeps }),
    stays,
    ...(Object.keys(forms).length && { forms }),
  };
}

/** Kinds that the general change cannot end, each with its reason in words. */
const WHY_NOT: Readonly<Record<string, string>> = {
  declareLiveChange:
    'It is the general change itself. An ending is ended by naming it.',
  changeSet: 'Each part of it is ended by itself, by its place in the set.',
};
const PATH = 'test/fixtures/live-changes.json';

/** A case that is a set, as the changes it is made of, up to the one of this
 * kind; as the set where one of them does not stand alone. */
export function alone(kind: string, example: Case): Case {
  const { source, prefix, change } = example;
  const set = change as Json;
  if (set.kind !== 'changeSet' || kind === 'changeSet') return example;
  const patches = set.patches as Json[];
  const at = patches.findLastIndex((one) => one.kind === kind);
  const chain = [...prefix, ...patches.slice(0, at + 1)].map((one) =>
    CustomizationPatchSchema.safeParse(one),
  );
  if (!chain.every((one) => one.success)) return example;
  const made = applyCustomizationPatches(
    source,
    chain.map((one) => one.data!),
  );
  return made.status === 'applied'
    ? {
        source,
        prefix: [...prefix, ...patches.slice(0, at)],
        change: patches[at],
      }
    : example;
}

/**
 * The table, a quarter of the kinds at a time. Red: a kind that is not in it, a
 * way that does not work any more, and a kind that neither ends whole by the
 * general change nor says why not. `UPDATE_LIVE_CHANGES=1`
 * looks a new kind up; one that stands there is taken out by hand first.
 */
export async function assertLiveTable(part: 1 | 2 | 3 | 4): Promise<void> {
  // Loaded late: the worked cases take their time, and only one file each asks.
  const { changeKindBase, changeKindCases } =
    await import('./change-kind-cases.js');
  const { endedInCompiler } = await import('./live-compiled.js');
  const pins = JSON.parse(readFileSync(PATH, 'utf8')) as Record<string, Row>;
  const cases = Object.entries(
    changeKindCases as Record<string, Partial<Case>>,
  );
  for (const [index, [kind, one]] of cases.entries()) {
    if (index % 4 !== part - 1 || kind in WHY_NOT) continue;
    const whole = {
      source: one.source ?? (changeKindBase as Json),
      prefix: one.prefix ?? [],
      change: one.change,
    };
    const example = alone(kind, whole);
    if (process.env.UPDATE_LIVE_CHANGES === '1' && !pins[kind]) {
      const row = rowOf(kind, example);
      const said = endedInCompiler(whole);
      pins[kind] = {
        ...row,
        ...(said.startsWith('By this ') && { opens: said.split(' {')[0]! }),
      };
      writeFileSync(PATH, `${JSON.stringify(pins, null, 1)}\n`);
    }
    const pin = pins[kind];
    assert.ok(
      pin,
      `${kind} does not say how it is changed or taken off a live design: UPDATE_LIVE_CHANGES=1`,
    );
    const { opens, ...judged } = pin;
    assert.deepEqual(rowOf(kind, example, pin), judged, kind);
    // What holds money, stock or a signature is refused until it says what
    // stays of it; so is what wrote nothing into the design.
    if (pin.stays === 'not said yet') {
      assert.match(pin.general, /^refused: “.* holds money, stock or a/u, kind);
      continue;
    }
    if (
      /^refused: (?:It wrote nothing into your design|A record can have what)/u.test(
        pin.general,
      )
    )
      continue;
    assert.match(
      pin.general,
      // Of a stage the way on stays, and of what has `ends` what it leaves.
      'stays' in takenOffOf(kind as SingleCustomizationPatch['kind']) ||
        pin.stays === 'said' ||
        'ends' in takenOffOf(kind as SingleCustomizationPatch['kind'])
        ? /^ends/u
        : /^ends whole;/u,
      `${kind} is not ended by the general change, and says no reason`,
    );
    assert.equal(
      pin.keeps,
      undefined,
      `${kind}: its own way keeps something that the general ending puts away. Say what ends it (taken-off.ts, ends)`,
    );
    if (pin.stays === 'nothing has to')
      assert.equal(
        endedInCompiler(whole).split(' {')[0],
        opens ?? 'ends',
        kind,
      );
  }
}
