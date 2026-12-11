/**
 * BOM oracles (`docs/design-notes/BOM-PLANNING.md` §10), pure TypeScript,
 * used by the unit and PostgreSQL tests.
 *
 * - O1 explosion: a naive recursive walk over an in-memory graph with exact,
 *   reduced fractions (an implementation independent of the runtime's:
 *   no decimal text, no shared helper).
 * - O2 cycle: plain depth-first reachability.
 */

export interface OracleLine {
  readonly id: string;
  /** Decimal text, e.g. "2" or "0.5". */
  readonly qty: string;
  readonly child?: string;
  readonly item?: string;
}
export interface OracleList {
  readonly id: string;
  /** "This list makes" (absent = 1). */
  readonly batch?: string;
  readonly lines: readonly OracleLine[];
}
export type OracleGraph = ReadonlyMap<string, OracleList>;

const gcd = (a: bigint, b: bigint): bigint => {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b) [a, b] = [b, a % b];
  return a;
};
export class Fraction {
  readonly n: bigint;
  readonly d: bigint;
  constructor(n: bigint, d: bigint) {
    if (d === 0n) throw new Error('zero denominator');
    const sign = d < 0n ? -1n : 1n;
    const g = gcd(n, d) || 1n;
    this.n = (sign * n) / g;
    this.d = (sign * d) / g;
  }
  static of(text: string): Fraction {
    const [whole, frac = ''] = text.split('.');
    return new Fraction(BigInt(whole! + frac), 10n ** BigInt(frac.length));
  }
  times(o: Fraction) {
    return new Fraction(this.n * o.n, this.d * o.d);
  }
  over(o: Fraction) {
    return new Fraction(this.n * o.d, this.d * o.n);
  }
  /** Half away from zero, to `places`, as plain decimal text (no trailing zeros). */
  round(places: number): string {
    const neg = this.n < 0n;
    const n = neg ? -this.n : this.n;
    const s = 10n ** BigInt(places);
    const q = (n * s * 2n + this.d) / (this.d * 2n);
    let text = (q / s).toString();
    const rest = (q % s).toString().padStart(places, '0').replace(/0+$/u, '');
    if (places && rest) text += '.' + rest;
    return neg && q !== 0n ? '-' + text : text;
  }
}

export interface OracleRow {
  readonly level: number;
  readonly path: readonly string[];
  readonly lineId: string;
  readonly listId: string;
  readonly childId: string | null;
  readonly extended: Fraction;
}

/** O1: every level below `root`, `quantity` times, exact. */
export function oracleExplode(
  graph: OracleGraph,
  root: string,
  quantity = '1',
): OracleRow[] {
  const out: OracleRow[] = [];
  const visit = (
    listId: string,
    level: number,
    path: string[],
    factor: Fraction,
  ) => {
    const list = graph.get(listId)!;
    const batch = Fraction.of(list.batch ?? '1');
    for (const line of list.lines) {
      const extended = factor.times(Fraction.of(line.qty)).over(batch);
      out.push({
        level,
        path: [...path, listId],
        lineId: line.id,
        listId,
        childId: line.child ?? null,
        extended,
      });
      if (line.child) {
        if ([...path, listId].includes(line.child))
          throw new Error('oracle: cycle');
        visit(line.child, level + 1, [...path, listId], extended);
      }
    }
  };
  visit(root, 1, [], Fraction.of(quantity));
  return out;
}

/** O2: whether `from` reaches `to` through child links. */
export function oracleReaches(
  graph: OracleGraph,
  from: string,
  to: string,
): boolean {
  const seen = new Set<string>();
  const stack = [from];
  while (stack.length) {
    const node = stack.pop()!;
    if (node === to) return true;
    if (seen.has(node)) continue;
    seen.add(node);
    for (const line of graph.get(node)?.lines ?? [])
      if (line.child) stack.push(line.child);
  }
  return false;
}

/** A seeded generator (mulberry32), so a failing graph is reproducible. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A random DAG: at most `nodes` lists ordered so every child link points to a
 * later list (acyclic by construction), at most `depth` levels deep, random
 * quantities (up to 3 places) and batches.
 */
export function randomDag(
  random: () => number,
  options: { nodes: number; depth: number; id: (i: number) => string },
): { graph: Map<string, OracleList>; root: string } {
  const count = 2 + Math.floor(random() * (options.nodes - 1));
  // level[i]: the longest chain below list i, kept <= depth - 1.
  const ids = Array.from({ length: count }, (_, i) => options.id(i));
  const below = new Array<number>(count).fill(0);
  const graph = new Map<string, OracleList>();
  const qty = () => {
    const whole = 1 + Math.floor(random() * 9);
    const frac =
      Math.floor(random() * 4) === 0 ? '' : `.${Math.floor(random() * 1000)}`;
    return `${whole}${frac}`.replace(/\.0*$/u, '');
  };
  for (let i = count - 1; i >= 0; i -= 1) {
    const lines: OracleLine[] = [];
    const n = 1 + Math.floor(random() * 4);
    for (let k = 0; k < n; k += 1) {
      const candidates = [];
      for (let j = i + 1; j < count; j += 1)
        if (below[j]! + 1 <= options.depth - 1) candidates.push(j);
      const pick =
        candidates.length && random() < 0.6
          ? candidates[Math.floor(random() * candidates.length)]
          : undefined;
      if (pick !== undefined) below[i] = Math.max(below[i]!, below[pick]! + 1);
      lines.push({
        id: `${ids[i]!}-l${String(k)}`,
        qty: qty(),
        ...(pick !== undefined ? { child: ids[pick]! } : {}),
      });
    }
    const batch =
      random() < 0.4 ? String(1 + Math.floor(random() * 5)) : undefined;
    graph.set(ids[i]!, { id: ids[i]!, ...(batch ? { batch } : {}), lines });
  }
  return { graph, root: ids[0]! };
}
