import type { PoolClient } from 'pg';
import { sameStoredOperand } from '../../canonical-model/src/line-totals.js';
import {
  frozenValueIds,
  postedAmountRules,
  type FrozenValueCalculation,
} from '../../canonical-model/src/posted-amounts.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';

/**
 * CHANGE-RULE-THEN-1: a posted record is held by what its OWN entry was made
 * from, not only by what today's design reads. Between the two a rule may have
 * been replaced, a release taken back, or the calculation of the posted amount
 * ended. Each of them let a line, a quantity or a price change under an entry
 * that still stood, with no refusal and nothing in the books.
 *
 * The release that posted says what was frozen (migration 0560), by the same
 * two derivations as the release in force (`frozenValueIds`,
 * `postedAmountRules`). It holds a record only while that entry stands: after
 * the reverse step today's design decides, and what today's rule posts again
 * is held by what today's rule reads.
 */

type StorageEntity = StorageTargetPayloadV1['entities'][number];
type Client = Pick<PoolClient, 'query'>;

export interface WriteOfPosted {
  readonly kind: string;
  /** Of a move: the field that holds the stage, and the stage it leaves. */
  readonly stateFieldId?: string;
  readonly fromStateId?: string;
  readonly recordId: string;
  readonly patch: Readonly<Record<string, unknown>>;
  /** The links it writes; null: emptied. */
  readonly relations: Readonly<Record<string, string | null>>;
  readonly linkSet?: { readonly relationId: string } & {
    readonly target: string | null;
  };
  /** What the record holds now; null: it is made by this write. */
  readonly prior: Readonly<Record<string, unknown>> | null;
  /** The company this write was let into, where it says one. */
  readonly company: string | null;
  /** The document whose reverse step works this record out again. */
  readonly reversing?: Document | undefined;
}

export interface Document {
  readonly type: string;
  readonly id: string;
}

interface Scope {
  readonly tenantId: string;
  readonly environmentId: string;
  readonly releaseId: string;
  readonly fence: string | number;
  /** The posting rules in force or ended: their steps are the kernel's. */
  readonly rules: readonly unknown[];
}

/** What one release froze, for the records one of its rules posted. */
interface Then {
  readonly frozen: ReadonlySet<string>;
  /** The formulas and rules, as `postedAmountRules` reads them. */
  readonly catalog: readonly unknown[];
  readonly rules: readonly unknown[];
  readonly links: Map<string, ReadonlySet<string>>;
}

const MAXIMUM_KEPT = 64;
/** A type joins only when the release in force posts it, and today's guard
 * answers for that one, so the list is read once for each time a release went
 * live. A release never changes either. */
const typesPosted = new Map<string, ReadonlySet<string>>();
const readThen = new Map<string, Then | null>();
const keep = <T>(all: Map<string, T>, key: string, value: T): T => {
  if (all.size >= MAXIMUM_KEPT) all.clear();
  all.set(key, value);
  return value;
};

/** One entry that stands over what is written. `then` null: nobody can say
 * which release made it, so its record and its lines are held whole. */
interface Over {
  /** The link by which the record belongs to what was posted; null: itself. */
  readonly link: StorageTargetPayloadV1['relations'][number] | null;
  readonly type: string;
  readonly then: Then | null;
}

/**
 * What this write would change although an entry that still stands was made
 * from it, or null. `leaves`: it takes the record out of the stage it was
 * posted in, by a step that books nothing since the rule is not there now.
 */
export async function changesWhatWasPosted(
  client: Client,
  scope: Scope,
  storage: StorageTargetPayloadV1,
  entity: StorageEntity,
  write: WriteOfPosted,
): Promise<{
  readonly subject: string;
  readonly proved: boolean;
  readonly leaves?: true;
} | null> {
  for (const over of await standingOver(
    client,
    scope,
    storage,
    entity,
    write,
  )) {
    const { link, then } = over;
    const proved = then !== null;
    if (
      link === null &&
      write.kind === 'transitionStateEffect' &&
      write.stateFieldId !== undefined &&
      leavesUnbooked(scope.rules, over, write)
    )
      return { subject: write.stateFieldId, proved, leaves: true };
    const subject = subjectOf(
      entity,
      write,
      (id) => !then || then.frozen.has(id),
      link !== null && proved,
    );
    if (subject) return { subject, proved };
  }
  return null;
}

/** Whether an entry stands over the record, so that what the platform works
 * out on it stays as it was posted. */
export const standsPosted = async (
  ...asked: Parameters<typeof standingOver>
): Promise<boolean> => (await standingOver(...asked)).length > 0;

interface Move {
  readonly stateFieldId?: string | undefined;
  readonly fromStateId?: string | undefined;
}

/** Whether a rule posts into the stage this step leaves: then the kernel
 * reverses what was posted right after it, or refuses the step. It asks for the
 * stage and not for the step, since no other step out of it is let through:
 * `requirePostingRuleUnlocked` stops it under a rule in force, the kernel
 * (`postingRule.leftPosted`) under an ended one, and `linkedMoveBypassesRule`
 * where another record takes it. */
export const reversedByKernel = (
  rules: readonly unknown[],
  type: string,
  { stateFieldId, fromStateId }: Move,
): boolean =>
  rules.some((rule) => {
    const {
      sourceTypeId,
      stateFieldId: field,
      post,
    } = rule as {
      readonly sourceTypeId?: unknown;
      readonly stateFieldId?: unknown;
      readonly post?: { readonly toStateId?: unknown };
    };
    return (
      sourceTypeId === type &&
      field === stateFieldId &&
      post?.toStateId === fromStateId
    );
  });

/** A step out of the posted stage that books nothing: the rule that posted
 * is there no more, and no other one of this type posts into that stage. */
const leavesUnbooked = (
  rules: readonly unknown[],
  { type, then }: Over,
  move: Move,
): boolean =>
  (!then || reversedByKernel(then.rules, type, move)) &&
  !reversedByKernel(rules, type, move);

async function standingOver(
  client: Client,
  scope: Scope,
  storage: StorageTargetPayloadV1,
  entity: StorageEntity,
  write: WriteOfPosted,
): Promise<readonly Over[]> {
  const at = [scope.tenantId, scope.environmentId].join('/');
  const now = [at, scope.releaseId, scope.fence].join('/');
  const types =
    typesPosted.get(now) ??
    keep(
      typesPosted,
      now,
      new Set(
        (
          await client.query<{ types: string[] }>(
            'SELECT north_star_internal.posting_rule_types() AS types',
          )
        ).rows[0]!.types,
      ),
    );
  if (!types.size) return [];
  const links = storage.relations.filter(
    (link) =>
      link.sourceEntityId === entity.entityId && types.has(link.targetEntityId),
  );
  const own = write.prior !== null && types.has(entity.entityId);
  if (!own && !links.length) return [];

  const stored =
    write.prior === null
      ? { company: write.company, targets: links.map(() => []) }
      : await storedLinks(client, entity, links, write);
  if (!stored) return [];
  /** The documents this record is, or belongs or moves to. */
  const documents: {
    readonly type: string;
    readonly id: string;
    readonly link: (typeof links)[number] | null;
  }[] = own ? [{ type: entity.entityId, id: write.recordId, link: null }] : [];
  links.forEach((link, at) => {
    const next =
      write.linkSet?.relationId === link.relationId
        ? write.linkSet.target
        : (write.relations[link.relationId] ?? null);
    for (const id of new Set([...(stored.targets[at] ?? []), next]))
      if (id !== null)
        documents.push({ type: link.targetEntityId, id: lower(id), link });
  });
  if (!documents.length) return [];

  const { rows: standing } = await client.query<{
    entity: string;
    record: string;
    released: string | null;
  }>(
    'SELECT entity, record::text, released::text FROM north_star_internal.posting_rule_standing($1::uuid,$2::text[],$3::uuid[])',
    [
      stored.company,
      [...new Set(documents.map(({ type }) => type))],
      [...new Set(documents.map(({ id }) => id))],
    ],
  );
  /** CHANGE-RULE-THEN-1: the kernel reverses the entry after this write, and
   * reads no line for it. What the reverse step works out again is as free as
   * that of a draft. The step itself holds what was posted, as under a rule in
   * force, but for an entry that nobody can read: it could never be taken. */
  const goesBack = (
    type: string,
    id: string,
    link: Over['link'],
    then: Then | null,
  ): boolean =>
    (write.reversing?.type === type &&
      lower(write.reversing.id) === lower(id)) ||
    (link === null &&
      then === null &&
      write.kind === 'transitionStateEffect' &&
      reversedByKernel(scope.rules, type, write));
  const over: Over[] = [];
  for (const { type, id, link } of documents)
    for (const entry of standing) {
      if (entry.entity !== type || entry.record !== lower(id)) continue;
      const then =
        entry.released === null
          ? null
          : await thenOf(client, at, entry.released, type);
      // A record that only links to a posted one is none of its lines.
      const belongs =
        link === null ||
        (then
          ? linksHeld(then, entity.entityId).has(link.relationId)
          : link.ownership === 'parentScopedChild');
      if (belongs && !goesBack(type, id, link, then))
        over.push({ link, type, then });
    }
  return over;
}

const lower = (id: string) => id.toLowerCase();

/** What of this write is frozen, as `refuseFrozenValueWrite` asks it. */
function subjectOf(
  entity: StorageEntity,
  { kind, patch, prior, relations, linkSet, stateFieldId }: WriteOfPosted,
  frozen: (id: string) => boolean,
  /** A line's stage can decide whether a total counts it. */
  staged: boolean,
): string | null {
  if (
    kind === 'createRecordEffect' ||
    kind === 'archiveRecordEffect' ||
    kind === 'restoreRecordEffect'
  )
    return (
      entity.columns.find(({ canonicalFieldId }) => frozen(canonicalFieldId))
        ?.canonicalFieldId ?? null
    );
  return (
    Object.entries(patch).find(
      ([fieldId, value]) =>
        frozen(fieldId) && !sameStoredOperand(prior?.[fieldId] ?? null, value),
    )?.[0] ??
    [...Object.keys(relations), ...(linkSet ? [linkSet.relationId] : [])].find(
      frozen,
    ) ??
    (staged && stateFieldId !== undefined && frozen(stateFieldId)
      ? stateFieldId
      : null)
  );
}

/** Where the record points now, in the company this write is let into. */
async function storedLinks(
  client: Client,
  entity: StorageEntity,
  links: StorageTargetPayloadV1['relations'],
  { recordId, company }: WriteOfPosted,
): Promise<{
  readonly company: string | null;
  readonly targets: readonly (readonly (string | null)[])[];
} | null> {
  const owner = entity.legalEntity?.column;
  const { rows } = await client.query<{
    company: string | null;
    targets: (string | null)[];
  }>(
    `SELECT ${owner ? `${quote(owner)}::text` : 'NULL::text'} AS company,
            ARRAY[${links
              .map(({ relationColumn }) => quote(relationColumn.physicalName))
              .map((column) => `${column}::text`)
              .join(',')}]::text[] AS targets
       FROM north_star_module.${quote(entity.physicalTableName)}
      WHERE tenant_id = north_star_internal.trusted_tenant_id()
        AND environment_id = north_star_internal.trusted_environment_id()
        AND ${quote(entity.recordIdentity.column)} = $1${
          owner ? ` AND ($2::uuid IS NULL OR ${quote(owner)} = $2)` : ''
        }`,
    owner ? [recordId, company] : [recordId],
  );
  if (!rows.length) return null;
  // Two owners of one ID and no company said: ask for the entries of them all.
  return {
    company: rows.length === 1 ? rows[0]!.company : null,
    targets: links.map((_, at) => rows.map((row) => row.targets[at] ?? null)),
  };
}

async function thenOf(
  client: Client,
  at: string,
  released: string,
  type: string,
): Promise<Then | null> {
  const key = [at, released, type].join('/');
  const known = readThen.get(key);
  if (known !== undefined) return known;
  const said = (
    await client.query<{
      design: {
        readonly rules: readonly unknown[];
        readonly formulas: readonly {
          readonly type: string;
          readonly fields: readonly unknown[];
        }[];
        readonly uses: readonly FrozenValueCalculation[];
      } | null;
    }>('SELECT north_star_internal.posting_rule_then($1::uuid,$2) AS design', [
      released,
      type,
    ])
  ).rows[0]?.design;
  if (!said) return keep(readThen, key, null);
  // Its formulas alone: what an open item or a document posting reads is
  // today's to hold, by the stage of its document.
  const catalog = said.formulas.map(({ type: targetId, fields }) => ({
    effect: { entity: { targetId } },
    inputContract: { derivedFields: fields },
  }));
  return keep(readThen, key, {
    frozen: frozenValueIds(catalog, said.uses, said.rules),
    catalog,
    rules: said.rules,
    links: new Map(),
  });
}

/** The links by which a record of this type belongs to what was posted. */
function linksHeld(then: Then, entityId: string): ReadonlySet<string> {
  let held = then.links.get(entityId);
  if (!held) {
    held = new Set(
      postedAmountRules(then.catalog, entityId, then.rules).flatMap(
        ({ relationId }) => relationId ?? [],
      ),
    );
    then.links.set(entityId, held);
  }
  return held;
}

const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;
