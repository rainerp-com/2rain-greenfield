/**
 * SETUP-CHECK-2: the keys a block names, all the way down. A block says beside
 * itself which keys it reads and which ask nobody for anything, and why; every
 * other key, answer or shape at any depth is "not known". So a new choice inside
 * a known block is told from its first day, by nobody's care.
 *
 * It is written as the design is: `approval(decider@ref steps(approver(…)))`.
 * `kind=a|b` is a closed list: another answer is not known either. `effect:x(…)`
 * is what `effect` holds when its `kind` is x. `*` stands for any key of a
 * map, and `@name` for a shape that is used in many places (`SHAPES`).
 */
type Json = Readonly<Record<string, unknown>>;
/** By the place in a design: `section`, or further down with dots. */
export type Keys = Readonly<Record<string, string>>;

/** How a key stands: read by a block, asking nothing, or said to be open. */
export type Stands = 'read' | 'quiet' | 'open';
export interface KeyNode {
  stands?: Stands;
  /** Why nothing is asked, or why it is not known. */
  because?: string;
  /** The blocks that read it. */
  readonly by: Set<string>;
  /** Its closed list of answers. */
  answers?: Set<string>;
  /** Answers that are said to be open, and why. */
  readonly openAnswers: Map<string, string>;
  readonly keys: Map<string, KeyNode>;
  /** What it holds by its `kind`. */
  readonly kinds: Map<string, KeyNode>;
}
const REF_KINDS =
  'moduleReference|entityReference|fieldReference|stateMachineReference|stateReference|transitionReference|surfaceReference|queryReference|operationReference|permissionReference|storageMappingReference|capabilityReference|opaqueSurfaceContentReference|unitReference';
const OPERAND =
  'kind=field|link|literal|path|today|engine fieldId relationId relationIds select=value|textLength expression@expression scalar(kind=boolean|date|decimal|integer|text value currency precision scale unit) of=day|month|week add valueId';
/** Shapes the language of a design uses again and again. */
const SHAPES: Keys = {
  ref: `kind=${REF_KINDS} targetId`,
  condition: `kind=required|comparison|not|all|any operator=equal|notEqual|lessThan|lessThanOrEqual|greaterThan|greaterThanOrEqual operand(${OPERAND}) left(${OPERAND}) right(${OPERAND}) term@condition terms@condition`,
  guard:
    'kind=allPredicate|anyPredicate|booleanPredicate|fieldComparisonPredicate|notPredicate field@ref operator=equals|greaterThan|greaterThanOrEqual|lessThan|lessThanOrEqual|notEquals term@guard terms@guard value(kind=booleanValue|dateTimeValue|dateValue|exactDecimalValue|integerValue|moneyValue|quantityValue|queryParameterReference|textValue|timeValue value baseUnit@ref currencyCode minorUnit parameterId)',
  test: 'kind=all|any|compare|not|yes operator=equal|notEqual|lessThan|lessThanOrEqual|greaterThan|greaterThanOrEqual left@expression right@expression term@test terms@test of@expression',
  given:
    'datasetId field inputId slotId source=booking|generated|input|literal|record|selected|step|timeClock|viewer stepId value',
  expression:
    'kind=arithmetic|calendarCount|call|choose|conditional|dateLiteral|dayCount|decimalLiteral|duration|field|greatest|least|path|round|shift|test|textLiteral|yesNoLiteral amount@expression args@expression as=choice|date|text|yesNo cases(then@expression when@test) count=days|months|weeks days=weekdays|weekendDays else@expression emptyIs=no fieldId from@expression left@expression name=abs|average|concat|day|edate|eomonth|find|iferror|int|isblank|largest|left|len|lower|mean|mid|mod|month|only|power|right|smallest|sqrt|substitute|text|today|total|trim|upper|value|year operand@expression operator=add|divide|multiply|subtract relationIds right@expression rounding=awayFromZero|ceiling|floor|halfAwayFromZero|halfEven|towardZero scale then@expression to@expression unit=days|hours|minutes value@expression when@test',
};

const fresh = (): KeyNode => ({
  by: new Set(),
  openAnswers: new Map(),
  keys: new Map(),
  kinds: new Map(),
});
const shapes = new Map<string, KeyNode>();
/** One shape once, whoever uses it: it may stand inside itself. */
function shapeOf(name: string): KeyNode {
  const known = shapes.get(name);
  if (known) return known;
  const text = SHAPES[name];
  if (text === undefined) throw new Error(`No shape is called ${name}`);
  const node = fresh();
  shapes.set(name, node);
  write(node, text, () => undefined);
  if (name === 'condition')
    for (const side of ['left', 'right', 'operand'])
      node.keys
        .get(side)!
        .keys.get('kind')!
        .openAnswers.set('worked', 'a formula inside a check');
  return node;
}
const childOf = (node: KeyNode, key: string): KeyNode => {
  const [name, kind] = key.split(':') as [string, string?];
  let child = node.keys.get(name);
  if (!child) node.keys.set(name, (child = fresh()));
  if (kind === undefined) return child;
  let own = child.kinds.get(kind);
  if (!own) child.kinds.set(kind, (own = fresh()));
  return own;
};
/** Reads the notation into the tree; `mark` says how each key stands. */
function write(at: KeyNode, text: string, mark: (node: KeyNode) => void) {
  const open = [at];
  let last = at;
  let from = 0;
  for (const token of text.matchAll(/[^\s()@]+|@\w+|[()]/gu)) {
    if (text.slice(from, token.index).trim())
      throw new Error(`Not read: ${text.slice(from, token.index)}`);
    from = token.index + token[0].length;
    if (token[0] === '(') open.push(last);
    else if (token[0] === ')') {
      open.pop();
      if (!open.length) throw new Error(`One “)” too many in ${text}`);
    } else if (token[0].startsWith('@')) {
      const shape = shapeOf(token[0].slice(1));
      last.keys.set('@', shape);
    } else {
      const [key, answers] = token[0].split('=') as [string, string?];
      last = childOf(open.at(-1)!, key);
      mark(last);
      if (answers !== undefined) {
        last.answers ??= new Set();
        for (const one of answers.split('|')) last.answers.add(one);
      }
    }
  }
  if (open.length > 1) throw new Error(`One “)” is missing in ${text}`);
}

export interface Named {
  readonly block: string;
  readonly reads: Keys;
  /** By the reason, what asks nobody for anything. */
  readonly quiet?: Readonly<Record<string, Keys>> | undefined;
  /** What it cannot say yet, by place, and why. */
  readonly open?: Keys | undefined;
}
/** What all blocks name together. */
export function keyTree(blocks: readonly Named[]): KeyNode {
  const root = fresh();
  const placeOf = (place: string) =>
    place.split('.').reduce((node, key) => childOf(node, key), root);
  // Read wins over quiet, and quiet over nothing at all; “not known” is said
  // on purpose, and wins over both.
  const RANK = { quiet: 1, read: 2, open: 3 } as const;
  const mark =
    (stands: Stands, block: string, because?: string) => (node: KeyNode) => {
      if (stands === 'read') node.by.add(block);
      if (node.stands && RANK[node.stands] >= RANK[stands]) return;
      node.stands = stands;
      if (because !== undefined) node.because = because;
      else delete node.because;
    };
  const all = (keys: Keys, how: (node: KeyNode) => void) => {
    for (const [place, text] of Object.entries(keys)) {
      const node = placeOf(place);
      // The place itself, and what leads there, is named with it.
      place.split('.').reduce((at, key) => {
        const next = childOf(at, key);
        if (!next.stands) how(next);
        return next;
      }, root);
      write(node, text, how);
    }
  };
  for (const { block, reads, quiet = {}, open = {} } of blocks) {
    all(reads, mark('read', block));
    for (const [because, keys] of Object.entries(quiet))
      all(keys, mark('quiet', block, because));
    for (const [place, because] of Object.entries(open)) {
      // One answer of a list, or all that stands there.
      const [at, answer] = place.split('=') as [string, string?];
      if (answer === undefined) mark('open', block, because)(placeOf(at));
      else placeOf(at).openAnswers.set(answer, because);
    }
  }
  return root;
}

/** The node of a key in an object that this node describes. */
export function keyIn(
  node: KeyNode,
  key: string,
  kind: unknown,
): KeyNode | undefined {
  // How it is written down, everywhere.
  if (key === 'schemaVersion' || (key === 'kind' && node.kinds.size))
    return VERSION;
  const own = typeof kind === 'string' ? node.kinds.get(kind) : undefined;
  return (
    own?.keys.get(key) ??
    node.keys.get(key) ??
    node.keys.get('@')?.keys.get(key) ??
    node.keys.get('*')
  );
}
const VERSION: KeyNode = {
  ...fresh(),
  stands: 'quiet',
  because: 'how it is written down',
};
/** Whether an object of this kind stands in no list of the block's. */
export const kindIsNew = (node: KeyNode, kind: unknown): boolean =>
  node.kinds.size > 0 && typeof kind === 'string' && !node.kinds.has(kind);

/**
 * Every place under this value that nobody has named, or that is said to be
 * open, with the value that stands there.
 */
export function unnamedIn(
  value: unknown,
  node: KeyNode,
  place: string,
  put: (place: string, what: unknown, why?: string) => void,
): void {
  if (value === null || value === undefined) return;
  if (node.stands === 'open') {
    put(place, value, node.because);
    return;
  }
  if (Array.isArray(value)) {
    for (const one of value) unnamedIn(one, node, place, put);
    return;
  }
  if (typeof value !== 'object') {
    if (
      typeof value === 'string' &&
      (node.openAnswers.has(value) ||
        (node.answers && !node.answers.has(value)))
    )
      put(`${place}=${value}`, value, node.openAnswers.get(value));
    return;
  }
  const row = value as Json;
  const own = node.kinds.get(String(row.kind));
  const at = own ? `${place}:${String(row.kind)}` : place;
  if (own?.stands === 'open' || kindIsNew(node, row.kind)) {
    put(`${place}:${String(row.kind)}`, row, own?.because);
    return;
  }
  for (const key in row) {
    const next = keyIn(node, key, row.kind);
    if (next)
      unnamedIn(
        row[key],
        next,
        `${own?.keys.has(key) ? at : place}.${key}`,
        put,
      );
    else if (row[key] !== undefined) put(`${at}.${key}`, row[key]);
  }
}
