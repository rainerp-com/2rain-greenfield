import {
  GIVEN_COLUMNS,
  GIVEN_SOURCE,
  PURPOSES_COLUMNS,
  PURPOSES_SOURCE,
} from '../../../../packages/canonical-model/src/ordered-for-source.js';
import type {
  ArrivalGiven,
  OrderPurposes,
} from '../../../../packages/canonical-model/src/ordered-for.js';
import {
  givenIntro,
  givenSince,
  givenWhat,
  purposeName,
  purposeWords,
} from '../ordered-for.js';
import {
  HELD_IN_PART_COLUMNS,
  HELD_IN_PART_SOURCE,
  ORDERED_FOR_COLUMNS,
  ADD_TO_DRAFT_WAY,
  DELIVER_WAY,
  LET_GO_WAY,
  ORDER_WAY,
  ORDERED_FOR_SOURCE,
  WITHOUT_ITEM_COLUMNS,
  WITHOUT_ITEM_SOURCE,
} from '../../../../packages/canonical-model/src/ordered-for-source.js';
import {
  heldInPartSentence,
  withoutItemSentence,
  type HeldInPart,
  type RecordSupply,
} from '../../../../packages/canonical-model/src/ordered-for.js';
import type {
  PartWay,
  RecordPartAnswer,
} from '../../../../packages/canonical-model/src/record-parts.js';
import {
  count,
  ORDER_FOR,
  orderForValue,
  supplyWords,
} from '../ordered-for.js';
import { registerEngineSourceReader } from '../../../../packages/postgres-provider/src/engine-source-reads.js';
import { composed } from './composed.js';
import { named, notTold, row, toldOr } from './rows.js';
import type { RequestRuntimeView } from '../../../../packages/runtime/src/request-runtime-view.js';
import type { SemanticOperationGateway } from '../../../../packages/runtime/src/semantic-operation-gateway.js';

/** PART-FOR-JOB-1: offered only to somebody who may make such an order and its
 * lines here; saving it is decided again by those very rights. */
async function mayMakeOrder(
  view: RequestRuntimeView,
  operations: SemanticOperationGateway,
  { orderEntityId, orderLineEntityId }: RecordSupply,
  company: string,
): Promise<boolean> {
  const create = (entityId: string) =>
    entityId.replace(':entity.', ':operation.') + '_create';
  return operations
    .previewEligibility(
      view,
      [
        create(orderEntityId),
        create(orderLineEntityId ?? orderEntityId + '_lines'),
      ],
      company,
    )
    .then(
      (answer) => answer === 'eligible',
      () => false,
    );
}

/** What the page offers beside the figures: an order only to somebody who may
 * make one, "Let go" only to somebody who may release a reservation. */
async function supplyForPerson(
  view: RequestRuntimeView,
  operations: SemanticOperationGateway,
  supply: RecordSupply,
  company: string,
): Promise<RecordSupply> {
  const offered =
    supply.offered && (await mayMakeOrder(view, operations, supply, company));
  if (supply.status === 'withheld') return { ...supply, offered };
  const lets =
    supply.lines.some((line) => line.letGo.length) &&
    (await operations
      .previewTaskEligibility(
        view,
        [
          `${supply.orderEntityId.split(':')[0]!}:operation.reservation_release`,
        ],
        company,
      )
      .then(
        (answer) => answer === 'eligible',
        () => false,
      ));
  if (lets) return { ...supply, offered };
  return supply.status === 'ready'
    ? {
        ...supply,
        offered,
        lines: supply.lines.map((line) => ({ ...line, letGo: [] })),
      }
    : {
        ...supply,
        offered,
        lines: supply.lines.map((line) => ({ ...line, letGo: [] })),
      };
}

/** PART-FOR-JOB-1: what was ordered for this record's lines, what is here for
 * them, and the ways to order the rest or to let a hold go. */
export function orderedForAnswer(
  supply: RecordSupply,
  record: { readonly entityId: string; readonly recordId: string },
): RecordPartAnswer | null {
  const words = supplyWords(supply);
  if (!words) return null;
  const columns = ORDERED_FOR_COLUMNS;
  const order = (
    wayId: string,
    label: string,
    more?: Partial<PartWay>,
    deliver = false,
  ) => ({
    wayId,
    label,
    opens: { form: supply.orderEntityId },
    with: { [ORDER_FOR]: orderForValue(record, deliver) },
    ...more,
  });
  const holds = supply.status === 'withheld' ? [] : supply.lines;
  const drafts = supply.status === 'ready' ? supply.drafts : [];
  return {
    source: ORDERED_FOR_SOURCE,
    columns: named(columns),
    rows: words.rows.map(({ line, order: on, cells }, at) =>
      row(columns, `${on?.recordId ?? 'none'}/${String(at)}`, [
        line,
        on && {
          text: on.name,
          record: { entityId: supply.orderEntityId, recordId: on.recordId },
        },
        ...cells,
      ]),
    ),
    say: words.notes,
    ways: [
      // A hold is let go on its own page, by the Release that is there already.
      ...holds.flatMap((line) =>
        line.letGo.map((hold) => ({
          wayId: LET_GO_WAY,
          label: 'Let go',
          to: `line ${String(line.lineNumber)}, ${count(line, hold.quantity)}`,
          opens: {
            record: {
              entityId: `${supply.orderEntityId.split(':')[0]!}:entity.reservation`,
              recordId: hold.recordId,
            },
          },
        })),
      ),
      ...(supply.status === 'ready' && supply.deliverable
        ? [order(DELIVER_WAY, 'Order for delivery to the customer', {}, true)]
        : []),
      ...(supply.offered
        ? [
            order(ORDER_WAY, 'Order for this'),
            ...drafts.map((draft, at) =>
              order(ADD_TO_DRAFT_WAY, draft.name, {
                opens: { form: supply.orderEntityId, recordId: draft.recordId },
                ...(at === 0 && {
                  before: 'Or add it to an order that is still a draft',
                }),
              }),
            ),
          ]
        : []),
    ],
  };
}

const counted = (unit: string | null, quantity: string) =>
  `${quantity}${unit ? ` ${unit}` : ''}`;
/** TAKEN-LINE-1: what a line still needs and nobody holds for it. */
export const heldInPartAnswer = (
  lines: readonly HeldInPart[],
): RecordPartAnswer => ({
  source: HELD_IN_PART_SOURCE,
  columns: named(HELD_IN_PART_COLUMNS),
  rows: lines.map((line) =>
    row(HELD_IN_PART_COLUMNS, String(line.lineNumber), [
      heldInPartSentence(line),
      `${String(line.lineNumber)}${line.item ? ` · ${line.item}` : ''}`,
      counted(line.unit, line.needs),
      counted(line.unit, line.held),
      counted(line.unit, line.open),
    ]),
  ),
  say: [],
});
/** LINES-FOLLOW-1: the lines nobody holds, takes or bills anything for yet. */
export const withoutItemAnswer = (
  lines: readonly string[],
): RecordPartAnswer => ({
  source: WITHOUT_ITEM_SOURCE,
  title: `${lines.length === 1 ? '1 line has' : `${String(lines.length)} lines have`} no item yet`,
  columns: named(WITHOUT_ITEM_COLUMNS),
  rows: lines.map((line) =>
    row(WITHOUT_ITEM_COLUMNS, line, [withoutItemSentence(line)]),
  ),
  say: [],
});

/** PART-FOR-JOB-1: which record each line of this order is bought for. */
function purposesAnswer(purposes: OrderPurposes): RecordPartAnswer | null {
  if (purposes.status === 'withheld')
    return {
      ...notTold(PURPOSES_SOURCE, 'withheld'),
      say: ['Not shown to you.'],
    };
  if (!purposes.lines.length) return null;
  return {
    source: PURPOSES_SOURCE,
    columns: named(PURPOSES_COLUMNS),
    rows: purposes.lines.map((line) => {
      const { record } = line;
      const words = purposeWords(line, purposes.waits);
      return row(PURPOSES_COLUMNS, line.lineId, [
        `${purposeName(line)}:`,
        record && {
          text: `for ${record.name}, line ${String(record.lineNumber)}.`,
          record: { entityId: record.entityId, recordId: record.recordId },
        },
        words,
      ]);
    }),
    say: [],
  };
}

/** WAITING-STOCK-1: for which records something of this arrival was held. */
function givenAnswer(given: ArrivalGiven): RecordPartAnswer {
  if (given.status === 'withheld')
    return {
      ...notTold(GIVEN_SOURCE, 'withheld'),
      say: ['For records you cannot open.'],
    };
  return {
    source: GIVEN_SOURCE,
    columns: named(GIVEN_COLUMNS),
    title: givenIntro(given.letGo).title,
    caption: givenIntro(given.letGo).text,
    rows: given.holds.map((hold, k) =>
      row(
        GIVEN_COLUMNS,
        String(k),
        hold?.record
          ? [
              givenWhat(hold),
              {
                text: `for ${hold.record.name}, line ${String(hold.record.lineNumber)}.`,
                record: {
                  entityId: hold.record.entityId,
                  recordId: hold.record.recordId,
                },
              },
              givenSince(hold),
            ]
          : ['For another record.'],
      ),
    ),
    say: [],
  };
}

registerEngineSourceReader({
  provider: 'northstar.supply',
  recordSources: [
    ORDERED_FOR_SOURCE,
    HELD_IN_PART_SOURCE,
    WITHOUT_ITEM_SOURCE,
    PURPOSES_SOURCE,
    GIVEN_SOURCE,
  ],
  record: async (at, wants) => {
    const { view, record, company } = at;
    const { orderedFor, operationGateway } = composed(at);
    if (!company || !orderedFor || !operationGateway) return [];
    const [supply, held, unnamed, purposes, given] = await Promise.all([
      wants(ORDERED_FOR_SOURCE)
        ? toldOr(ORDERED_FOR_SOURCE, async () => {
            const found = await orderedFor.forRecord(view, company, record);
            return (
              found &&
              orderedForAnswer(
                await supplyForPerson(view, operationGateway, found, company),
                record,
              )
            );
          })
        : null,
      wants(HELD_IN_PART_SOURCE)
        ? toldOr(HELD_IN_PART_SOURCE, async () => {
            const lines = await orderedFor.heldInPart(view, company, record);
            return lines === 'withheld'
              ? notTold(HELD_IN_PART_SOURCE, 'withheld')
              : lines.length
                ? heldInPartAnswer(lines)
                : null;
          })
        : null,
      wants(WITHOUT_ITEM_SOURCE)
        ? toldOr(WITHOUT_ITEM_SOURCE, async () => {
            const lines = await orderedFor.withoutItem?.(view, company, record);
            return lines === 'withheld'
              ? notTold(WITHOUT_ITEM_SOURCE, 'withheld')
              : lines?.length
                ? withoutItemAnswer(lines)
                : null;
          })
        : null,
      wants(PURPOSES_SOURCE)
        ? toldOr(PURPOSES_SOURCE, async () => {
            const found = await orderedFor.forOrder(view, company, record);
            return found && purposesAnswer(found);
          })
        : null,
      wants(GIVEN_SOURCE)
        ? toldOr(GIVEN_SOURCE, async () => {
            const found = await orderedFor.forArrival?.(view, company, record);
            return found ? givenAnswer(found) : null;
          })
        : null,
    ]);
    return [supply, held, unnamed, purposes, given].flatMap((one) => one ?? []);
  },
});
