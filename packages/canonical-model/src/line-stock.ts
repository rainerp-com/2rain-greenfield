import { z } from 'zod';

import route from './line-stock-route.json' with { type: 'json' };

/**
 * PARTS-FROM-STOCK slice 1 (`docs/design-notes/PARTS-FROM-STOCK.md` §5): the
 * compiled "Lines take stock" binding. It rides the Take draft operation (a
 * `line_stock_draft` capability operation) and names everything the draft
 * step, the "nothing waiting" checks and the Stock column read: the record
 * and its lines, the slip's issue operation and the return.
 *
 * The design's `lineStock` operand (N3) is this binding read by the
 * runtime: G13 cannot count the slips, because a capability writes them,
 * and the formula grammar (shared with workflow conditions) binds neither
 * archive nor restore and has fixed messages. So the interpreter enforces
 * "nothing waiting" itself, at the points X3 runs a guard: inside the move's
 * or the line write's own transaction, after the record's row lock. The
 * tests `noneWaiting`, `allBack` and `settled` are `lineStockPosition` below.
 */
export const LINE_STOCK_BINDING_VERSION = 'lineStock/v1' as const;

/**
 * Reader rung 92 (operation family; 86-91 are reserved). A runtime that
 * cannot read the binding would skip the "nothing waiting" checks, so a
 * release declaring one is refused below it.
 */
export const LINE_STOCK_OPERATION_READER = 92;

/** The capability the Take and Put back draft operations run on (§5.1). */
export const LINE_STOCK_DRAFT_CAPABILITY: string = route.capabilityId;

// The language schemas import this file, so it declares its own ID shape
// (as document-posting-schema.ts does) instead of importing schemas.ts.
const id = z
  .string()
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );

export const LineStockBinding = z.strictObject({
  bindingVersion: z.literal(LINE_STOCK_BINDING_VERSION),
  /** What the lines hold, in the business's own word, lower case. */
  noun: z.string().min(1).max(40),
  host: z.strictObject({
    entity: id,
    lineEntity: id,
    /** The line table's parent relation (line -> record). */
    lines: id,
    /** Line -> Item. */
    item: id,
    /** The line's quantity field. */
    quantity: id,
    unit: id.optional(),
    location: z.strictObject({
      on: z.enum(['line', 'header']),
      relation: id,
    }),
    /** Every active move into the record's initial state: each refuses while a slip waits. */
    reopenMoves: z.array(id).max(64),
    /**
     * PARTS-FROM-STOCK-S2 (take on a move, design §4.4): the moves that take
     * the lines from stock, with every sibling move into the same states
     * (N7). Each refuses until every line is settled and nothing waits.
     * Absent for a button take.
     */
    takeMoves: z.array(id).min(1).max(64).optional(),
  }),
  slip: z.strictObject({
    issueOperation: id,
    /** Slip -> record (also the issue's cost object). */
    host: id,
    /** Slip line -> record line. */
    hostLine: id,
  }),
  return: z.strictObject({
    returnOperation: id,
    /** Return -> record. */
    host: id,
  }),
});
export type LineStockBinding = z.infer<typeof LineStockBinding>;

type Row = Record<string, unknown>;
const record = (v: unknown): v is Row =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const rows = (value: unknown, key: string): Row[] =>
  record(value) && Array.isArray(value[key]) ? value[key].filter(record) : [];
const target = (value: unknown): string | undefined =>
  record(value) && typeof value.targetId === 'string'
    ? value.targetId
    : undefined;

/** Every operation of a definition or catalog that carries the binding. */
export function lineStockBindings(
  value: unknown,
): readonly { operationId: string; binding: LineStockBinding }[] {
  return rows(value, 'operations').flatMap((operation) =>
    Object.hasOwn(operation, 'lineStock') && operation.lifecycle !== 'retired'
      ? [
          {
            operationId: String(operation.operationId),
            binding: LineStockBinding.parse(operation.lineStock),
          },
        ]
      : [],
  );
}

/** The entities a line-stock declaration mints (slips and returns). */
export function lineStockMintedEntities(value: unknown): ReadonlySet<string> {
  const ops = rows(value, 'operations');
  const out = new Set<string>();
  for (const { binding } of lineStockBindings(value)) {
    for (const opId of [
      binding.slip.issueOperation,
      binding.return.returnOperation,
    ]) {
      const op = ops.find((o) => o.operationId === opId);
      const block =
        op && record(op.documentPosting) ? op.documentPosting : undefined;
      if (block && record(block.header)) out.add(String(block.header.entity));
    }
  }
  return out;
}

export function hasLineStock(value: unknown): boolean {
  return rows(value, 'operations').some((operation) =>
    Object.hasOwn(operation, 'lineStock'),
  );
}

/**
 * The declaration check (design §6, the rules compile, activation and load
 * repeat): a reason code, or null. `guardable` is the compiler's per-machine
 * X3 test (L11, L14).
 */
export function lineStockDeclarationProblem(
  revision: unknown,
  guardable: ReadonlySet<string>,
): { operationId: string; reason: string } | null {
  const entities = rows(revision, 'entities');
  const relations = rows(revision, 'relations');
  const fields = rows(revision, 'fields');
  const operations = rows(revision, 'operations');
  const machines = rows(revision, 'stateMachines');
  const queries = rows(revision, 'queries');
  const permissions = rows(revision, 'permissions');
  const active = (row: Row | undefined): row is Row =>
    row !== undefined && row.lifecycle !== 'retired';
  const entity = (entityId: string) =>
    entities.find((e) => e.entityId === entityId);
  const relation = (relationId: string) =>
    relations.find((r) => r.relationId === relationId);
  const link = (relationId: string, source: string, targetId: string) => {
    const r = relation(relationId);
    return (
      active(r) &&
      r.ownership === 'reference' &&
      r.cardinality === 'manyToOne' &&
      target(r.sourceEntity) === source &&
      target(r.targetEntity) === targetId
    );
  };
  const namespace = (entityId: string) => entityId.split(':')[0] ?? '';
  const seenLines = new Set<string>();
  for (const operation of operations) {
    if (!Object.hasOwn(operation, 'lineStock')) continue;
    const operationId = String(operation.operationId);
    const fail = (reason: string) => ({ operationId, reason });
    const parsed = LineStockBinding.safeParse(operation.lineStock);
    if (!parsed.success) return fail('lineStock.shape');
    const b = parsed.data;
    if (operation.lifecycle === 'retired') continue;
    const effect = record(operation.effect) ? operation.effect : {};
    // The draft operation: the line_stock_draft capability, a person-facing
    // o1 action on the slip, never the record (N4).
    const slipEntity = (() => {
      const issue = operations.find(
        (o) => o.operationId === b.slip.issueOperation,
      );
      const block =
        issue && record(issue.documentPosting)
          ? issue.documentPosting
          : undefined;
      return block && record(block.header) ? String(block.header.entity) : '';
    })();
    const permission = permissions.find(
      (p) => p.permissionId === target(operation.permission),
    );
    const readBack = queries.find(
      (q) => q.queryId === target(operation.readBack),
    );
    if (
      effect.kind !== 'registeredCapabilityEffect' ||
      target(effect.capability) !== LINE_STOCK_DRAFT_CAPABILITY ||
      operation.tier !== 'o1' ||
      !active(permission) ||
      target(permission.resource) !== slipEntity ||
      !active(readBack) ||
      readBack.queryType !== 'get' ||
      target(readBack.sourceEntity) !== slipEntity
    )
      return fail('lineStock.draft');
    // L1: a tenant, company-owned record type.
    const host = entity(b.host.entity);
    if (
      !active(host) ||
      host.companyOwnership !== 'entityOwned' ||
      relations.some(
        (r) =>
          r.ownership === 'parentScopedChild' &&
          target(r.sourceEntity) === b.host.entity,
      )
    )
      return fail('lineStock.recordType');
    // L2, L8
    const parent = relation(b.host.lines);
    if (
      !active(parent) ||
      parent.ownership !== 'parentScopedChild' ||
      target(parent.targetEntity) !== b.host.entity ||
      target(parent.sourceEntity) !== b.host.lineEntity ||
      !active(entity(b.host.lineEntity))
    )
      return fail('lineStock.lines');
    if (seenLines.has(b.host.lines)) return fail('lineStock.duplicate');
    seenLines.add(b.host.lines);
    const ns = namespace(b.host.entity);
    // L3, L5
    if (!link(b.host.item, b.host.lineEntity, `${ns}:entity.item`))
      return fail('lineStock.item');
    if (
      !link(
        b.host.location.relation,
        b.host.location.on === 'line' ? b.host.lineEntity : b.host.entity,
        `${ns}:entity.location`,
      )
    )
      return fail('lineStock.location');
    // L4, L15
    const field = (fieldId: string) =>
      fields.find(
        (f) =>
          f.fieldId === fieldId &&
          f.lifecycle !== 'retired' &&
          target(f.entity) === b.host.lineEntity,
      );
    const quantityType = field(b.host.quantity)?.fieldType;
    if (
      !record(quantityType) ||
      !(
        quantityType.kind === 'integerFieldType' ||
        (quantityType.kind === 'exactDecimalFieldType' &&
          Number(quantityType.scale) <= 9)
      )
    )
      return fail('lineStock.quantity');
    if (b.host.unit !== undefined) {
      const unitType = field(b.host.unit)?.fieldType;
      if (
        !record(unitType) ||
        (unitType.kind !== 'textFieldType' && unitType.kind !== 'enumFieldType')
      )
        return fail('lineStock.unit');
    }
    // The slip: its issue on documentStock, costed to the record through
    // the declared link, its lines linked back to the record's lines.
    const issue = operations.find(
      (o) => o.operationId === b.slip.issueOperation,
    );
    const issueBlock =
      issue && record(issue.documentPosting)
        ? issue.documentPosting
        : undefined;
    const issueRoles =
      issueBlock && record(issueBlock.roles) ? issueBlock.roles : {};
    const slipLines =
      issueBlock && record(issueBlock.lines)
        ? relation(String(issueBlock.lines.relation))
        : undefined;
    if (
      !active(issue) ||
      !issueBlock ||
      issueBlock.effect !== 'issue' ||
      issueRoles.costObject !== b.slip.host ||
      !link(b.slip.host, slipEntity, b.host.entity) ||
      !active(slipLines) ||
      !link(
        b.slip.hostLine,
        String(target(slipLines.sourceEntity)),
        b.host.lineEntity,
      )
    )
      return fail('lineStock.catalog');
    const back = operations.find(
      (o) => o.operationId === b.return.returnOperation,
    );
    const returnBlock =
      back && record(back.documentPosting) ? back.documentPosting : undefined;
    if (
      !active(back) ||
      !returnBlock ||
      returnBlock.effect !== 'return' ||
      returnBlock.issueOperation !== b.slip.issueOperation ||
      !record(returnBlock.header) ||
      !link(b.return.host, String(returnBlock.header.entity), b.host.entity)
    )
      return fail('lineStock.catalog');
    // A2: nothing but the draft step enters the slip's or return's Ready
    // state, and nothing but a Discard leaves it by hand. A later extendLifecycle
    // adds a transitionStateEffect operation; it is refused here too.
    const returnEntity = String(returnBlock.header.entity);
    for (const owned of [slipEntity, returnEntity]) {
      const ownedMachine = machines.find(
        (m) => target(m.entity) === owned && m.lifecycle !== 'retired',
      );
      if (!ownedMachine) continue;
      const stateLabel = (stateRef: unknown) =>
        rows(ownedMachine, 'states').find(
          (st) => st.stateId === target(stateRef),
        )?.label;
      for (const o of operations) {
        const e = record(o.effect) ? o.effect : {};
        if (o.lifecycle === 'retired' || e.kind !== 'transitionStateEffect')
          continue;
        const t = rows(ownedMachine, 'transitions').find(
          (x) => x.transitionId === target(e.transition),
        );
        if (
          t !== undefined &&
          !(
            stateLabel(t.fromState) === 'Ready' &&
            stateLabel(t.toState) === 'Discarded'
          )
        )
          return fail('lineStock.handMove');
      }
    }
    // L11, L14, and the reopen moves: every active move into the record's
    // initial state, exactly (as X3 A3 binds every move into a guarded state).
    const machine = machines.find(
      (m) => target(m.entity) === b.host.entity && m.lifecycle !== 'retired',
    );
    const expected = machine
      ? operations
          .filter((o) => {
            const e = record(o.effect) ? o.effect : {};
            if (o.lifecycle === 'retired' || e.kind !== 'transitionStateEffect')
              return false;
            const transition = rows(machine, 'transitions').find(
              (t) => t.transitionId === target(e.transition),
            );
            return (
              transition !== undefined &&
              target(transition.toState) === target(machine.initialState)
            );
          })
          .map((o) => String(o.operationId))
          .sort()
      : [];
    if (machine && !guardable.has(String(machine.machineId)))
      return fail('lineStock.unguardable');
    // MFG block 9 (L11/L14, one rule in either order): a stocked record's
    // moves never need an approval. A Take on the move would post before
    // the move is approved, so the record and its stock would disagree.
    if (machine && machineHasApproval(machine))
      return fail('lineStock.approval');
    // S2: the take moves are generic moves of the machine, none back into
    // the initial state, listed with every sibling into the same states.
    if (b.host.takeMoves !== undefined) {
      const expectedTake = machine
        ? takeMovesOf(operations, machine, b.host.takeMoves)
        : null;
      if (
        expectedTake === null ||
        JSON.stringify([...b.host.takeMoves].sort()) !==
          JSON.stringify(expectedTake)
      )
        return fail('lineStock.takeMoves');
    }
    if (
      JSON.stringify([...b.host.reopenMoves].sort()) !==
      JSON.stringify(expected)
    )
      return fail('lineStock.reopenMoves');
  }
  return null;
}

/** Whether a lifecycle has a move that needs an approval (X30). */
export function machineHasApproval(machine: unknown): boolean {
  return rows(machine, 'transitions').some(
    (t) => t.approval !== undefined && t.approval !== null,
  );
}

/**
 * The record types whose lines take stock under an active block: the one
 * fact both orders of "approval beside stock" read (MFG block 9).
 */
export function lineStockHosts(value: unknown): ReadonlySet<string> {
  const out = new Set<string>();
  for (const operation of rows(value, 'operations')) {
    if (
      operation.lifecycle === 'retired' ||
      !record(operation.lineStock) ||
      !record(operation.lineStock.host)
    )
      continue;
    const entity = operation.lineStock.host.entity;
    if (typeof entity === 'string') out.add(entity);
  }
  return out;
}

/**
 * The take moves a binding must list for the chosen moves (S2, N7): every
 * active generic move into a state one of `chosen` leads to, sorted. Null
 * when a chosen ID is not an active generic move of the machine, or leads
 * back into its initial state (L6).
 */
export function takeMovesOf(
  operations: readonly Record<string, unknown>[],
  machine: unknown,
  chosen: readonly string[],
): string[] | null {
  const transitions = rows(machine, 'transitions');
  const initial = record(machine) ? target(machine.initialState) : undefined;
  const moves = operations.flatMap((o) => {
    const e = record(o.effect) ? o.effect : {};
    if (o.lifecycle === 'retired' || e.kind !== 'transitionStateEffect')
      return [];
    const t = transitions.find((x) => x.transitionId === target(e.transition));
    return t
      ? [{ operationId: String(o.operationId), to: target(t.toState) }]
      : [];
  });
  const into = new Set<string | undefined>();
  for (const operationId of chosen) {
    const move = moves.find((m) => m.operationId === operationId);
    if (!move || move.to === initial) return null;
    into.add(move.to);
  }
  return moves
    .filter((m) => into.has(m.to))
    .map((m) => m.operationId)
    .sort();
}

// ------------------------------------------------------------ arithmetic

/** Exact decimals as scaled integers (quantities carry at most 9 places). */
const SCALE = 9;
const FACTOR = 10n ** BigInt(SCALE);
export function decimalUnits(value: string): bigint {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(value.trim());
  if (!match) throw new RangeError(`not a decimal: ${value}`);
  const [, sign, whole, fraction = ''] = match;
  if (fraction.length > SCALE) throw new RangeError(`too precise: ${value}`);
  const units =
    BigInt(whole!) * FACTOR + BigInt(fraction.padEnd(SCALE, '0') || '0');
  return sign === '-' ? -units : units;
}
export function unitsDecimal(units: bigint): string {
  const negative = units < 0n;
  const abs = negative ? -units : units;
  const whole = abs / FACTOR;
  const fraction = (abs % FACTOR)
    .toString()
    .padStart(SCALE, '0')
    .replace(/0+$/u, '');
  return `${negative ? '-' : ''}${whole.toString()}${fraction ? `.${fraction}` : ''}`;
}

export interface LineStockHostLine {
  readonly lineId: string;
  readonly lineNumber: number;
  readonly itemId: string | null;
  /** The item's stocking policy is Stocked. */
  readonly stocked: boolean;
  readonly quantity: string | null;
}
export interface LineStockSlipLine {
  readonly slipId: string;
  readonly slipName: string;
  readonly slipState: 'waiting' | 'taken' | 'discarded';
  /** The slip has a Returned return. */
  readonly returned: boolean;
  readonly hostLineId: string;
  readonly itemId: string;
  readonly quantity: string;
}

export type LineStockStatus =
  | { readonly kind: 'notFromStock' }
  | { readonly kind: 'waiting'; readonly slipName: string }
  | { readonly kind: 'taken'; readonly quantity: string }
  | {
      readonly kind: 'toTake';
      readonly quantity: string;
      readonly taken: string;
    }
  | { readonly kind: 'toPutBack'; readonly quantity: string };

export interface LineStockPosition {
  /** Per current line: what is out, what is still to take, its status. */
  readonly lines: readonly {
    readonly lineId: string;
    readonly itemId: string | null;
    readonly outstanding: string;
    readonly out: string;
    readonly status: LineStockStatus;
  }[];
  /** Slip lines that match no current line or not its item (A1, A2): to put back in full. */
  readonly strays: readonly LineStockSlipLine[];
  readonly waiting: readonly string[];
  readonly noneWaiting: boolean;
  readonly allBack: boolean;
  readonly settled: boolean;
}

/**
 * Outstanding per line (design §4.3, A1, A2, A9, N6). `wanted` is the
 * line's quantity when it is a stock line and above zero, else 0; a line
 * with anything out stays a stock line for its current quantity. Out is
 * what Taken slips hold for this line and its current item, less those
 * whose return is Returned. Anything else Taken and not returned is a
 * stray, to put back in full.
 */
export function lineStockPosition(
  lines: readonly LineStockHostLine[],
  slipLines: readonly LineStockSlipLine[],
): LineStockPosition {
  const out = new Map<string, bigint>();
  const strays: LineStockSlipLine[] = [];
  const current = new Map(lines.map((line) => [line.lineId, line]));
  const waitingSlips = new Map<string, string>();
  for (const slipLine of slipLines) {
    if (slipLine.slipState === 'waiting') {
      waitingSlips.set(slipLine.slipId, slipLine.slipName);
      continue;
    }
    if (slipLine.slipState !== 'taken' || slipLine.returned) continue;
    const line = current.get(slipLine.hostLineId);
    if (!line || line.itemId !== slipLine.itemId) {
      strays.push(slipLine);
      continue;
    }
    out.set(
      line.lineId,
      (out.get(line.lineId) ?? 0n) + decimalUnits(slipLine.quantity),
    );
  }
  const waitingName = [...waitingSlips.values()][0];
  const strayFor = (lineId: string) =>
    strays.some((s) => s.hostLineId === lineId);
  const positions = lines.map((line) => {
    const taken = out.get(line.lineId) ?? 0n;
    const quantity = line.quantity === null ? 0n : decimalUnits(line.quantity);
    const stockLine = line.itemId !== null && (line.stocked || taken > 0n);
    const wanted = stockLine && quantity > 0n ? quantity : 0n;
    const outstanding = wanted - taken;
    const status: LineStockStatus =
      waitingName !== undefined && stockLine
        ? { kind: 'waiting', slipName: waitingName }
        : outstanding > 0n
          ? {
              kind: 'toTake',
              quantity: unitsDecimal(outstanding),
              taken: unitsDecimal(taken),
            }
          : outstanding < 0n
            ? { kind: 'toPutBack', quantity: unitsDecimal(-outstanding) }
            : taken > 0n
              ? { kind: 'taken', quantity: unitsDecimal(taken) }
              : { kind: 'notFromStock' };
    return {
      lineId: line.lineId,
      itemId: line.itemId,
      outstanding: unitsDecimal(outstanding),
      out: unitsDecimal(taken),
      status,
      settled: outstanding === 0n && !strayFor(line.lineId),
    };
  });
  const noneWaiting = waitingSlips.size === 0;
  const allBack = slipLines.every((s) => s.slipState !== 'taken' || s.returned);
  return {
    lines: positions.map(({ settled, ...rest }) => {
      void settled;
      return rest;
    }),
    strays,
    waiting: [...waitingSlips.keys()],
    noneWaiting,
    allBack,
    settled:
      noneWaiting && strays.length === 0 && positions.every((p) => p.settled),
  };
}
