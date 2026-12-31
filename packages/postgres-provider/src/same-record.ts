/**
 * BILL-FIRST-1: whether another record of the same type and company says the
 * same as this one, in the texts, dates and links its owner chose, and is in one
 * of the stages in which it was dealt with. It is asked of every record, also of
 * those this person may not read; then no more is told than that there is one.
 *
 * Two that are pressed at once hold a key of what they say: a list takes it with
 * the keys of its engines, before any row; an action by itself only tries it,
 * for it holds its own record already, and says "try again".
 */
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';

import {
  MOVE_CONDITION_SENTENCES,
  type CompiledMoveCondition,
} from '../../canonical-model/src/move-condition.js';
import {
  busy,
  hidden,
  q,
  tells,
  type Asked,
  type FactAnswer,
} from './record-facts.js';

type NoOther = Extract<CompiledMoveCondition, { kind: 'noOther' }>;
type At = Pick<Asked<NoOther>, 'client' | 'storage' | 'condition'> & {
  readonly recordId: string;
};

/** Each part as text: capitals and spaces make no difference in one. */
function partsOf({ storage, condition }: Pick<At, 'storage' | 'condition'>) {
  const own = storage.entities.find((e) => e.entityId === condition.entityId);
  if (!own?.legalEntity)
    throw new Error(`move condition ${condition.entityId} has no storage`);
  const column = (id: string, link: boolean) => {
    const name = link
      ? storage.relations.find(
          (r) => r.relationId === id && r.sourceEntityId === condition.entityId,
        )?.relationColumn.physicalName
      : own.columns.find((c) => c.canonicalFieldId === id)?.physicalName;
    if (!name) throw new Error(`move condition ${id} has no storage`);
    return `s.${q(name)}`;
  };
  return {
    own,
    company: `s.${q(own.legalEntity.column)}::text`,
    state: column(condition.stateFieldId, false) + '::text',
    said: condition.parts.map(({ id, on }) => {
      const value = `${column(id, on === 'link')}::text`;
      return on === 'text'
        ? `nullif(lower(regexp_replace(btrim(${value}),'\\s+',' ','g')),'')`
        : value;
    }),
    from: `FROM north_star_module.${q(own.physicalTableName)} s
        WHERE s.tenant_id = north_star_internal.trusted_tenant_id()
          AND s.environment_id = north_star_internal.trusted_environment_id()`,
  };
}

async function whatItSays(at: At) {
  const { own, company, said, from } = partsOf(at);
  const { rows } = await at.client.query<{
    company: string;
    said: (string | null)[];
  }>(
    `SELECT ${company} AS company, ARRAY[${said.join(',')}]::text[] AS said
       ${from} AND s.${q(own.recordIdentity.column)} = $1`,
    [at.recordId],
  );
  return rows[0] ?? null;
}

const keyOf = (
  { condition }: Pick<At, 'condition'>,
  {
    company,
    said,
  }: { readonly company: string; readonly said: readonly (string | null)[] },
) =>
  `northstar.same:${createHash('sha256')
    .update(
      JSON.stringify([
        company,
        condition.entityId,
        condition.parts.map(({ id }) => id),
        said,
      ]),
    )
    .digest('hex')}`;

/** The keys the conditions of an action will ask for on this record. */
export async function sameKeys(
  client: PoolClient,
  storage: Asked<NoOther>['storage'],
  conditions: readonly CompiledMoveCondition[] | undefined,
  recordId: string,
): Promise<readonly string[]> {
  const keys: string[] = [];
  for (const condition of conditions ?? []) {
    if (condition.kind !== 'noOther') continue;
    const at = { client, storage, condition, recordId };
    const says = await whatItSays(at);
    if (says) keys.push(keyOf(at, says));
  }
  return keys;
}

export async function noOtherFact({
  client,
  storage,
  given,
  condition,
  names,
  looks,
}: Asked<NoOther>): Promise<FactAnswer | null> {
  const at = { client, storage, condition, recordId: given.recordId };
  const says = await whatItSays(at);
  if (!says) throw new Error('move condition on a record that is not there');
  const empty = says.said.findIndex((one) => one === null);
  if (empty >= 0)
    return tells(
      MOVE_CONDITION_SENTENCES.sameUnknown(
        given.subject,
        condition.parts[empty]!.label,
      ),
      condition.entityId,
    );
  if (!looks) {
    const { rows: held } = await client.query<{ mine: boolean }>(
      'SELECT pg_try_advisory_xact_lock(hashtextextended($1,0)) AS mine',
      [keyOf(at, says)],
    );
    if (!held[0]!.mine) throw busy(given.subject);
  }
  // Read after the key: what the one before it wrote is there by now.
  const { own, company, state, said, from } = partsOf(at);
  const { rows } = await client.query<{ id: string; state: string }>(
    `SELECT s.${q(own.recordIdentity.column)}::text AS id, ${state} AS state
       ${from} AND ${company} = $2 AND s.${q(own.recordIdentity.column)} <> $1
        AND ${state} = ANY($3::text[])
        AND ${said.map((one, i) => `${one} = ($4::text[])[${String(i + 1)}]`).join(' AND ')}
      ORDER BY 1 LIMIT 1`,
    [given.recordId, says.company, condition.stateIds, says.said],
  );
  const other = rows[0];
  if (!other) return null;
  const words = (title: string | null | undefined) =>
    MOVE_CONDITION_SENTENCES.another(
      names.type(condition.entityId),
      condition.parts.map(({ label }) => label),
      names.state(condition.entityId, other.state),
      title,
    );
  // A person who sees only their own of these is told no more of another one
  // than who may read none (READ-SCOPE-1).
  if (
    !names.mayRead(condition.readQueryId) ||
    !(await names.isTheirs?.(condition.entityId, other.id))
  )
    return hidden(words(undefined));
  const title = await names.title(condition.entityId, other.id);
  return title === null
    ? hidden(words(undefined))
    : tells(words(title), condition.entityId, 1, [
        { recordId: other.id, title, stateId: other.state },
      ]);
}

export type SameStorage = Asked<NoOther>['storage'];
export const quotedName = (name: string) => q(name);
/**
 * BILL-IN-1: the same question for a record that was made just now, against
 * EVERY other one that is not archived, whatever its stage: two drafts of one
 * paper are one too many. It is asked under the same key as the rule itself.
 * Which one it is, is never told here. Else the part that is empty.
 */
export async function anotherSays(
  at: At,
): Promise<'yes' | 'no' | (string & {})> {
  const says = await whatItSays(at);
  if (!says) throw new Error('a record that is not there says nothing');
  const empty = says.said.findIndex((one) => one === null);
  if (empty >= 0) return at.condition.parts[empty]!.label;
  await at.client.query(
    'SELECT pg_advisory_xact_lock(hashtextextended($1,0))',
    [keyOf(at, says)],
  );
  const { own, company, said, from } = partsOf(at);
  const { rows } = await at.client.query(
    `SELECT 1 ${from} AND ${company} = $2 AND s.${q(own.recordIdentity.column)} <> $1
        AND s.archived_at IS NULL
        AND ${said.map((one, i) => `${one} = ($3::text[])[${String(i + 1)}]`).join(' AND ')} LIMIT 1`,
    [at.recordId, says.company, says.said],
  );
  return rows.length ? 'yes' : 'no';
}
