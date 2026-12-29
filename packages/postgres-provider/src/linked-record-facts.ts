/**
 * SMALL-GAPS-275: the answers to the two facts about what a record links to
 * (`canonical-model/linked-record-facts.ts`): is the linked record still there,
 * and do two links lead to the same record. A move asks them as it asks every
 * fact; `linksDiffering` and `linksBrought` ask the second one at a save, in
 * the one place every writer of a record passes.
 *
 * The linked record is read FOR SHARE after the record's own row, as a rule
 * that reads a linked field does: whoever changes it at this moment is waited
 * for, and nobody changes it before this move or save is over.
 */
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

import {
  MOVE_CONDITION_SENTENCES,
  type CompiledMoveCondition,
  type LinkedName,
} from '../../canonical-model/src/move-condition.js';
import {
  asRuntime,
  hidden,
  tells,
  type Asked,
  type FactAnswer,
  type Storage,
} from './record-facts.js';
import { mergedInto } from './record-merge-state.js';
import { unitNow } from './record-holds.js';

type Rule<K> = Extract<CompiledMoveCondition, { kind: K }>;
type Agree = Rule<'linksAgree'>;

const q = (name: string) => {
  if (!/^[a-z_][a-z0-9_]{0,62}$/u.test(name))
    throw new Error('linked record storage name is not an identifier');
  return `"${name}"`;
};
const HERE = `tenant_id = north_star_internal.trusted_tenant_id()
          AND environment_id = north_star_internal.trusted_environment_id()`;
const typeOf = (storage: Storage, entityId: string) => {
  const entity = storage.entities.find((e) => e.entityId === entityId);
  if (!entity) throw new Error(`linked record ${entityId} has no storage`);
  return entity;
};
const linkOf = (storage: Storage, relationId: string, from: string) => {
  const link = storage.relations.find(
    (r) => r.relationId === relationId && r.sourceEntityId === from,
  );
  if (!link) throw new Error(`linked record ${relationId} has no storage`);
  return q(link.relationColumn.physicalName);
};

/** What a record links to, over each of these links. Archived or not. */
async function linkedOf(
  client: PoolClient,
  storage: Storage,
  entityId: string,
  recordId: string,
  relationIds: readonly string[],
  lock: '' | 'FOR SHARE',
): Promise<{
  readonly archived: boolean;
  readonly to: readonly (string | null)[];
} | null> {
  const entity = typeOf(storage, entityId);
  const links = relationIds.map((id) => linkOf(storage, id, entityId));
  const { rows } = await client.query<{
    archived: boolean;
    linked: (string | null)[];
  }>(
    `SELECT ${q(entity.archive.archivedAtColumn)} IS NOT NULL AS archived,
            ARRAY[${links.map((link) => `${link}::text`).join(', ')}]::text[] AS linked
       FROM north_star_module.${q(entity.physicalTableName)}
      WHERE ${HERE} AND ${q(entity.recordIdentity.column)} = $1
      ${lock}`,
    [recordId],
  );
  return rows[0] ? { archived: rows[0].archived, to: rows[0].linked } : null;
}

/** After an exchange the unit the record has now counts, not the first one. */
const nowLinked = async (
  { client, given }: Pick<Asked<unknown>, 'client' | 'given'>,
  relationId: string,
  targetEntityId: string,
  linked: string,
) =>
  (await unitNow(
    client,
    given.releaseId,
    given,
    relationId,
    targetEntityId,
    linked,
    false,
  )) ?? linked;

/** A linked record by its name, for a person who may read it; else null. */
async function nameOf(
  {
    client,
    storage,
    names,
  }: Pick<Asked<unknown>, 'client' | 'storage' | 'names'>,
  link: LinkedName,
  recordId: string,
): Promise<string | null> {
  const entity = typeOf(storage, link.entityId);
  const column = entity.columns.find(
    (c) => c.canonicalFieldId === link.nameFieldId,
  );
  if (
    !column ||
    !names.mayRead(link.readQueryId) ||
    !(await names.isTheirs(link.entityId, recordId))
  )
    return null;
  const { rows } = await client.query<{ name: string | null }>(
    `SELECT ${q(column.physicalName)}::text AS name
       FROM north_star_module.${q(entity.physicalTableName)}
      WHERE ${HERE} AND ${q(entity.recordIdentity.column)} = $1`,
    [recordId],
  );
  return rows[0]?.name?.trim() || null;
}

/** Whether a record has a line that is there, with every one of the answers.
 * With the lock nobody ends that line before this move is over, and one that
 * is being ended at this moment is waited for and then read again. */
async function hasLine(
  client: PoolClient,
  storage: Storage,
  line: NonNullable<Rule<'linkedActive'>['line']>,
  recordId: string,
  lock: '' | 'FOR SHARE',
): Promise<boolean> {
  const entity = typeOf(storage, line.entityId);
  const answers = line.answers.map(({ fieldId }, at) => {
    const column = entity.columns.find((c) => c.canonicalFieldId === fieldId);
    if (!column) throw new Error(`linked record ${fieldId} has no storage`);
    return `AND ${q(column.physicalName)}::text = $${String(at + 2)}`;
  });
  const { rows } = await client.query(
    `SELECT 1 FROM north_star_module.${q(entity.physicalTableName)}
      WHERE ${HERE} AND ${linkOf(storage, line.relationId, line.entityId)} = $1
        AND ${q(entity.archive.archivedAtColumn)} IS NULL
        ${answers.join(' ')}
      LIMIT 1
      ${lock}`,
    [recordId, ...line.answers.map(({ value }) => value)],
  );
  return rows.length > 0;
}

export async function linkedActiveFact(
  asked: Asked<Rule<'linkedActive'>>,
): Promise<FactAnswer | null> {
  const { client, storage, given, condition } = asked;
  const { link, line } = condition;
  const own = await linkedOf(
    client,
    storage,
    given.entityId,
    given.recordId,
    [link.relationId],
    '',
  );
  const first = own?.to[0];
  // It links to none: there is nothing to look at.
  if (!first) return null;
  const linked = await nowLinked(asked, link.relationId, link.entityId, first);
  const lock = condition.otherwise === 'refuse' ? 'FOR SHARE' : '';
  const found = await linkedOf(
    client,
    storage,
    link.entityId,
    linked,
    [],
    lock,
  );
  const there = found !== null && !found.archived;
  if (there && (!line || (await hasLine(client, storage, line, linked, lock))))
    return null;
  const name = found ? await nameOf(asked, link, linked) : null;
  const sentence =
    there && line
      ? MOVE_CONDITION_SENTENCES.linkedWithout(
          link.words,
          name,
          line.label,
          line.answers.map(({ words }) => words),
        )
      : MOVE_CONDITION_SENTENCES.linkedGone(link.words, name);
  return name
    ? tells(sentence, link.entityId, 1, [
        { recordId: linked, title: name, stateId: null },
      ])
    : hidden(sentence);
}

interface Difference {
  readonly rule: Agree;
  readonly through: string;
  /** Null: the record in between names nobody. */
  readonly theirs: string | null;
  readonly own: string;
}
/** Where two links of a record lead now, when that is not the same record. */
async function difference(
  client: PoolClient,
  storage: Storage,
  rule: Agree,
  recordId: string,
  lock: '' | 'FOR SHARE',
  now: (through: string) => Promise<string> = (through) =>
    Promise.resolve(through),
): Promise<Difference | null> {
  const mine = await linkedOf(
    client,
    storage,
    rule.entityId,
    recordId,
    [rule.through.relationId, rule.own.relationId],
    '',
  );
  const [first, own] = mine?.to ?? [];
  // Work for ourselves names nobody, and a record without the one in between
  // has nothing to compare.
  if (!first || !own) return null;
  const through = await now(first);
  const their = await linkedOf(
    client,
    storage,
    rule.through.entityId,
    through,
    [rule.theirs.relationId],
    lock,
  );
  const theirs = their?.to[0] ?? null;
  if (theirs === own) return null;
  if (theirs) {
    // A finished record keeps the name of one that was merged away since.
    const ids = [theirs, own];
    const leads = await asRuntime(client, () =>
      mergedInto(
        client,
        storage as StorageTargetPayloadV1,
        rule.own.entityId,
        ids,
        async (read) => {
          await client.query('SET LOCAL ROLE north_star_module_runtime');
          const result = await read();
          await client.query('RESET ROLE');
          return result;
        },
      ),
    );
    const [a, b] = ids.map((id) => leads.get(id) ?? id);
    if (a === b) return null;
  }
  return { rule, through, theirs, own };
}

export async function linksAgreeFact(
  asked: Asked<Agree>,
): Promise<FactAnswer | null> {
  const { client, storage, given, condition } = asked;
  const { through, theirs, own } = condition;
  const found = await difference(
    client,
    storage,
    condition,
    given.recordId,
    condition.otherwise === 'refuse' ? 'FOR SHARE' : '',
    (first) => nowLinked(asked, through.relationId, through.entityId, first),
  );
  if (!found) return null;
  const between = await nameOf(asked, through, found.through);
  const sentence = MOVE_CONDITION_SENTENCES.linksDiffer(
    { words: through.words, name: between },
    {
      words: theirs.words,
      name:
        found.theirs === null
          ? 'none'
          : // Whom the one in between names is told to who may read that one.
            between && (await nameOf(asked, theirs, found.theirs)),
    },
    { words: own.words, name: await nameOf(asked, own, found.own) },
  );
  return between
    ? tells(sentence, through.entityId, 1, [
        { recordId: found.through, title: between, stateId: null },
      ])
    : hidden(sentence);
}

/** A catalog never changes, and most of them hold no such rule. */
const asked = new WeakMap<object, Map<string, readonly Agree[]>>();
const savedRules = (
  operations: readonly unknown[],
  entityId: string,
): readonly Agree[] => {
  const known = asked.get(operations)?.get(entityId);
  if (known) return known;
  const found = new Map<string, Agree>();
  for (const { lifecycle, effect } of operations as readonly {
    readonly lifecycle?: unknown;
    readonly effect: { readonly conditions?: readonly CompiledMoveCondition[] };
  }[])
    if (lifecycle !== 'retired')
      for (const condition of effect.conditions ?? [])
        if (
          condition.kind === 'linksAgree' &&
          condition.saves &&
          condition.entityId === entityId
        )
          found.set(JSON.stringify(condition), condition);
  const rules = [...found.values()];
  const of = asked.get(operations) ?? new Map<string, readonly Agree[]>();
  asked.set(operations, of.set(entityId, rules));
  return rules;
};

interface Written {
  readonly entityId: string;
  readonly recordId: string;
}
/** What differs already before a save: such a record can still be edited. */
export async function linksDiffering(
  client: PoolClient,
  storage: Storage,
  operations: readonly unknown[],
  { entityId, recordId }: Written,
  lock: '' | 'FOR SHARE' = '',
): Promise<readonly Difference[]> {
  const found: Difference[] = [];
  for (const rule of savedRules(operations, entityId)) {
    const one = await difference(client, storage, rule, recordId, lock);
    if (one) found.push(one);
  }
  return found;
}

/** Null when this save brought no difference; else why it is refused. It names
 * no record: whoever saves may not be allowed to read them. */
export async function linksBrought(
  client: PoolClient,
  storage: Storage,
  operations: readonly unknown[],
  written: Written,
  before: readonly Difference[] = [],
): Promise<string | null> {
  const brought = (
    await linksDiffering(client, storage, operations, written, 'FOR SHARE')
  ).find(
    (one) =>
      !before.some(
        (was) =>
          was.rule === one.rule &&
          was.through === one.through &&
          was.own === one.own,
      ),
  );
  return brought
    ? MOVE_CONDITION_SENTENCES.notSaved(
        MOVE_CONDITION_SENTENCES.linksDiffer(
          { words: brought.rule.through.words, name: null },
          { words: brought.rule.theirs.words, name: null },
          { words: brought.rule.own.words, name: null },
        ),
      )
    : null;
}
