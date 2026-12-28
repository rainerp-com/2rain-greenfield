import type { V6NormalizedApplicationPackage } from '../../canonical-model/src/schemas.js';
import {
  billStagesOf,
  chosenBillStages,
} from '../../canonical-model/src/bill-stages.js';
import {
  documentGenerationsOf,
  type DocumentGenerationTakenLines,
} from '../../canonical-model/src/document-generation.js';
import type { LineStockBinding } from '../../canonical-model/src/line-stock.js';
import {
  HELD_MONEY_ROLE,
  paidAheadTypes,
} from '../../canonical-model/src/open-item.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import { PAYABLES_SETTLEMENT_SPEC } from './payables-capability-executor.js';
import { RECEIVABLES_SETTLEMENT_SPEC } from './receivables-capability-executor.js';
import type { MergeEntity } from './record-merge-state.js';

/**
 * MERGE-RECORDS-1, review round 1: a record in its last stage may still have
 * something open on it. Approved time, delivered goods and received goods are
 * in their last stage exactly when they become billable. Each term below is
 * true for a stored row on which a declared block could still bill, or on
 * which goods came or went that no issued document has billed.
 */
export interface MergeRelease {
  readonly definition: unknown;
  readonly storage: StorageTargetPayloadV1;
}
type Bind = (value: unknown) => string;

export const quoted = (name: string) => '"' + name.replaceAll('"', '""') + '"';
export const tableOf = (entity: MergeEntity) =>
  'north_star_module.' + quoted(entity.physicalTableName);
const live = (entity: MergeEntity, alias: string) =>
  alias + '.' + quoted(entity.archive.archivedAtColumn) + ' IS NULL';
const idOf = (entity: MergeEntity, alias: string) =>
  alias + '.' + quoted(entity.recordIdentity.column);
export const definitionOf = (release: MergeRelease) =>
  release.definition as V6NormalizedApplicationPackage;

export function columnOf(
  storage: StorageTargetPayloadV1,
  entity: MergeEntity,
  id: string,
): string | undefined {
  return (
    entity.columns.find((c) => c.canonicalFieldId === id)?.physicalName ??
    entity.derivedStateFields.find((c) => c.fieldId === id)?.physicalName ??
    storage.relations.find(
      (r) => r.relationId === id && r.sourceEntityId === entity.entityId,
    )?.relationColumn.physicalName
  );
}

/** Money held for somebody stays owed until its document is void: it is
 * stored settled the moment it is held. BILL-CONTROL-1: money paid to a supplier
 * before the bill as well. */
export const holdsMoney = (release: MergeRelease, entityId: string) =>
  paidAheadTypes(definitionOf(release) as never).has(entityId) ||
  (definitionOf(release).openItemPostings?.some(
    (rule) =>
      rule.openItemEntityId === entityId &&
      rule.counterRole.allowedRoleIds.includes(HELD_MONEY_ROLE),
  ) ??
    false);

function machineOf(release: MergeRelease, entity: MergeEntity) {
  const machine = definitionOf(release).stateMachines.find(
    (m) => m.lifecycle === 'active' && m.entity.targetId === entity.entityId,
  );
  const column =
    machine && columnOf(release.storage, entity, machine.stateField.fieldId);
  return machine && column ? { machine, column } : null;
}

/** The line tables of the money documents of one direction. */
function moneyLines(
  release: MergeRelease,
  direction: 'receivable' | 'payable',
): readonly string[] {
  const { storage } = release;
  return (definitionOf(release).openItems ?? []).flatMap((item) => {
    if (item.direction !== direction || !item.lines) return [];
    const { relationId } = item.lines;
    const relation = storage.relations.find((r) => r.relationId === relationId);
    const line = storage.entities.find(
      (e) => e.entityId === relation?.sourceEntityId,
    );
    return line ? [tableOf(line) + ' m ON ' + idOf(line, 'm')] : [];
  });
}

/** Is the row `id` of `entityId` on an issued document line that stands? */
const billed = (
  bind: Bind,
  entityId: string,
  id: string,
  documents: readonly string[],
) =>
  '(' +
  (documents.length
    ? documents
        .map(
          (join) =>
            'EXISTS (SELECT FROM north_star_internal.open_item_line_invoiced(' +
            bind(entityId) +
            '::text,' +
            id +
            ') v JOIN ' +
            join +
            '=v.line_id WHERE v.issued)',
        )
        .join(' OR ')
    : 'false') +
  ')';

/** EVERY-LINKED-1: what the issued document lines made from a line add up to,
 * by their own amounts, which stay as they were issued. */
const billedAmount = (
  release: MergeRelease,
  bind: Bind,
  entityId: string,
  id: string,
  direction: 'receivable' | 'payable',
): string => {
  const { storage } = release;
  const sums = (definitionOf(release).openItems ?? []).flatMap((item) => {
    if (item.direction !== direction || !item.lines) return [];
    const { relationId, amountFieldId } = item.lines;
    const relation = storage.relations.find((r) => r.relationId === relationId);
    const line = storage.entities.find(
      (e) => e.entityId === relation?.sourceEntityId,
    );
    const amount = line && columnOf(storage, line, amountFieldId);
    return line && amount
      ? [
          `coalesce((SELECT sum(m.${quoted(amount)}) FROM north_star_internal.open_item_line_invoiced(${bind(entityId)}::text,${id}) v JOIN ${tableOf(line)} m ON ${idOf(line, 'm')}=v.line_id WHERE v.issued),0)`,
        ]
      : [];
  });
  return `(${sums.join('+') || '0'})`;
};

/** What Collect would still put on an invoice. */
function uncollected(
  release: MergeRelease,
  entity: MergeEntity,
  alias: string,
  bind: Bind,
): string[] {
  const states = documentGenerationsOf(definitionOf(release)).flatMap(
    ({ target }) =>
      target.kind === 'collect'
        ? target.sources
            .filter((s) => s.entityId === entity.entityId)
            .flatMap((s) => s.billableStateIds)
        : [],
  );
  if (!states.length) return [];
  const machine = machineOf(release, entity);
  const billable = machine
    ? alias +
      '.' +
      quoted(machine.column) +
      '::text=ANY(' +
      bind([...new Set(states)]) +
      '::text[])'
    : 'true';
  return [
    '(' +
      billable +
      ' AND NOT ' +
      billed(
        bind,
        entity.entityId,
        idOf(entity, alias),
        moneyLines(release, 'receivable'),
      ) +
      ')',
  ];
}

/** BILL-LINES-STAGE-1: a button that names no stages bills nothing on a
 * cancelled record, now or later, so nothing there waits for it. The rule is
 * the press's own. */
function neverCancelled(
  release: MergeRelease,
  entity: MergeEntity,
  generation: ReturnType<typeof documentGenerationsOf>[number],
  alias: string,
  bind: Bind,
): string[] {
  const machine = machineOf(release, entity);
  if (!machine || chosenBillStages(generation)) return [];
  const ended = billStagesOf(definitionOf(release), entity.entityId)
    .filter(({ cancelled }) => cancelled)
    .map(({ id }) => id);
  return ended.length
    ? [
        '(' +
          alias +
          '.' +
          quoted(machine.column) +
          '::text=ANY(' +
          bind(ended) +
          '::text[])) IS NOT TRUE',
      ]
    : [];
}

/** "At a stage this button bills in AND ", or nothing when it bills in all;
 * the same for whole lines and for what was taken. */
function gateOf(
  release: MergeRelease,
  entity: MergeEntity,
  alias: string,
  bind: Bind,
  generation: ReturnType<typeof documentGenerationsOf>[number],
): string {
  const machine = machineOf(release, entity);
  const states = generation.gateStateIds;
  return states?.length && machine
    ? alias +
        '.' +
        quoted(machine.column) +
        '::text=ANY(' +
        bind([...states]) +
        '::text[]) AND '
    : neverCancelled(release, entity, generation, alias, bind)
        .map((term) => term + ' AND ')
        .join('');
}

const directionOf = (release: MergeRelease, documentEntityId: string) =>
  definitionOf(release).openItems?.find((i) => i.entityId === documentEntityId)
    ?.direction ?? 'receivable';

/**
 * BILL-TAKEN-1: a line billed by what its slips took is open while a slip line
 * still has goods out that no issued bill claims. What was taken and came back
 * was never owed, and a slip that is not confirmed has moved nothing. A credit
 * leaves the claim: goods that were credited and kept are not billed again.
 */
function unbilledTaken(
  release: MergeRelease,
  entity: MergeEntity,
  alias: string,
  bind: Bind,
  target: { readonly documentEntityId: string },
  lines: DocumentGenerationTakenLines,
): string {
  const { storage } = release;
  const relationOf = (id: string | undefined) =>
    storage.relations.find((r) => r.relationId === id);
  const entityOf = (id: string | undefined) =>
    storage.entities.find((e) => e.entityId === id);
  const take = definitionOf(release).operations.find(
    (o) => o.operationId === lines.takeOperationId,
  ) as { readonly lineStock?: LineStockBinding } | undefined;
  const parent = relationOf(lines.relationId);
  const line = entityOf(parent?.sourceEntityId);
  const hostLine = relationOf(take?.lineStock?.slip.hostLine);
  const slipLine = entityOf(hostLine?.sourceEntityId);
  const price = line && columnOf(storage, line, lines.priceFieldId);
  const moved = movementsOf(release);
  // A block that cannot be read cannot say that nothing is open.
  if (!parent || !line || !hostLine || !slipLine || !price || !moved)
    return 'true';
  return [
    'EXISTS (SELECT FROM',
    tableOf(line),
    'b JOIN',
    tableOf(slipLine),
    's ON s.' + quoted(hostLine.relationColumn.physicalName),
    '=' + idOf(line, 'b'),
    'WHERE b.' + quoted(parent.relationColumn.physicalName),
    '=' + idOf(entity, alias),
    'AND',
    live(line, 'b'),
    'AND b.' + quoted(price) + ' IS DISTINCT FROM 0',
    'AND coalesce((SELECT -sum(v.' + quoted(moved.quantity) + ') FROM',
    tableOf(moved.entity),
    'v WHERE v.' + quoted(moved.line) + '::text=' + idOf(slipLine, 's'),
    '::text),0)>0 AND NOT',
    billed(
      bind,
      slipLine.entityId,
      idOf(slipLine, 's'),
      moneyLines(release, directionOf(release, target.documentEntityId)),
    ),
    ')',
  ].join(' ');
}

/** What a button that bills the record's lines would still bill. A last stage
 * that the button does not accept can never be billed by it. */
function unbilledLines(
  release: MergeRelease,
  entity: MergeEntity,
  alias: string,
  bind: Bind,
): string[] {
  const { storage } = release;
  const definition = definitionOf(release);
  return documentGenerationsOf(definition).flatMap((generation) => {
    const { target } = generation;
    if (target.kind !== 'bill' || generation.sourceEntityId !== entity.entityId)
      return [];
    // Clocked time is no line table: `billableTime` asks for it.
    const { lines } = target;
    if (lines.kind === 'time') return [];
    if (lines.kind === 'taken')
      return [
        gateOf(release, entity, alias, bind, generation) +
          unbilledTaken(release, entity, alias, bind, target, lines),
      ];
    const relation = storage.relations.find(
      (r) => r.relationId === lines.relationId,
    );
    const line = storage.entities.find(
      (e) => e.entityId === relation?.sourceEntityId,
    );
    const amount = line && columnOf(storage, line, lines.amountFieldId);
    // A block that cannot be read cannot say that nothing is open.
    if (!relation || !line || !amount) return ['true'];
    const gate = gateOf(release, entity, alias, bind, generation);
    const direction = directionOf(release, target.documentEntityId);
    const whole = billed(
      bind,
      line.entityId,
      idOf(line, 'b'),
      moneyLines(release, direction),
    );
    // EVERY-LINKED-1: a line of which bills charge a part is open for the rest,
    // whether its button bills shares now or did before. A document that
    // prices its lines itself may come to less on purpose.
    const billedLess = lines.copy?.length
      ? 'NOT ' + whole
      : '(NOT ' +
        whole +
        ' OR b.' +
        quoted(amount) +
        '>' +
        billedAmount(release, bind, line.entityId, idOf(line, 'b'), direction) +
        ')';
    return [
      '(' +
        gate +
        'EXISTS (SELECT FROM ' +
        tableOf(line) +
        ' b WHERE b.' +
        quoted(relation.relationColumn.physicalName) +
        '=' +
        idOf(entity, alias) +
        ' AND ' +
        live(line, 'b') +
        ' AND b.' +
        quoted(amount) +
        ' IS DISTINCT FROM 0 AND ' +
        billedLess +
        '))',
    ];
  });
}

/**
 * The buttons that bill the time clocked on this type, each with the records
 * whose time it still accepts: at their present stage, and at a rate that is
 * not zero. Which of that time is on no issued invoice, and what of invoiced
 * time is still due from the customer the record names, is the database's to
 * say (`require_record_archivable`), for all of them at once.
 */
export function billableTime(
  release: MergeRelease,
  entity: MergeEntity,
  ids: readonly string[],
): readonly {
  readonly text: string;
  readonly values: unknown[];
  /** Only time that ended before the record entered one of these stages. */
  readonly approved: {
    readonly states: readonly string[];
    readonly stateFieldId: string;
  } | null;
}[] {
  const { storage } = release;
  return documentGenerationsOf(definitionOf(release)).flatMap((generation) => {
    const { target } = generation;
    if (
      target.kind !== 'bill' ||
      target.lines.kind !== 'time' ||
      generation.sourceEntityId !== entity.entityId
    )
      return [];
    const values: unknown[] = [ids];
    const bind = (value: unknown) => '$' + String(values.push(value));
    const { approvedStateIds: approved, rate } = target.lines;
    const held = (id: string) => {
      const column = columnOf(storage, entity, id);
      return column ? 'o.' + quoted(column) + '::text' : 'NULL::text';
    };
    const machine = machineOf(release, entity);
    const at = [generation.gateStateIds, approved].flatMap((states) =>
      states?.length && machine
        ? [
            'o.' +
              quoted(machine.column) +
              '::text=ANY(' +
              bind([...states]) +
              '::text[])',
          ]
        : [],
    );
    at.push(...neverCancelled(release, entity, generation, 'o', bind));
    // Time at a rate of zero is never drafted. A rate that is missing is not
    // zero: somebody still has to set it.
    const zero = (alias: string, of: MergeEntity, fieldId: string) => {
      const column = columnOf(storage, of, fieldId);
      return column ? alias + '.' + quoted(column) + '=0' : 'false';
    };
    if (rate.kind === 'field')
      at.push('(' + zero('o', entity, rate.fieldId) + ') IS NOT TRUE');
    if (rate.kind === 'linked') {
      const link = storage.relations.find(
        (r) => r.relationId === rate.relationId,
      );
      const holder = storage.entities.find(
        (e) => e.entityId === link?.targetEntityId,
      );
      if (link && holder)
        at.push(
          [
            'NOT EXISTS (SELECT FROM ' + tableOf(holder) + ' t WHERE',
            idOf(holder, 't'),
            '=o.' + quoted(link.relationColumn.physicalName),
            'AND ' + zero('t', holder, rate.fieldId) + ')',
          ].join(' '),
        );
    }
    return [
      {
        text: [
          'SELECT ' + idOf(entity, 'o') + '::text AS id,',
          held(target.counterpartyRelationId) + ' AS party,',
          ('code' in target.currency
            ? bind(target.currency.code) + '::text'
            : held(target.currency.fieldId)) + ' AS currency FROM',
          tableOf(entity),
          'o WHERE ' + idOf(entity, 'o') + '=ANY($1::uuid[])',
          ...at.map((term) => 'AND ' + term),
        ].join(' '),
        values,
        approved:
          approved?.length && machine
            ? {
                states: approved,
                stateFieldId: machine.machine.stateField.fieldId,
              }
            : null,
      },
    ];
  });
}

/** The stages of a receipt from its posting on. */
function postedStates(
  release: MergeRelease,
  entityId: string,
  posted: string,
): readonly string[] {
  const machine = definitionOf(release).stateMachines.find(
    (m) => m.lifecycle === 'active' && m.entity.targetId === entityId,
  );
  const states = new Set([posted]);
  for (const state of states)
    for (const move of machine?.transitions ?? [])
      if (move.fromState.targetId === state) states.add(move.toState.targetId);
  return [...states];
}

type ReceiveBlock = Extract<
  NonNullable<
    StorageTargetPayloadV1['documentStock']
  >['operations'][number]['block'],
  { effect: 'receive' }
>;
const receiveBlocks = (release: MergeRelease): readonly ReceiveBlock[] =>
  (release.storage.documentStock?.operations ?? []).flatMap(({ block }) =>
    block.effect === 'receive' ? [block] : [],
  );
/** The payable types whose lines name what a receipt brought in. */
const receiptBills = (release: MergeRelease) => {
  const { openItems, openItemPostings } = definitionOf(release);
  return (openItemPostings ?? []).flatMap((rule) => {
    const item = openItems?.find((i) => i.entityId === rule.openItemEntityId);
    const stock = rule.counterRole.stockLines;
    return stock && item?.lines && item.direction === 'payable'
      ? [{ item, lines: item.lines, stock }]
      : [];
  });
};

/** Does this release receive goods that none of its bills can take up? */
export const receivesWithoutBills = (release: MergeRelease): boolean =>
  receiveBlocks(release).length > 0 && receiptBills(release).length === 0;

/** The movements of stock, by the line they were made for. */
function movementsOf(release: MergeRelease) {
  const entity = release.storage.entities.find((e) => e.factStorage);
  const column = (name: string) =>
    entity?.columns.find((c) =>
      c.canonicalFieldId.endsWith(':field.inventory_movement_' + name),
    )?.physicalName;
  const [quantity, line] = [column('quantity_delta'), column('source_line')];
  return entity && quantity && line
    ? { entity, quantity, line, reversal: column('reversal_of_movement_id') }
    : undefined;
}

/** What went back of the goods a received line brought in: nobody bills that.
 * Undefined when this release's movements cannot say. */
function sentBackOf(release: MergeRelease, lineId: string) {
  const moved = movementsOf(release);
  if (!moved?.reversal) return undefined;
  const { entity: movement, quantity, line, reversal } = moved;
  return [
    'coalesce((SELECT -sum(v.' + quoted(quantity) + ') FROM',
    tableOf(movement),
    'v JOIN',
    tableOf(movement),
    'g ON ' + idOf(movement, 'g') + '::text=v.' + quoted(reversal) + '::text',
    'WHERE g.' + quoted(line) + '::text=' + lineId + '::text),0)',
  ].join(' ');
}

/** Goods received that the supplier's bill lines name by link: each line of
 * the receipt is billed for its whole quantity by issued bills. Asked of the
 * receipt itself, and of what the receipt or its lines were made for (an
 * order), because only that may name the supplier. */
function unbilledReceipts(
  release: MergeRelease,
  entity: MergeEntity,
  alias: string,
  bind: Bind,
): string[] {
  const { storage } = release;
  const entityOf = (id: string | undefined) =>
    storage.entities.find((e) => e.entityId === id);
  const relationOf = (id: string | undefined) =>
    storage.relations.find((r) => r.relationId === id);
  return receiptBills(release).flatMap(({ item, lines, stock }) => {
    const link = relationOf(stock.receiptLink);
    const block = receiveBlocks(release).find(
      (one) =>
        relationOf(one.lines.relation)?.sourceEntityId === link?.targetEntityId,
    );
    if (!link || !block) return [];
    const receipt = entityOf(block.header.entity);
    const line = entityOf(link.targetEntityId);
    const parent = relationOf(block.lines.relation);
    // How the receipt, or one of its lines, names a row of `entity`.
    const named = (from: string | undefined, to: string) =>
      storage.relations.filter(
        (r) =>
          r.sourceEntityId === from &&
          r.targetEntityId === to &&
          r.ownership !== 'parentScopedChild',
      );
    const children = storage.relations.filter(
      (r) =>
        r.targetEntityId === entity.entityId &&
        r.ownership === 'parentScopedChild',
    );
    const paths =
      receipt?.entityId === entity.entityId
        ? [idOf(receipt, 'x') + '=' + idOf(entity, alias)]
        : [
            ...named(receipt?.entityId, entity.entityId).map(
              (r) =>
                'x.' +
                quoted(r.relationColumn.physicalName) +
                '=' +
                idOf(entity, alias),
            ),
            ...children.flatMap((child) => {
              const own = entityOf(child.sourceEntityId);
              return own
                ? named(line?.entityId, own.entityId).map((r) =>
                    [
                      'EXISTS (SELECT FROM',
                      tableOf(own),
                      't WHERE',
                      idOf(own, 't'),
                      '=b.' + quoted(r.relationColumn.physicalName),
                      'AND t.' + quoted(child.relationColumn.physicalName),
                      '=' + idOf(entity, alias) + ')',
                    ].join(' '),
                  )
                : [];
            }),
          ];
    if (!paths.length) return [];
    const billLine = entityOf(link.sourceEntityId);
    const bill = entityOf(item.entityId);
    const billParent = relationOf(lines.relationId);
    const quantity =
      line && columnOf(storage, line, block.roles.quantity ?? '');
    const state = receipt && columnOf(storage, receipt, block.state.field);
    const taken =
      billLine && columnOf(storage, billLine, stock.quantityFieldId);
    const machine = bill && machineOf(release, bill);
    if (
      !receipt ||
      !line ||
      !parent ||
      !billLine ||
      !bill ||
      !billParent ||
      !quantity ||
      !state ||
      !taken ||
      !machine
    )
      return ['true'];
    const issued = [
      'coalesce((SELECT sum(l.' + quoted(taken) + ') FROM',
      tableOf(billLine),
      'l JOIN',
      tableOf(bill),
      'h ON',
      idOf(bill, 'h'),
      '=l.' + quoted(billParent.relationColumn.physicalName),
      'WHERE l.' + quoted(link.relationColumn.physicalName),
      '=' + idOf(line, 'b'),
      'AND',
      live(billLine, 'l'),
      'AND h.' + quoted(machine.column),
      '::text<>ALL(' + bind([item.states.draft, item.states.void]),
      '::text[])),0)',
    ].join(' ');
    const sentBack = sentBackOf(release, idOf(line, 'b'));
    if (!sentBack) return ['true'];
    return [
      [
        'EXISTS (SELECT FROM',
        tableOf(receipt),
        'x JOIN',
        tableOf(line),
        'b ON b.' + quoted(parent.relationColumn.physicalName),
        '=' + idOf(receipt, 'x'),
        'AND',
        live(line, 'b'),
        'WHERE',
        live(receipt, 'x'),
        'AND (' + paths.join(' OR ') + ')',
        'AND x.' + quoted(state) + '::text=ANY(',
        bind(postedStates(release, receipt.entityId, block.state.to)),
        '::text[])',
        // The movements are read only for a line that looks unbilled.
        'AND CASE WHEN b.' + quoted(quantity) + '>' + issued,
        'THEN b.' + quoted(quantity) + '>' + issued + '+' + sentBack,
        'ELSE false END)',
      ].join(' '),
    ];
  });
}

/** The built-in orders: what was shipped or received and is on no issued
 * invoice or bill. Their documents declare this in the settlement specs. */
function unsettledOrders(
  release: MergeRelease,
  entity: MergeEntity,
  alias: string,
  bind: Bind,
): string[] {
  const { storage } = release;
  const local = entity.entityId.split(':entity.')[1];
  const namespace = entity.entityId.split(':')[0]!;
  return [PAYABLES_SETTLEMENT_SPEC, RECEIVABLES_SETTLEMENT_SPEC].flatMap(
    (spec) => {
      if (spec.entities.order !== local) return [];
      const of = (name: string) =>
        storage.entities.find(
          (e) => e.entityId === namespace + ':entity.' + name,
        );
      const link = (name: string) =>
        storage.relations.find(
          (r) => r.relationId === namespace + ':relation.' + name,
        )?.relationColumn.physicalName;
      const line = of(spec.entities.orderLine);
      const progress = of(spec.entities.progress);
      const billLine = of(spec.entities.line);
      const bill = of(spec.entities.document);
      const field = (
        of_: MergeEntity | undefined,
        family: string,
        name: string,
      ) =>
        of_ &&
        columnOf(storage, of_, namespace + ':field.' + family + '_' + name);
      const names = {
        parent: link(spec.relations.orderLineOrder),
        progress: link(spec.relations.progressOrderLine),
        bill: link(spec.relations.lineDocument),
        orderLine: link(spec.relations.lineOrderLine),
        moved: field(
          progress,
          spec.entities.progress,
          spec.fields.progressQuantity,
        ),
        quantity: field(billLine, spec.entities.line, 'quantity'),
        state: field(bill, spec.entities.document, 'state'),
      };
      if (
        !line ||
        !progress ||
        !billLine ||
        !bill ||
        Object.values(names).some((name) => name === undefined)
      )
        return ['true'];
      const issued = bill.columns
        .find((c) => c.physicalName === names.state)!
        .fieldContract.enumOptionIds.filter(
          (id) => !/_state_(?:draft|void)$/u.test(id),
        );
      const at = (table: string, name: string | undefined) =>
        table + '.' + quoted(name!);
      return [
        [
          'EXISTS (SELECT FROM',
          tableOf(line),
          'b WHERE',
          at('b', names.parent) + '=' + idOf(entity, alias),
          'AND',
          live(line, 'b'),
          'AND coalesce((SELECT sum(' + at('p', names.moved) + ') FROM',
          tableOf(progress),
          'p WHERE',
          at('p', names.progress) + '=' + idOf(line, 'b'),
          'AND',
          live(progress, 'p'),
          '),0)>coalesce((SELECT sum(' + at('l', names.quantity) + ') FROM',
          tableOf(billLine),
          'l JOIN',
          tableOf(bill),
          'h ON',
          idOf(bill, 'h') + '=' + at('l', names.bill),
          'WHERE',
          at('l', names.orderLine) + '=' + idOf(line, 'b'),
          'AND',
          live(billLine, 'l'),
          'AND',
          at('h', names.state) + '::text=ANY(' + bind(issued),
          '::text[])),0))',
        ].join(' '),
      ];
    },
  );
}

/** SQL terms, each true when the row still has something to bill. */
export function owedTerms(
  release: MergeRelease,
  entity: MergeEntity,
  alias: string,
  bind: Bind,
): readonly string[] {
  return [
    ...uncollected(release, entity, alias, bind),
    ...unbilledLines(release, entity, alias, bind),
    ...unbilledReceipts(release, entity, alias, bind),
    ...unsettledOrders(release, entity, alias, bind),
  ];
}
