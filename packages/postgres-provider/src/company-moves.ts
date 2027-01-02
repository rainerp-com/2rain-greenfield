import { randomUUID } from 'node:crypto';

import type { Pool, PoolClient } from 'pg';

import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import { canonicalStockTrackingNumber } from '../../canonical-model/src/stock-tracking.js';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { uncertainFailure } from '../../runtime/src/uncertain-failure.js';
import {
  requiresIssueReview,
  SemanticOperationConfirmationGrantError,
  SemanticOperationPolicyDeniedError,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  companyMoveFollowed,
  numbersOf,
  type FollowedInBoth,
} from './company-move-followed.js';
import {
  COMPANY_MOVE_NO_ACTION,
  COMPANY_MOVE_UNAVAILABLE,
  COMPANY_MOVE_WENT,
  companyMoveSentence,
  companyMoveStockSentence,
  companyMoveHalfSaid,
  companyMoveTold,
  type CompanyMoveNames,
} from './company-move-words.js';
import { BOOKED_STOCK_CODE } from './booked-stock-refusal.js';
import { recordedBefore } from './item-followed.js';
import {
  HELD_FOR_SOMEBODY,
  InventoryPostingError,
} from './inventory-posting-error.js';
import {
  INVENTORY_POSTING_CAPABILITY_ID,
  INVENTORY_POSTING_CAPABILITY_VERSION,
  INVENTORY_POSTING_DEPENDENCY_SET_ROOT,
  PostgresInventoryPostingService,
  translateInventoryPostingError,
} from './inventory-posting-service.js';
import { getOf } from './line-stock-position-read.js';
import { uuidV5 } from './linked-step-runner.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
import { writeTogether } from './record-writer-transaction.js';
import { withTrustedRequestTransaction } from './request-context.js';
import { reservedFor, reservedForWords } from './reserved-unit-refusal.js';
import {
  type StockAdjustment,
  type StockAdjustmentDocuments,
  stockAdjustmentDocuments,
  stockAdjustmentPress,
} from './stock-adjustment-press.js';
import { placeNames, productNames } from './stock-difference.js';
import {
  acquireStockIdentityLocks,
  type ScopedStockIdentityV1,
} from './stock-serializer.js';
import type { TrustedActorEnvelopeIssuer } from './trust/trusted-actor-envelope.js';
import { minorText } from '../../canonical-model/src/money-text.js';
import { WHOLE_ID } from '../../canonical-model/src/record-id.js';

/**
 * INTERCO-STOCK-1: goods go from one of a person's own companies to another
 * with one press. In each company an ordinary stock document is made and
 * posted by the one posting kernel, both in one transaction, lower company
 * first; the database (0384) works out the cents, books both sides and holds
 * the two to each other. This file asks, locks, writes and says it in words.
 */
export interface CompanyMoveLineAsk {
  readonly item: string;
  readonly quantity: string;
  /** The number it leaves under. */
  readonly number?: string;
  /** The number it arrives under, where the two companies follow it in two
   * ways; else it keeps the one it left under. */
  readonly arrives?: string;
}
export interface CompanyMoveAsk {
  readonly from: string;
  readonly to: string;
  readonly fromPlace: string;
  readonly toPlace: string;
  readonly lines: readonly CompanyMoveLineAsk[];
}
export interface CompanyMoveNamed {
  readonly id: string;
  readonly name: string;
}
export interface CompanyMoveLine {
  readonly item: CompanyMoveNamed;
  readonly quantity: string;
  readonly unit: string;
  /** The number it leaves under, and the one it arrives under. */
  readonly number: string | null;
  readonly arrives: string | null;
  readonly fromPlace: CompanyMoveNamed;
  readonly toPlace: CompanyMoveNamed;
  /** "24.50"; null where nothing is booked or the person sees no costs. */
  readonly cost: string | null;
}
/** One line of an entry, as an accountant writes it. */
export interface CompanyMoveEntryLine {
  readonly side: 'debit' | 'credit';
  readonly account: string;
  readonly amount: string | null;
}
export interface CompanyMoveShown {
  readonly from: CompanyMoveNamed;
  readonly to: CompanyMoveNamed;
  readonly lines: readonly CompanyMoveLine[];
  readonly books: boolean;
  readonly withheld: boolean;
  readonly undo: boolean;
  /** "CAD 24.50" */
  readonly total: string | null;
}
export type CompanyMoveAnswer =
  | {
      readonly kind: 'refused';
      /** `changed`: read it again; `notAllowed`: nothing more is told. */
      readonly reason: 'notAllowed' | 'changed' | 'refused';
      readonly sentence: string;
      /** The line, counted from 0, and the number of it that is wrong. */
      readonly at?: { readonly line: number; readonly side: 'from' | 'to' };
    }
  /** It was moved, and cannot be read at this moment. */
  | { readonly kind: 'went'; readonly sentence: string }
  | (CompanyMoveShown & {
      readonly kind: 'preview';
      readonly entries: {
        readonly from: readonly CompanyMoveEntryLine[];
        readonly to: readonly CompanyMoveEntryLine[];
      } | null;
      /** What follows from the yes, sentence by sentence, before it is said. */
      readonly told: readonly string[];
      /** What the yes carries back. */
      readonly digest: string;
      /** The person's own grant to the one move that was read. */
      readonly grant: () => string;
    })
  | (CompanyMoveShown & {
      readonly kind: 'moved';
      readonly moveId: string;
      readonly at: string;
      readonly fromDocument: string;
      readonly toDocument: string;
      readonly documentEntity: string;
      readonly entryNumbers: {
        readonly from: number | null;
        readonly to: number | null;
      };
      /** The move this one took back, or the one that took this back. */
      readonly undoes: string | null;
      readonly undoneBy: string | null;
    });
export interface CompanyMoveRecent {
  readonly moveId: string;
  readonly at: string;
  readonly from: string;
  readonly to: string;
  readonly undo: boolean;
  readonly undone: boolean;
}
export type CompanyMoveSubject =
  { readonly ask: CompanyMoveAsk } | { readonly undoes: string };

export interface CompanyMoveGateway {
  /** The stock document of the design, by its type; null: none is there. */
  documentType(view: RequestRuntimeView): string | null;
  /** What the design lacks for any move, in words, before a form is filled in;
   * null: nothing. */
  lacks(view: RequestRuntimeView): Promise<string | null>;
  /** The person's companies, when there are two or more and it is open here. */
  companies(view: RequestRuntimeView): Promise<readonly CompanyMoveNamed[]>;
  recent(view: RequestRuntimeView): Promise<readonly CompanyMoveRecent[]>;
  /** Whether a company of the customer follows items in a way of its own. */
  followsApart(view: RequestRuntimeView): Promise<boolean>;
  /** What the form offers and asks: the companies of the person; whether any
   * item may be followed in two ways at all; and whether these two companies
   * follow one of these items so, for a line of it has two numbers. */
  form(
    view: RequestRuntimeView,
    pair: { readonly from: string; readonly to: string },
    items: readonly string[],
  ): Promise<{
    readonly companies: readonly CompanyMoveNamed[];
    readonly byCompany: boolean;
    readonly apart: boolean;
  }>;
  read(view: RequestRuntimeView, moveId: string): Promise<CompanyMoveAnswer>;
  preview(
    view: RequestRuntimeView,
    subject: CompanyMoveSubject,
  ): Promise<CompanyMoveAnswer>;
  /** What this person's press with this key moved already, also when a right
   * went away since; null where it moved nothing. */
  pressed(
    view: RequestRuntimeView,
    requestKey: string,
  ): Promise<CompanyMoveAnswer | null>;
  confirm(
    view: RequestRuntimeView,
    subject: CompanyMoveSubject,
    yes: {
      readonly requestKey: string;
      readonly digest: string;
      readonly token: string;
    },
  ): Promise<CompanyMoveAnswer>;
  /** What a stock document is half of, if anything, and that in words. */
  ofDocument(
    view: RequestRuntimeView,
    entityId: string,
    recordId: string,
  ): Promise<
    | null
    | {
        readonly side: 'from' | 'to';
        readonly undo: boolean;
        readonly sentence: string;
      }
    | {
        readonly moveId: string;
        readonly other: string;
        readonly side: 'from' | 'to';
        readonly undo: boolean;
        readonly sentence: string;
      }
  >;
}
const QUANTITY = /^(?:0|[1-9]\d{0,17})(?:\.\d{1,18})?$/u;
export const COMPANY_MOVE_LINES = 100;
/** The ID the press with this key gives one of the things it makes. */
const pressId = (requestKey: string, name: string) =>
  uuidV5(requestKey, `company-move|${name}`);
/** "5.0" and "5" are one quantity, and one yes. */
const plainQuantity = (typed: string) =>
  typed.replace(/\.0+$|(\.\d*?)0+$/u, '$1');
const LOCK_WAIT_MILLISECONDS = 15_000;

/** One line as the database works with it (`stock_company_move_plan`). */
interface PlanLine {
  readonly line: string;
  readonly item: string;
  readonly unit: string;
  readonly quantity: string;
  /** The number it leaves under. */
  readonly number: string | null;
  /** The number it arrives under, said only where that is another, or none
   * (`stock_company_move_arrives`). */
  readonly arrives?: string | null;
  readonly from: string;
  readonly to: string;
  readonly fromLine: string;
  readonly toLine: string;
  readonly fromMovement?: string;
  readonly toMovement?: string;
  readonly minor?: string | null;
}
interface PlanAccounts {
  readonly stockCode: string;
  readonly stockName: string;
  readonly pairCode: string;
  readonly pairName: string;
}
interface Plan {
  readonly from: string;
  readonly to: string;
  readonly books: boolean;
  readonly lines: readonly PlanLine[];
  readonly withheld: boolean;
  /** Some of these goods went the same way in the last minutes. */
  readonly lately: boolean;
  /** Lines past their last good day that arrive without a number. */
  readonly past?: readonly string[];
  readonly digest: string;
  readonly currency?: string;
  readonly scale?: number;
  readonly amount?: string;
  readonly accounts?: {
    readonly from: PlanAccounts;
    readonly to: PlanAccounts;
  };
}
interface StoredMove {
  readonly move: string;
  readonly from: string;
  readonly to: string;
  readonly fromDocument: string;
  readonly toDocument: string;
  readonly at: string;
  readonly books: boolean;
  readonly undoes: string | null;
  readonly undoneBy: string | null;
  readonly withheld: boolean;
  readonly lines: readonly PlanLine[];
  readonly currency?: string;
  readonly scale?: number;
  readonly amount?: string;
  readonly entries?: { readonly from?: number; readonly to?: number };
}
type StoredAnswer =
  StoredMove | { readonly own: 'from' | 'to'; readonly undo: boolean } | null;

const WENT: CompanyMoveAnswer = { kind: 'went', sentence: COMPANY_MOVE_WENT };
/** Everything one press writes, before it writes. */
interface PreparedMove {
  readonly keys: {
    readonly move: string;
    readonly from: string;
    readonly to: string;
  };
  readonly from: string;
  readonly to: string;
  readonly lines: readonly PlanLine[];
  readonly asked: object;
}
type WrongNumber = NonNullable<
  Extract<CompanyMoveAnswer, { kind: 'refused' }>['at']
>;
/** The number a line says it arrives under, where it is another than the one it
 * leaves under: the form of the stored line. */
const sameArrival = (l: CompanyMoveLineAsk) => {
  const arrives = canonicalStockTrackingNumber(l.arrives ?? '') ?? '';
  return arrives === (canonicalStockTrackingNumber(l.number ?? '') ?? '')
    ? ''
    : arrives;
};

class Refused extends Error {
  constructor(
    code: string,
    /** What it is about, where it is refused before all of it was prepared. */
    readonly about?: PreparedMove,
    readonly at?: WrongNumber,
  ) {
    super(code);
  }
}
/** Ends a rehearsal: everything it wrote is taken back with it. */
class Rehearsed extends Error {}
/** A refusal of the posting, and whose half it was. */
class HalfRefused extends Error {
  constructor(
    readonly company: string,
    readonly posting: InventoryPostingError,
  ) {
    super(posting.message);
  }
}

/** What a line arrives under, as the database reads it. */
const arrivesUnder = (l: PlanLine) =>
  l.arrives === undefined ? l.number : l.arrives;

const money = (minor: string, scale: number) => minorText(BigInt(minor), scale);

export function createCompanyMoveGateway(options: {
  readonly pool: Pool;
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'invoke' | 'previewTaskEligibility'
  >;
  readonly mediation: SemanticOperationMediationAuthority;
  readonly queryGateway: SemanticQueryGateway;
  readonly storage: (releaseId: string) => Promise<{
    readonly target: StorageTargetPayloadV1;
    readonly contentHash: string;
  }>;
  readonly actorIssuer: TrustedActorEnvelopeIssuer;
  /** Without the approval issuer nothing can be booked. */
  readonly approvalPool?: Pool | undefined;
}): CompanyMoveGateway {
  const { pool, operationGateway, mediation, queryGateway } = options;

  const documents = stockAdjustmentDocuments;
  type Documents = StockAdjustmentDocuments;

  const pinned = (view: RequestRuntimeView, docs: Documents) =>
    [
      view.release.releaseId,
      view.pointer.fence,
      view.entryPolicyVersion,
      docs.post.operationId,
      docs.entity,
    ] as const;
  const ask = async <T>(
    view: RequestRuntimeView,
    sql: string,
    parameters: readonly unknown[],
  ): Promise<T> =>
    withTrustedRequestTransaction(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) =>
        (await client.query<{ a: T }>(`SELECT ${sql} AS a`, [...parameters]))
          .rows[0]!.a,
    );

  type Prepared = PreparedMove;
  /** The companies of the person, and in the same breath whether any company
   * follows an item in a way of its own: most never do, and nothing more is
   * asked then. */
  const reach = async (
    view: RequestRuntimeView,
  ): Promise<{
    readonly ids: readonly string[];
    readonly byCompany: boolean;
  }> => {
    const docs = documents(view);
    if (!docs || !options.approvalPool) return { ids: [], byCompany: false };
    const { ids, own } = await ask<{
      readonly ids: readonly string[];
      readonly own: boolean;
    }>(
      view,
      `jsonb_build_object('ids',platform.stock_company_move_companies($1,$2,$3,$4,$5),
        'own',north_star_internal.stock_followed_by_company())`,
      pinned(view, docs),
    );
    const may: string[] = [];
    for (const id of ids)
      if (
        (await operationGateway.previewTaskEligibility(
          view,
          [docs.create, docs.createLine, docs.post.operationId],
          id,
        )) === 'eligible'
      )
        may.push(id);
    return { ids: may.length > 1 ? may : [], byCompany: own };
  };
  const companyIds = async (view: RequestRuntimeView) =>
    (await reach(view)).ids;
  const companyNames = async (
    view: RequestRuntimeView,
    ns: string,
    ids: readonly string[],
  ) => {
    const names = await readRecordLabels(
      queryGateway,
      view,
      `${ns}:entity.legal_entity`,
      ids,
      '',
      true,
    );
    return (id: string): CompanyMoveNamed => ({
      id,
      name:
        names.get(id) === UNOPENABLE_RECORD
          ? 'the other company'
          : (names.get(id) ?? 'the other company'),
    });
  };

  const storageOf = (view: RequestRuntimeView) => async () =>
    (await options.storage(view.release.releaseId)).target;
  /** How each of the two follows these items; null: every company alike. */
  const followedIn = (
    view: RequestRuntimeView,
    move: {
      readonly from: string;
      readonly to: string;
      readonly lines: readonly { readonly item: string }[];
    },
    byCompany: boolean,
  ): Promise<FollowedInBoth | null> =>
    byCompany
      ? companyMoveFollowed.of(pool, view, storageOf(view), move, [
          ...new Set(move.lines.map(({ item }) => item)),
        ])
      : Promise.resolve(null);

  /** What is asked, with the IDs the press will give everything it makes. */
  const prepare = async (
    view: RequestRuntimeView,
    docs: Documents,
    subject: CompanyMoveSubject,
    requestKey: string,
  ): Promise<Prepared> => {
    const id = (name: string) => pressId(requestKey, name);
    // Cents are shared out by the order of these IDs: they stand in the order of
    // the lines, so that every look and the yes share them out alike.
    const inOrder = (side: string, count: number) =>
      Array.from({ length: count }, (_, at) =>
        id(`${side} ${String(at)}`),
      ).sort();
    const lineIds = (count: number) => {
      const [out, into] = [inOrder('from', count), inOrder('to', count)];
      return (at: number) => ({ fromLine: out[at]!, toLine: into[at]! });
    };
    const keys = {
      move: id('move'),
      from: id('from document'),
      to: id('to document'),
    };
    if ('undoes' in subject) {
      const stored = WHOLE_ID.test(subject.undoes)
        ? await ask<StoredAnswer>(
            view,
            'platform.stock_company_move_read($1,$2,$3,$4,$5,$6,NULL)',
            [...pinned(view, docs), subject.undoes],
          )
        : null;
      if (!stored || !('move' in stored))
        throw new Refused('companyMove.unavailable');
      const byCompany = await admitted(view, docs, stored);
      const idsAt = lineIds(stored.lines.length);
      const back: Prepared = {
        keys,
        from: stored.to,
        to: stored.from,
        lines: stored.lines.map((l, at) => ({
          ...l,
          // It leaves under the number it arrived under.
          number: arrivesUnder(l),
          ...(l.arrives !== undefined && { arrives: l.number }),
          from: l.to,
          to: l.from,
          ...idsAt(at),
        })),
        asked: {
          undoes: stored.move,
          lines: stored.lines.map(({ line }, at) => ({
            line,
            ...idsAt(at),
          })),
        },
      };
      // A company that began or stopped following since keeps these goods in
      // another way now: they no longer go back as they came.
      const followed = await followedIn(view, back, byCompany);
      // The move holds a millisecond instant. Its stored JSON includes the
      // database's offset, while a change of tracking is read in UTC.
      const movedAt = new Date(stored.at).toISOString();
      for (const l of back.lines) {
        const how = followed?.get(l.item);
        if (!how) continue;
        for (const [side, number] of [
          ['from', l.number],
          ['to', arrivesUnder(l)],
        ] as const)
          if (
            recordedBefore(movedAt, how[side].since) ||
            (how[side].mode === 'none') !== (number === null)
          )
            throw new Refused(
              `companyMove.followedSince: ${side} ${l.line}`,
              back,
            );
      }
      return back;
    }
    const { ask: a } = subject;
    if (
      ![a.from, a.to, a.fromPlace, a.toPlace].every((v) => WHOLE_ID.test(v)) ||
      !a.lines.length ||
      a.lines.length > COMPANY_MOVE_LINES ||
      a.lines.some(
        (l) =>
          !WHOLE_ID.test(l.item) ||
          !QUANTITY.test(l.quantity) ||
          /^0(?:\.0+)?$/u.test(l.quantity),
      )
    )
      throw new Refused('companyMove.invalid');
    if (a.from === a.to) throw new Refused('companyMove.sameCompany');
    // Before anything else is read, so that every answer to a person without
    // both rights is the same one.
    const byCompany = await admitted(view, docs, a);
    const units = new Map<string, string>();
    for (const item of new Set(a.lines.map((l) => l.item))) {
      const read = await queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: getOf(`${docs.ns}:entity.item`),
        arguments: { recordId: item, includeArchived: false },
      });
      const unit = read.records[0]?.values[`${docs.ns}:field.item_base_unit`];
      if (typeof unit !== 'string' || !unit)
        throw new Refused('companyMove.invalid');
      units.set(item, unit);
    }
    const idsAt = lineIds(a.lines.length);
    const followed = await followedIn(view, a, byCompany);
    let wrong: { readonly says: string; readonly at: WrongNumber } | null =
      null;
    const lines: PlanLine[] = a.lines.map((l, index) => {
      const line = String(index + 1);
      const numbers = numbersOf(l, followed?.get(l.item));
      if ('wrong' in numbers)
        wrong ??= {
          says: `companyMove.number: ${numbers.side} ${numbers.wrong} ${line}`,
          at: { line: index, side: numbers.side },
        };
      return {
        line,
        item: l.item,
        unit: units.get(l.item)!,
        quantity: plainQuantity(l.quantity),
        ...('wrong' in numbers ? { number: null } : numbers),
        from: a.fromPlace,
        to: a.toPlace,
        ...idsAt(index),
      };
    });
    const asks: Prepared = {
      keys,
      from: a.from,
      to: a.to,
      lines,
      asked: { from: a.from, to: a.to, lines },
    };
    const { says, at } =
      (wrong as { readonly says: string; readonly at: WrongNumber } | null) ??
      {};
    if (says) throw new Refused(says, asks, at);
    return asks;
  };

  /** Both documents made and posted, or a rehearsal of it that writes nothing. */
  const perform = async (
    view: RequestRuntimeView,
    docs: Documents,
    prepared: Prepared,
    digest: string,
    confirmation: string | null,
  ): Promise<void> => {
    const context = trustedContextForRequestRuntimeView(view);
    const { target, contentHash } = await options.storage(
      view.release.releaseId,
    );
    const issuer = options.approvalPool;
    if (!issuer) throw new Refused('companyMove.unavailable');
    const kernel = new PostgresInventoryPostingService(
      pool,
      {
        capabilityId: INVENTORY_POSTING_CAPABILITY_ID,
        capabilityVersion: INVENTORY_POSTING_CAPABILITY_VERSION,
        dependencySetRoot: INVENTORY_POSTING_DEPENDENCY_SET_ROOT,
        releaseContentHash: view.release.contentHash,
        releaseId: view.release.releaseId,
        releaseOperations: view.projections.operation.payload,
        storageTarget: target,
        storageTargetContentHash: contentHash,
      },
      { currentInstant: () => new Date().toISOString() },
    );
    const { keys } = prepared;
    const identities: ScopedStockIdentityV1[] = prepared.lines.flatMap((l) =>
      [[prepared.from, l.from] as const, [prepared.to, l.to] as const].map(
        ([legalEntityId, locationId]) => ({
          tenantId: context.tenantId,
          environmentId: context.environmentId,
          legalEntityId,
          itemId: l.item,
          locationId,
        }),
      ),
    );
    const reason = {
      code: 'RELOCATION',
      narrative:
        'undoes' in prepared.asked
          ? 'Move between companies taken back'
          : 'Moved between companies',
    };
    const press = stockAdjustmentPress(
      {
        operationGateway,
        mediation,
        actorIssuer: options.actorIssuer,
        refused: () => new Refused('companyMove.unavailable'),
      },
      view,
      docs,
    );
    /** One company's document, goods out or in. */
    const documentOf = (at: string, out: boolean): StockAdjustment => ({
      company: out ? prepared.from : prepared.to,
      document: out ? keys.from : keys.to,
      at,
      reason,
      press: 'company-move',
      lines: prepared.lines.map((l) => ({
        recordId: out ? l.fromLine : l.toLine,
        line: l.line,
        itemId: l.item,
        locationId: out ? l.from : l.to,
        unitId: l.unit,
        quantity: `${out ? '-' : ''}${l.quantity}`,
        number: out ? l.number : arrivesUnder(l),
      })),
    });
    const half = (client: PoolClient, plan: Plan, at: string, out: boolean) =>
      press
        .post(
          kernel,
          documentOf(at, out),
          {
            moveId: keys.move,
            takesBack: new Map(
              plan.lines.flatMap((l) => {
                const back = out ? l.fromMovement : l.toMovement;
                return back ? [[l.line, back] as const] : [];
              }),
            ),
            checkOnly: confirmation === null,
          },
          plan.books
            ? {
                issuer,
                ...(confirmation !== null && { confirmationId: confirmation }),
              }
            : null,
          { client, identities },
        )
        .catch((error: unknown) => {
          const refused = translateInventoryPostingError(error);
          throw refused instanceof InventoryPostingError
            ? new HalfRefused(out ? plan.from : plan.to, refused)
            : refused;
        });
    await writeTogether(pool, context, async (client) => {
      await client.query("SELECT set_config('lock_timeout',$1,true)", [
        `${String(LOCK_WAIT_MILLISECONDS)}ms`,
      ]);
      await acquireStockIdentityLocks(client, identities);
      const asked = [...pinned(view, docs), JSON.stringify(prepared.asked)];
      const { rows: held } = await client.query<{
        held: { readonly at: string; readonly replayed: boolean };
      }>(
        'SELECT platform.stock_company_move_hold($1,$2,$3,$4,$5,$6::jsonb,$7) AS held',
        [...asked, keys.move],
      );
      const { at, replayed } = held[0]!.held;
      if (replayed) return;
      const outFirst = prepared.from < prepared.to;
      // Both drafts, then every lock the two postings wait for, then the
      // postings: the first movement holds up the whole environment.
      await press.draft(documentOf(at, outFirst));
      await press.draft(documentOf(at, !outFirst));
      const { rows } = await client.query<{ plan: Plan }>(
        'SELECT platform.stock_company_move_begin($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11) AS plan',
        [...asked, keys.move, keys.from, keys.to, digest, at],
      );
      const { plan } = rows[0]!;
      await half(client, plan, at, outFirst);
      await half(client, plan, at, !outFirst);
      if (confirmation === null) throw new Rehearsed();
    });
  };

  /** The name of everything on the lines, as this person's own reads give it. */
  const naming = async (
    view: RequestRuntimeView,
    ns: string,
    lines: readonly PlanLine[],
  ) => {
    const item = productNames({ queryGateway }, view, `${ns}:entity.item`);
    const place = placeNames({ queryGateway }, view, `${ns}:entity.item`);
    const names = new Map<string, string>();
    for (const l of lines) {
      if (!names.has(l.item)) names.set(l.item, await item(l.item));
      for (const id of [l.from, l.to])
        if (!names.has(id)) names.set(id, await place(id));
    }
    return (id: string): CompanyMoveNamed => ({
      id,
      name: names.get(id) ?? 'a record you cannot open',
    });
  };
  /** "Rose candle L-1 (M-4 in RENTAL)": by both numbers, where it has two. */
  const calledOf = (thing: string, l: PlanLine, to: string) =>
    `${thing}${l.number === null ? '' : ` ${l.number}`}${l.arrives ? ` (${l.arrives} in ${to})` : ''}`;
  const shownLines = (
    lines: readonly PlanLine[],
    name: (id: string) => CompanyMoveNamed,
    scale: number | undefined,
  ): readonly CompanyMoveLine[] =>
    lines.map((l) => ({
      item: name(l.item),
      quantity: l.quantity,
      unit: l.unit,
      number: l.number,
      arrives: arrivesUnder(l),
      fromPlace: name(l.from),
      toPlace: name(l.to),
      cost:
        typeof l.minor === 'string' && scale !== undefined
          ? money(l.minor, scale)
          : null,
    }));

  const refusal = async (
    view: RequestRuntimeView,
    docs: Documents,
    preparing: Prepared | null,
    error: unknown,
  ): Promise<CompanyMoveAnswer> => {
    const prepared =
      preparing ?? (error instanceof Refused ? (error.about ?? null) : null);
    // A wait that ran out or a lost connection is no refusal: another press of
    // the same form may still go through. Whoever asked says what is known.
    const fault = error instanceof HalfRefused ? error.posting : error;
    if (uncertainFailure(fault)) throw fault;
    const message = error instanceof Error ? error.message : '';
    const said = (
      sentence: string,
      reason: 'notAllowed' | 'changed' | 'refused' = 'refused',
    ): CompanyMoveAnswer => ({
      kind: 'refused',
      reason,
      sentence,
      ...(error instanceof Refused && error.at && { at: error.at }),
    });
    if (
      error instanceof SemanticQueryPolicyDeniedError ||
      error instanceof SemanticOperationPolicyDeniedError
    )
      return said(COMPANY_MOVE_UNAVAILABLE, 'notAllowed');
    // Before both rights are proved no company is named.
    const own = prepared ? await companyIds(view) : [];
    const known =
      prepared && own.includes(prepared.from) && own.includes(prepared.to);
    const company = known
      ? await companyNames(view, docs.ns, [prepared.from, prepared.to])
      : (id: string) => ({ id, name: 'one of the companies' });
    const name = known
      ? await naming(view, docs.ns, prepared.lines)
      : (id: string) => ({ id, name: 'a product' });
    const names: CompanyMoveNames = {
      from: company(prepared?.from ?? '').name,
      to: company(prepared?.to ?? '').name,
      line: (line) => {
        const l = prepared?.lines.find((one) => one.line === line);
        return l && known
          ? calledOf(name(l.item).name, l, company(prepared.to).name)
          : 'A product';
      },
    };
    const sentence = companyMoveSentence(message, names);
    if (sentence)
      return said(
        sentence,
        /^companyMove\.(?:unavailable|notOpen)\b/u.test(message)
          ? 'notAllowed'
          : /^companyMove\.changed\b/u.test(message)
            ? 'changed'
            : 'refused',
      );
    // Asked again at commit, where no half is left to say it.
    const late = translateInventoryPostingError(error);
    if (
      late instanceof InventoryPostingError &&
      late.code === BOOKED_STOCK_CODE
    )
      return said(late.message.slice(late.code.length + 2));
    if (error instanceof HalfRefused) {
      const { posting } = error;
      const { itemId, locationId, trackingNumber } = posting.details;
      // Booked stock and the books have words of their own already.
      if (
        [BOOKED_STOCK_CODE, 'INVENTORY_STOCK_ACCOUNTING_REFUSED'].includes(
          posting.code,
        )
      )
        return said(posting.message.slice(posting.code.length + 2));
      const at = {
        company: company(error.company).name,
        thing: `${itemId ? name(itemId).name : 'One of these products'}${trackingNumber ? ` ${trackingNumber}` : ''}`,
        place: locationId ? name(locationId).name : 'this place',
      };
      const words = companyMoveStockSentence(
        posting.code,
        names,
        at,
        !!prepared && 'undoes' in prepared.asked,
      );
      return said(
        posting.code === HELD_FOR_SOMEBODY
          ? words.replace(
              'held for somebody',
              `held for ${reservedForWords(await reservedFor(queryGateway, view, error.company, posting))}`,
            )
          : words,
      );
    }
    throw error;
  };

  const token = (
    docs: Documents,
    prepared: Prepared,
    digest: string,
  ): ImmutableJsonValue => ({
    // Bound to what was read, never to the form it is said on.
    recordId: uuidV5(prepared.from, `company-move|${digest}`),
    expectedRevision: 1,
    arguments: {
      companyMove: digest,
      from: prepared.from,
      to: prepared.to,
      entity: docs.entity,
    },
  });

  const read = async (
    view: RequestRuntimeView,
    moveId: string,
  ): Promise<CompanyMoveAnswer> => {
    const docs = documents(view);
    const none: CompanyMoveAnswer = {
      kind: 'refused',
      reason: 'notAllowed',
      sentence: 'This move does not exist, or you cannot open it.',
    };
    if (!docs || !WHOLE_ID.test(moveId)) return none;
    const stored = await ask<StoredAnswer>(
      view,
      'platform.stock_company_move_read($1,$2,$3,$4,$5,$6,NULL)',
      [...pinned(view, docs), moveId],
    );
    if (!stored || !('move' in stored)) return none;
    const company = await companyNames(view, docs.ns, [stored.from, stored.to]);
    const name = await naming(view, docs.ns, stored.lines);
    return {
      kind: 'moved',
      moveId: stored.move,
      at: stored.at,
      from: company(stored.from),
      to: company(stored.to),
      lines: shownLines(stored.lines, name, stored.scale),
      books: stored.books,
      withheld: stored.withheld,
      undo: stored.undoes !== null,
      total:
        stored.amount !== undefined && stored.scale !== undefined
          ? `${stored.currency ?? ''} ${money(stored.amount, stored.scale)}`
          : null,
      fromDocument: stored.fromDocument,
      toDocument: stored.toDocument,
      documentEntity: docs.entity,
      entryNumbers: {
        from: stored.entries?.from ?? null,
        to: stored.entries?.to ?? null,
      },
      undoes: stored.undoes,
      undoneBy: stored.undoneBy,
    };
  };

  /** The rights of the gateway itself, asked in both companies every time. */
  /**
   * What a press with this key moved already, or null. The read asks both
   * rights first; a key that moved something else answers nothing here.
   */
  const pressed = async (
    view: RequestRuntimeView,
    docs: Documents,
    subject: CompanyMoveSubject,
    requestKey: string,
  ): Promise<CompanyMoveAnswer | null> => {
    const move = pressId(requestKey, 'move');
    if (!(await didMove(view, move))) return null;
    const stored = await ask<StoredAnswer>(
      view,
      'platform.stock_company_move_read($1,$2,$3,$4,$5,$6,NULL)',
      [...pinned(view, docs), move],
    );
    // A right went away since: that it went is still told, and nothing more.
    if (!stored || !('move' in stored)) return WENT;
    const same =
      'undoes' in subject
        ? stored.undoes === subject.undoes
        : stored.undoes === null &&
          JSON.stringify([
            stored.from,
            stored.to,
            stored.lines.map((l) => [
              l.item,
              l.quantity,
              l.number ?? '',
              // Without a word of its own it arrives as it left.
              l.arrives ?? '',
              l.from,
              l.to,
            ]),
          ]) ===
            JSON.stringify([
              subject.ask.from,
              subject.ask.to,
              subject.ask.lines.map((l) => [
                l.item,
                plainQuantity(l.quantity),
                canonicalStockTrackingNumber(l.number ?? '') ?? '',
                sameArrival(l),
                subject.ask.fromPlace,
                subject.ask.toPlace,
              ]),
            ]);
    return same ? shownOrWent(view, move) : null;
  };
  /** This person's own press made this move; no right is asked for that. */
  const didMove = (view: RequestRuntimeView, move: string) =>
    ask<boolean>(view, 'platform.stock_company_move_did($1)', [move]);
  /** It stands, whatever becomes of the reading of it. */
  const shownOrWent = async (view: RequestRuntimeView, move: string) => {
    const moved = await read(view, move).catch(() => null);
    return moved?.kind === 'moved' ? moved : WENT;
  };

  /** The person's yes to exactly what was read; one that ran out is read again. */
  const granted = async (
    view: RequestRuntimeView,
    docs: Documents,
    prepared: Prepared,
    yes: { readonly digest: string; readonly token: string },
  ) => {
    try {
      await mediation.resolveConfirmationGrant(view, yes.token);
      return mediation.assertConfirmationGrant(
        view,
        docs.post,
        token(docs, prepared, yes.digest),
        yes.token,
      );
    } catch (error) {
      if (error instanceof SemanticOperationConfirmationGrantError)
        throw new Refused('companyMove.changed');
      throw error;
    }
  };

  const admitted = async (
    view: RequestRuntimeView,
    docs: Documents,
    pair: { readonly from: string; readonly to: string },
  ): Promise<boolean> => {
    const { ids: own, byCompany } = await reach(view);
    if (!own.includes(pair.from) || !own.includes(pair.to))
      throw new Refused('companyMove.unavailable');
    if (requiresIssueReview(view, docs.post.operationId))
      throw new Refused('companyMove.reviewed');
    if (await withoutAction(view))
      throw new Refused('companyMove.noStockAction');
    return byCompany;
  };
  /** The release names the quantity of a movement only while a document of the
   * design posts stock (0413 `stock_quantity_column`). */
  const withoutAction = async (view: RequestRuntimeView) => {
    const { target } = await options.storage(view.release.releaseId);
    const facts = target.entities.find((e) => e.factStorage)?.factStorage;
    return !facts?.fieldColumns.quantityDelta;
  };

  /** These companies of the person by their names, in the order of those. */
  const named = async (view: RequestRuntimeView, ids: readonly string[]) => {
    const docs = documents(view);
    if (!docs || !ids.length) return [];
    const company = await companyNames(view, docs.ns, ids);
    return ids
      .map(company)
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  };

  return Object.freeze({
    companies: async (view) => named(view, await companyIds(view)),
    followsApart: (view) => companyMoveFollowed.anyApart(pool, view),
    async form(view, { from, to }, items) {
      const { ids, byCompany } = await reach(view);
      const known = [...new Set(items)].filter((item) => WHOLE_ID.test(item));
      // How a company follows an item is told only to who holds both.
      const both = from !== to && ids.includes(from) && ids.includes(to);
      const followed =
        byCompany && both && known.length
          ? await companyMoveFollowed.of(
              pool,
              view,
              storageOf(view),
              { from, to },
              known,
            )
          : null;
      return {
        companies: await named(view, ids),
        byCompany,
        apart: [...(followed?.values() ?? [])].some(
          (how) => how.from.mode !== how.to.mode,
        ),
      };
    },
    documentType: (view) => documents(view)?.entity ?? null,
    lacks: async (view) =>
      (await withoutAction(view)) ? COMPANY_MOVE_NO_ACTION : null,
    async pressed(view, requestKey) {
      if (!WHOLE_ID.test(requestKey)) return null;
      const move = pressId(requestKey, 'move');
      return (await didMove(view, move)) ? shownOrWent(view, move) : null;
    },
    async recent(view) {
      const docs = documents(view);
      if (!docs) return [];
      const ids = await ask<readonly string[]>(
        view,
        'platform.stock_company_moves_recent($1,$2,$3,$4,$5)',
        pinned(view, docs),
      );
      const moves: StoredMove[] = [];
      for (const id of ids) {
        const one = await ask<StoredAnswer>(
          view,
          'platform.stock_company_move_read($1,$2,$3,$4,$5,$6,NULL)',
          [...pinned(view, docs), id],
        );
        if (one && 'move' in one) moves.push(one);
      }
      if (!moves.length) return [];
      const company = await companyNames(view, docs.ns, [
        ...new Set(moves.flatMap((m) => [m.from, m.to])),
      ]);
      return moves.map((m) => ({
        moveId: m.move,
        at: m.at,
        from: company(m.from).name,
        to: company(m.to).name,
        undo: m.undoes !== null,
        undone: m.undoneBy !== null,
      }));
    },
    read,
    async preview(view, subject) {
      const docs = documents(view);
      if (!docs)
        return {
          kind: 'refused',
          reason: 'notAllowed',
          sentence: COMPANY_MOVE_UNAVAILABLE,
        };
      let prepared: Prepared | null = null;
      try {
        prepared = await prepare(view, docs, subject, randomUUID());
        const plan = await ask<Plan>(
          view,
          'platform.stock_company_move_review($1,$2,$3,$4,$5,$6::jsonb)',
          [...pinned(view, docs), JSON.stringify(prepared.asked)],
        );
        // Every check of both postings, in a transaction that is taken back:
        // what is held, booked, short or closed is said before the yes.
        await perform(view, docs, prepared, plan.digest, null).catch(
          (error: unknown) => {
            if (!(error instanceof Rehearsed)) throw error;
          },
        );
        const company = await companyNames(view, docs.ns, [plan.from, plan.to]);
        const name = await naming(view, docs.ns, plan.lines);
        const amount =
          plan.amount !== undefined && plan.scale !== undefined
            ? money(plan.amount, plan.scale)
            : null;
        const total =
          amount === null ? null : `${plan.currency ?? ''} ${amount}`;
        const undo = 'undoes' in prepared.asked;
        const stock = (a: PlanAccounts) => `${a.stockCode} ${a.stockName}`;
        const pair = (a: PlanAccounts) => `${a.pairCode} ${a.pairName}`;
        const post = docs.post.operationId;
        const bound = token(docs, prepared, plan.digest);
        return {
          kind: 'preview',
          from: company(plan.from),
          to: company(plan.to),
          lines: shownLines(plan.lines, name, plan.scale),
          books: plan.books,
          withheld: plan.withheld,
          undo,
          total,
          told: companyMoveTold({
            from: company(plan.from).name,
            to: company(plan.to).name,
            books: plan.books,
            undo,
            total,
            lately: plan.lately,
            without: plan.lines
              .filter((l) => l.number !== null && arrivesUnder(l) === null)
              .map((l) => `${name(l.item).name} ${l.number!}`),
            past: plan.lines
              .filter((l) => plan.past?.includes(l.line))
              .map((l) => `${name(l.item).name} ${l.number!}`),
          }),
          entries: plan.accounts
            ? {
                from: [
                  { side: 'debit', account: pair(plan.accounts.from), amount },
                  {
                    side: 'credit',
                    account: stock(plan.accounts.from),
                    amount,
                  },
                ],
                to: [
                  { side: 'debit', account: stock(plan.accounts.to), amount },
                  { side: 'credit', account: pair(plan.accounts.to), amount },
                ],
              }
            : null,
          digest: plan.digest,
          grant: () => mediation.issueOrdinaryGrant(view, post, bound),
        };
      } catch (error) {
        return refusal(view, docs, prepared, error);
      }
    },
    async confirm(view, subject, yes) {
      const docs = documents(view);
      if (!docs || !WHOLE_ID.test(yes.requestKey))
        return {
          kind: 'refused',
          reason: 'notAllowed',
          sentence: COMPANY_MOVE_UNAVAILABLE,
        };
      let prepared: Prepared | null = null;
      try {
        // An answer that was lost is given again: what this very press moved
        // stands, whatever became of the yes, the goods or the opening since.
        const before = await pressed(view, docs, subject, yes.requestKey);
        if (before) return before;
        prepared = await prepare(view, docs, subject, yes.requestKey);
        const confirmed = await granted(view, docs, prepared, yes);
        await perform(
          view,
          docs,
          prepared,
          yes.digest,
          confirmed ?? prepared.keys.move,
        );
      } catch (error) {
        return refusal(view, docs, prepared, error);
      }
      return shownOrWent(view, prepared.keys.move);
    },
    async ofDocument(view, entityId, recordId) {
      const docs = documents(view);
      if (!docs || entityId !== docs.entity || !WHOLE_ID.test(recordId))
        return null;
      const stored = await ask<StoredAnswer>(
        view,
        'platform.stock_company_move_read($1,$2,$3,$4,$5,NULL,$6)',
        [...pinned(view, docs), recordId],
      );
      if (!stored) return null;
      if ('own' in stored)
        return {
          side: stored.own,
          undo: stored.undo,
          sentence: companyMoveHalfSaid(stored.own, stored.undo, null),
        };
      const side = stored.fromDocument === recordId ? 'from' : 'to';
      const other = side === 'from' ? stored.to : stored.from;
      const { name } = (await companyNames(view, docs.ns, [other]))(other);
      const undo = stored.undoes !== null;
      return {
        moveId: stored.move,
        other: name,
        side,
        undo,
        sentence: companyMoveHalfSaid(side, undo, name),
      };
    },
  } satisfies CompanyMoveGateway);
}
