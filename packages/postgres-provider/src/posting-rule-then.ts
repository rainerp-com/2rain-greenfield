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
 * The release that posted says what was frozen (migration 0559), by the same
 * two derivations as the release in force (`frozenValueIds`,
 * `postedAmountRules`). It holds a record only while that entry stands: after
 * the reverse step, or when today's rule posts again, today's design decides.
 */

type StorageEntity = StorageTargetPayloadV1['entities'][number];
type Client = Pick<PoolClient, 'query'>;

export interface WriteOfPosted {
  readonly kind: string;
  /** Of a move: the field that holds the stage it changes. */
  readonly stateFieldId?: string;
  readonly recordId: string;
  readonly patch: Readonly<Record<string, unknown>>;
  readonly relations: Readonly<Record<string, string>>;
  readonly linkSet?: { readonly relationId: string } & {
    readonly target: string | null;
  };
  /** What the record holds now; null: it is made by this write. */
  readonly prior: Readonly<Record<string, unknown>> | null;
  /** The company this write was let into, where it says one. */
  readonly company: string | null;
}

interface Scope {
  readonly tenantId: string;
  readonly environmentId: string;
  readonly releaseId: string;
  readonly fence: string | number;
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

/**
 * The field or link that this write would change although an entry that still
 * stands was made from it, or null. `proved: false`: nobody can say which
 * release made the entry, so its record and its lines are held whole.
 */
export async function changesWhatWasPosted(
  client: Client,
  scope: Scope,
  storage: StorageTargetPayloadV1,
  entity: StorageEntity,
  write: WriteOfPosted,
): Promise<{ readonly subject: string; readonly proved: boolean } | null> {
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
  if (!types.size) return null;
  const links = storage.relations.filter(
    (link) =>
      link.sourceEntityId === entity.entityId && types.has(link.targetEntityId),
  );
  const own = write.prior !== null && types.has(entity.entityId);
  if (!own && !links.length) return null;

  const stored =
    write.prior === null
      ? { company: write.company, targets: links.map(() => []) }
      : await storedLinks(client, entity, links, write);
  if (!stored) return null;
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
  if (!documents.length) return null;

  const { rows: standing } = await client.query<{
    entity: string;
    record: string;
    released: string | null;
  }>(
    'SELECT entity, record::text, released::text FROM north_star_internal.posting_rule_standing($1::uuid,$2::uuid[])',
    [stored.company, [...new Set(documents.map(({ id }) => id))]],
  );
  for (const { type, id, link } of documents)
    for (const entry of standing) {
      if (entry.entity !== type || entry.record !== lower(id)) continue;
      // Today's guard has asked the same of the release in force.
      if (entry.released === scope.releaseId) continue;
      const then =
        entry.released === null
          ? null
          : await thenOf(client, at, entry.released, type);
      if (then === null) {
        if (link && link.ownership !== 'parentScopedChild') continue;
        const subject = subjectOf(entity, write, () => true, false);
        if (subject) return { subject, proved: false };
        continue;
      }
      if (link && !linksHeld(then, entity.entityId).has(link.relationId))
        continue;
      const subject = subjectOf(
        entity,
        write,
        (fieldId) => then.frozen.has(fieldId),
        link !== null,
      );
      if (subject) return { subject, proved: true };
    }
  return null;
}

const lower = (id: string) => id.toLowerCase();

/** What of this write is frozen, as `refuseFrozenValueWrite` asks it. */
function subjectOf(
  entity: StorageEntity,
  { kind, patch, prior, relations, linkSet, stateFieldId }: WriteOfPosted,
  frozen: (id: string) => boolean,
  /** A line's stage can decide whether a total counts it. The document's own
   * is moved by its steps, which the kernel answers for. */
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
