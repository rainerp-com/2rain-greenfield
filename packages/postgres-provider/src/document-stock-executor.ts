import { askAhead } from './ready-before.js';
import { goodsMarkColumns } from './result-marks.js';
import { deadlockRetryNotice, withManyReads } from './request-context.js';
import { whoAnswers } from './who-answers.js';
import { whoActs } from '../../runtime/src/request-context.js';
import { companyMomentWords } from '../../runtime/src/company-time.js';
import { withWarnings } from '../../runtime/src/review-warnings.js';
import { companyAccountHorizon } from './open-item-detail.js';
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import {
  finishMoney,
  finishSentence,
  finishUndoSentence,
} from '../../canonical-model/src/stock-finish.js';
import { itemMergedSentence } from './inventory-posting-error.js';
import { stockInBooks } from './record-merge-carry.js';
import { mergedInto } from './record-merge-state.js';
import {
  afterItsArrival,
  readStockCosts,
  stockCostUnseen,
} from './document-stock-cost-inputs.js';
import { requireIncomingNumbers } from './incoming-numbers.js';
import { display, fraction } from './inventory-valuation.js';
import { billsAsOrdered } from '../../canonical-model/src/line-stock.js';
import { fulfillmentQuantity } from './fulfillment.js';
import { givingWayWords, helpingWords } from './giving-way-review.js';
import { countedLaterWords } from './later-count.js';
import { frozenLineStockBindings } from './line-stock-guard.js';
import { asOrderedButton } from './line-stock-position-read.js';
import { InventoryPostingError } from './inventory-posting-error.js';
import { namedWaits } from './stock-waits.js';
import { type StorageTargetPayloadV1 } from '@north-star/compiler';
import {
  type IssueReviewRequest,
  type RegisteredCapabilityOperationAuthorizationRequest as Preparation,
  type RegisteredCapabilityOperationExecutionRequest as Execution,
  type RegisteredCapabilityOperationAuthorization as Authorization,
  type RegisteredCapabilityOperationDefinition,
  type OperationReview,
  SEMANTIC_OPERATION_RESULT_VERSION,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredQueryFromPinnedView,
  SemanticQueryPolicyDeniedError,
  SEMANTIC_QUERY_REQUEST_VERSION,
} from '../../runtime/src/semantic-query-gateway.js';
import type { PostgresCapabilityOperationExecutorContext } from './capability-operation-executor-factory.js';
import {
  approvalRequired,
  documentStockBinding,
  DocumentReferenceChanged,
  landed,
  readDocumentStock,
  stale,
  unavailable,
  type DocumentStockBinding,
  type DocumentStockImage,
  type DocumentStockLine,
} from './document-stock.js';
import {
  PostgresInventoryPostingService,
  documentStockCompanionId,
  postedCountsOf,
  INVENTORY_POSTING_CAPABILITY_ID,
  INVENTORY_POSTING_CAPABILITY_VERSION,
  requireDocumentReads,
} from './inventory-posting-service.js';
import {
  insidePress,
  recordWriterAttempt,
  withPressWrite,
  withRecordRead,
  withRecordWrite,
} from './record-writer-transaction.js';
import {
  ModuleRuntimeInterpreterError,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { goingOut, readableHere, slipHost, slipHostType } from './going-out.js';
import { markedPlaceSentence, placesMarked } from './held-stock.js';
import { ExchangeMoveRefused } from './record-holds.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';

const object = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
/** A summary, then one more sentence when there is one. */
const withSentence = (text: string, more: string) =>
  more ? (text.endsWith('.') ? text : text + '.') + more : text;
const uuid = (v: unknown): v is string =>
  typeof v === 'string' &&
  /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/iu.test(v);
/** ROLE-CHOICES-1: said in place of every figure. */
const UNSEEN_COST =
  '. Its cost is recorded with it; the amount is not shown to you.';
const costNotReady = () =>
  new InventoryPostingError(
    'INVENTORY_STOCK_ACCOUNTING_REFUSED',
    'The cost of these goods is missing or not final yet, so they cannot be taken or put back here. Ask somebody who may see costs to do it.',
  );
/** A refusal of the calculation, for who is not shown the cost: only what
 * names no figure keeps its own words. */
const withoutFigures = (error: unknown): unknown =>
  error instanceof InventoryPostingError &&
  error.details.missing !== 'costSource' &&
  ![
    'INVENTORY_DOCUMENT_UNAVAILABLE',
    'INVENTORY_DOCUMENT_COST_ORDER',
    'INVENTORY_STOCK_ACTION_NOT_ENABLED',
  ].includes(error.code)
    ? costNotReady()
    : error;
/** Stands for the figures in the page of who is not shown them. It is made of
 * the review's own digest alone, so no amount can be tried against it. */
const unseenFigures = (costDigest: string) =>
  createHash('sha256').update(`unseen:${costDigest}`).digest('hex');
type ReadRequest = Pick<
  Preparation,
  'context' | 'definition' | 'readBackDefinition' | 'view'
>;

export class DocumentStockExecutor {
  readonly #prepared = new WeakMap<
    Authorization,
    {
      request: Preparation;
      binding: DocumentStockBinding;
      image: DocumentStockImage;
      company: string;
      record: string;
      revision: number;
      /** The digest of the figures the person's yes stands for. */
      figures: unknown;
    }
  >();
  constructor(
    private readonly service: PostgresCapabilityOperationExecutorContext,
    private readonly storage: StorageTargetPayloadV1,
    private readonly storageHash: string,
  ) {}
  #binding(
    def: RegisteredCapabilityOperationDefinition,
    view: Preparation['view'],
  ): DocumentStockBinding {
    const binding = documentStockBinding(this.storage, def);
    if (binding.block.effect !== 'issue') return binding;
    // DROP-SHIP-1: a slip's line can name the arrival its goods came with.
    const link = frozenLineStockBindings(
      view.projections.operation.payload,
    ).find(({ binding: b }) => b.slip.issueOperation === def.operationId)
      ?.binding.host.orderedOn?.direct?.arrivalLine;
    const column = this.storage.relations.find(
      ({ relationId }) => relationId === link,
    )?.relationColumn.physicalName;
    return column === undefined
      ? binding
      : { ...binding, deliveredWith: column };
  }
  /** GOING-OUT-1: what the company asks before stock leaves for a record. */
  async #goesOut(
    request: Pick<Preparation, 'definition' | 'view'>,
    binding: DocumentStockBinding,
    company: string,
    slipId: string,
  ): Promise<((client: PoolClient, hold: boolean) => Promise<void>) | null> {
    const { definition, view } = request;
    const type =
      binding.block.effect === 'issue' &&
      slipHostType(view, definition.operationId);
    const ask =
      type &&
      (await goingOut(
        readableHere(this.service.queryGateway, view, company),
        view,
        this.storage,
        company,
        type,
      ));
    if (!ask) return null;
    return async (client, hold) => {
      const host = await slipHost(
        client,
        view,
        this.storage,
        definition.operationId,
        slipId,
        company,
      );
      const why = host && (await ask(client, host, hold));
      if (why)
        throw new ExchangeMoveRefused(
          new ModuleRuntimeInterpreterError(
            'MODULE_TRANSITION_GUARD_REFUSED',
            `${why} Nothing was taken from stock.`,
          ),
        );
    };
  }
  async #discover(
    request: ReadRequest,
    b: DocumentStockBinding,
    company: string,
    record: string,
  ) {
    try {
      return await this.#readReferences(request, b, company, record);
    } catch (error) {
      if (!(error instanceof DocumentReferenceChanged)) throw error;
      return this.#readReferences(request, b, company, record);
    }
  }
  async #readReferences(
    request: ReadRequest,
    b: DocumentStockBinding,
    company: string,
    record: string,
  ) {
    const { readBackDefinition: header, view } = request;
    if (
      !uuid(company) ||
      !uuid(record) ||
      header.sourceEntityId !== b.header.entityId ||
      header.legalEntityScope?.cardinality !== 'exactlyOne'
    )
      return unavailable();
    const get = async (query: typeof header, id: string, stored = false) => {
      const scope = query.legalEntityScope;
      try {
        const result = await this.service.queryGateway.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: query.queryId,
          arguments: {
            recordId: id,
            ...(stored ? { includeArchived: true } : {}),
            ...(scope
              ? {
                  [scope.operand.parameterId]:
                    scope.cardinality === 'exactlyOne' ? company : [company],
                }
              : { legalEntityId: company }),
          },
        });
        const row = result.records.find((r) => r.recordId === id);
        return result.outcome === 'exact' && row ? row : unavailable();
      } catch (error) {
        if (error instanceof SemanticQueryPolicyDeniedError)
          return unavailable();
        throw error;
      }
    };
    let visible = await get(header, record);
    const image = await withRecordWrite(
      this.service.pool,
      request.context,
      async (client) => {
        const read = await withModuleRuntimeRole(client, () =>
          readDocumentStock(
            client,
            request.context,
            b,
            company,
            record,
            false,
          ).catch((error: unknown) => {
            if (
              b.original &&
              error instanceof InventoryPostingError &&
              error.code === 'INVENTORY_DOCUMENT_UNAVAILABLE'
            )
              return error;
            throw error;
          }),
        );
        if (!(read instanceof InventoryPostingError)) return read;
        // LOST-UNIT-2: goods that come back are read with their cost.
        await requireDocumentReads(
          client,
          request.context,
          company,
          b.dependencies.reads,
          b.block.effect,
        );
        throw read;
      },
    );
    if (visible.revision !== image.revision) {
      visible = await get(header, record);
      if (visible.revision !== image.revision) return stale();
    }
    // Whoever is no person is asked live at every single read.
    const { context } = request;
    const together =
      whoActs(context).kind !== 'person'
        ? (reads: () => Promise<void>) => reads()
        : (reads: () => Promise<void>) =>
            withManyReads(this.service.pool, reads);
    await together(async () => {
      const references = new Map<string, number>();
      const witnesses = JSON.parse(image.references) as string[];
      for (const [index, l] of image.lines.entries()) {
        const revisions = JSON.parse(witnesses[index]!) as number[];
        for (const [type, id, revision] of [
          ...(b.original && image.original
            ? [
                [
                  b.original.link.target,
                  image.original.record,
                  image.original.revision,
                ] as const,
              ]
            : []),
          [b.line, l.id, b.original ? revisions[3] : Number(l.revision)],
          [b.item.target, l.itemId, revisions[0]],
          [b.location.target, l.locationId, revisions[1]],
          [b.cost.target, l.costId, revisions[2]],
        ] as const) {
          const key = type.entityId + '|' + id;
          if (references.get(key) === revision) continue;
          const idOfQuery = b.dependencies.reads.find(
            (r) => r.entityId === type.entityId,
          )?.queryId;
          const query =
            idOfQuery && registeredQueryFromPinnedView(view, idOfQuery);
          if (!query || !revision) return unavailable();
          const row = await get(query, id, !!b.original);
          if (row.revision !== Number(revision))
            throw new DocumentReferenceChanged();
          references.set(key, Number(revision));
        }
      }
      // RETURN-PART-1: the person must see the return's own lines too.
      for (const l of image.part?.lines ?? []) {
        const entity = b.part!.line.entityId;
        const idOfQuery = b.dependencies.reads.find(
          (r) => r.entityId === entity,
        )?.queryId;
        const query =
          idOfQuery && registeredQueryFromPinnedView(view, idOfQuery);
        if (!query) return unavailable();
        if ((await get(query, l.id)).revision !== Number(l.revision))
          throw new DocumentReferenceChanged();
      }
    });
    return { image, header: visible };
  }
  /** MERGE-RECORDS-1: the parts of these goods that were merged away since,
   * each with the one that stayed. Goods put back land there. Goods that go
   * back to a supplier, or come in again from one, cannot: their receipt names
   * the old part, and that is said before anybody confirms. */
  async #leads(
    context: Preparation['context'],
    binding: DocumentStockBinding,
    company: string,
    image: DocumentStockImage,
  ): Promise<ReadonlyMap<string, string>> {
    if (!image.original) return new Map();
    const returns = binding.block.effect === 'return';
    // Posted already: a retry is answered with what it did.
    if (!returns && image.state !== binding.block.state.from) return new Map();
    return withRecordWrite(this.service.pool, context, async (client) => {
      const leads = await mergedInto(
        client,
        this.storage,
        binding.item.target.entityId,
        [...new Set(image.lines.map((l) => l.itemId))],
        (read) => withModuleRuntimeRole(client, read),
      );
      if (leads.size && !returns)
        throw new InventoryPostingError(
          'INVENTORY_ITEM_MERGED',
          itemMergedSentence(
            await withModuleRuntimeRole(client, () =>
              stockInBooks(client, company),
            ),
            binding.block.effect === 'sendBack',
          ),
        );
      return leads;
    });
  }
  /** What the goods cost, worked out as the kernel will, and whether the
   * person may be shown it. */
  async #costOf(
    request: Pick<Preparation, 'context' | 'view'>,
    binding: DocumentStockBinding,
    company: string,
    recordId: string,
    image: DocumentStockImage,
  ) {
    const route = this.storage.documentStock;
    if (!route || !('members' in route)) return unavailable();
    const transactionField = route.members.transaction.field;
    const entity = this.storage.entities.find((e) =>
      e.columns.some((c) => c.canonicalFieldId === transactionField),
    );
    if (!entity) return unavailable();
    const sourceId = documentStockCompanionId(
      binding,
      entity.entityId,
      recordId,
    );
    const sendsBack = binding.block.effect === 'sendBack';
    const recordedAt =
      sendsBack || image.lines.some((l) => l.deliveredWith)
        ? await withRecordWrite(this.service.pool, request.context, (client) =>
            withModuleRuntimeRole(client, () =>
              afterItsArrival(
                client,
                this.storage,
                request.context,
                image.lines,
                sendsBack,
                this.service.currentInstant(),
              ),
            ),
          )
        : this.service.currentInstant();
    const proposed = image.lines.map((l) => ({
      id: l.id,
      item: l.itemId,
      unit: l.unitId,
      quantity:
        binding.block.effect === 'issue' || binding.block.effect === 'sendBack'
          ? '-' + l.quantity
          : l.quantity,
      effectiveAt: image.effectiveAt,
      recordedAt,
      sourceType: 'documentStock',
      sourceId,
      sourceLine: l.id,
      role: binding.block.effect,
      reversal: l.originalMovementId ?? null,
    }));
    const releaseId = request.view.release.releaseId;
    return withRecordWrite(this.service.pool, request.context, (client) =>
      withModuleRuntimeRole(client, async () => {
        const unseen = await stockCostUnseen(
          client,
          binding.dependencies.operationId,
          company,
          releaseId,
        );
        const cost = await readStockCosts(
          client,
          this.storage,
          request.context,
          binding,
          company,
          proposed,
          releaseId,
          image.lines,
          image.part?.positions,
          image.original?.transaction,
          recordId,
        ).catch((error: unknown) => {
          throw unseen ? withoutFigures(error) : error;
        });
        // Nobody books a cost that is missing or not final without being told,
        // and to say what is missing would tell what is there.
        if (
          unseen &&
          Object.values(cost.costs).some(
            ({ disposition }) => disposition !== 'complete',
          )
        )
          throw costNotReady();
        return { ...cost, unseen };
      }),
    );
  }
  async prepareIssueReview(
    request: IssueReviewRequest,
  ): Promise<OperationReview> {
    const binding = this.#binding(request.definition, request.view);
    const { image: found, header } = await this.#discover(
      request,
      binding,
      request.company,
      request.recordId,
    );
    if (found.state !== binding.block.state.from || !found.lines.length)
      return stale();
    const image = landed(
      found,
      await this.#leads(request.context, binding, request.company, found),
    );
    // GOING-OUT-1: a slip that would be refused gets no yes.
    const asks = await this.#goesOut(
      request,
      binding,
      request.company,
      request.recordId,
    );
    if (asks)
      await withRecordWrite(this.service.pool, request.context, (client) =>
        asks(client, false),
      ).catch((error: unknown) => {
        throw error instanceof ExchangeMoveRefused ? error.cause : error;
      });
    // NUMBERS-MANY-1: what is wrong with a number is named before the yes.
    if (binding.block.effect === 'receive')
      await withRecordWrite(this.service.pool, request.context, (client) =>
        withModuleRuntimeRole(client, () =>
          requireIncomingNumbers(
            client,
            this.storage,
            binding,
            request.company,
            image.lines,
          ),
        ),
      );
    const costed =
      binding.block.costing !== 'quantityOnly'
        ? await this.#costOf(
            request,
            binding,
            request.company,
            request.recordId,
            image,
          )
        : undefined;
    // ROLE-CHOICES-1: worked out and booked, and nothing of it leaves here:
    // no amount, no "zero", no coverage, no digest of the figures.
    const unseen = costed?.unseen === true;
    const valued = unseen ? undefined : costed;
    const gathered = valued?.gathered;
    const journalSummary = () => {
      if (unseen) return UNSEEN_COST;
      if (!valued?.stockJournal) return '';
      const hold = ' Closed books or inactive accounts hold the journal.';
      if (binding.price) {
        const values = image.lines.map(
          (line) => valued.costs[line.id]!.components[0]!.minorDelta,
        );
        if (values.every((value) => value === '0'))
          return '. The rounded value is zero. Record stock without a journal entry or supplier bill.';
        return (
          '. Debit inventory and credit the accrued liability for goods received but not yet billed. This creates no supplier bill.' +
          hold +
          (values.includes('0')
            ? ' Lines with zero booked value have no journal entries.'
            : '')
        );
      }
      // COST-OBJECT-SOURCES-1: the issue names its record on the cost line.
      // COST-OBJECT-SOURCES-2 (review L3): a return mirrors the original
      // entry exactly, record or none, whatever the current release says,
      // so its sentence does not read the current release.
      const named =
        'costObjectLink' in binding.block &&
        binding.block.costObjectLink !== undefined;
      return (
        (image.original
          ? '. Restore inventory and reverse the original cost of sales exactly as it was posted, on the same record when the take recorded one.'
          : named
            ? '. Debit cost of sales on the record these lines are taken for and credit inventory using the confirmed value.'
            : '. Debit cost of sales and credit inventory using the confirmed value.') +
        hold
      );
    };
    // UI-GAPS-1: the rows name each linked record as the person may see it.
    // Display only -- the input, its digests and the grant stay on the ids.
    const label = async (link: DocumentStockBinding['item'], ids: string[]) =>
      readRecordLabels(
        this.service.queryGateway,
        request.view,
        link.target.entityId,
        ids,
        request.company,
        !!binding.original,
      );
    const names = [
      () =>
        label(
          binding.item,
          image.lines.map((l) => l.itemId),
        ),
      () =>
        label(
          binding.location,
          image.lines.map((l) => l.locationId),
        ),
      () =>
        label(
          binding.cost,
          image.lines.map((l) => l.costId),
        ),
    ] as const;
    // STEPS-2 (b): the one connection of a confirmed list reads in turn.
    const inTurn = async () => [
      await names[0](),
      await names[1](),
      await names[2](),
    ];
    const [items, locations, costs] = (await (recordWriterAttempt(
      this.service.pool,
      request.context,
    )
      ? inTurn()
      : Promise.all(names.map((name) => name())))) as [
      Awaited<ReturnType<typeof label>>,
      Awaited<ReturnType<typeof label>>,
      Awaited<ReturnType<typeof label>>,
    ];
    // MERGE-RECORDS-1: goods of an item that was merged away since come in as
    // the one that stayed; the person reads which before they confirm.
    const carriedSummary = async () => {
      const { leads } = image;
      if (!leads?.size) return '';
      const kept = await label(binding.item, [...leads.values()]);
      const name = (id: string) =>
        kept.get(id) === UNOPENABLE_RECORD
          ? 'an item that you cannot open'
          : kept.get(id)!;
      return [...leads]
        .map(
          ([from, to]) =>
            ` ${items.get(from)!} comes in as ${name(to)}, the item it was merged into.`,
        )
        .join('');
    };
    // RETURN-PART-1: "Restore 2 of 7 and reverse 10.00 of the original cost of
    // sales": the person confirms the part and its own cents.
    const partSummary = () => {
      const sendsBack = binding.block.effect === 'sendBack';
      const takesBack = binding.block.effect === 'takeBack';
      const verb = sendsBack
        ? 'Send back'
        : takesBack
          ? 'Take in again'
          : 'Restore';
      const [line, ...more] = image.lines;
      const taken = image.part!.taken;
      const quantity = more.length
        ? 'the quantities listed below'
        : `${line!.quantity} of ${taken[line!.id]!}`;
      const stays =
        sendsBack && valued?.left.length
          ? ` In stock after this: ${valued.left
              .map(
                ({ item, figures }) =>
                  `${items.get(item) ?? UNOPENABLE_RECORD}: ${figures}`,
              )
              .join('; ')}.`
          : '';
      if (unseen) return `. ${verb} ${quantity}${UNSEEN_COST}`;
      if (!valued?.stockJournal)
        return `. ${verb} ${quantity}${stays && '.' + stays}`;
      const cents = new Map<string, { minor: bigint; scale: number }>();
      for (const l of image.lines)
        for (const c of valued.costs[l.id]!.components)
          cents.set(c.currency, {
            minor:
              (cents.get(c.currency)?.minor ?? 0n) +
              (sendsBack ? -BigInt(c.minorDelta) : BigInt(c.minorDelta)),
            scale: c.minorScale,
          });
      const amounts = [...cents].map(
        ([currency, { minor, scale }]) =>
          currency +
          ' ' +
          display(fraction(minor, 10n ** BigInt(scale)), scale),
      );
      if ([...cents.values()].every(({ minor }) => minor === 0n))
        return `. ${verb} ${quantity}. Its share of the original cost rounds to zero, so there is no journal entry.`;
      if (sendsBack)
        return `. Send back ${quantity} at the cost they were received at${image.lines.some((l) => l.atBillPrice) ? ', or at the price of their bill where that is another' : ''}, ${amounts.join(' and ')}. Credit inventory and debit goods received but not yet billed. ${
          image.lines.every((l) => l.billed)
            ? 'The supplier has billed these goods, so they wait as "Returned, credit expected"; this creates no credit.'
            : image.lines.some((l) => l.billed)
              ? 'The supplier has billed some of these goods; those wait as "Returned, credit expected". This creates no credit.'
              : 'The supplier has not billed these goods, so the bill to come covers only what stays.'
        } In closed books it is refused.${stays}`;
      if (takesBack)
        return `. Take in again ${quantity} at the cents they went back at, ${amounts.join(' and ')}. Debit inventory and credit goods received but not yet billed. The supplier's credit is no longer expected for them. In closed books it is refused.`;
      return `. Restore ${quantity} and reverse ${amounts.join(' and ')} of the original cost of sales, on the same accounts and the same record when the take recorded one. Closed books or inactive accounts hold the journal.`;
    };
    const numbers = image.lines.some((l) => l.trackingNumber !== undefined);
    // RETURN-PART-2: what the return itself answered, in the sentence the
    // person confirms: a place that is not offered, and whether it is owed.
    const answers = () => {
      const owner = frozenLineStockBindings(
        request.view.projections.operation.payload,
      ).find(
        ({ binding: b }) =>
          b.return.returnOperation === request.definition.operationId,
      )?.binding;
      const again = owner?.return.sendAgain;
      const asOrdered =
        owner && again && header.values[again.field] === again.no
          ? asOrderedButton(request.view.projections.surface.payload, owner)
          : undefined;
      const places = new Set(
        image.lines.flatMap((l) =>
          l.returnPlace ? [locations.get(l.returnPlace)!] : [],
        ),
      );
      return [
        ...(places.size
          ? [
              `${image.lines.every((l) => l.returnPlace) ? 'They go' : 'Some go'} to ${[...places].join(' and ')}, whose stock is not offered.`,
            ]
          : []),
        ...(again
          ? [
              header.values[again.field] === again.no
                ? 'They are not sent again: they are no longer owed.'
                : 'They are owed again until they are sent.',
              'Nothing is credited: if they were billed, credit the customer separately.',
              ...(asOrdered === undefined ? [] : [billsAsOrdered(asOrdered)]),
            ]
          : []),
      ]
        .map((words) => ' ' + words)
        .join('');
    };
    // NUMBERS-MANY-1: what each line takes, or gives back, of the one amount.
    const centsOf = (line: DocumentStockLine): string =>
      (gathered?.act === 'finish'
        ? gathered.parts.find(({ id }) => id === line.id)
        : gathered?.additions.find(
            ({ movement }) => movement === line.originalMovementId,
          )
      )?.amount ?? '0';
    const giving = await this.#givingWay(request, binding, image);
    // LOT-TRACE-1: a marked place refuses nothing, so whoever takes reads it.
    const markedPlaces =
      binding.block.effect === 'issue' || binding.block.effect === 'sendBack'
        ? await withRecordWrite(this.service.pool, request.context, (client) =>
            withModuleRuntimeRole(client, () =>
              placesMarked(
                client,
                this.storage,
                image.lines.map(({ locationId }) => locationId),
              ),
            ),
          )
        : [];
    // LINES-FOLLOW-1: the lines of the slip's own record that help it are told
    // with what it takes. What other records lose is read by a person.
    const helped =
      binding.block.effect === 'issue' ? (giving?.words ?? '') : '';
    const lost = binding.block.effect === 'sendBack' ? giving?.words : null;
    // SHOP-RESULT-2: whose cost these goods will be, where the company says so.
    const marked =
      binding.block.effect === 'issue' && (unseen || valued?.stockJournal)
        ? await goodsMarkColumns(
            this.service.pool,
            request.context,
            request.view,
            request.company,
            image.lines.map((line) => ({
              movement: line.id,
              lineEntity: binding.line.entityId,
              line: line.id,
              entity: binding.header.entityId,
              record: request.recordId,
              costEntity: binding.cost.target.entityId,
              cost: line.costId,
              location: line.locationId,
            })),
          )
        : undefined;
    const original =
      binding.original && image.original
        ? (await label(binding.original.link, [image.original.record])).get(
            image.original.record,
          )!
        : undefined;
    // LOST-SAYS-1: the moment, as the company's own calendar reads it.
    const effective = companyMomentWords(
      image.effectiveAt,
      // Inside a confirmed list it reads on the list's own connection: for a
      // person who signed in, a second one would wait for the list itself.
      await withRecordRead(
        this.service.pool,
        request.context,
        async (client) =>
          (await companyAccountHorizon(client, request.company)).zone,
      ),
    );
    // COUNT-ORDER-1: goods written down later than the place was counted.
    const later = await countedLaterWords(
      this.service,
      request.view,
      postedCountsOf(this.storage),
      request.company,
      image.effectiveAt,
      image.lines.map((l) => ({
        itemId: image.leads?.get(l.itemId) ?? l.itemId,
        locationId: l.locationId,
        trackingNumber: l.trackingNumber,
      })),
    );
    const review = {
      input: {
        recordId: request.recordId,
        expectedRevision: image.revision,
        arguments: {
          company: request.company,
          lineSetDigest: image.digest,
          ...(giving && { givingDigest: giving.digest }),
          ...(costed
            ? {
                costDigest: costed.digest,
                figuresDigest: unseen
                  ? unseenFigures(costed.digest)
                  : costed.figuresDigest,
                ...(costed.stockJournal ? { stockJournal: true } : {}),
                ...(gathered ? { gatheredDigest: gathered.digest } : {}),
              }
            : {}),
        },
      },
      summary: gathered
        ? (gathered.act === 'finish'
            ? finishSentence(gathered, {
                item: items.get(image.lines[0]!.itemId)!,
                place: locations.get(image.lines[0]!.locationId)!,
                record: costs.get(image.lines[0]!.costId)!,
                lots: image.lines.some((l) => l.quantity !== '1'),
              })
            : finishUndoSentence(
                gathered,
                costs.get(image.lines[0]!.costId)!,
              )) +
          ` Dated ${gathered.date}.` +
          (await carriedSummary())
        : (binding.block.effect === 'receive'
            ? (binding.block.costing === 'actual'
                ? 'Receive stock at actual cost effective '
                : 'Receive stock without a cost effective ') + effective
            : image.original
              ? binding.block.effect === 'sendBack'
                ? `Send goods from ${original ?? UNOPENABLE_RECORD} back to the supplier effective ${effective}`
                : binding.block.effect === 'takeBack'
                  ? `Take goods of return ${original ?? UNOPENABLE_RECORD} in again effective ${effective}`
                  : `Return ${image.part ? '' : 'all '}stock from issue ${original ?? UNOPENABLE_RECORD} effective ${effective}`
              : 'Issue stock effective ' + effective) +
          withSentence(
            image.part
              ? partSummary().replace(/([^.])$/u, '$1.') + answers()
              : withSentence(journalSummary(), helped),
            await carriedSummary(),
          ),
      columns: [
        'Item',
        'Location',
        ...(numbers ? ['Lot or serial'] : []),
        'Quantity',
        ...(image.part
          ? [
              binding.block.effect === 'sendBack'
                ? 'Received'
                : binding.block.effect === 'takeBack'
                  ? 'Sent back'
                  : 'Taken',
            ]
          : []),
        'Base unit',
        'Cost object',
        ...(binding.price ? ['Unit cost'] : []),
        ...(gathered
          ? ['Value']
          : valued
            ? ['Coverage', 'Frozen value', 'Uncovered quantity']
            : unseen
              ? ['Cost']
              : []),
        ...(marked?.columns ?? []),
      ],
      rows: image.lines.map((l, at) => [
        items.get(l.itemId)!,
        locations.get(l.locationId)!,
        ...(numbers ? [l.trackingNumber ?? 'Not tracked'] : []),
        l.quantity,
        ...(image.part ? [image.part.taken[l.id]!] : []),
        l.unitId,
        costs.get(l.costId)!,
        ...(binding.price ? [l.currency + ' ' + l.unitCost] : []),
        ...(gathered
          ? [finishMoney(centsOf(l), gathered)]
          : valued
            ? (() => {
                const c = valued.costs[l.id]!;
                return [
                  c.coverageReason
                    ? c.disposition + ' · ' + c.coverageReason
                    : c.disposition,
                  c.components
                    .map(
                      (x) =>
                        x.currency +
                        ' ' +
                        display(
                          fraction(
                            BigInt(x.minorDelta),
                            10n ** BigInt(x.minorScale),
                          ),
                          x.minorScale,
                        ),
                    )
                    .join(' · ') || 'Unstated',
                  c.unvaluedQuantityDelta.n + '/' + c.unvaluedQuantityDelta.d,
                ];
              })()
            : unseen
              ? ['Recorded, not shown to you']
              : []),
        ...(marked?.cells[at] ?? []),
      ]),
    };
    // None of these refuses, and each may be why somebody does not confirm: so
    // whoever acts with nobody at the review stops there.
    return withWarnings(
      review,
      [
        lost ?? '',
        ...markedPlaces.map((place) =>
          markedPlaceSentence(locations.get(place)!),
        ),
        later,
      ].flatMap((words) => words.trim() || []),
    );
  }
  /** WAITING-STOCK-1: whose hold of free stock makes room for what goes back.
   * LINES-FOLLOW-1: and which lines of the record help the ones a slip takes for. */
  async #givingWay(
    request: Pick<
      IssueReviewRequest,
      'view' | 'definition' | 'company' | 'recordId'
    >,
    binding: DocumentStockBinding,
    image: DocumentStockImage,
  ) {
    if (binding.block.effect === 'issue')
      return helpingWords(
        this.service.pool,
        request.view,
        this.storage,
        request.company,
        {
          operationId: request.definition.operationId,
          recordId: request.recordId,
          lines: image.lines.map((l) => ({
            slipLineId: l.id,
            itemId: l.itemId,
            locationId: l.locationId,
            quantity: l.quantity,
          })),
        },
      );
    if (binding.block.effect !== 'sendBack') return null;
    return givingWayWords(
      this.service,
      request.view,
      this.storage,
      request.company,
      image.lines.map((l) => ({
        item: l.itemId,
        location: l.locationId,
        quantity: fulfillmentQuantity(l.quantity),
      })),
      {
        operationId: request.definition.operationId,
        lines: image.lines.map((l) => ({
          receiptLineId: l.id,
          itemId: l.itemId,
          locationId: l.locationId,
          unitId: l.unitId,
          quantity: l.quantity,
        })),
      },
    );
  }
  async prepareAuthorization(request: Preparation): Promise<Authorization> {
    const binding = this.#binding(request.definition, request.view);
    const v = request.input;
    if (
      !object(v) ||
      !uuid(v.recordId) ||
      !Number.isSafeInteger(v.expectedRevision) ||
      !object(v.arguments) ||
      !uuid(v.arguments.company) ||
      typeof v.arguments.lineSetDigest !== 'string' ||
      ('stockJournal' in v.arguments &&
        (v.arguments.stockJournal !== true ||
          binding.block.costing === 'quantityOnly')) ||
      // MAKE-STOCK-1: the person's yes names the cost they read, and only a
      // finish or its undo has one.
      (binding.gathered !== undefined) !== 'gatheredDigest' in v.arguments ||
      (binding.gathered !== undefined &&
        (typeof v.arguments.gatheredDigest !== 'string' ||
          !/^[a-f0-9]{64}$/u.test(v.arguments.gatheredDigest))) ||
      // WAITING-STOCK-1: only a return to the supplier names who gives way.
      // LINES-FOLLOW-1: and a slip, whose own record's lines help it.
      ('givingDigest' in v.arguments &&
        (!['sendBack', 'issue'].includes(binding.block.effect) ||
          typeof v.arguments.givingDigest !== 'string')) ||
      (binding.block.costing !== 'quantityOnly'
        ? Object.keys(v.arguments).length !==
            (v.arguments.stockJournal === true ? 5 : 4) +
              (binding.gathered ? 1 : 0) +
              ('givingDigest' in v.arguments ? 1 : 0) ||
          typeof v.arguments.figuresDigest !== 'string' ||
          !/^[a-f0-9]{64}$/u.test(v.arguments.figuresDigest) ||
          typeof v.arguments.costDigest !== 'string' ||
          !/^[a-f0-9]{64}$/u.test(v.arguments.costDigest)
        : Object.keys(v.arguments).length !==
          ('givingDigest' in v.arguments ? 3 : 2))
    )
      return approvalRequired();
    const company = v.arguments.company,
      record = v.recordId,
      revision = Number(v.expectedRevision);
    const { image: found } = await this.#discover(
      request,
      binding,
      company,
      record,
    );
    const known = landed(
      found,
      await this.#leads(request.context, binding, company, found),
    );
    // A posted document answers its own retry, whichever review it was.
    const image =
      found.state === binding.block.state.from ||
      known.digest === v.arguments.lineSetDigest
        ? known
        : found;
    if (image.digest !== v.arguments.lineSetDigest) return stale();
    if (typeof v.arguments.costDigest === 'string')
      image.costDigest = v.arguments.costDigest;
    // ROLE-CHOICES-1: who is not shown the cost confirms a digest that tells
    // nothing; the figures it stands for are worked out again here, and must be
    // the ones reviewed. A retry of a posted document keeps its first review.
    let figures = v.arguments.figuresDigest;
    if (
      typeof v.arguments.costDigest === 'string' &&
      figures === unseenFigures(v.arguments.costDigest) &&
      image.state === binding.block.state.from
    ) {
      const again = await this.#costOf(
        request,
        binding,
        company,
        record,
        image,
      );
      if (again.digest !== v.arguments.costDigest) return stale();
      figures = again.figuresDigest;
    }
    // WAITING-STOCK-1: the yes was to these records giving way, no others. A
    // posted return answers its own retry.
    if (
      image.state === binding.block.state.from &&
      (
        await this.#givingWay(
          { ...request, company, recordId: record },
          binding,
          image,
        )
      )?.digest !== v.arguments.givingDigest
    )
      return stale();
    const authorization = {
      decisionInput: { legalEntityId: company },
      legalEntityReadScopeIds: [company],
      readBackArguments: {
        recordId: record,
        [request.readBackDefinition.legalEntityScope!.operand.parameterId]:
          company,
      },
    };
    this.#prepared.set(authorization, {
      request,
      image,
      binding,
      company,
      record,
      revision,
      figures,
    });
    return authorization;
  }
  async execute(request: Execution) {
    const p = this.#prepared.get(request.authorization);
    this.#prepared.delete(request.authorization);
    if (
      !p ||
      p.request.definition !== request.definition ||
      p.request.view !== request.view ||
      p.request.context !== request.context ||
      p.request.inputDigest !== request.inputDigest ||
      p.request.readBackDefinition !== request.readBackDefinition ||
      p.request.idempotencyKey !== request.idempotencyKey
    )
      return unavailable();
    const grantId = this.service.verifyConfirmation?.(
      request.view,
      request.definition,
      request.input,
      request.confirmationGrant ?? null,
    );
    const actor = await this.service.actorIssuer.issue(request.context);
    const answers = whoAnswers(request.context, actor);
    if (!this.service.approvalPool || !grantId || !answers)
      return approvalRequired();
    const { ask, human } = answers;
    const { context, view, definition, channel, idempotencyKey } = request;
    await askAhead(
      this.service.pool,
      context,
      view,
      definition.operationId,
      p.record,
      idempotencyKey,
    );
    await this.service.approvalPool.query(
      `SELECT platform.inventory_attest_document($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb${ask ? ',$16' : ''})`,
      [
        grantId,
        context.tenantId,
        context.environmentId,
        context.principalId,
        human,
        view.release.releaseId,
        view.pointer.fence,
        definition.operationId,
        p.company,
        p.binding.header.entityId,
        p.record,
        p.revision,
        p.image.digest,
        channel,
        JSON.stringify({
          ...(p.binding.block.effect === 'receive' && {
            effect: p.binding.block.effect,
          }),
          // Goods sent back are a receive with a minus (0250).
          ...(p.binding.block.effect === 'sendBack' && {
            effect: 'receive',
            sendBack: true,
          }),
          // Goods of a return that come in again.
          ...(p.binding.block.effect === 'takeBack' && {
            effect: 'receive',
            takeBack: true,
          }),
          ...(p.image.original
            ? {
                originalTransaction: p.image.original.transaction,
                originalRecord: p.image.original.record,
              }
            : {}),
          ...(p.image.part ? { partReturn: true } : {}),
          ...(p.image.costDigest &&
          object(request.input) &&
          object(request.input.arguments)
            ? {
                costDigest: p.image.costDigest,
                figuresDigest: p.figures,
                ...(p.binding.gathered && {
                  gathered: request.input.arguments.gatheredDigest,
                }),
                ...(request.input.arguments.stockJournal === true
                  ? { stockJournal: true }
                  : {}),
              }
            : {}),
          lines: p.image.lines,
          lineEntity: p.binding.line.entityId,
          costEntity: p.binding.cost.target.entityId,
          effectiveAt: p.image.effectiveAt,
        }),
        ...(ask ? [ask] : []),
      ],
    );
    const kernel = new PostgresInventoryPostingService(
      this.service.pool,
      {
        documentStock: { ...p.binding, view, definition },
        capabilityId: INVENTORY_POSTING_CAPABILITY_ID,
        capabilityVersion: INVENTORY_POSTING_CAPABILITY_VERSION,
        dependencySetRoot: this.storage.documentStock!.dependencySetRoot,
        releaseContentHash: this.service.releaseContentHash,
        releaseId: this.service.releaseId,
        releaseOperations: view.projections.operation.payload,
        storageTarget: this.storage,
        storageTargetContentHash: this.storageHash,
      },
      { currentInstant: this.service.currentInstant },
      undefined,
      this.service.approvalPool,
    );
    // STEPS-2 (b): a step of a confirmed list posts in the list's transaction,
    // on its connection; the list commits it, or undoes it with the rest.
    // MADE-UNIT-1: so does a finish beside the record of the piece it makes.
    const listed = insidePress(this.service.pool, context);
    const within = await this.#goesOut(request, p.binding, p.company, p.record);
    const post = (image: DocumentStockImage) => {
      const command = {
        image,
        ...(within && { within: (client: PoolClient) => within(client, true) }),
        operationId: definition.operationId,
        recordId: p.record,
        expectedRevision: p.revision,
        company: p.company,
        grantId,
        humanId: human,
        releaseId: view.release.releaseId,
        ...view.pointer,
        policyVersion: view.entryPolicyVersion,
        idempotencyKey,
        channel,
        authorization: {
          decision: 'ALLOW',
          policyVersion: request.policyVersion,
          evaluatorVersion: request.policyEvaluatorVersion,
        },
      } as const;
      return listed
        ? withPressWrite(this.service.pool, context, (client) =>
            kernel.postDocumentIssue(context, actor, command, client),
          )
        : kernel.postDocumentIssue(context, actor, command);
    };
    // WAITING-STOCK-1: an arrival has the records that wait, a move has its own
    // and wants another. PostgreSQL ends one of the two, whole; it goes again.
    const once = (image: DocumentStockImage) =>
      post(image).catch((error: unknown) => {
        if (
          listed ||
          !(error instanceof InventoryPostingError) ||
          error.details.sqlstate !== '40P01'
        )
          throw error;
        // What a yes rests on is asked again in the transaction that writes.
        deadlockRetryNotice.getStore()?.(error);
        return post(image);
      });
    const named = (error: unknown) =>
      namedWaits(this.service.queryGateway, request.view, p.company, error);
    const posted = await once(p.image).catch(async (error: unknown) => {
      if (error instanceof ExchangeMoveRefused) throw error.cause;
      if (!(error instanceof DocumentReferenceChanged) || listed)
        throw await named(error);
      const { image: again } = await this.#discover(
        request,
        p.binding,
        p.company,
        p.record,
      );
      // The kernel asks again, under its locks, where the goods land.
      const image = landed(again, p.image.leads ?? new Map());
      if (image.digest !== p.image.digest) return stale();
      deadlockRetryNotice.getStore()?.(error);
      return once({
        ...image,
        ...(p.image.costDigest ? { costDigest: p.image.costDigest } : {}),
      }).catch(async (again: unknown) => {
        throw await named(again);
      });
    });
    let readBack = null;
    try {
      readBack = (await this.#discover(request, p.binding, p.company, p.record))
        .header;
    } catch (error) {
      if (!(
        error instanceof InventoryPostingError &&
        (error.code === 'INVENTORY_DOCUMENT_UNAVAILABLE' ||
          error.code === 'INVENTORY_DOCUMENT_REVIEW_CHANGED')
      ))
        throw error;
    }
    const { invocationId, changeDocumentId, domainEventId, outboxId } =
      posted.trust;
    return {
      schemaVersion: SEMANTIC_OPERATION_RESULT_VERSION,
      kind: 'semanticOperationResult',
      outcome: 'succeeded',
      unsupportedReason: null,
      operationId: definition.operationId,
      readBack,
      trust: { invocationId, changeDocumentId, domainEventId, outboxId },
    } as const;
  }
}
