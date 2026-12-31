/**
 * BANK-MATCH-1, slice 2: what the finder is asked for one line of a statement. Beside the
 * open entries of its account these are open papers nobody made a payment for yet: documents
 * of any type, owed to the company where money came in and by it where money went out, that
 * a released payment of the same company can be used on. It knows such a type by what it is
 * made of, never by its name, and reads only what this person may read whole.
 * Slice 3: and the same money the other way round, on another own account of the company or
 * of another own company, as the ledger tells it.
 */
import type { Pool, PoolClient } from 'pg';

import type { AmountMatching } from '../../canonical-model/src/amount-matching.js';
import {
  MATCHING_DAYS_AFTER,
  MATCHING_DAYS_BEFORE,
  MATCHING_PAPER_DAYS_AFTER,
  MATCHING_PAPER_DAYS_BEFORE,
} from '../../canonical-model/src/amount-matching.js';
import {
  isOpenItemIssue,
  type OpenItemTypeBinding,
} from '../../canonical-model/src/open-item.js';
import { LEDGER_CASH_ROLE } from '../../canonical-model/src/settling-document.js';
import { isWriteOff } from '../../canonical-model/src/write-off.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  findParts,
  type Found,
  type OpenAmount,
} from '../../canonical-model/src/find-parts.js';
import {
  ASK_ALWAYS,
  type MatchRule,
} from '../../canonical-model/src/match-rule.js';
import {
  trustedContextForRequestRuntimeView,
  type CurrentPolicyGateway,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  fieldsHiddenFromRoles,
  mayReadType,
  ownRecordsFor,
} from '../../runtime/src/role-reads.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { storageOf } from './charge-so-far.js';
import { fieldOf, queryOf } from './line-stock-position-read.js';
import { LineStockStorage } from './line-stock-guard.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { recordLabelFields } from './record-labels.js';
import { withTrustedRequestRead } from './request-context.js';

/** One kind of payment, and the types of papers it is used on. */
export interface PayingShape {
  readonly pays: OpenItemTypeBinding;
  readonly opens: readonly {
    readonly item: OpenItemTypeBinding;
    readonly apply: string;
    readonly unapply: string | null;
    /** Where a use of it stands: its type, and its two ends. */
    readonly use: {
      readonly entityId: string;
      readonly sourceRelationId: string;
      readonly targetRelationId: string;
      readonly amountFieldId: string;
    };
  }[];
  readonly partyEntityId: string;
  readonly create: string;
  readonly issue: string;
  readonly void: string | null;
}

/** An open paper as it stands now; amounts in minor units of its currency. */
export interface OpenPaper {
  readonly entityId: string;
  readonly recordId: string;
  readonly revision: number;
  readonly partyId: string;
  readonly party: string;
  readonly number: string;
  readonly day: string;
  readonly left: bigint;
  /** What came for it online and is not booked yet, as an amount; else nothing. */
  readonly came?: string | null;
}

/** The nearest that are asked about; more than these is said, and is never exact. */
export const PAPERS_READ = 400;

/** Whether a record of the type needs something that no press of this could fill in. */
function asksMore(
  target: StorageTargetPayloadV1,
  { entityId, ...item }: OpenItemTypeBinding,
): boolean {
  const filled = new Set<string | undefined>([
    fieldOf(entityId, 'name'),
    item.currencyFieldId,
    item.posting?.documentDateFieldId,
    item.amountFieldId,
    item.counterpartyRelationId,
  ]);
  return (
    target.entities
      .find((one) => one.entityId === entityId)!
      .columns.some(
        (one) =>
          one.fieldContract.required &&
          !filled.has(one.canonicalFieldId) &&
          // Its stage, which its own engine keeps.
          !one.canonicalFieldId.includes(':derived_state_field.'),
      ) ||
    target.relations.some(
      (one) =>
        one.sourceEntityId === entityId &&
        !one.relationColumn.nullable &&
        !filled.has(one.relationId),
    )
  );
}

/** A type of papers that is paid, but by no payment that a press can fill in whole. */
interface NotOffered {
  readonly item: OpenItemTypeBinding;
  readonly partyEntityId: string;
}

/**
 * The payments a press can fill in whole, for money that comes in or goes out. A paper that
 * two kinds of payment settle belongs to the first by name, so it is offered once.
 */
export const payingShapes = (
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
  into: boolean,
  /** Where the payment stands until it is used up: on a bank account, or not banked yet. */
  role: string = LEDGER_CASH_ROLE,
): readonly PayingShape[] => payingOf(view, target, into, role).shapes;

function payingOf(
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
  into: boolean,
  role: string = LEDGER_CASH_ROLE,
): {
  readonly shapes: readonly PayingShape[];
  readonly notOffered: readonly NotOffered[];
} {
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).filter((op) => op.lifecycle === 'active');
  const items = catalog.flatMap((op) =>
    'openItem' in op && op.openItem
      ? [{ operationId: op.operationId, binding: op.openItem }]
      : [],
  );
  const applies = items.flatMap(({ operationId, binding }) =>
    binding.bindingVersion === 'openItem.apply/v1' &&
    binding.source.direction === (into ? 'receivable' : 'payable') &&
    binding.source.side === 'credit' &&
    binding.target.side === 'debit' &&
    binding.source.credits === undefined &&
    binding.source.heldAs === undefined &&
    !isWriteOff(binding.source)
      ? [{ operationId, binding }]
      : [],
  );
  // As its own Issue has it: with the field of its day.
  const issued = (paper: OpenItemTypeBinding): OpenItemTypeBinding => {
    const own = items.find(
      ({ binding }) =>
        isOpenItemIssue(binding) && binding.item.entityId === paper.entityId,
    );
    return own && isOpenItemIssue(own.binding) ? own.binding.item : paper;
  };
  const taken = new Set<string>();
  const shapes = [
    ...new Set(applies.map(({ binding }) => binding.source.entityId)),
  ]
    .sort()
    .flatMap((entityId): PayingShape[] => {
      const issue = items.find(
        ({ binding }) =>
          isOpenItemIssue(binding) && binding.item.entityId === entityId,
      );
      const pays =
        issue && isOpenItemIssue(issue.binding)
          ? issue.binding.item
          : undefined;
      const create = catalog.find(
        (op) =>
          op.effect.kind === 'createRecordEffect' &&
          op.effect.entity.targetId === entityId,
      );
      const party = target.relations.find(
        (r) => r.relationId === pays?.counterpartyRelationId,
      );
      if (
        !issue ||
        !pays?.amountFieldId ||
        !pays.posting?.counterRole.allowedRoleIds.includes(role) ||
        !create ||
        !party ||
        asksMore(target, pays)
      )
        return [];
      const opens = applies.flatMap(({ operationId, binding }) => {
        const paper = binding.target;
        if (
          binding.source.entityId !== entityId ||
          paper.scale !== pays.scale ||
          taken.has(paper.entityId)
        )
          return [];
        taken.add(paper.entityId);
        const { application } = binding;
        return [
          {
            item: issued(paper),
            apply: operationId,
            unapply:
              items.find(
                (one) =>
                  one.binding.bindingVersion === 'openItem.unapply/v1' &&
                  one.binding.application.entityId === application.entityId,
              )?.operationId ?? null,
            use: {
              entityId: application.entityId,
              sourceRelationId: application.sourceRelationId,
              targetRelationId: application.targetRelationId,
              amountFieldId: application.amountFieldId,
            },
          },
        ];
      });
      return opens.length
        ? [
            {
              pays,
              opens,
              partyEntityId: party.targetEntityId,
              create: create.operationId,
              issue: issue.operationId,
              void:
                items.find(
                  ({ binding }) =>
                    binding.bindingVersion === 'openItem.void/v1' &&
                    binding.item.entityId === entityId,
                )?.operationId ?? null,
            },
          ]
        : [];
    });
  const notOffered = [
    ...new Map(
      applies.map(({ binding: { target: paper } }) => [paper.entityId, paper]),
    ).values(),
  ].flatMap((paper): NotOffered[] => {
    const party = target.relations.find(
      (r) => r.relationId === paper.counterpartyRelationId,
    );
    return party && !taken.has(paper.entityId)
      ? [{ item: issued(paper), partyEntityId: party.targetEntityId }]
      : [];
  });
  return { shapes, notOffered };
}

/** Whether this person reads all papers of these types, whose they are, and the names. */
export async function readsPapers(
  policy: CurrentPolicyGateway,
  queries: Pick<SemanticQueryGateway, 'authorizeWholeTypes'>,
  view: RequestRuntimeView,
  company: string,
  items: readonly OpenItemTypeBinding[],
  partyEntityId: string,
): Promise<boolean> {
  if (!items.length) return false;
  const whole = await queries.authorizeWholeTypes(
    view as Parameters<typeof queries.authorizeWholeTypes>[0],
    items.map(({ entityId }) => ({ entityId, queryId: queryOf(entityId) })),
    company,
  );
  if (!whole) return false;
  const name = recordLabelFields(view, partyEntityId).title;
  const hidden = await fieldsHiddenFromRoles(
    policy,
    view,
    [
      ...(name ? [name] : []),
      ...items.flatMap((item) => [
        item.counterpartyRelationId,
        item.currencyFieldId,
        item.numberFieldId,
        item.balanceFieldId,
        item.stateFieldId,
        // The form shows it, and the days are counted from it.
        ...(item.posting ? [item.posting.documentDateFieldId] : []),
      ]),
    ],
    [company],
  );
  return (
    name !== undefined &&
    !hidden.length &&
    (await mayReadType(policy, view, partyEntityId, [company])) &&
    !(await ownRecordsFor(policy, view, [company])).has(partyEntityId)
  );
}

/** Papers of these types in one company and currency: those still open, the nearest to a day
 * first, or exactly the named ones, open or not. Under the module's role. */
export async function readPapers(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  {
    items,
    partyEntityId,
    nameFieldId,
  }: {
    readonly items: readonly OpenItemTypeBinding[];
    readonly partyEntityId: string;
    readonly nameFieldId: string;
  },
  company: string,
  wanted:
    | {
        readonly currency: string;
        readonly minorUnit: number;
        readonly near: string;
        /** So many at once; one more says that there are more. */
        readonly most?: number;
      }
    | { readonly only: readonly string[]; readonly most?: number },
): Promise<readonly OpenPaper[]> {
  const storage = new LineStockStorage(target);
  const party = target.entities.find((one) => one.entityId === partyEntityId)!;
  const nameColumn = party.columns.find(
    ({ canonicalFieldId }) => canonicalFieldId === nameFieldId,
  )!.physicalName;
  const found: OpenPaper[] = [];
  for (const item of items) {
    const entity = storage.entity(item.entityId);
    const column = (fieldId: string) => {
      const kept = entity.derivedStateFields?.find(
        (one) => one.fieldId === fieldId,
      )?.physicalName;
      return `x.${kept ? `"${kept}"` : storage.column(entity, fieldId)}`;
    };
    const day = item.posting
      ? column(item.posting.documentDateFieldId)
      : 'NULL::date';
    const { rows } = await client.query<
      Omit<OpenPaper, 'left'> & { readonly left: string | null }
    >(
      `SELECT $2::text AS "entityId", x.${storage.id(entity)}::text AS "recordId", x.${storage.revision(entity)}::int AS revision,
              p."${party.recordIdentity.column}"::text AS "partyId", p."${nameColumn}"::text AS party,
              coalesce(${column(item.numberFieldId)}::text, '') AS number, to_char(${day}, 'YYYY-MM-DD') AS day,
              trim_scale(${column(item.balanceFieldId)} * 10::numeric ^ $3::int)::text AS "left"${'only' in wanted ? '' : ', o.came::text AS came'}
         FROM ${storage.table(entity)} x
         JOIN north_star_module."${party.physicalTableName}" p ON p.tenant_id = x.tenant_id AND p.environment_id = x.environment_id
          AND p."${party.recordIdentity.column}" = x.${storage.relation(entity, item.counterpartyRelationId)}
         ${'only' in wanted ? '' : `LEFT JOIN north_star_internal.pay_source_papers($1::uuid, $2::text) o ON o.record = x.${storage.id(entity)}`}
        WHERE x.tenant_id = north_star_internal.trusted_tenant_id() AND x.environment_id = north_star_internal.trusted_environment_id()
          AND x.${storage.company(entity)} = $1::uuid AND x.${storage.archived(entity)} IS NULL
          AND ${
            'only' in wanted
              ? `x.${storage.id(entity)} = ANY($4::uuid[])`
              : `${column(item.currencyFieldId)}::text = $4 AND ${column(item.stateFieldId)}::text = ANY($5::text[]) AND ${column(item.balanceFieldId)} > 0`
          }
        ORDER BY ${'only' in wanted ? '2' : `abs(${day} - $6::date), 2`} LIMIT ${String((wanted.most ?? PAPERS_READ) + 1)}`,
      'only' in wanted
        ? [company, item.entityId, 0, wanted.only]
        : [
            company,
            item.entityId,
            wanted.minorUnit,
            wanted.currency,
            [item.states.open, item.states.partiallySettled],
            wanted.near,
          ],
    );
    for (const row of rows)
      // A balance finer than its currency has no line of a bank.
      if ('only' in wanted || /^\d+$/u.test(row.left ?? ''))
        found.push({ ...row, left: 'only' in wanted ? 0n : BigInt(row.left!) });
  }
  return found;
}

/** Every name of these parties that a text could say, also of who owes nothing. Under the
 * module's role. */
async function namesOf(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  partyEntityId: string,
  nameFieldId: string,
  company: string,
): Promise<readonly string[]> {
  const party = target.entities.find((one) => one.entityId === partyEntityId)!;
  const name = `p."${party.columns.find(({ canonicalFieldId }) => canonicalFieldId === nameFieldId)!.physicalName}"::text`;
  const own = party.legalEntity
    ? `AND p."${party.legalEntity.column}" = $1::uuid`
    : 'AND $1::uuid IS NOT NULL';
  const { rows } = await client.query<{ name: string }>(
    `SELECT DISTINCT ${name} AS name FROM north_star_module."${party.physicalTableName}" p
      WHERE p.tenant_id = north_star_internal.trusted_tenant_id() AND p.environment_id = north_star_internal.trusted_environment_id()
        ${own} AND ${name} IS NOT NULL`,
    [company],
  );
  return rows.map((row) => row.name);
}

/** What the design of the company says of this account, in the finder's own words. */
export interface SaidOfAccount {
  readonly before?: number;
  readonly after?: number;
  readonly papers?: AmountMatching['papers'];
  readonly itself?: AmountMatching['itself'];
}
export const ruleOf = (
  { itself }: SaidOfAccount,
  minorUnit: number,
): MatchRule => {
  if (!itself) return ASK_ALWAYS;
  const [whole = '0', part = ''] = (itself.upTo ?? '').split('.');
  return {
    byItself: true,
    withDifference: itself.difference === true,
    upTo:
      itself.upTo === undefined
        ? null
        : Number(whole + part.slice(0, minorUnit).padEnd(minorUnit, '0')),
  };
};

/** The same money the other way round: an open line of another own account. */
export interface OwnSide {
  readonly lineId: string;
  readonly day: string;
  readonly words: string;
  readonly accountId: string;
  readonly code: string;
  readonly label: string;
  /** Of another own company; else of the same one. */
  readonly company?: OwnCompany;
}
export interface OwnCompany {
  readonly company: string;
  readonly code: string;
  readonly name: string;
}

export interface AskedLine {
  readonly day: string;
  readonly words: string;
  readonly left: string;
  readonly currency: string;
  readonly minorUnit: number;
  /** The largest difference this person's press may book, in minor units. */
  readonly most: string;
  /** Whether a payment can be booked into its account. */
  readonly cash: boolean;
  readonly rule: SaidOfAccount;
  readonly others: readonly { readonly amount: string; readonly day: string }[];
  readonly before: readonly {
    readonly entityId: string;
    readonly recordId: string;
  }[];
  /** What its account is called, and its company. */
  readonly code?: string;
  readonly label?: string;
  readonly own?: OwnCompany;
  /** What all accounts of the company with statements are called. */
  readonly accounts?: readonly string[];
  /** The nearest of the lines that could be its other side, and how many there are. */
  readonly mirrors: readonly OwnSide[];
  readonly mirrorsOpen: number;
  readonly open: number;
  readonly entries: readonly {
    readonly entryId: string;
    readonly lineNumber: number;
    readonly day: string;
    readonly left: string;
    readonly entityId: string | null;
    readonly recordId: string | null;
  }[];
}
export const entryKey = (one: {
  readonly entryId: string;
  readonly lineNumber: number;
}) => `${one.entryId}_${String(one.lineNumber)}`;
export const paperKey = ({ recordId }: { readonly recordId: string }) =>
  `paper_${recordId}`;

export const mirrorKey = ({ lineId }: Pick<OwnSide, 'lineId'>) =>
  `line_${lineId}`;

/**
 * What is the same for every line of one page and one person, asked once: the rights, the names,
 * and the open papers where all of them were read, since then their order says nothing.
 */
export type AskedOnce = Map<string, Promise<unknown>>;
const once = <T>(
  asked: AskedOnce | undefined,
  key: string,
  work: () => Promise<T>,
): Promise<T> => {
  if (!asked) return work();
  const known = asked.get(key) ?? work();
  asked.set(key, known);
  return known as Promise<T>;
};

export interface Answered {
  /** Lines that could be the other side, where this person may book such a move. */
  readonly mirrors: readonly OwnSide[];
  /** There are some that this person may not book. */
  readonly mirrorsKept: boolean;
  readonly shapes: readonly PayingShape[];
  readonly papers: readonly OpenPaper[];
  /** Something that is open was not asked about. */
  readonly notAll: boolean;
  /** Papers of a type that this person may not read or pay. */
  readonly kept: boolean;
  /** Open papers whose payment a press here cannot make. */
  readonly notOffered: boolean;
  /** Whose an entry is, by its key, where this person may read that. */
  readonly whose: ReadonlyMap<string, OpenPaper>;
  readonly found: Found;
}

/**
 * What a line may stand for: everything open that this person may read, asked of the finder
 * once. `client`: in the transaction of the press, behind its locks.
 */
export async function answersFor(
  {
    pool,
    policy,
    queryGateway,
    mayPay,
    mayMove,
  }: {
    readonly pool: Pool;
    readonly policy: CurrentPolicyGateway;
    readonly queryGateway: Pick<SemanticQueryGateway, 'authorizeWholeTypes'>;
    /** Whether this person makes, issues and uses such a payment there. */
    readonly mayPay: (shape: PayingShape) => Promise<boolean>;
    /** Whether this person books money between two own accounts, or two own companies. */
    readonly mayMove: (side: OwnSide) => Promise<boolean>;
  },
  view: RequestRuntimeView,
  company: string,
  line: AskedLine,
  client?: PoolClient,
  asked?: AskedOnce,
): Promise<Answered> {
  const target = await storageOf(pool, view);
  const amount = BigInt(line.left);
  const both = [true, false].map((into) => payingOf(view, target, into));
  const own = line.cash ? both[amount > 0n ? 0 : 1] : undefined;
  const shapes = own?.shapes ?? [];
  let kept = false;
  let notOffered = false;
  const may: PayingShape[] = [];
  const known: { shape: PayingShape; items: readonly OpenItemTypeBinding[] }[] =
    [];
  for (const shape of both.flatMap((one) => one.shapes)) {
    const items = [shape.pays, ...shape.opens.map(({ item }) => item)];
    const reads = await once(asked, `reads ${shape.pays.entityId}`, () =>
      readsPapers(
        policy,
        queryGateway,
        view,
        company,
        items,
        shape.partyEntityId,
      ),
    );
    if (reads) known.push({ shape, items });
    if (!shapes.includes(shape)) continue;
    if (
      reads &&
      (await once(asked, `pays ${shape.pays.entityId}`, () => mayPay(shape)))
    )
      may.push(shape);
    else kept = true;
  }
  const others: NotOffered[] = [];
  for (const one of own?.notOffered ?? [])
    if (
      await once(asked, `reads ${one.item.entityId}`, () =>
        readsPapers(
          policy,
          queryGateway,
          view,
          company,
          [one.item],
          one.partyEntityId,
        ),
      )
    )
      others.push(one);
    else kept = true;
  const read = (work: (client: PoolClient) => Promise<void>) =>
    client
      ? withModuleRuntimeRole(client, () => work(client))
      : withTrustedRequestRead(
          pool,
          trustedContextForRequestRuntimeView(view),
          (own) => withModuleRuntimeRole(own, () => work(own)),
        );
  const papers: OpenPaper[] = [];
  const whose = new Map<string, OpenPaper>();
  const named = [
    ...line.entries.flatMap((one) => (one.recordId ? [one.recordId] : [])),
    ...line.before.map(({ recordId }) => recordId),
  ];
  const records = new Map<string, OpenPaper>();
  const knownNames: string[] = [];
  const near = {
    currency: line.currency,
    minorUnit: line.minorUnit,
    near: line.day,
  };
  await read(async (at) => {
    for (const partyEntityId of new Set(
      known.map(({ shape }) => shape.partyEntityId),
    ))
      knownNames.push(
        ...(await once(asked, `names ${partyEntityId}`, () =>
          namesOf(
            at,
            target,
            partyEntityId,
            recordLabelFields(view, partyEntityId).title!,
            company,
          ),
        )),
      );
    for (const { item, partyEntityId } of others)
      notOffered ||= await once(
        asked,
        `open ${item.entityId} ${line.currency}`,
        async () =>
          (
            await readPapers(
              at,
              target,
              {
                items: [item],
                partyEntityId,
                nameFieldId: recordLabelFields(view, partyEntityId).title!,
              },
              company,
              near,
            )
          ).length > 0,
      );
    for (const { shape, items } of known) {
      const how = {
        items,
        partyEntityId: shape.partyEntityId,
        nameFieldId: recordLabelFields(view, shape.partyEntityId).title!,
      };
      if (may.includes(shape)) {
        const nearest = () =>
          readPapers(
            at,
            target,
            { ...how, items: shape.opens.map(({ item }) => item) },
            company,
            near,
          );
        const all = await once(
          asked,
          `papers ${shape.pays.entityId} ${line.currency}`,
          nearest,
        );
        // Of more than are read at once, those nearest to this very line.
        papers.push(...(all.length > PAPERS_READ ? await nearest() : all));
      }
      if (named.length)
        for (const one of await readPapers(at, target, how, company, {
          only: named,
        }))
          records.set(one.recordId, one);
    }
  });
  const mirrors: OwnSide[] = [];
  // One answer for the own accounts, and one for each company.
  const moves = new Map<string, boolean>();
  for (const side of line.mirrors) {
    const of = side.company?.company ?? '';
    if (!moves.has(of))
      moves.set(of, await once(asked, `moves ${of}`, () => mayMove(side)));
    if (moves.get(of)) mirrors.push(side);
  }
  const mirrorsKept = mirrors.length < line.mirrors.length;
  const many = papers.length > PAPERS_READ;
  const sign = amount > 0n ? 1 : -1;
  const chosen = new Map<string, number>();
  for (const { recordId } of line.before) {
    const party = records.get(recordId)?.partyId;
    if (party) chosen.set(party, (chosen.get(party) ?? 0) + 1);
  }
  const of = (paper: OpenPaper) => ({
    party: paper.partyId,
    names: [paper.party],
    numbers: paper.number ? [paper.number] : [],
    before: chosen.get(paper.partyId) ?? 0,
  });
  const { rule } = line;
  const booked = {
    before: rule.before ?? MATCHING_DAYS_BEFORE,
    after: rule.after ?? MATCHING_DAYS_AFTER,
  };
  const unpaid = {
    before: rule.papers?.before ?? MATCHING_PAPER_DAYS_BEFORE,
    after: rule.papers?.after ?? MATCHING_PAPER_DAYS_AFTER,
  };
  const open: OpenAmount[] = [
    ...line.entries.map((one) => {
      const paper = one.recordId ? records.get(one.recordId) : undefined;
      if (paper) whose.set(entryKey(one), paper);
      return {
        id: entryKey(one),
        amount: Number(one.left),
        day: one.day,
        days: booked,
        ...(paper && of(paper)),
      };
    }),
    ...papers.map((paper) => ({
      id: paperKey(paper),
      amount: sign * Number(paper.left),
      // A paper without a day of its own is near no line: a person chooses it.
      day: paper.day ?? '1900-01-01',
      days: unpaid,
      ...of(paper),
    })),
    ...mirrors.map((side): OpenAmount => {
      const { company: other } = side;
      return {
        id: mirrorKey(side),
        amount: Number(amount),
        day: side.day,
        days: booked,
        // Of another company its name says whose it is; what it calls its account says nothing here.
        names: [other ? other.name : side.label],
        mirror: {
          text: side.words,
          names: [(other ? line.own?.name : line.label) ?? ''],
          ...(other && { asks: true as const }),
        },
      };
    }),
  ];
  const notAll =
    kept ||
    notOffered ||
    many ||
    line.open > line.entries.length ||
    mirrorsKept ||
    line.mirrorsOpen > line.mirrors.length;
  const found = findParts(
    { amount: Number(amount), day: line.day, text: line.words },
    open,
    {
      allowedDifference: Number(line.most),
      otherLines: line.others.map((one) => ({
        amount: Number(one.amount),
        day: one.day,
      })),
      knownNames,
      ownNames: line.accounts ?? [],
      notAllGiven: notAll,
    },
  );
  // Money that came online for a paper arrives at the bank too: never sure that this is another.
  const cameFor = new Set(
    papers.filter(({ came }) => came).map((paper) => paperKey(paper)),
  );
  const came = found.answers[0]?.parts.some(({ id }) => cameFor.has(id));
  return {
    mirrors,
    mirrorsKept,
    shapes: may,
    papers,
    notAll,
    kept,
    notOffered,
    whose,
    found: came
      ? { ...found, sure: 'ask', unsure: { why: 'cameOnline' } }
      : found,
  };
}
/** The name a payment gets, a field of every such type. */
export const nameFieldOf = ({ pays }: PayingShape) =>
  fieldOf(pays.entityId, 'name');
