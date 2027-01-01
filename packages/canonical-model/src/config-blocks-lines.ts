/**
 * SAY-2: what the engine of lines that take their goods from stock states
 * (`operations.lineStock`), as it works today: the button that writes a slip,
 * the slip itself, and what a hold, a wait and a waiting slip mean for the
 * record and its lines.
 * Every need stands in its code; the place is beside it. `T` is
 * `packages/postgres-provider/src/line-stock-draft.ts` (`draftTake`), `H`
 * `line-stock-hold.ts` (`applyLineStockHold`), `G` `line-stock-guard.ts`
 * (`requireNothingWaiting`), `O` `line-stock-out.ts`, all beside it.
 *
 * What is stated was pressed on PostgreSQL (`config-taken.proof.ts`). A part
 * that was not is “not known”, and `open` below says which.
 */
import { billStagesOf } from './bill-stages.js';
import { keptTo } from './config-blocks-bills.js';
import { costsOf, rolesWith, STOCK_CHOICE } from './config-blocks-goods.js';
import {
  CALENDAR,
  OWN,
  registerConfigBlock,
  type Act,
  type Inside,
  type Makes,
  type Need,
  type Statement,
  type Want,
  type Where,
} from './config-contract.js';
import { HELD_FOR_SOMEBODY } from './held-goods.js';
import { active, rows, target, type Json } from './record-fact.js';

const BLOCK = 'lines that take stock';
const live = (design: unknown, section: string) =>
  rows(design, section).filter(active);
const linkOf = (design: unknown, id: unknown) =>
  live(design, 'relations').find(({ relationId }) => relationId === id);
const fromOf = (design: unknown, id: unknown) =>
  target(linkOf(design, id)?.sourceEntity);
const toOf = (design: unknown, id: unknown) =>
  target(linkOf(design, id)?.targetEntity);
const labelOf = (design: unknown, entityId: string) =>
  String(
    live(design, 'entities').find((one) => one.entityId === entityId)?.label ??
      entityId,
  );
const nameOf = (design: unknown, id: string) =>
  `“${String(
    live(design, 'fields').find(({ fieldId }) => fieldId === id)?.label ??
      labelOf(design, toOf(design, id)),
  )}”`;
const operationOf = (design: unknown, id: unknown) =>
  live(design, 'operations').find(({ operationId }) => operationId === id);
const effectOf = (op: Json | undefined) => (op?.effect ?? {}) as Json;

/** One lines table that takes stock, with all its documents. */
interface Take {
  readonly op: Json;
  readonly noun: string;
  readonly host: Json;
  readonly entityId: string;
  readonly lines: string;
  readonly takeIn: readonly string[] | undefined;
  readonly slip: Json;
  readonly back: Json;
  /** How a slip is posted, and how what comes back is. */
  readonly issue: Json;
  readonly put: Json;
}
const takesOf = (design: unknown): readonly Take[] =>
  live(design, 'operations').flatMap((op): Take[] => {
    const stock = op.lineStock as Json | undefined;
    if (!stock) return [];
    const host = stock.host as Json;
    const [slip, back] = [stock.slip as Json, stock.return as Json];
    const [issue, put] = [slip.issueOperation, back.returnOperation].map(
      (id) => operationOf(design, id)?.documentPosting as Json | undefined,
    );
    if (!issue || !put) return [];
    return [
      {
        ...{ op, host, slip, back, issue, put, noun: String(stock.noun) },
        ...{ entityId: String(host.entity), lines: String(host.lines) },
        takeIn: (host.takeIn as Json | undefined)?.states as
          readonly string[] | undefined,
      },
    ];
  });
const slipOf = ({ issue }: Take) => String((issue.header as Json).entity);
/** Parts of a take that were never pressed: each stands in `open` too. */
const GAPS = [
  ...['limitPerSlip', 'sets', 'itemLater', 'costPlan', 'costFor'],
  'linesFollow',
];
const HOLD_GAPS = [
  ...['waitingStates', 'approvedMoves', 'declineMoves', 'inFlight'],
];
const keysOf = (one: unknown) => Reflect.ownKeys(one as object).map(String);
const some = (one: unknown) => !Array.isArray(one) || one.length > 0;
/** Why this take is not stated; null: it is, and nothing is left out. */
function gapOf(design: unknown, { host }: Take): string | null {
  const hold = (host.hold ?? {}) as Json;
  const on = (host.orderedOn ?? {}) as Json;
  return (
    keysOf(host).find((key) => GAPS.includes(key)) ??
    keysOf(hold).find((key) => HOLD_GAPS.includes(key) && some(hold[key])) ??
    keysOf(on).find((key) => ['direct', 'keptReleases'].includes(key)) ??
    // `lineStockHoldMoveFeedsLines`: a move that changes what a line asks.
    (live(design, 'derivedDecimals').some(
      ({ fieldId }) => fieldId === host.quantity || fieldId === host.unit,
    )
      ? 'a quantity that is worked out'
      : null)
  );
}

type Ask = (
  refusal: string,
  says: string,
  want: Want,
  cure: string,
  where?: Where,
) => void;
const asking =
  (needs: Need[]): Ask =>
  (refusal, says, want, cure, where = OWN) => {
    needs.push({
      ...{ block: BLOCK, says, where, want, cure, refusal },
      otherwise: 'refuse',
    });
  };
/** A limit on what stands in these boxes: beside a check or a program of the
 * company that has a say in one of them it is “not known”. */
const within = (design: unknown, ...boxes: readonly unknown[]): Want =>
  keptTo(
    design,
    boxes.filter((one) => typeof one === 'string'),
    LIMIT,
  );
const LIMIT: Want = Object.freeze({ kind: 'limit', values: [] });
/** What the engine says in a sentence of its own, all under one code. */
const SAID = 'LINE_STOCK_DRAFT_REFUSED';
const HELD = 'LINE_STOCK_HOLD_REFUSED';
const WAITING = 'LINE_STOCK_SLIP_WAITING';

/** `businessDay`: whether what waits was written on a day before this one. */
const byTheDay = (ask: Ask) =>
  ask(
    'INVENTORY_TENANT_CALENDAR_UNDECLARED',
    'it is written on the day it is, by the business calendar of the company',
    { kind: 'filled', value: CALENDAR.id },
    'Have the business calendar of the company set up before anybody works there.',
  );
/** The button that writes the slip (T). */
function takeOf(design: unknown, take: Take): StatedLines {
  const { op, host, noun, lines, entityId, issue, slip } = take;
  const needs: Need[] = [];
  const ask = asking(needs);
  const says = (what: string, cure: string, ...boxes: readonly unknown[]) =>
    ask(SAID, what, within(design, ...boxes), cure);
  const location = host.location as Json;
  const place = String(location.relation);
  const [item, quantity] = [String(host.item), String(host.quantity)];
  const here = { at: 'here', relationId: lines } as const;
  const box = (id: string) =>
    ask(
      SAID,
      `the lines need a box for ${nameOf(design, id)}`,
      { kind: 'filled', value: id, asked: false },
      `Show ${nameOf(design, id)} on the lines.`,
      { ...here, none: 'meets' },
    );
  byTheDay(ask);
  // T, “… is waiting. Take or discard it first.”
  says(
    `no other slip or return of its ${noun} may wait`,
    'Confirm the one that waits, or discard it.',
  );
  // T, “Nothing on this record is left to take from stock.”
  ask(
    SAID,
    'it needs at least one line',
    { kind: 'some' },
    'Let lines be added before.',
    here,
  );
  box(item);
  box(quantity);
  says(
    `something of what its ${noun} ask for has to be left to take: a line with ${nameOf(design, item)} that is kept in stock, and ${nameOf(design, quantity)} above nothing`,
    'Fill both in on a line, or choose a ware that is kept in stock.',
    ...[item, quantity],
  );
  // T, `chosenSlipQuantity`: who says how many of each line.
  says(
    'how many are taken of a line has to be above nothing, and no more than is left of it',
    'Type a quantity that is left, or none and it takes all.',
  );
  // T, `numberProblem`, `onHandOfNumber`, and “set up before lot and serial
  // numbers”.
  const what = nameOf(design, item);
  says(
    (issue.roles as Json).trackingNumber === undefined
      ? `${what} may not be followed by lot or serial number, for its slips have no place for one`
      : `of ${what} that is followed by lot or serial number, whoever takes it says which, and that number has to lie there`,
    (issue.roles as Json).trackingNumber === undefined
      ? 'Take it on lines that were set up since.'
      : 'Choose the number on the page where it is taken.',
    item,
  );
  // T, “needs a location to take … from”.
  if (location.on === 'header')
    ask(
      SAID,
      `${nameOf(design, place)} has to be filled in, because the goods are taken from there`,
      { kind: 'filled', value: place },
      `Make ${nameOf(design, place)} a must.`,
    );
  else {
    box(place);
    says(
      `${nameOf(design, place)} has to be filled in on every line that takes goods`,
      `Make ${nameOf(design, place)} a must on the lines.`,
      place,
    );
  }
  // T, “is in …, but … is counted in …”.
  if (typeof host.unit === 'string')
    says(
      `${nameOf(design, host.unit)} of a line has to stay empty, or be the one that ${what} is counted in`,
      'Type that unit, and how many of it.',
      ...[host.unit, item],
    );
  const stages = billStagesOf(design, entityId);
  const roles = issue.roles as Readonly<Record<string, string>>;
  const goes = String((issue.lines as Json).relation);
  const given = (...ids: readonly unknown[]) =>
    ids.filter((to) => typeof to === 'string').map((to) => ({ to }));
  const header = slipOf(take);
  const alsoMakes: readonly Makes[] = [
    {
      // T: written and readied in the same press.
      ...{ entityId: header, stage: String((issue.state as Json).from) },
      ...{ copies: [], back: String(slip.host) },
      gives: given(roles.effectiveAt, slip.host, titleOf(design, header)),
    },
    {
      entityId: fromOf(design, goes),
      copies: [{ from: item, to: roles.item! }],
      gives: given(
        ...[goes, roles.quantity, roles.unit, roles.location, slip.hostLine],
        `${fromOf(design, goes).replace(':entity.', ':field.')}_line_number`,
      ),
      each: lines,
    },
  ];
  return {
    block: BLOCK,
    steps: 'the button that writes it, in the same press',
    act: {
      ...{ entityId, label: String(op.label ?? 'Take from stock') },
      // T, `takeIn.states`; and `cancelledStagesIn` where none are named.
      ...(take.takeIn
        ? { from: [...take.takeIn] }
        : stages.length
          ? { from: stages.filter((one) => !one.cancelled).map(({ id }) => id) }
          : {}),
      ...{ needs, alsoMakes },
    },
    sees: [entityId],
  };
}
/** The name of a document, which every type has. */
const titleOf = (design: unknown, entityId: string) =>
  live(design, 'fields').find(
    ({ fieldId, entity }) =>
      target(entity) === entityId && /_name$/u.test(String(fieldId)),
  )?.fieldId;

/** An act that was pressed only where the stock is outside the books. */
const inside = (act: string, label: string): Inside => ({
  contract: {
    ...{ act, label, values: {}, always: [], choices: [STOCK_CHOICE] },
  },
  answers: [{ chosen: {} }],
});
/** `inventory-posting-service.ts`: the day of a posting, as each asks it. */
function onDay(design: unknown, ask: Ask, day: string, box: unknown): void {
  ask(
    'Company calendar unavailable',
    'the day it moves is told by the business calendar of the company',
    { kind: 'filled', value: CALENDAR.id },
    'Have the business calendar of the company set up before anybody works there.',
  );
  for (const [refusal, says] of [
    [
      'INVENTORY_BACKDATE_LIMIT_EXCEEDED',
      `${day} may not be further back than the company allows`,
    ],
    [
      'INVENTORY_PERIOD_CLOSED',
      `${day} may not be in a month that is closed for stock`,
    ],
  ] as const)
    ask(
      ...([refusal, says, within(design, box)] as const),
      'Discard it, and write it anew today.',
    );
}

/** `freezeReceiptCosts` and what follows it: a cost that stands is not worked
 * out again, so what is confirmed is in the order in which it was written. */
function atCost(ask: Ask, { costing }: Json): void {
  if (costing === 'quantityOnly') return;
  ask(
    'INVENTORY_DOCUMENT_COST_ORDER',
    'the ware may not have moved since it was written, because its cost stands since',
    LIMIT,
    'Discard it, and write it anew.',
  );
}

/** `withTick`: whoever moves goods at a cost has to be able to read what says
 * what goods cost, or to hold the tick “without seeing the cost” (`unseen`: the
 * types it stands in for). It counts for goods that go out and are put back, and
 * for nothing else. */
function costRights(
  design: unknown,
  posting: Json,
): { readonly unseen: readonly string[]; readonly ticked: boolean } {
  const unseen = costsOf(design, posting);
  return {
    unseen,
    ticked: unseen.length > 0 && rolesWith(design, 'takeStock').length > 0,
  };
}
const REFUSED = 'INVENTORY_STOCK_ACCOUNTING_REFUSED';
/** `costNotReady`: who may not see a cost is not told that it is not whole. */
const wholeCost = (ask: Ask) =>
  ask(
    REFUSED,
    'where whoever does it may not see what goods cost, that cost has to be known whole',
    LIMIT,
    'Let somebody do it who may see costs.',
  );
/** `badReturn`: a cost goes back into what is there, and that has to have one. */
export const POOL = [
  'INVENTORY_DOCUMENT_COST_POOL_INVALID',
  'what lies there of that ware may not have gone below nothing since, for then its cost has nothing to go back into',
  'Have what is missing of it come in first.',
] as const;
/** `enforceNegativeStock`, `booking_stock_keep`, `stock_hold_check`: goods that
 * lie there, and are not free to leave. */
export const NOT_FREE: readonly (readonly [
  refusal: string,
  says: string,
  cure: string,
])[] = [
  [
    HELD_FOR_SOMEBODY,
    'none of what it takes may be held for another record',
    'Have more come in, or do what lets go of it on the record that holds it.',
  ],
  [
    'INVENTORY_STOCK_BOOKED',
    'none of what it takes may be booked, or be out with somebody on a booking',
    'Take less, or cancel that booking or bring back what is out on it first.',
  ],
  [
    'INVENTORY_STOCK_HELD',
    'neither the place nor the lot it takes from may be held back',
    'Take other stock, or ask whoever may release it.',
  ],
];

/** What becomes of a slip: its goods leave. */
function issueOf(design: unknown, take: Take): StatedLines {
  const { entityId, issue, slip } = take;
  const roles = issue.roles as Readonly<Record<string, string>>;
  const state = issue.state as Json;
  const needs: Need[] = [];
  const ask = asking(needs);
  ask(
    'INVENTORY_STOCK_NEGATIVE',
    'what it takes has to lie there',
    LIMIT,
    'Have the goods come in first, or discard it and take less.',
  );
  for (const [refusal, says, cure] of NOT_FREE) ask(refusal, says, LIMIT, cure);
  // `stock_expired_take`: only a lot that has a number has a day.
  if (roles.trackingNumber !== undefined)
    ask(
      'INVENTORY_LOT_EXPIRED',
      'a lot may not be past its day, unless whoever takes it gave a yes for that lot in the last 24 hours, and the company lets such a lot go',
      LIMIT,
      'Take another lot, or give that yes on the page of the ware, with “Take an expired lot”.',
    );
  // `assertPostingMasters`. One that was only put away is no case: that is
  // refused while a slip names it.
  ask(
    'INVENTORY_ITEM_MERGED',
    'its ware may not have been merged into another one since',
    LIMIT,
    'Discard it, and write it anew for the ware that stayed.',
  );
  onDay(design, ask, 'the moment it was written', roles.effectiveAt);
  atCost(ask, issue);
  const { unseen, ticked } = costRights(design, issue);
  if (ticked) wholeCost(ask);
  return {
    ...{ block: BLOCK, unseen },
    act: {
      entityId: slipOf(take),
      label: String(
        operationOf(design, slip.issueOperation)?.label ?? 'Take from stock',
      ),
      ...{ from: [String(state.from)], to: String(state.to), needs },
      inside: inside('inventory.issue', 'Take from stock'),
    },
    // `requireDocumentReads`: whoever presses it may open all it names.
    sees: [
      fromOf(design, (issue.lines as Json).relation),
      ...[roles.item, roles.location, roles.costObject].map((id) =>
        toOf(design, id),
      ),
      ...[entityId, ...unseen],
    ],
  };
}

/** The button on a slip that writes what comes back (`draftPutBack`). */
function backOf(design: unknown, take: Take, op: Json): StatedLines {
  const { back, issue, put, noun, slip, entityId, takeIn } = take;
  const needs: Need[] = [];
  const ask = asking(needs);
  const says = (what: string, cure: string, ...boxes: readonly unknown[]) =>
    ask(SAID, what, within(design, ...boxes), cure);
  const hostName = labelOf(design, entityId);
  byTheDay(ask);
  if (takeIn)
    ask(
      SAID,
      `the ${hostName} has to stand where its ${noun} can be taken`,
      { kind: 'stage', stateIds: [...takeIn] },
      `Take the ${hostName} back to there first.`,
      { at: 'linked', relationId: String(slip.host) },
    );
  says(
    `no other slip or return of the ${noun} may wait`,
    'Confirm the one that waits, or discard it.',
  );
  says(
    'something that left with it has to be out still',
    'Put it back on the slip that it left with.',
  );
  const lines = put.lines as Json | undefined;
  if (lines)
    says(
      'how many of a line come back has to be above nothing, and no more than are out still',
      'Type a quantity that is still out, or none and all of it comes back.',
      lines.quantity,
    );
  // `returnedLines`, “is one piece”, “took …, not …”.
  if (lines && (issue.roles as Json).trackingNumber !== undefined)
    says(
      'what left under a lot or serial number comes back under that number, and one with a serial number as one piece',
      'Leave the number as it is, and type 1 for one piece.',
    );
  const again = back.sendAgain as Json | undefined;
  if (again)
    says(
      `${nameOf(design, String(again.field))} has to be answered`,
      'Say yes or no.',
      again.field,
    );
  if (lines?.place !== undefined)
    says(
      `${nameOf(design, String(lines.place))} has to stay empty, or be a place whose stock is not offered`,
      'Choose a place that is in quarantine or damaged, or none.',
      lines.place,
    );
  const to = String((put.header as Json).entity);
  const roles = put.roles as Readonly<Record<string, string>>;
  const given = (...ids: readonly unknown[]) =>
    ids.filter((one) => typeof one === 'string').map((one) => ({ to: one }));
  return {
    block: BLOCK,
    steps: 'the button that writes it, in the same press',
    act: {
      ...{ entityId: slipOf(take), label: String(op.label ?? 'Put back') },
      from: [String((issue.state as Json).to)],
      needs,
      alsoMakes: [
        {
          ...{ entityId: to, stage: String((put.state as Json).from) },
          back: String(roles.originalIssue),
          copies: [{ from: String(slip.host), to: String(back.host) }],
          gives: given(
            ...[roles.effectiveAt, roles.originalIssue, titleOf(design, to)],
            again?.field,
          ),
        },
        ...(lines
          ? [
              {
                entityId: String(lines.entity),
                copies: [],
                gives: given(
                  ...[lines.relation, lines.originalLine, lines.quantity],
                  ...['line_number', 'unit'].map(
                    (one) =>
                      `${String(lines.entity).replace(':entity.', ':field.')}_${one}`,
                  ),
                ),
              },
            ]
          : []),
      ],
    },
    sees: [slipOf(take), entityId],
  };
}
/** And its confirmation: the goods lie there again. */
function putOf(design: unknown, take: Take): StatedLines {
  const { back, put, issue, entityId } = take;
  const state = put.state as Json;
  const roles = issue.roles as Readonly<Record<string, string>>;
  const lines = put.lines as Json | undefined;
  const needs: Need[] = [];
  const ask = asking(needs);
  onDay(
    ...([design, ask, 'the moment it was written'] as const),
    (put.roles as Json).effectiveAt,
  );
  atCost(ask, put);
  const [refusal, says, cure] = POOL;
  if (put.costing !== 'quantityOnly') ask(refusal, says, LIMIT, cure);
  // `requireHeldBackPlace` asks once more.
  if (lines?.place !== undefined)
    ask(
      'INVENTORY_DOCUMENT_RETURN_PLACE',
      `${nameOf(design, String(lines.place))} may not be offered again since it was written`,
      within(design, lines.place),
      'Discard it, and write it anew with another place.',
    );
  // `enforceTrackedUnits`.
  if (roles.trackingNumber !== undefined)
    ask(
      'INVENTORY_TRACKING_UNIT_DUPLICATE',
      'a serial number that comes back may not lie in stock already',
      LIMIT,
      'Take out first what lies there under that number.',
    );
  // `planCarry`.
  ask(
    'INVENTORY_RETURN_NOT_CARRIED',
    'goods whose ware was merged into another one since go on to that one: neither of the two may be followed by lot or serial number, and what both cost has to be known, in one currency',
    LIMIT,
    'Take them in on a document that names the ware that stayed.',
  );
  const { unseen, ticked } = costRights(design, put);
  if (ticked) wholeCost(ask);
  return {
    ...{ block: BLOCK, unseen },
    act: {
      entityId: String((put.header as Json).entity),
      label: String(
        operationOf(design, back.returnOperation)?.label ?? 'Put back in stock',
      ),
      ...{ from: [String(state.from)], to: String(state.to), needs },
      inside: inside('inventory.return', 'Put back in stock'),
    },
    sees: [
      ...(lines ? [String(lines.entity)] : []),
      ...[slipOf(take), fromOf(design, (issue.lines as Json).relation)],
      ...[roles.item, roles.location].map((id) => toOf(design, id)),
      ...[entityId, ...unseen],
    ],
  };
}

export interface StatedLines {
  readonly block: string;
  readonly act: Pick<Act, 'entityId' | 'label'> & Partial<Act>;
  readonly sees: readonly string[];
  /** It moves its own documents too, which nobody presses: by whom, in words. */
  readonly steps?: string;
  /** Of `sees`, the types that say what goods cost (`costRights`). */
  readonly unseen?: readonly string[];
}
/** What this engine states of an act of its own; nothing: it does not. */
export function statedLinesAct(
  design: unknown,
  op: Json,
): StatedLines | undefined {
  for (const take of takesOf(design)) {
    const id = op.operationId;
    const does =
      id === take.op.operationId
        ? takeOf
        : id === take.slip.issueOperation
          ? issueOf
          : id === take.back.returnOperation
            ? putOf
            : writesBack(design, take, op)
              ? backOf
              : undefined;
    if (does)
      return gapOf(design, take) === null ? does(design, take, op) : undefined;
  }
  return undefined;
}
/** `resolveDraft`: it runs on what Take runs on, and is read back as a return. */
function writesBack(design: unknown, take: Take, op: Json): boolean {
  const capability = target(effectOf(op).capability);
  return (
    capability !== '' &&
    capability === target(effectOf(take.op).capability) &&
    target(
      live(design, 'queries').find(
        ({ queryId }) => queryId === target(op.readBack),
      )?.sourceEntity,
    ) === (take.put.header as Json).entity
  );
}

const buttonOf = (op: Json, take: Take) =>
  String(op.label ?? (op === take.op ? 'Take from stock' : 'Put back'));
/** The operations that write a slip and a return, each with how that is posted. */
const writersOf = (
  design: unknown,
  take: Take,
): readonly (readonly [op: Json, posting: Json])[] => [
  [take.op, take.issue],
  ...live(design, 'operations')
    .filter((op) => op !== take.op && writesBack(design, take, op))
    .map((op) => [op, take.put] as const),
];
/** The moves of this operation that bring a document to where it is confirmed. */
const readies = (design: unknown, op: Json, { from }: Json) => {
  const own = rows(effectOf(op), 'transitions').map(target);
  return live(design, 'stateMachines')
    .flatMap((machine) => rows(machine, 'transitions'))
    .filter(({ toState }) => target(toState) === from)
    .map(({ transitionId }) => String(transitionId))
    .filter((id) => own.includes(id));
};

/** What a take asks of the acts around it: of the moves of its record, of its
 * lines, and of those that can be ordered for them. */
function around(
  design: unknown,
  take: Take,
): readonly { readonly actId: string; readonly need: Need }[] {
  const { host, noun, entityId } = take;
  const found: { actId: string; need: Need }[] = [];
  const on = (actId: unknown): Ask => {
    const needs: Need[] = [];
    const ask = asking(needs);
    return (...given) => {
      ask(...given);
      found.push({ actId: String(actId), need: needs.at(-1)! });
    };
  };
  const does = (of: string, ...kinds: readonly string[]) =>
    live(design, 'operations').filter(
      (op) =>
        kinds.includes(String(effectOf(op).kind)) &&
        target(effectOf(op).entity) === of,
    );
  const hold = (host.hold ?? {}) as Readonly<
    Record<string, readonly string[] | undefined>
  >;
  const leave = (host.takeIn as Json | undefined)?.leaveMoves as
    readonly string[] | undefined;
  // G, “… is waiting. Take or discard it before this move.”
  for (const actId of new Set([
    ...(leave ?? []),
    ...(host.reopenMoves as readonly string[]),
  ]))
    on(actId)(
      WAITING,
      `no slip or return of its ${noun} may wait`,
      LIMIT,
      'Confirm the one that waits, or discard it.',
    );
  // `waitingSlips`: only the press that writes one readies it, so one that
  // somebody made by hand is never taken and never put back.
  for (const [op, { header, state }] of writersOf(design, take))
    for (const move of readies(design, op, state as Json))
      on(`${String(op.operationId)} ${move}`)(
        SAID,
        `only a ${labelOf(design, String((header as Json).entity))} that “${buttonOf(op, take)}” wrote is made ready`,
        { kind: 'made', by: [String(op.operationId)] },
        `Archive it, and press “${buttonOf(op, take)}” instead.`,
      );
  const table = String(host.lineEntity);
  const location = host.location as Json;
  const place = String(location.relation);
  const item = String(host.item);
  // H, `role === 'place'`: nothing is held for a line without a ware.
  for (const actId of hold.placeMoves ?? []) {
    const ask = on(actId);
    if (location.on === 'header') {
      ask(
        HELD,
        `it holds the goods of its ${noun}, and needs a box for ${nameOf(design, place)}`,
        { kind: 'filled', value: place, asked: false },
        `Show ${nameOf(design, place)} on it.`,
      );
      ask(
        HELD,
        `${nameOf(design, place)} has to be filled in where its ${noun} hold goods`,
        within(design, place),
        `Make ${nameOf(design, place)} a must.`,
      );
    } else
      ask(
        HELD,
        `${nameOf(design, place)} has to be filled in on every line that holds goods`,
        within(design, place),
        `Make ${nameOf(design, place)} a must on the lines.`,
      );
    ask(
      HELD,
      `${nameOf(design, item)} of a line may not be followed by lot or serial number, for it holds no numbers yet`,
      within(design, item),
      'Take such a ware from stock instead, where its number is chosen.',
    );
    if (typeof host.unit === 'string')
      ask(
        HELD,
        `${nameOf(design, host.unit)} of a line has to stay empty, or be the one that ${nameOf(design, item)} is counted in`,
        within(design, host.unit, item),
        'Type that unit, and how many of it.',
      );
    // What can be ordered for the lines is waited for (TAKEN-LINE-1).
    if (host.orderedOn === undefined)
      ask(
        HELD,
        `all that its ${noun} ask for has to lie there, be held for nobody else, and neither it nor its place may be held back`,
        within(design, item, host.quantity),
        'Have the goods come in first, or ask for less.',
      );
    // `reservation_stock_keep`: a visit has it already.
    ask(
      'INVENTORY_STOCK_BOOKED',
      'none of what it holds may be booked, or be out with somebody on a booking',
      within(design, item, host.quantity),
      'Ask for less, or cancel that booking or bring back what is out on it first.',
    );
  }
  // H, `role === 'archive'`.
  if ((hold.placeMoves?.length ?? 0) > 0)
    for (const { operationId } of does(entityId, 'archiveRecordEffect'))
      on(operationId)(
        HELD,
        `none of its ${noun} may hold goods`,
        LIMIT,
        'Do what lets them go first.',
      );
  // G, “… before changing the lines.”
  const changes = [
    ...['updateRecordEffect', 'archiveRecordEffect'],
    'restoreRecordEffect',
  ];
  for (const { operationId } of does(table, 'createRecordEffect', ...changes))
    on(operationId)(
      WAITING,
      `no slip or return of the ${noun} may wait`,
      LIMIT,
      'Confirm the one that waits, or discard it.',
    );
  for (const { operationId } of does(table, ...changes.slice(0, 2))) {
    const ask = on(operationId);
    // O: what is out of stock for the line.
    ask(
      'LINE_STOCK_PARTS_OUT',
      `a line may not ask for less, or for other goods, than were taken for it and not put back`,
      within(design, item, host.quantity),
      'Put the goods back first, on the slip they left with.',
    );
    // H, `role === 'lines'`: what was held by an action.
    if ((hold.holdingStates?.length ?? 0) > 0)
      ask(
        HELD,
        `no goods may be held for the line`,
        LIMIT,
        'Do what lets them go first, and then change the line.',
      );
  }
  // `ordered-for-asked.ts`: said once, and a second press goes.
  const ordered = (host.orderedOn as Json | undefined)?.relation;
  if (typeof ordered === 'string')
    for (const { operationId } of does(
      fromOf(design, ordered),
      ...['createRecordEffect', 'updateRecordEffect'],
    ))
      on(operationId)(
        'ORDERED_FOR_EXTRA',
        `what is ordered for one of the ${noun}, where something is ordered for it or here for it already, may not be more than it still needs; whoever wants it all the same presses once more`,
        LIMIT,
        'Order less, or save it once more.',
      );
  return found;
}

type Opens = NonNullable<Statement['open']>;
/** The acts stand with those of all engines (`engine act`). */
registerConfigBlock({
  block: BLOCK,
  nature: {
    ...{ money: true, stock: true, givesRight: true },
    changed: {
      by: ['extendLifecycle', 'declareLineStock'],
      but: 'which boxes of a line it reads',
    },
    takenOff: { none: 'No change takes it off a live design.' },
  },
  reads: {
    operations: `label lineStock(noun
      host(entity lineEntity lines item quantity unit
        location(on=line|header relation) reopenMoves
        hold(placeMoves holdingStates)
        takeIn(states leaveMoves) orderedOn(relation))
      slip(issueOperation host hostLine)
      return(returnOperation host sendAgain(field)))
      documentPosting(header(entity) lines(entity relation originalLine quantity
          place) state(from to) costing effect=issue|return
        roles(effectiveAt quantity unit item location costObject trackingNumber
          originalIssue))
      effect:registeredCapabilityEffect(capability@ref) readBack@ref`,
    queries: 'queryId sourceEntity@ref lifecycle=active|retired',
    relations: `relationId sourceEntity@ref targetEntity@ref
      lifecycle=active|retired`,
    fields: 'fieldId entity@ref label lifecycle=active|retired',
    entities: 'entityId label lifecycle=active|retired',
    staffRoles: 'roleKey applicationPermissions choices=takeStock',
  },
  quiet: {
    'how it is kept': { operations: 'lineStock(bindingVersion=lineStock/v1)' },
    'said again by the slip that it puts back': {
      operations: 'documentPosting(issueOperation)',
    },
    'what it lets go, and never refuses': {
      operations: `lineStock(host(hold(releaseMoves)
        orderedOn(expected arrivalStates releaseMoves waits(from states))))`,
    },
    'what each answer means for what is owed': {
      operations: 'lineStock(return(sendAgain(yes no closed)))',
    },
    'asked once, when the design is published': {
      operations: `lineStock(host(beforeApproval(takeStates holdMoves)
        takeIn(field)))`,
    },
  },
  open: Object.fromEntries(
    Object.entries({
      'host.limitPerSlip': 'engine: the most of a line on one slip',
      'host.sets': 'engine: lines that stand for a set, and its parts',
      'host.itemLater': 'engine: a line whose ware is chosen later',
      'host.costPlan': 'engine: what its lines were planned to cost',
      'host.costFor': 'engine: whose cost the goods of a line are',
      'host.linesFollow': 'engine: goods that follow a line that is changed',
      'host.hold.waitingStates': 'engine: goods let go by an approval’s no',
      'host.hold.approvedMoves': 'engine: goods held again by a yes',
      'host.hold.declineMoves': 'engine: goods let go by an approval’s no',
      'host.hold.inFlight': 'engine: records that stood there before a change',
      'host.orderedOn.direct': 'engine: goods the supplier delivers himself',
      'host.orderedOn.keptReleases':
        'engine: actions that let go what is ordered, from before a change',
    }).map(([key, why]) => [`operations.lineStock.${key}`, why]),
  ),
  states: (design): Statement => ({
    needs: takesOf(design).flatMap((take) =>
      gapOf(design, take) === null ? around(design, take) : [],
    ),
    open: takesOf(design).flatMap((take): Opens => {
      const gap = gapOf(design, take);
      return gap === null
        ? []
        : [
            {
              block: BLOCK,
              entityIds: [take.entityId, String(take.host.lineEntity)],
              subject: `takes ${take.entityId}`,
              why: `Its lines take stock with a part that nobody has pressed yet: ${gap}.`,
            },
          ];
    }),
  }),
});
