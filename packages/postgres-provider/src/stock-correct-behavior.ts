/**
 * BEHAVE-1 (a proof, reached from tests alone): the act "correct stock", add or
 * take off, as a small core and behavior blocks. It ends at the same Post as
 * today, whose guards stay whole: rights, order of time, closed days, nothing
 * below zero, one history, once only.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { PoolClient } from 'pg';

import {
  BehaviorRefusal,
  completeAct,
  demandFirst,
  type ActContract,
  type BehaviorValues,
  type ChosenBehaviors,
} from '../../canonical-model/src/act-behavior.js';
import {
  fulfillmentColumn,
  fulfillmentTable,
  quoteFulfillmentIdentifier as quoted,
} from './fulfillment.js';
import { itemTrackingMode } from './inventory-write-invariants.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';

const INPUT = 'INVENTORY_POSTING_INPUT_INVALID';
const NUMBER = 'INVENTORY_TRACKING_NUMBER_REQUIRED';
const NO_NUMBER = 'INVENTORY_TRACKING_NUMBER_NOT_TRACKED';
const REASON = 'INVENTORY_ADJUSTMENT_REASON_REQUIRED';

const VALUES = {
  item: 'the item',
  quantity: 'the quantity',
  unit: 'the unit',
  place: 'the place',
  number: 'the lot or serial number',
  reasonCode: 'the reason',
  reasonNarrative: 'what happened',
  day: 'the day',
};

/**
 * The rules as they stand today, read from the code and the released form
 * (`packages/domain/src/app/order-entry.ts:110-215`; which box says it is a must:
 * `presence` in the released design). Nothing is put right here.
 */
export const CORRECT_STOCK_TODAY: ActContract = {
  act: 'stock.correct/today',
  label: 'Correct stock, as it is today',
  values: {
    ...VALUES,
    fromPlace: 'From location',
    toPlace: 'To location',
    unitCost: 'what one costs',
    press: 'what every press carries',
  },
  always: [
    {
      id: 'core',
      label: 'Correcting stock',
      needs: [
        { value: 'item', refusal: INPUT },
        { value: 'quantity', refusal: INPUT },
        { value: 'unit', refusal: INPUT },
        { value: 'day', refusal: INPUT },
        // `enforceReasonAndApproval`: a code, whatever the company set.
        { value: 'reasonCode', refusal: REASON },
        { value: 'press', refusal: INPUT },
      ],
      fills: [
        { value: 'press', with: 'gateway' },
        { value: 'unit', with: 'baseUnitOfItem' },
        { value: 'day', with: 'now', whenEmpty: true },
      ],
    },
    {
      id: 'form',
      label: 'The form of a stock document',
      shows: [
        { value: 'item', must: true },
        { value: 'quantity', must: true },
        { value: 'day', must: true },
        { value: 'fromPlace', must: false },
        { value: 'toPlace', must: false },
        { value: 'number', must: false },
        { value: 'reasonCode', must: false },
        {
          value: 'reasonNarrative',
          must: false,
          empty: 'nothing more is said',
        },
      ],
    },
  ],
  choices: [
    {
      id: 'way',
      label: 'What the quantity does',
      width: 'press',
      answers: [
        {
          id: 'add',
          label: 'adds',
          needs: [{ value: 'toPlace', refusal: INPUT }],
          refuses: [{ value: 'fromPlace', refusal: INPUT }],
        },
        {
          id: 'takeOff',
          label: 'takes off',
          needs: [{ value: 'fromPlace', refusal: INPUT }],
          refuses: [{ value: 'toPlace', refusal: INPUT }],
        },
      ],
    },
    {
      id: 'itemFollowed',
      label: 'How the item, which all own companies share, is followed',
      width: 'item',
      answers: [
        {
          id: 'none',
          label: 'not followed',
          refuses: [{ value: 'number', refusal: NO_NUMBER }],
        },
        {
          id: 'batch',
          label: 'by batch',
          needs: [{ value: 'number', refusal: NUMBER }],
        },
        {
          id: 'unit',
          label: 'by unit',
          needs: [{ value: 'number', refusal: NUMBER }],
        },
      ],
    },
    {
      id: 'numbersHere',
      label: 'Lots and serial numbers in this company',
      width: 'company',
      answers: [
        {
          id: 'off',
          label: 'off',
          refuses: [
            { value: 'number', refusal: 'INVENTORY_TRACKING_SWITCH_OFF' },
          ],
        },
        { id: 'on', label: 'on' },
      ],
    },
    {
      id: 'numbersElsewhere',
      label: 'Lots and serial numbers in another own company',
      width: 'customer',
      answers: [
        { id: 'off', label: 'off' },
        { id: 'on', label: 'on' },
      ],
    },
    {
      id: 'reason',
      label: 'What the company wants to hear',
      width: 'company',
      answers: [
        { id: 'codeOnly', label: 'a reason' },
        {
          id: 'codeAndNarrative',
          label: 'a reason and what happened',
          needs: [{ value: 'reasonNarrative', refusal: REASON }],
        },
      ],
    },
    {
      id: 'books',
      label: 'Stock in the books',
      width: 'company',
      answers: [
        { id: 'no', label: 'no' },
        {
          id: 'yes',
          label: 'yes',
          needs: [
            {
              value: 'unitCost',
              refusal: 'stockDifference.costNeeded',
              when: { way: ['add'], cost: ['unknown'] },
            },
          ],
        },
      ],
    },
    {
      id: 'cost',
      label: 'What one costs',
      width: 'item',
      answers: [
        { id: 'known', label: 'known' },
        { id: 'unknown', label: 'not known' },
      ],
    },
    {
      id: 'yesPage',
      label: 'Where the yes is asked',
      width: 'customer',
      answers: [
        {
          id: 'post',
          label: 'on the page of Post',
          shows: [
            {
              value: 'unitCost',
              must: true,
              when: { books: ['yes'], way: ['add'], cost: ['unknown'] },
            },
          ],
        },
        // `prepareIssueReview`: "this review has no place to type one".
        { id: 'review', label: 'in the review of a transfer' },
      ],
    },
    {
      id: 'below',
      label: 'Below zero',
      width: 'company',
      answers: [
        { id: 'refused', label: 'refused' },
        { id: 'allowed', label: 'allowed' },
        { id: 'allowedAndMarked', label: 'allowed, and marked' },
      ],
    },
  ],
  impossible: [
    {
      when: {
        itemFollowed: ['batch', 'unit'],
        numbersHere: ['off'],
        numbersElsewhere: ['off'],
      },
      because:
        'an item is followed only once some company has it on (inventory-write-invariants.ts:234)',
    },
  ],
};

export const CORRECT_STOCK: ActContract = {
  act: 'stock.correct',
  label: 'Correct stock',
  values: VALUES,
  always: [
    {
      id: 'core',
      label: 'Correcting stock',
      needs: [
        { value: 'item', refusal: INPUT },
        { value: 'quantity', refusal: INPUT },
        { value: 'unit', refusal: INPUT },
        { value: 'place', refusal: INPUT },
        { value: 'day', refusal: INPUT },
        { value: 'reasonCode', refusal: REASON },
      ],
      shows: [{ value: 'item', must: true }],
      // Post takes the item's own unit and no other, so nobody is asked.
      fills: [{ value: 'unit', with: 'baseUnitOfItem' }],
    },
  ],
  choices: [
    {
      id: 'way',
      label: 'Which button',
      width: 'press',
      answers: [
        { id: 'add', label: 'Add', runs: ['arrives'] },
        { id: 'takeOff', label: 'Take off', runs: ['leaves'] },
      ],
    },
    {
      id: 'followed',
      label: 'How this company follows this item',
      width: 'item',
      after: 'item',
      answers: [
        {
          id: 'none',
          label: 'not at all',
          refuses: [{ value: 'number', refusal: NO_NUMBER }],
          shows: [{ value: 'quantity', must: true }],
        },
        {
          id: 'batch',
          label: 'by batch',
          needs: [{ value: 'number', refusal: NUMBER }],
          shows: [
            { value: 'number', must: true },
            { value: 'quantity', must: true },
          ],
        },
        {
          id: 'unit',
          label: 'by serial number',
          needs: [{ value: 'number', refusal: NUMBER }],
          shows: [{ value: 'number', must: true }],
          fills: [{ value: 'quantity', with: 'one' }],
        },
      ],
    },
    {
      id: 'places',
      label: 'How many places there are',
      width: 'customer',
      answers: [
        {
          id: 'one',
          label: 'one',
          fills: [{ value: 'place', with: 'theOnePlace' }],
        },
        {
          id: 'several',
          label: 'several',
          shows: [{ value: 'place', must: true }],
        },
      ],
    },
    {
      id: 'reason',
      label: 'What the company wants to hear',
      width: 'company',
      answers: [
        {
          id: 'nothing',
          label: 'nothing',
          fills: [{ value: 'reasonCode', with: 'notAsked' }],
        },
        {
          id: 'code',
          label: 'a reason',
          shows: [{ value: 'reasonCode', must: true }],
        },
        {
          id: 'codeAndMaybeMore',
          label: 'a reason, and more if there is any',
          shows: [
            { value: 'reasonCode', must: true },
            {
              value: 'reasonNarrative',
              must: false,
              empty: 'nothing more is said',
            },
          ],
        },
        {
          id: 'codeAndNarrative',
          label: 'a reason and what happened',
          needs: [{ value: 'reasonNarrative', refusal: REASON }],
          shows: [
            { value: 'reasonCode', must: true },
            { value: 'reasonNarrative', must: true },
          ],
        },
      ],
    },
    {
      id: 'day',
      label: 'When it happened',
      width: 'company',
      answers: [
        {
          id: 'now',
          label: 'always now',
          fills: [{ value: 'day', with: 'now' }],
        },
        {
          id: 'asked',
          label: 'asked',
          shows: [{ value: 'day', must: false, empty: 'now' }],
          fills: [{ value: 'day', with: 'now', whenEmpty: true }],
        },
      ],
    },
    {
      id: 'below',
      label: 'Below zero',
      width: 'company',
      // Asked by the guard itself, under its own locks: nothing runs before.
      answers: [
        { id: 'refused', label: 'refused' },
        { id: 'allowed', label: 'allowed' },
      ],
    },
  ],
};

// ------------------------------------------------------ what Post is told

/**
 * The one thing Post cannot learn from the document: that this company does not
 * follow an item another own company follows. Held only while this act runs;
 * without it Post answers as it always did.
 */
const held = new AsyncLocalStorage<{ readonly followedByCompany: true }>();
export const numbersAreByCompany = (): boolean =>
  held.getStore()?.followedByCompany === true;

export interface StockCorrection {
  readonly itemId: string;
  readonly quantity: string;
  readonly unitId: string;
  readonly fromLocationId: string | null;
  readonly toLocationId: string | null;
  readonly trackingNumber: string | null;
  readonly reasonCode: string;
  readonly reasonNarrative: string | null;
  readonly effectiveAt: string;
}
/** The code of the blocks, by the names the contract calls it by. */
const RUNS: Readonly<
  Record<string, (values: BehaviorValues) => Partial<StockCorrection>>
> = {
  arrives: (v) => ({
    quantity: String(v.quantity),
    fromLocationId: null,
    toLocationId: String(v.place),
  }),
  leaves: (v) => ({
    quantity: `-${String(v.quantity)}`,
    fromLocationId: String(v.place),
    toLocationId: null,
  }),
};
export const CORRECT_STOCK_RUNS: readonly string[] = Object.keys(RUNS);

export interface CorrectStockPort<Posted> {
  /** Reads with this person's session, in one transaction. */
  readonly read: <T>(work: (client: PoolClient) => Promise<T>) => Promise<T>;
  readonly storage: StorageTargetPayloadV1;
  readonly now: () => string;
  /** Saves the document and posts it, through the doors of today. */
  readonly post: (correction: StockCorrection) => Promise<Posted>;
}
/** The answers a company has no place for yet, given by hand here. */
export type StockAnswers = Partial<Record<'reason' | 'day', string>>;

export async function chosenForStock(
  port: Pick<CorrectStockPort<unknown>, 'read' | 'storage'>,
  company: string,
  way: string,
  item: unknown,
  answers: StockAnswers = {},
) {
  const entity = (local: string) =>
    port.storage.entities.find((e) => e.entityId.endsWith(`:entity.${local}`))!;
  const [items, places] = [entity('item'), entity('location')];
  const tracking = itemTrackingMode(port.storage);
  return port.read(async (client) => {
    const { found, live, here } = await withModuleRuntimeRole(
      client,
      async () => ({
        found: (
          await client.query<{ mode: string; unit: string }>(
            `SELECT ${tracking ? tracking.column : 'NULL'}::text AS mode, ${quoted(fulfillmentColumn(items, 'item_base_unit'))} AS unit
               FROM ${fulfillmentTable(items)}
              WHERE tenant_id=north_star_internal.trusted_tenant_id() AND environment_id=north_star_internal.trusted_environment_id()
                AND ${quoted(items.recordIdentity.column)}::text=$1`,
            [typeof item === 'string' ? item : ''],
          )
        ).rows[0],
        live: (
          await client.query<{ id: string }>(
            `SELECT ${quoted(places.recordIdentity.column)}::text AS id FROM ${fulfillmentTable(places)}
              WHERE tenant_id=north_star_internal.trusted_tenant_id() AND environment_id=north_star_internal.trusted_environment_id()
                AND ${quoted(places.archive.archivedAtColumn)} IS NULL LIMIT 2`,
          )
        ).rows,
        here: (
          await client.query<{ on: boolean }>(
            'SELECT north_star_internal.stock_tracking_enabled($1::uuid) AS on',
            [company],
          )
        ).rows[0]!.on,
      }),
    );
    const { rows: set } = await client.query<{ reason: string; below: string }>(
      `SELECT adjustment_reason_requirement AS reason, negative_stock AS below
         FROM platform.inventory_posting_configurations
        WHERE (tenant_id,environment_id,legal_entity_id)=
          (current_setting('north_star.tenant_id')::uuid,current_setting('north_star.environment_id')::uuid,$1::uuid)`,
      [company],
    );
    const settings = set[0]!;
    const followed = here ? (tracking?.modeOf(found?.mode) ?? 'none') : 'none';
    const chosen: ChosenBehaviors = {
      way,
      followed,
      places: live.length === 1 ? 'one' : 'several',
      // Today's two settings are two of the four answers.
      reason:
        settings.reason === 'codeAndNarrative'
          ? 'codeAndNarrative'
          : (answers.reason ?? 'codeAndMaybeMore'),
      day: answers.day ?? 'asked',
      below: settings.below === 'reject' ? 'refused' : 'allowed',
    };
    return { chosen, unit: found?.unit, place: live[0]?.id };
  });
}

/** The act: what holds, what is filled in, what is missing; then the Post. */
export async function correctStock<Posted>(
  port: CorrectStockPort<Posted>,
  press: {
    readonly company: string;
    readonly way: 'add' | 'takeOff';
    readonly given: BehaviorValues;
    readonly answers?: StockAnswers;
  },
): Promise<Posted> {
  demandFirst(CORRECT_STOCK, press.given);
  const { chosen, unit, place } = await chosenForStock(
    port,
    press.company,
    press.way,
    press.given.item,
    press.answers,
  );
  const values = await completeAct(CORRECT_STOCK, chosen, press.given, {
    baseUnitOfItem: () => unit,
    theOnePlace: () => place,
    one: () => '1',
    notAsked: () => 'NOT_ASKED',
    now: () => port.now(),
  });
  if (!/^(?!0(?:\.0*)?$)\d+(?:\.\d+)?$/u.test(String(values.quantity)))
    throw new BehaviorRefusal(
      INPUT,
      'quantity',
      'The quantity is a number above zero.',
    );
  const correction: StockCorrection = {
    itemId: String(values.item),
    unitId: String(values.unit),
    trackingNumber: (values.number as string | undefined) ?? null,
    reasonCode: String(values.reasonCode),
    reasonNarrative: (values.reasonNarrative as string | undefined) ?? null,
    effectiveAt: String(values.day),
    ...(RUNS[
      CORRECT_STOCK.choices[0]!.answers.find((a) => a.id === press.way)!
        .runs![0]!
    ]!(values) as Pick<
      StockCorrection,
      'quantity' | 'fromLocationId' | 'toLocationId'
    >),
  };
  return held.run({ followedByCompany: true }, () => port.post(correction));
}
