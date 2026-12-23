/**
 * PAIRS-1: adds two parts to the company in one order and says what happened.
 * No database: the product's drafting function, its apply path with the
 * checks Save makes, and the real compiler, in process.
 */
import { createHash } from 'node:crypto';
import nodeCrypto from 'node:crypto';
import { syncBuiltinESMExports } from 'node:module';

import { canonicalize } from '../../packages/canonical-model/src/index.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  compileCustomizationCandidate,
  createChainApplier,
  pinCompiledPostings,
  type ChainApplier,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { companyAuthored, recorded, type Row } from './part-pairs-company.js';
import { PARTS, type Part } from './part-pairs-parts.js';
import { acknowledgement, tip } from './rental-discovery-steps.js';

const IN_PROCESS = {
  kind: 'processIsolatedCompile',
  heapLimitBytes: 2 * 1024 * 1024 * 1024,
  wallClockLimitMilliseconds: 120_000,
} as const;

/** View drafts mint random IDs: here they follow from the part alone. */
function seeded<T>(seed: string, run: () => T): T {
  const real = nodeCrypto.randomUUID;
  let n = 0;
  nodeCrypto.randomUUID = (() => {
    const h = createHash('sha256')
      .update(`${seed}/${String((n += 1))}`)
      .digest('hex');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
  }) as typeof real;
  syncBuiltinESMExports();
  try {
    return run();
  } finally {
    nodeCrypto.randomUUID = real;
    syncBuiltinESMExports();
  }
}

export const partOf = (id: string): Part => {
  const found = PARTS.find((one) => one.id === id);
  if (!found) throw new Error(`no part ${id}`);
  return found;
};
const fills = (slot: string): Part => {
  const found = PARTS.find((one) => one.slot === slot);
  if (!found) throw new Error(`no part fills ${slot}`);
  return found;
};

/**
 * The parts in the order an owner adds them: what `first` needs, `first`, what
 * `second` still needs, `second`. A need the other part of the pair fills is
 * filled by it. `backwards`: `first` stands on `second`, so only the other
 * order exists. `choice`: one of them needs a choice the other one excludes.
 */
export function orderOf(
  first: Part,
  second?: Part,
): readonly Part[] | 'backwards' | 'choice' {
  const out: Part[] = [];
  let problem: 'backwards' | 'choice' | undefined;
  const wanted = (need: string) =>
    need.includes('.') ? partOf(need) : undefined;
  const add = (part: Part) => {
    if (out.includes(part)) return;
    for (const need of part.needs ?? []) {
      const exact = wanted(need);
      const slot = exact ? exact.slot : need;
      const there = out.find((one) => slot !== undefined && one.slot === slot);
      if (exact ? out.includes(exact) : there) continue;
      if (there) problem ??= 'choice';
      const other = [first, second].find(
        (one) => one && one !== part && one.slot === slot && slot !== undefined,
      );
      if (other && exact && other !== exact) problem ??= 'choice';
      if (other && !out.includes(other)) {
        problem ??= 'backwards';
        continue;
      }
      if (exact === second && second) {
        problem ??= 'backwards';
        continue;
      }
      add(exact ?? fills(need));
    }
    out.push(part);
  };
  add(first);
  if (second) add(second);
  return problem ?? out;
}

export interface Tried {
  /** Which part did not go in, and where it stopped. */
  readonly at?: string;
  readonly stage: 'worked' | 'form' | 'saved' | 'compiler' | 'crash';
  readonly said?: string;
  /** The form refused, and the change of the part alone was refused as well. */
  readonly form?: string;
  readonly authored?: Row;
  readonly chain: readonly CustomizationPatch[];
}

const textOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);
/** A program error, never a sentence for an owner. */
const crashed = (error: unknown) =>
  error instanceof TypeError ||
  error instanceof RangeError ||
  error instanceof ReferenceError;

export const normalized = (authored: Row) =>
  normalizeApplicationPackage(structuredClone(authored) as never);

/** The sentences of a refused application, or the error's own text. */
const ruleOf = (error: unknown): string => {
  const { diagnostics } = error as { diagnostics?: readonly Row[] };
  return diagnostics?.length
    ? sentences(diagnostics)
    : `${(error as Error).constructor.name}: ${textOf(error)}`;
};
const sentences = (diagnostics: readonly unknown[]) =>
  diagnostics
    .slice(0, 2)
    .map((one) => {
      const d = one as Row;
      return `${String(d.code ?? '')}: ${String(d.rule ?? d.message ?? '')}`;
    })
    .join(' | ');

type Applied =
  | { readonly authored: Row; readonly chain: readonly CustomizationPatch[] }
  | { readonly said: string; readonly crash?: true };

/** One recorded change after the ones before it, as Save applies it. */
export function applyOn(
  chain: readonly CustomizationPatch[],
  change: CustomizationPatch,
  applier?: ChainApplier,
): Applied {
  const attempt = (patch: CustomizationPatch): Applied => {
    const next = [...chain, patch];
    try {
      const result = applyCustomizationPatches(
        companyAuthored(),
        next,
        undefined,
        true,
        undefined,
        applier,
      );
      return result.status === 'applied'
        ? { authored: result.authored as Row, chain: next }
        : {
            said:
              result.status === 'refused'
                ? `${result.code}: ${result.message}`
                : `UNSUPPORTED: ${result.message}`,
          };
    } catch (error) {
      return {
        said: `${(error as Error).constructor.name}: ${textOf(error)}`,
        crash: true,
      };
    }
  };
  const members = change.kind === 'changeSet' ? change.patches : [change];
  const once = attempt(change);
  if (
    'said' in once ||
    !members.some((one) => one.kind === 'declareOpenItemPosting')
  )
    return once;
  // As Save does: a posting is pinned to the application it was reviewed on.
  let pinned: CustomizationPatch | null | undefined;
  try {
    pinned = pinCompiledPostings(change, normalized(once.authored) as never);
  } catch (error) {
    // The application as a whole is refused before it is compiled.
    return { said: ruleOf(error) };
  }
  return pinned ? attempt(pinned) : { said: 'NOT PINNED' };
}

const alone = new Map<string, CustomizationPatch | null>();
/** The change of a part on a company that has only what the part needs. */
function changeAlone(part: Part): CustomizationPatch | null {
  if (!alone.has(part.id)) {
    alone.set(part.id, null);
    const tried = tryParts(orderOf(part) as readonly Part[]);
    if (tried.stage === 'worked') alone.set(part.id, tried.chain.at(-1)!);
  }
  return alone.get(part.id)!;
}

/** Tries parts one after another on the company; stops at the first that fails. */
export function tryParts(
  order: readonly Part[],
  from?: Tried,
  applier: ChainApplier = createChainApplier(),
): Tried {
  let authored = from?.authored ?? companyAuthored();
  let chain = from?.chain ?? [];
  for (const [index, part] of order.entries()) {
    let change: CustomizationPatch;
    let form: string | undefined;
    try {
      const drafted = seeded(part.id, () =>
        part.draft(structuredClone(authored), chain),
      );
      const only = drafted as { kind?: string; patches?: readonly unknown[] };
      change = recorded(
        only.kind === 'changeSet' && only.patches?.length === 1
          ? only.patches[0]
          : drafted,
      );
    } catch (error) {
      if (crashed(error))
        return {
          at: part.id,
          stage: 'crash',
          said: `${(error as Error).constructor.name}: ${textOf(error)}`,
          chain,
        };
      form = textOf(error);
      // What would Save say to the change this part makes on its own?
      const own = index || from ? changeAlone(part) : null;
      if (!own) return { at: part.id, stage: 'form', said: form, chain };
      change = own;
    }
    const applied = applyOn(chain, change, applier);
    if ('said' in applied)
      return {
        at: part.id,
        stage: applied.crash ? 'crash' : 'saved',
        said: applied.said,
        ...(form !== undefined && { form }),
        chain,
      };
    if (form !== undefined)
      return {
        at: part.id,
        stage: 'form',
        said: form,
        // Saving takes what the form does not offer.
        form: 'SAVE ACCEPTS IT',
        chain,
      };
    ({ authored, chain } = applied);
  }
  return { stage: 'worked', authored, chain };
}

let parent: Parameters<typeof compileCustomizationCandidate>[0]['parent'];
/** The compiler over the company and a chain; null when it compiles. */
export function compiles(
  chain: readonly CustomizationPatch[],
): { readonly said: string; readonly crash?: true } | null {
  parent ??= tip;
  try {
    const result = compileCustomizationCandidate({
      acknowledgement,
      base: companyAuthored(),
      chain,
      parent,
      sandbox: IN_PROCESS,
    });
    if (result.status === 'compiled') return null;
    if (result.status === 'rejected') {
      return { said: sentences(result.diagnostics) || result.message };
    }
    return { said: JSON.stringify(result).slice(0, 400) };
  } catch (error) {
    return {
      said: `${(error as Error).constructor.name}: ${textOf(error)}`,
      crash: true,
    };
  }
}

/** Where a thing is shown, and the running numbers of a query's columns. */
const PLACES = new Set(['orderKey', 'priority', 'selectionId']);
const strip = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(strip)
    : typeof value !== 'object' || value === null
      ? value
      : Object.fromEntries(
          Object.entries(value)
            .filter(([key]) => !PLACES.has(key))
            .map(([key, one]) => [key, strip(one)]),
        );
const bytes = (value: unknown) => canonicalize((value ?? null) as never);
const nameOf = (value: unknown): string => {
  if (typeof value !== 'object' || value === null) return bytes(value);
  const own = value as Row;
  const id = Object.entries(own).find(
    ([key, one]) => /(?:Id|^id|Key)$/u.test(key) && typeof one === 'string',
  )?.[1];
  const refersTo = Object.values(own).find(
    (one) => typeof (one as Row | null)?.targetId === 'string',
  ) as Row | undefined;
  return String(id ?? refersTo?.targetId ?? bytes(value).slice(0, 80)).replace(
    /^northstar\.app:/u,
    '',
  );
};

/** What differs between two applications, by meaning; none when nothing does. */
export function differences(one: unknown, other: unknown, at = ''): string[] {
  if (at === '') {
    one = strip(one);
    other = strip(other);
  }
  if (bytes(one) === bytes(other)) return [];
  if (Array.isArray(one) && Array.isArray(other)) {
    const left = new Set(one.map(bytes));
    const right = new Set(other.map(bytes));
    const onlyOne = one.filter((entry) => !right.has(bytes(entry)));
    const onlyOther = other.filter((entry) => !left.has(bytes(entry)));
    // The same entries in another order: only where a thing is shown.
    if (!onlyOne.length && !onlyOther.length) return [];
    const partner = (entry: unknown, among: readonly unknown[]) =>
      typeof entry === 'object'
        ? among.find((each) => nameOf(each) === nameOf(entry))
        : undefined;
    return [
      ...onlyOne.flatMap((entry) => {
        const match = partner(entry, onlyOther);
        return match === undefined
          ? [`${at} first way only: ${nameOf(entry)}`]
          : differences(entry, match, `${at} ${nameOf(entry)}`);
      }),
      ...onlyOther
        .filter((entry) => partner(entry, onlyOne) === undefined)
        .map((entry) => `${at} second way only: ${nameOf(entry)}`),
    ];
  }
  if (
    typeof one === 'object' &&
    one !== null &&
    typeof other === 'object' &&
    other !== null &&
    !Array.isArray(one) &&
    !Array.isArray(other)
  )
    return [...new Set([...Object.keys(one), ...Object.keys(other)])].flatMap(
      (key) =>
        differences((one as Row)[key], (other as Row)[key], `${at}.${key}`),
    );
  return [`${at}: ${bytes(one).slice(0, 90)} / ${bytes(other).slice(0, 90)}`];
}
/** The same numbers from 0 up to 1 for the same seed (mulberry32). */
export function seededNumbers(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}
