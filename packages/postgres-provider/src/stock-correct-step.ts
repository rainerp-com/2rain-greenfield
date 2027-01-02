/**
 * STOCK-ADD-1: goods are put in or taken off with a number and nothing else.
 * What has one possible answer is filled in (the one place, the unit, now, the
 * one company), and that is decided again behind the stock lock. It then makes
 * the ordinary stock document by its own operations and posts it by its own
 * Post, all in one transaction: rights, history, cost and guards are theirs.
 * It knows no page and no record type but those of the stock itself.
 */
import type { Pool, PoolClient } from 'pg';

import { offeredChoicesOf } from '../../canonical-model/src/form-words.js';
import { STOCK_PART } from '../../canonical-model/src/stock-part-ids.js';
import {
  correctingBoxes,
  type CorrectingBox,
  type StockReasonAnswer,
} from '../../canonical-model/src/stock-correcting.js';
import { canonicalStockTrackingNumber } from '../../canonical-model/src/stock-tracking.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  parsePinnedOperationCatalog,
  requiresIssueReview,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type RegisteredCapabilityOperationDefinition,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
  type TaskStepPreview,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { dayWords } from '../../runtime/src/record-follows.js';
import {
  MAXIMUM_RELATION_TARGETS,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { readByAPerson } from '../../runtime/src/review-warnings.js';
import { uncertainFailure } from '../../runtime/src/uncertain-failure.js';
import { readCompanyCivilDays } from './company-civil-days.js';
import {
  HELD_FOR_SOMEBODY,
  InventoryPostingError,
} from './inventory-posting-error.js';
import { translateInventoryPostingError } from './inventory-posting-service.js';
import { OFFERED_STATUS } from './document-stock.js';
import { itemTrackingStorage } from './inventory-write-invariants.js';
import { itemFollowed } from './item-followed.js';
import { uuidV5 } from './linked-step-runner.js';
import {
  InventoryPersistenceError,
  loadInventoryPostingConfiguration,
} from './migrations.js';
import {
  ModuleRuntimeInterpreterError,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { optionLabel, surfacesOf } from './page-labels.js';
import { recordChoices } from './record-choices.js';
import {
  mayReadWholeList,
  readRecordLabels,
  recordLabel,
  recordLabelFields,
  typeReadQuery,
  UNOPENABLE_RECORD,
  UNTITLED_RECORD,
} from './record-labels.js';
import {
  withRecordWriterChildRequest,
  writeTogether,
} from './record-writer-transaction.js';
import {
  columnOf,
  ownName,
  quotedIdentifier as quoted,
  recordTable,
} from './record-table.js';
import {
  adjustmentKey,
  stockAdjustmentDocuments,
  stockAdjustmentPress,
  type StockAdjustmentDocuments,
} from './stock-adjustment-press.js';
import {
  companyKeepsStockInBooks,
  previewDifference,
  productNames,
  stockHolders,
} from './stock-difference.js';
import { withTrustedRequestTransaction } from './request-context.js';
import { mayReadMovements } from './stock-numbers-read.js';
import { acquireStockIdentityLocks } from './stock-serializer.js';
import { stepRecord } from './step-record.js';
import type {
  FormReceipts,
  StepAnswers,
  StepAsking,
  StepChoice,
  StepDone,
  StepEngine,
  StepPart,
  StepReading,
  StepRefused,
  StepThing,
} from './step-engines.js';

type Way = 'add' | 'takeOff';
const PRESS = 'correct-stock' as const;
const LOCK_WAIT_MILLISECONDS = 15_000;
/** What the button itself says, where a company wants no words. */
const REASON_OF: Readonly<Record<Way, string>> = {
  add: 'ADDED',
  takeOff: 'TAKEN_OFF',
};
const REASON_WORDS: Readonly<Record<Way, string>> = {
  add: 'Added',
  takeOff: 'Taken off',
};
/** Opening stock is an act of its own, with rules and an entry of its own. */
const NOT_A_CORRECTION = 'OPENING';

/** What stands now, of one company and one product: read for the form, and again
 * behind the lock by the very same statement. */
interface Standing {
  readonly unit: string | null;
  readonly followed: 'none' | 'batch' | 'unit';
  /** Whether this company follows lots and serial numbers at all. */
  readonly numbers: boolean;
  /** Every place that lives, two at most: more says nothing more. */
  readonly places: readonly string[];
  /** What the company wants to hear: nothing, a reason, or that and the words. */
  readonly asks: StockReasonAnswer;
  /** The day it is in the company, which is the day of the document. */
  readonly day: string;
  /** Whether goods lie there as usual, or held back: each place by its ID. */
  readonly states: Readonly<Record<string, string | null>>;
}
/** What is put in or taken off, whole: every value was given or filled in. */
interface Correction {
  readonly company: string;
  readonly item: string;
  readonly place: string;
  readonly number: string | null;
  readonly followed: Standing['followed'];
  readonly quantity: string;
  /** As it was read: the product's own. */
  readonly unit: string;
  readonly reason: string | null;
  readonly happened: string | null;
  readonly cost: string | null;
  readonly day: string;
  /** The state of the place, as it was read. */
  readonly state: string | null;
  /** What nobody said, because it had one possible answer. */
  readonly filled: { readonly company: boolean; readonly place: boolean };
}
/** What Post itself tells of the entry it would make; null outside the books. */
type Figures = Pick<
  Extract<TaskStepPreview, { kind: 'preview' }>,
  'summary' | 'columns' | 'rows'
> | null;

/** What a right that went away since is called. */
const DENIED = 'SEMANTIC_OPERATION_POLICY_DENIED';
/** Ends a rehearsal: everything it wrote is taken back with it. */
class Rehearsed extends Error {}
class Refuses extends Error {
  constructor(readonly why: StepRefused) {
    super(why.sentence ?? why.reason);
  }
}
const no = (reason: string, sentence?: string): StepRefused => ({
  kind: 'refused',
  reason,
  ...(sentence && { sentence }),
});

const NOT_FOLLOWED_HERE =
  'This product is followed by lot or serial number, and this company does not follow them. The owner turns that on in the settings first. Nothing was changed.';
/** The owner switched it since the form was read (STOCK-REASON-1). */
const ASKS_NOW =
  'This company wants to know now why stock is corrected. Look again and say it.';
/** What Post refuses and a person can put right, by its code. Anything else it
 * names keeps its code, so that nothing is told as something else. */
const POST_REFUSES: Readonly<Record<string, string>> = {
  INVENTORY_STOCK_NEGATIVE: 'There are fewer there than you take off.',
  [HELD_FOR_SOMEBODY]: 'These goods are held for somebody.',
  INVENTORY_ADJUSTMENT_REASON_REQUIRED: ASKS_NOW,
  INVENTORY_ITEM_INACTIVE: 'This product is archived. Restore it first.',
  INVENTORY_ITEM_MERGED:
    'This product was merged into another one. Use that one.',
  INVENTORY_LOCATION_INACTIVE: 'This place is archived. Choose another one.',
  INVENTORY_LEGAL_ENTITY_INACTIVE: 'This company is not active.',
  INVENTORY_PERIOD_CLOSED:
    'Stock is closed for today in this company. Reopen the stock period first.',
  INVENTORY_ADJUSTMENT_APPROVAL_REQUIRED:
    'This company wants an approval for a correction of this size, which cannot be asked for from here.',
  INVENTORY_TRACKING_NUMBER_INVALID:
    'A lot or serial number has 1 to 80 visible characters.',
  INVENTORY_TRACKING_UNIT_DUPLICATE:
    'A piece with this number is in stock already.',
  INVENTORY_TRACKING_SWITCH_OFF: NOT_FOLLOWED_HERE,
};

export function stockCorrectEngines(options: {
  readonly pool: Pool;
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    | 'invoke'
    | 'prepareIssueConfirmation'
    | 'previewTaskEligibility'
    | 'previewTaskStep'
  >;
  readonly mediation: SemanticOperationMediationAuthority;
  readonly queryGateway: SemanticQueryGateway;
  readonly storage: (releaseId: string) => Promise<{
    readonly target: StorageTargetPayloadV1;
  }>;
  readonly actorIssuer: Parameters<
    typeof stockAdjustmentPress
  >[0]['actorIssuer'];
  readonly receipts: FormReceipts;
}): readonly StepEngine[] {
  const { pool, operationGateway, mediation, queryGateway } = options;
  const typeOf = (
    docs: StockAdjustmentDocuments,
    kind: 'thing' | 'place' | 'company',
  ) =>
    kind === 'company'
      ? `${docs.ns}:entity.legal_entity`
      : STOCK_PART[kind].in(docs.ns);

  /** The companies in which this person may make and post such a document. */
  const companiesOf = async (
    view: RequestRuntimeView,
    docs: StockAdjustmentDocuments,
  ): Promise<readonly StepChoice[]> => {
    const all = await recordChoices(
      queryGateway,
      view,
      typeOf(docs, 'company'),
      [],
      [],
      null,
      'all',
    );
    const own: StepChoice[] = [];
    for (const one of all)
      if (
        (await operationGateway.previewTaskEligibility(
          view as never,
          [docs.create, docs.createLine, docs.post.operationId],
          one.id,
        )) === 'eligible'
      )
        own.push(one);
    return own;
  };

  const nameOf = async (
    view: RequestRuntimeView,
    entityId: string,
    id: string,
    company: string,
  ): Promise<string | null> => {
    const label = (
      await readRecordLabels(queryGateway, view, entityId, [id], company, true)
    ).get(id);
    return !label || label === UNOPENABLE_RECORD ? null : label;
  };

  const standing = async (
    client: PoolClient,
    view: RequestRuntimeView,
    storage: StorageTargetPayloadV1,
    company: string,
    item: string | null,
    /** The one that was chosen; one that is filled in is among the places. */
    place: string | null,
    at: Date,
  ): Promise<Standing | null> => {
    const scope = [view.tenantId, view.environmentId];
    const [things, places] = (['thing', 'place'] as const).map((kind) =>
      storage.entities.find(({ entityId }) => STOCK_PART[kind].is(entityId))!,
    );
    const read = await withModuleRuntimeRole(client, async () => {
      const { rows: found } = await client.query<{
        unit: string;
      }>(
        `SELECT ${quoted(columnOf(things!, 'base_unit'))}::text AS unit
           FROM ${recordTable(things!)}
          WHERE tenant_id=$1 AND environment_id=$2 AND ${quoted(things!.recordIdentity.column)}::text=$3`,
        [...scope, item ?? ''],
      );
      const { rows: live } = await client.query<{ id: string }>(
        `SELECT ${quoted(places!.recordIdentity.column)}::text AS id FROM ${recordTable(places!)}
          WHERE tenant_id=$1 AND environment_id=$2 AND ${quoted(places!.archive.archivedAtColumn)} IS NULL
          ORDER BY 1 LIMIT 2`,
        scope,
      );
      const { rows: held } = await client.query<{
        id: string;
        state: string | null;
      }>(
        `SELECT ${quoted(places!.recordIdentity.column)}::text AS id,${quoted(columnOf(places!, 'status'))}::text AS state FROM ${recordTable(places!)}
          WHERE tenant_id=$1 AND environment_id=$2 AND ${quoted(places!.recordIdentity.column)}::text=ANY($3::text[])`,
        [...scope, [...live.map(({ id }) => id), ...(place ? [place] : [])]],
      );
      const { rows: here } = await client.query<{ on: boolean }>(
        'SELECT north_star_internal.stock_tracking_enabled($1::uuid) AS on',
        [company],
      );
      const days = await readCompanyCivilDays(client, company, at, [0]);
      const day = days.get(0)!.day;
      const followed = await itemFollowed(
        client,
        storage,
        company,
        [item],
        day,
      );
      return {
        found: found[0],
        followed: followed(item).mode,
        live,
        held,
        here: here[0]?.on === true,
        day,
      };
    });
    try {
      const { reasonRequirements } = await loadInventoryPostingConfiguration(
        client,
        {
          tenantId: view.tenantId,
          environmentId: view.environmentId,
          legalEntityId: company,
        },
      );
      const alone = await aReasonAlone(client, company);
      if (alone === null) return null;
      return {
        unit: read.found?.unit ?? null,
        followed: read.followed,
        numbers: read.here,
        places: read.live.map(({ id }) => id),
        // Only a company that is not asked for the words can be asked less.
        asks:
          reasonRequirements.adjustment === 'codeAndNarrative'
            ? 'told'
            : alone
              ? 'reason'
              : 'nothing',
        day: read.day,
        states: Object.fromEntries(
          read.held.map(({ id, state }) => [id, state]),
        ),
      };
    } catch (error) {
      if (
        error instanceof InventoryPersistenceError &&
        error.code === 'INVENTORY_POSTING_CONFIGURATION_UNDECLARED'
      )
        return null;
      throw error;
    }
  };

  const aReasonAlone = async (client: PoolClient, company: string) => {
    const answer = (
      await client.query<{ answer: string | null }>(
        'SELECT platform.stock_reason_answer($1::uuid) AS answer',
        [company],
      )
    ).rows[0]?.answer;
    return answer == null ? null : answer === 'reason';
  };

  /**
   * What is asked, as `CORRECT_STOCK` says it. An ask that is away is not drawn,
   * and stands there in these words (none: it has nothing to say). One that is
   * free may stay empty; every other one is a must and is marked as one.
   */
  const askedOf = (
    way: Way,
    at: {
      readonly company: string | null;
      readonly item: string | null;
      readonly place: string | null;
      readonly costs: boolean;
      readonly onItem: boolean;
    },
    now: Standing | null,
  ): { readonly closed: StepAnswers; readonly free: readonly string[] } => {
    const { away, free } = correctingBoxes({
      way,
      opened: at.onItem ? 'product' : 'elsewhere',
      companies: at.company === null ? 'several' : 'one',
      followed: now?.followed ?? 'none',
      places: at.place === null ? 'several' : 'one',
      reason: now?.asks ?? 'nothing',
      cost: way === 'add' && at.costs ? 'unknown' : 'known',
    });
    const filledIn: Partial<Record<CorrectingBox, string | null>> = {
      company: at.company,
      item: at.item,
      quantity: 'One piece',
      place: at.place,
    };
    return {
      closed: Object.fromEntries(away.map((id) => [id, filledIn[id] ?? ''])),
      free,
    };
  };

  /** The reasons this design offers on its own stock document. */
  const reasonsOf = (
    view: RequestRuntimeView,
    docs: StockAdjustmentDocuments,
  ): readonly StepChoice[] => {
    const fieldId = `${docs.ns}:field.${ownName(docs.entity)}_reason_code`;
    return offeredChoicesOf(surfacesOf(view), fieldId).filter(
      ({ id }) => id !== NOT_A_CORRECTION,
    );
  };

  /** What it would book, as Post tells it: before there is a document. */
  const booksOf = async (
    view: RequestRuntimeView,
    docs: StockAdjustmentDocuments,
    way: Way,
    one: Pick<
      Correction,
      'company' | 'item' | 'place' | 'number' | 'quantity' | 'unit' | 'cost'
    >,
  ): Promise<TaskStepPreview | null> => {
    const context = trustedContextForRequestRuntimeView(view);
    const line = uuidV5(one.item, `${PRESS}|figures`);
    const definition = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).find(({ operationId }) => operationId === docs.post.operationId);
    const at = {
      pool,
      queryGateway,
      currentInstant: () => new Date().toISOString(),
    } as unknown as Parameters<typeof previewDifference>[0];
    return previewDifference(
      at,
      {
        view,
        context,
        company: one.company,
        definition: definition as RegisteredCapabilityOperationDefinition,
        answers: { [line]: one.cost ?? '' },
      } as Parameters<typeof previewDifference>[1],
      {
        company: one.company,
        effect: 'adjustment',
        entityId: docs.entity,
        effectiveAt: at.currentInstant(),
        reversal: false,
        opening: false,
        lines: [
          {
            id: line,
            number: '1',
            itemId: one.item,
            locationId: one.place,
            unitId: one.unit,
            quantity: `${way === 'takeOff' ? '-' : ''}${one.quantity}`,
            trackingNumber: one.number,
          },
        ],
      },
      productNames({ queryGateway }, view, docs.entity),
      stockHolders(at, view, one.company),
      translateInventoryPostingError,
    );
  };
  /** The sentence that says what a missing cost has to look like. */
  const costWords = (asks: readonly { readonly label: string }[]): string =>
    `Nobody knows yet what one costs. Say ${asks[0]?.label.split(' · ').at(-1) ?? 'what one costs'}.`;

  const figuresOf = (shown: TaskStepPreview | null): Figures =>
    shown?.kind === 'preview'
      ? { summary: shown.summary, columns: shown.columns, rows: shown.rows }
      : null;

  /** A value sent by hand is still a choice from this design's list. */
  const listedReason = (
    view: RequestRuntimeView,
    docs: StockAdjustmentDocuments,
    answers: StepAnswers,
  ): string | null => {
    const said = answers.reason?.trim();
    const listed = reasonsOf(view, docs);
    return said && listed.some(({ id }) => id === said) ? said : null;
  };

  /** How many are there now, where this person may read the movements. */
  const onHand = async (
    view: RequestRuntimeView,
    storage: StorageTargetPayloadV1,
    { company, item, place, number }: Correction,
  ): Promise<string | null> => {
    if (!(await mayReadMovements(queryGateway, view, storage, company)))
      return null;
    const moved = storage.entities.find(({ entityId }) =>
      STOCK_PART.move.is(entityId),
    )!;
    const of = (local: string) => quoted(columnOf(moved, local));
    return withTrustedRequestTransaction(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        withModuleRuntimeRole(
          client,
          async () =>
            (
              await client.query<{ n: string }>(
                `SELECT trim_scale(coalesce(sum(${of('quantity_delta')}),0))::text AS n FROM ${recordTable(moved)}
                  WHERE tenant_id=$1 AND environment_id=$2 AND ${quoted(moved.legalEntity!.column)}=$3
                    AND ${of('item_id')}::text=$4 AND ${of('location_id')}::text=$5${number === null ? '' : ` AND ${of('tracking_number')}=$6`}`,
                [
                  view.tenantId,
                  view.environmentId,
                  company,
                  item,
                  place,
                  ...(number === null
                    ? []
                    : [canonicalStockTrackingNumber(number)]),
                ],
              )
            ).rows[0]!.n,
        ),
    );
  };

  /** The place that was filled in is not the only one any more. */
  const placeMoved = async (
    view: RequestRuntimeView,
    docs: StockAdjustmentDocuments,
    company: string,
    filled: string,
    places: readonly string[],
  ): Promise<StepRefused> => {
    const other = places.find((id) => id !== filled);
    if (!other || !places.includes(filled))
      return no(
        'changed',
        'The place is not there any more. Look again. Nothing was changed.',
      );
    const name = await nameOf(view, typeOf(docs, 'place'), other, company);
    return no(
      'changed',
      `There is a second place now${name ? `: ${name}` : ''}. Say which one you mean. Nothing was changed.`,
    );
  };
  const SECOND_COMPANY = no(
    'changed',
    'You may do this in another company now as well. Say which one you mean. Nothing was changed.',
  );

  const PLACES_NOT_SHOWN = no(
    'refused',
    'You may not see the places where goods lie, so you cannot tell where this would go. Ask somebody who may. Nothing was changed.',
  );

  const documentOf = (requestKey: string) =>
    uuidV5(requestKey, `${PRESS}|document`);
  const lineOf = (requestKey: string) => uuidV5(requestKey, `${PRESS}|line`);

  const refusal = async (error: unknown): Promise<StepRefused> => {
    if (error instanceof Refuses) return error.why;
    const posting = translateInventoryPostingError(error);
    if (uncertainFailure(posting)) throw posting;
    if ((posting as { code?: unknown }).code === DENIED)
      return no('notAllowed');
    // A check of the company's own says its own words.
    if (
      posting instanceof ModuleRuntimeInterpreterError &&
      posting.code === 'MODULE_VALIDATION_REFUSED'
    )
      return no(
        'refused',
        `${posting.message.replace(/[^.!?]$/u, '$&.')} Nothing was changed.`,
      );
    // A rule or a must of the company's own on its stock documents: this form
    // has no box for it, and the page of one has.
    if (posting instanceof ModuleRuntimeInterpreterError)
      return {
        ...no(
          'refused',
          'This company asks more of its stock documents than this button does. Enter it on the page of a stock document. Nothing was changed.',
        ),
        named: posting.code,
      };
    if (!(posting instanceof InventoryPostingError)) throw error;
    const { sentence } = posting.details;
    const known =
      typeof sentence === 'string' ? sentence : POST_REFUSES[posting.code];
    return known
      ? no(
          'refused',
          /Nothing was |stock did not change/u.test(known)
            ? known
            : `${known} Nothing was changed.`,
        )
      : {
          ...no(
            'refused',
            `${posting.message.slice(posting.code.length + 2)}. Nothing was changed.`,
          ),
          named: posting.code,
        };
  };

  /** All of it in one transaction; `rehearsal`: every check, and nothing kept. */
  const perform = async (
    view: RequestRuntimeView,
    docs: StockAdjustmentDocuments,
    way: Way,
    one: Correction,
    requestKey: string,
    rehearsal: boolean,
    sameFigures: (figures: Figures) => boolean,
  ): Promise<void> => {
    const context = trustedContextForRequestRuntimeView(view);
    const { target } = await options.storage(view.release.releaseId);
    const document = documentOf(requestKey);
    const press = stockAdjustmentPress(
      { ...options, refused: () => new Refuses(no('refused')) },
      view,
      docs,
    );
    await writeTogether(pool, context, async (client) => {
      await client.query("SELECT set_config('lock_timeout',$1,true)", [
        `${String(LOCK_WAIT_MILLISECONDS)}ms`,
      ]);
      await acquireStockIdentityLocks(client, [
        {
          tenantId: context.tenantId,
          environmentId: context.environmentId,
          legalEntityId: one.company,
          itemId: one.item,
          locationId: one.place,
        },
      ]);
      // The same form pressed twice at once: the first one has done it by now.
      const { rows: made } = await client.query(
        `SELECT 1 FROM platform.semantic_operation_receipts
          WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND action_id=$4 AND idempotency_key=$5::uuid`,
        [
          context.tenantId,
          context.environmentId,
          context.principalId,
          docs.create,
          adjustmentKey(PRESS, document, 'make'),
        ],
      );
      if (made.length) throw new Refuses(no('changed'));
      // Behind the lock: what was filled in has still one possible answer.
      const at = new Date();
      const now = await standing(
        client,
        view,
        target,
        one.company,
        one.item,
        one.place,
        at,
      );
      if (now?.unit !== one.unit || now.followed !== one.followed)
        throw new Refuses(no('changed'));
      if (one.filled.place && now.places.join() !== one.place) {
        throw new Refuses(
          await placeMoved(view, docs, one.company, one.place, now.places),
        );
      }
      if (one.filled.company) {
        const own = (await companiesOf(view, docs)).map(({ id }) => id);
        if (!own.includes(one.company)) throw new Refuses(no('notAllowed'));
        if (own.length > 1) throw new Refuses(SECOND_COMPANY);
      }
      // What the review said of the day and of the place is what is written.
      if (now.day !== one.day || (now.states[one.place] ?? null) !== one.state)
        throw new Refuses(no('changed'));
      if (
        (now.asks !== 'nothing' && !one.reason) ||
        (now.asks === 'told' && !one.happened)
      )
        throw new Refuses(no('changed', `${ASKS_NOW} Nothing was changed.`));
      await press.draft({
        company: one.company,
        document,
        at: at.toISOString(),
        reason: {
          code: one.reason ?? REASON_OF[way],
          narrative: one.happened,
        },
        press: PRESS,
        lines: [
          {
            recordId: lineOf(requestKey),
            line: '1',
            itemId: one.item,
            locationId: one.place,
            unitId: one.unit,
            quantity: `${way === 'takeOff' ? '-' : ''}${one.quantity}`,
            number: one.number,
          },
        ],
      });
      // The owner's own change may have been written while this waited for it. The
      // posting asks again for the words, and here for the reason alone.
      if (!one.reason && (await aReasonAlone(client, one.company)) !== false)
        throw new Refuses(no('changed', `${ASKS_NOW} Nothing was changed.`));
      await withRecordWriterChildRequest(view, (child) =>
        post(child, docs, one, document, lineOf(requestKey), sameFigures),
      );
      if (rehearsal) throw new Rehearsed();
    });
  };

  /** Today's Post of the saved document, with today's review of it before. */
  const post = async (
    view: RequestRuntimeView,
    docs: StockAdjustmentDocuments,
    one: Correction,
    document: string,
    line: string,
    sameFigures: (figures: Figures) => boolean,
  ): Promise<void> => {
    const { operationId } = docs.post;
    const pinned = view as Parameters<typeof mediation.issueOrdinaryGrant>[0];
    const books = await companyKeepsStockInBooks(
      { pool } as Parameters<typeof companyKeepsStockInBooks>[0],
      { context: trustedContextForRequestRuntimeView(view) },
      one.company,
    );
    const shown = books
      ? await operationGateway.previewTaskStep(pinned, operationId, {
          recordId: document,
          expectedRevision: 1,
          company: one.company,
          answers: { [line]: one.cost ?? '' },
        })
      : null;
    if (shown?.kind === 'refused')
      throw new Refuses(no('refused', shown.message));
    if (!sameFigures(figuresOf(shown))) throw new Refuses(no('changed'));
    const reviewed = requiresIssueReview(pinned, operationId)
      ? await operationGateway.prepareIssueConfirmation(
          pinned,
          operationId,
          document,
          one.company,
          undefined,
          undefined,
          'within',
        )
      : null;
    // A warning of the company's own is read by a person (AI-WARNS-1), and this
    // form does not show one: it stops, already when the review is made.
    const warned = reviewed && readByAPerson(reviewed.review);
    if (warned)
      throw new Refuses(
        no(
          'refused',
          `${warned.join(' ')} Post it on the page of a stock document, where this can be read first. Nothing was changed.`,
        ),
      );
    const input = reviewed?.review.input ?? {
      recordId: document,
      expectedRevision: 1,
      ...(shown?.kind === 'preview' && shown.carries),
    };
    const done = await operationGateway.invoke(
      pinned,
      {
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input,
        idempotencyKey: adjustmentKey(PRESS, document, 'post'),
        confirmationGrant:
          reviewed?.grant ??
          mediation.issueOrdinaryGrant(pinned, operationId, input),
      },
      mediation.issueInvocation(pinned, 'UI', one.company),
    );
    if (done.outcome !== 'succeeded') throw new Refuses(no('refused'));
  };

  const engine = (kind: StepEngine['kind'], way: Way): StepEngine => ({
    kind,
    async may(view, _thing, { company }) {
      const docs = stockAdjustmentDocuments(view);
      if (!docs) return false;
      const own = await companiesOf(view, docs);
      return company ? own.some(({ id }) => id === company) : own.length > 0;
    },
    async companies(view) {
      const docs = stockAdjustmentDocuments(view);
      return docs ? (await companiesOf(view, docs)).map(({ id }) => id) : [];
    },
    async did(view, thing, requestKey) {
      const docs = stockAdjustmentDocuments(view);
      const document = documentOf(requestKey);
      return docs &&
        (await options.receipts(
          view,
          [docs.create],
          adjustmentKey(PRESS, document, 'make'),
        ))
        ? {
            kind: 'done',
            says: [
              way === 'add'
                ? 'The goods were put in.'
                : 'The goods were taken off.',
            ],
            ...(thing.company && {
              made: [madeAs(docs, document, thing.company)],
            }),
          }
        : null;
    },
    read: async (view, thing, answers, { filled, search, proof }) => {
      const docs = stockAdjustmentDocuments(view);
      if (!docs) return no('unavailable');
      const own = await companiesOf(view, docs);
      if (!own.length) return no('notAllowed');
      const seen = (starts: string | null) =>
        reading(
          view,
          docs,
          way,
          thing,
          own,
          answers,
          filled,
          search,
          proof ?? null,
          starts,
        );
      const linked =
        answers.item === undefined
          ? await linkedThing(view, docs, thing)
          : null;
      const found = await seen(linked);
      // It is where the form starts, no answer: another one can be chosen.
      return linked && found.kind === 'refused' ? seen(null) : found;
    },
  });

  /** The product this record links to, where exactly one of its links to one is
   * filled in and this person may read that. */
  const linkedThing = async (
    view: RequestRuntimeView,
    docs: StockAdjustmentDocuments,
    thing: StepThing,
  ): Promise<string | null> => {
    const things = typeOf(docs, 'thing');
    if (!thing.entityId || !thing.recordId || thing.entityId === things)
      return null;
    const { target } = await options.storage(view.release.releaseId);
    const links = target.relations.flatMap((one) =>
      one.sourceEntityId === thing.entityId && one.targetEntityId === things
        ? [one.relationId]
        : [],
    );
    const filled: string[] = [];
    for (let at = 0; at < links.length; at += MAXIMUM_RELATION_TARGETS) {
      const targets = links.slice(at, at + MAXIMUM_RELATION_TARGETS);
      const record = await stepRecord(queryGateway, view, thing, targets);
      for (const id of targets) {
        const link = record?.relationLabels?.[id];
        // One that is not told is filled in all the same: then there are two.
        if (link?.recordId || link?.label) filled.push(link.recordId ?? '');
      }
    }
    return filled.length === 1 ? filled[0]! || null : null;
  };

  const madeAs = (
    docs: StockAdjustmentDocuments,
    document: string,
    company: string,
  ) => ({
    entityId: docs.entity,
    recordId: document,
    label: 'The stock document of it',
    company,
  });

  /** The form as it stands, or the review of what was filled in. */
  const reading = async (
    view: RequestRuntimeView,
    docs: StockAdjustmentDocuments,
    way: Way,
    thing: StepThing,
    own: readonly StepChoice[],
    answers: StepAnswers,
    filled: boolean,
    search: StepAnswers,
    /** At the yes: the place the review had filled in. It came back from a
     * browser, so it only says in which words this is refused. */
    reviewed: string | null,
    /** The product the form starts with, where nobody has answered yet. */
    linked: string | null,
  ): Promise<StepRefused | StepAsking | StepReading> => {
    const { target } = await options.storage(view.release.releaseId);
    const [thingType, placeType] = [
      typeOf(docs, 'thing'),
      typeOf(docs, 'place'),
    ];
    const oneCompany = own.length === 1 ? own[0]! : null;
    const company =
      answers.company ||
      oneCompany?.id ||
      (own.some(({ id }) => id === thing.company) ? thing.company : '') ||
      null;
    if (company && !own.some(({ id }) => id === company))
      return no('notAllowed');
    if (reviewed !== null && !answers.company && !oneCompany)
      return SECOND_COMPANY;
    const onItem = thing.entityId === thingType && thing.recordId !== null;
    const item = onItem ? thing.recordId : answers.item || linked;
    // Even the number of places is a fact about the list. Check the read
    // before telling an empty list from one with a single place.
    if (
      company &&
      !(await mayReadWholeList(
        queryGateway,
        view,
        typeReadQuery(view, placeType),
        company,
      ))
    )
      return PLACES_NOT_SHOWN;
    // A name alone does not say whether the form asks for a lot or a piece.
    const product = item
      ? await stepRecord(queryGateway, view, {
          entityId: thingType,
          recordId: item,
          company,
          rowId: null,
        })
      : null;
    const productName =
      product && recordLabel(product, recordLabelFields(view, thingType));
    if (item && (!productName || productName === UNOPENABLE_RECORD))
      return no('notFound');
    const unitField = `${docs.ns}:field.${ownName(thingType)}_base_unit`;
    const [tracking] = itemTrackingStorage(target);
    if (
      product &&
      [unitField, ...(tracking ? [tracking.fieldId] : [])].some(
        (field) =>
          !Object.hasOwn(product.values, field) ||
          product.withheldFieldIds?.includes(field),
      )
    )
      return no('notAllowed');
    const now =
      company === null
        ? null
        : await withTrustedRequestTransaction(
            pool,
            trustedContextForRequestRuntimeView(view),
            (client) =>
              standing(
                client,
                view,
                target,
                company,
                item,
                answers.place || null,
                new Date(),
              ),
          );
    if (company !== null && now === null)
      return no(
        'refused',
        'This company cannot keep stock yet: its stock has to be set up first. Nothing was changed.',
      );
    if (item && now && now.unit === null) return no('notFound');
    const why = now !== null && now.asks !== 'nothing';
    if (why && !reasonsOf(view, docs).length)
      return no(
        'refused',
        'There is no clear list of reasons for a correction. Enter it on the page of a stock document. Nothing was changed.',
      );
    if (why && answers.reason?.trim() && !listedReason(view, docs, answers))
      return no(
        'refused',
        'Choose a reason from the list. Nothing was changed.',
      );
    if (now && now.followed !== 'none' && !now.numbers)
      return no('refused', NOT_FOLLOWED_HERE);
    if (now && !now.places.length)
      return no(
        'refused',
        'There is no place yet where goods can lie. Make one first. Nothing was changed.',
      );
    const onePlace = now?.places.length === 1 ? now.places[0]! : null;
    if (reviewed !== null && now && company && !answers.place && !onePlace)
      return placeMoved(view, docs, company, reviewed, now.places);
    // Somebody chose it, and it is not there any more: never another instead.
    if (onePlace && answers.place && answers.place !== onePlace)
      return no(
        'changed',
        'The place you chose is not there any more. Look again. Nothing was changed.',
      );
    const place = answers.place || onePlace;
    const placeRead =
      place && company
        ? await stepRecord(queryGateway, view, {
            entityId: placeType,
            recordId: place,
            company,
            rowId: null,
          })
        : null;
    const placeName =
      placeRead && recordLabel(placeRead, recordLabelFields(view, placeType));
    if (place && company && (!placeName || placeName === UNOPENABLE_RECORD))
      return onePlace ? PLACES_NOT_SHOWN : no('notFound');
    // Showing a warning only for held goods would itself tell the state.
    // Refuse both alike before the rehearsal, including its signed review.
    const status = `${docs.ns}:field.${ownName(placeType)}_status`;
    if (
      placeRead &&
      (!Object.hasOwn(placeRead.values, status) ||
        placeRead.withheldFieldIds?.includes(status))
    )
      return PLACES_NOT_SHOWN;
    const told = placeRead?.values[status] ?? null;
    if (place && now && (now.states[place] ?? null) !== told)
      return no('changed');
    const typed =
      now?.followed === 'unit' ? '1' : (answers.quantity ?? '').trim();
    // "7.50" is 7.5 on the document, and so on the review.
    const isNumber = /^\d+(?:\.\d+)?$/u.test(typed);
    const quantity = isNumber ? sumOf('0', typed, 1) : typed;
    const number =
      now && now.followed !== 'none' ? answers.number?.trim() || null : null;
    const given =
      company && item && place && now?.unit && isNumber
        ? {
            company,
            item,
            place,
            number,
            followed: now.followed,
            quantity,
            // Only what is asked is read: a value for a box that is not drawn
            // would be one the review says nothing of.
            reason: why ? listedReason(view, docs, answers) : null,
            happened: (why && answers.happened?.trim()) || null,
            cost: answers.cost?.trim() || null,
            day: now.day,
            state: now.states[place] ?? null,
            filled: {
              company: oneCompany !== null,
              place: onePlace !== null,
            },
            unit: now.unit,
          }
        : null;
    // Whether anybody knows what one costs hangs on the product, not on how many.
    const books =
      company && item && now?.unit && (given || way === 'add')
        ? await booksOf(
            view,
            docs,
            way,
            given ?? {
              company,
              item,
              place: now.places[0]!,
              number,
              quantity: '1',
              cost: null,
              unit: now.unit,
            },
          )
        : null;
    // No cost asked for: it is not open, has no account, or is theirs to say.
    if (books?.kind === 'refused' && !books.asks) {
      // The books speak of a cost they cannot tell; the plain reason goes first.
      const there =
        given && way === 'takeOff' ? await onHand(view, target, given) : null;
      return no(
        'refused',
        there !== null && sumOf(there, quantity, -1).startsWith('-')
          ? `${POST_REFUSES.INVENTORY_STOCK_NEGATIVE!} Nothing was changed.`
          : books.message,
      );
    }
    // It stays drawn while what was typed there is what makes it known.
    const costs =
      books?.kind === 'refused' ||
      (books?.kind === 'preview' && hasFoundCost(books));
    const whole = given && { ...given, cost: costs ? given.cost : null };
    const { closed, free } = askedOf(
      way,
      {
        company: oneCompany ? oneCompany.label : null,
        item: productName,
        place: onePlace ? placeName : null,
        costs,
        onItem,
      },
      now,
    );
    const costMissing = books?.kind === 'refused' && costs;
    if (
      !filled ||
      !whole ||
      !now ||
      !placeName ||
      !productName ||
      costMissing
    ) {
      const offered =
        onePlace === null
          ? await recordChoices(
              queryGateway,
              view,
              placeType,
              search.place?.trim() ? [search.place.trim()] : [],
              answers.place ? [answers.place] : [],
            )
          : [];
      // Several places, and none that this person could choose.
      if (now && !onePlace && !offered.length && !search.place?.trim())
        return PLACES_NOT_SHOWN;
      return {
        kind: 'ask',
        parts: [],
        starts: {
          ...(company && { company }),
          ...(linked && { item: linked }),
        },
        closed,
        ...(free.length && { free }),
        choices: {
          company: own,
          ...(!onItem && {
            item: await recordChoices(
              queryGateway,
              view,
              thingType,
              search.item?.trim() ? [search.item.trim()] : [],
              item ? [item] : [],
            ),
          }),
          ...(!onePlace && { place: offered }),
          ...(why && { reason: reasonsOf(view, docs) }),
        },
        hints: [
          ...(now?.unit && now.followed !== 'unit'
            ? [{ ask: 'quantity', says: `In ${now.unit}.` }]
            : []),
          ...(costMissing && books.asks
            ? [{ ask: 'cost', says: costWords(books.asks) }]
            : []),
        ],
        problem:
          filled && costMissing
            ? answers.cost?.trim()
              ? `“${answers.cost.trim()}” is not what one costs. ${costWords(books.asks ?? [])}`
              : 'Fill in “What one costs”.'
            : null,
        ...(filled && costMissing && { problemAt: 'cost' }),
      };
    }
    const figures = figuresOf(books);
    const requestTry = crypto.randomUUID();
    // Outside the books nothing is stored elsewhere, so the Post itself says
    // before the yes whether it would refuse.
    if (!figures)
      try {
        await perform(view, docs, way, whole, requestTry, true, () => true);
      } catch (error) {
        if (!(error instanceof Rehearsed)) return refusal(error);
      }
    const here = await onHand(view, target, whole);
    const signed = way === 'add' ? 1 : -1;
    const state =
      whole.state === null ||
      whole.state === `${docs.ns}:option.${OFFERED_STATUS}`
        ? null
        : (optionLabel(view, whole.state) ?? 'not usable');
    const parts: StepPart[] = [
      {
        kind: 'facts',
        rows: [
          {
            label: 'Product',
            value: {
              entityId: thingType,
              recordId: whole.item,
              label: productName,
            },
          },
          ...(number ? [{ label: 'Lot or serial number', value: number }] : []),
          {
            label: way === 'add' ? 'Put in' : 'Take off',
            value: `${quantity} ${whole.unit}`,
          },
          { label: 'Place', value: placeName },
          ...(state ? [{ label: 'State of the place', value: state }] : []),
          {
            label: 'Company',
            value:
              own.find(({ id }) => id === company)?.label ?? UNTITLED_RECORD,
          },
          { label: 'Day', value: dayWords(whole.day) },
          {
            label: 'Reason',
            value:
              whole.reason === null
                ? REASON_WORDS[way]
                : (reasonsOf(view, docs).find(({ id }) => id === whole.reason)
                    ?.label ?? whole.reason),
          },
          ...(whole.happened
            ? [{ label: 'What happened', value: whole.happened }]
            : []),
          ...(whole.cost
            ? [{ label: 'What one costs', value: whole.cost }]
            : []),
        ],
      },
      ...(here === null
        ? []
        : [
            {
              kind: 'changes' as const,
              rows: [
                {
                  label: number ? 'Of this number there now' : 'There now',
                  now: `${here} ${whole.unit}`,
                  becomes: `${sumOf(here, quantity, signed)} ${whole.unit}`,
                },
              ],
            },
          ]),
      ...(figures
        ? [
            {
              kind: 'table' as const,
              title: 'What it books',
              columns: figures.columns.map((label) => ({ label })),
              rows: figures.rows,
            },
            { kind: 'follows' as const, sentences: [figures.summary] },
          ]
        : []),
    ];
    const agreed = (of: Figures) => ({ ...whole, way, figures: of });
    return {
      kind: 'review',
      parts,
      agreed: agreed(figures),
      locks: null,
      proof: () => whole.place,
      run: async ({
        requestKey,
        stillAgreed,
      }): Promise<StepDone | StepRefused> => {
        try {
          await perform(view, docs, way, whole, requestKey, false, (again) =>
            stillAgreed(agreed(again)),
          );
        } catch (error) {
          return refusal(error);
        }
        return {
          kind: 'done',
          says: [
            way === 'add'
              ? `${quantity} ${whole.unit} of ${productName} were put in at ${placeName}.`
              : `${quantity} ${whole.unit} of ${productName} were taken off at ${placeName}.`,
          ],
          made: [madeAs(docs, documentOf(requestKey), whole.company)],
        };
      },
    };
  };

  return [engine('addStock', 'add'), engine('takeOffStock', 'takeOff')];
}

/** Whether what Post would book rests on a cost that somebody stated. */
const hasFoundCost = (
  shown: Extract<TaskStepPreview, { kind: 'preview' }>,
): boolean => JSON.stringify(shown.carries ?? {}).includes('"foundCosts"');

/** Exact: a quantity is a decimal, never a binary fraction. */
function sumOf(here: string, quantity: string, sign: number): string {
  const places = Math.max(
    ...[here, quantity].map((one) => one.split('.')[1]?.length ?? 0),
  );
  const scaled = (one: string) => {
    const [whole, rest = ''] = one.replace('-', '').split('.');
    const value = BigInt(whole! + rest.padEnd(places, '0'));
    return one.startsWith('-') ? -value : value;
  };
  const sum = scaled(here) + BigInt(sign) * scaled(quantity);
  const digits = (sum < 0n ? -sum : sum).toString().padStart(places + 1, '0');
  const text = places
    ? `${digits.slice(0, -places)}.${digits.slice(-places)}`.replace(
        /\.?0+$/u,
        '',
      )
    : digits;
  return `${sum < 0n ? '-' : ''}${text}`;
}
