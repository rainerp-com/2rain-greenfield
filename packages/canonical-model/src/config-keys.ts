/**
 * SETUP-CHECK-2: the keys a block names, all the way down. A block says beside
 * itself which keys it reads and which ask nobody for anything, and why; every
 * other key, answer or shape at any depth is "not known". So a new choice inside
 * a known block is told from its first day, by nobody's care.
 *
 * It is written as the design is: `approval(decider@ref steps(approver(…)))`.
 * `kind=a|b` is a closed list: another answer is not known either; `kind=*` says
 * on purpose that any answer is only a name. `effect:x(…)`
 * is what `effect` holds when its `kind` (or `source`) is x. `*` stands for any key of a
 * map, and `@name` for a shape that is used in many places (`SHAPES`).
 */
type Json = Readonly<Record<string, unknown>>;
/** By the place in a design: `section`, or further down with dots; '' is the
 * design itself. */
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
  // Values of an example: a row may hold rows.
  any: '*@any',
  ref: `kind=${REF_KINDS} targetId`,
  condition: `kind=required|comparison|not|all|any operator=equal|notEqual|lessThan|lessThanOrEqual|greaterThan|greaterThanOrEqual operand(${OPERAND}) left(${OPERAND}) right(${OPERAND}) term@condition terms@condition words first last`,
  guard:
    'kind=allPredicate|anyPredicate|booleanPredicate|fieldComparisonPredicate|notPredicate field@ref operator=equals|greaterThan|greaterThanOrEqual|lessThan|lessThanOrEqual|notEquals term@guard terms@guard value(kind=booleanValue|dateTimeValue|dateValue|exactDecimalValue|integerValue|moneyValue|quantityValue|queryParameterReference|textValue|timeValue value baseUnit@ref currencyCode=CAD|USD minorUnit parameterId)',
  test: 'kind=all|any|compare|not|yes operator=equal|notEqual|lessThan|lessThanOrEqual|greaterThan|greaterThanOrEqual left@expression right@expression term@test terms@test of@expression',
  given: `value:literal(value) value:record(field) value:input(inputId)
    value:selected(field datasetId) value:step(stepId field)
    value:generated(value=instant|scope|uuid) value:viewer(field=displayName)
    value:booking(slotId field=bookingId|revision|state|resource|start|end|holdUntil|recorded|recordedBookingId|recordedRevision|evidenceId|evidenceRevision|pauseState|pausedBookingId|pausedRevision|lastPauseId|lastPauseRevision|stopState|collectedState|stopId|stopRevision|collectedId|collectedRevision|momentId|momentRevision|stopEntry|collectedEntry)
    value:timeClock(field=myName|myOpenEntryId|myOpenRevision|myOpenSince|myOpenElsewhere|myOpenElsewhereStale|myBreakSince)`,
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
  // A shape that is one of several is written under one name.
  for (const [kind, own] of node.keys.get('value')?.kinds ?? [])
    if (name === 'given') node.kinds.set(kind, own);
  if (name === 'given') node.keys.delete('value');
  if (name === 'condition')
    for (const side of ['left', 'right', 'operand'])
      node.keys
        .get(side)!
        .keys.get('kind')!
        .openAnswers.set('worked', 'a formula inside a check');
  if (name === 'condition') {
    const kinds = node.keys.get('kind')!.openAnswers;
    kinds.set('hasWords', 'whether these words stand in a text');
    kinds.set('dayOfMonth', 'whether a day lies between two of a month');
  }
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
  const stepsOf = (place: string) => (place ? place.split('.') : []);
  const placeOf = (place: string) =>
    stepsOf(place).reduce((node, key) => childOf(node, key), root);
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
      stepsOf(place).reduce((at, key) => {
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
  const shape = node.keys.get('@');
  if (
    key === 'schemaVersion' ||
    ((key === 'kind' || key === 'source') && kindsOf(node).size)
  )
    return VERSION;
  return (
    kindsOf(node).get(String(kind))?.keys.get(key) ??
    node.keys.get(key) ??
    shape?.keys.get(key) ??
    node.keys.get('*') ??
    shape?.keys.get('*')
  );
}
/** What tells the shapes of one key apart. */
export const kindsOf = (node: KeyNode): ReadonlyMap<string, KeyNode> =>
  node.kinds.size ? node.kinds : (node.keys.get('@')?.kinds ?? node.kinds);
export const kindOf = (row: Json): unknown => row.kind ?? row.source;
const VERSION: KeyNode = {
  ...fresh(),
  stands: 'quiet',
  because: 'how it is written down',
};
/** Whether an object of this kind stands in no list of the block's. */
export const kindIsNew = (node: KeyNode, kind: unknown): boolean =>
  kindsOf(node).size > 0 &&
  typeof kind === 'string' &&
  !kindsOf(node).has(kind);

/** How an answer stands: said, new, or said to be open. `*` in a list is any
 * answer: each is only a name, and the block says so on purpose. */
export function answerIn(
  { answers, openAnswers }: KeyNode,
  value: string,
): 'said' | 'new' | { readonly because: string } {
  const because = openAnswers.get(value) ?? openAnswers.get('*');
  if (because !== undefined) return { because };
  return !answers || answers.has(value) || answers.has('*') ? 'said' : 'new';
}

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
    // “No” to what it could ask for asks for nothing.
    if (value !== false) put(place, value, node.because);
    return;
  }
  if (Array.isArray(value)) {
    for (const one of value) unnamedIn(one, node, place, put);
    return;
  }
  if (typeof value !== 'object') {
    if (typeof value === 'string') {
      const how = answerIn(node, value);
      if (how !== 'said')
        put(
          `${place}=${value}`,
          value,
          how === 'new' ? undefined : how.because,
        );
    }
    return;
  }
  const row = value as Json;
  const kind = String(kindOf(row));
  const own = kindsOf(node).get(kind);
  const at = own ? `${place}:${kind}` : place;
  if (own?.stands === 'open' || kindIsNew(node, kindOf(row))) {
    put(`${place}:${kind}`, row, own?.because);
    return;
  }
  for (const key in row) {
    const next = keyIn(node, key, kind);
    const is = row[key];
    const from = own?.keys.has(key) || !next ? at : place;
    if (next) unnamedIn(is, next, `${from}.${key}`, put);
    else if (is !== undefined) put(`${from}.${key}`, is);
  }
}
