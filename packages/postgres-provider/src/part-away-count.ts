/**
 * PARTS-1: a box that the program fills in meanwhile, or that an engine reads by
 * itself, goes only while every record holds one and the same value, archived ones
 * too: 8 kg would read as 8 pieces, and nobody would see it. That value is then the
 * filler. It is counted when the change is drafted, and again in EVERY switch by
 * which such a box goes (go-live, upgrade, rollback), when the switch holds the
 * live pointer: every ordinary write shares that row, so nothing slips in between.
 *
 * `part_boxes_held` (0512) does each count, so the page and the switch cannot
 * differ. It says how many and which, never what they hold.
 */
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { addPartRow, aloneWithParts } from './part-rows.js';

import {
  enginePart,
  engineParts,
  type EnginePart,
} from '../../canonical-model/src/engine-parts.js';
import {
  boxId,
  ofOneCompany,
  partsAwayOf,
  type BoxAway,
  type PartAway,
} from '../../canonical-model/src/parts-away.js';
import { mustBeGiven } from '../../canonical-model/src/older-may-lack.js';
import type { PartFill } from '../../canonical-model/src/parts-away-schema.js';
import {
  active,
  rows,
  target,
  type Json,
} from '../../canonical-model/src/record-fact.js';
import { nameFieldsOf } from '../../canonical-model/src/record-name-fields.js';
import { physicalNameFor } from '../../compiler/src/storage.js';
import {
  applyCustomizationPatches,
  type CustomizationPatch,
} from '../../customization/src/index.js';
import { boxWords } from '../../customization/src/part-away-words.js';
import type { EnginePartOffer } from '../../customization/src/change-kinds/declare-engine-part.js';
import { recordSourceList } from '../../canonical-model/src/record-source-id.js';
import { companyQueryId } from './document-company-brand.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import type { TrustedRequestContext } from '../../runtime/src/request-context.js';

type Query = Pick<PoolClient, 'query'>;
interface Ask {
  /** A field, a link, or for `any` a record type. */
  readonly box: string;
  readonly holds: 'other' | 'this' | 'any';
  readonly value?: string | null;
}
interface Held {
  readonly many: number;
  readonly few: readonly string[];
}
async function held(
  client: Query,
  releaseId: string,
  asked: readonly Ask[],
): Promise<Held[]> {
  if (!asked.length) return [];
  const { rows: found } = await client.query<{ many: string; few: string[] }>(
    'SELECT many::text, few::text[] FROM north_star_internal.part_boxes_held($1, $2::jsonb)',
    [releaseId, JSON.stringify(asked)],
  );
  // One answer for each question, or nothing may be concluded from any.
  if (found.length !== asked.length)
    throw new TypeError('part_boxes_held answered another question');
  return found.map(({ many, few }) => ({ many: Number(many), few }));
}
const textOf = (fill: PartFill | undefined): string | null =>
  fill === undefined ? null : String(fill.value);
const isCounted = (box: BoxAway) =>
  box.oneValue === true || ('fill' in box && box.fill !== undefined);
// A fixed value for new records in a company without the part says
// nothing about existing rows. Keep the stricter check for engine reads.
const heldEverywhere = (part: PartAway, box: BoxAway) =>
  ofOneCompany(part) ? box.oneValue === true : isCounted(box);
const askOf = (box: BoxAway): Ask => ({
  box: boxId(box),
  holds: 'other',
  value: 'fill' in box ? textOf(box.fill) : null,
});
/** An answer of a box that goes as a whole is looked at with that box. */
const answersOf = (part: PartAway) =>
  part.choices.filter(
    ({ fieldId }) => !part.boxes.some((box) => boxId(box) === fieldId),
  );

export const PART_STILL_HELD = 'CUSTOMIZE_PART_STILL_HELD';
export class PartStillHeldRefusal extends Error {
  readonly code = PART_STILL_HELD;
}
/** Every save of the company waits behind the switch while it counts. */
const COUNT_LIMIT_MILLISECONDS = 5_000;

/** On the switch's own transaction, after it holds the live pointer. */
export async function assertPartsAwayHold(
  client: Query,
  scope: { readonly tenantId: string; readonly environmentId: string },
  liveReleaseId: string,
  targetReleaseId: string,
): Promise<void> {
  // Most applications have nothing away: their designs are not read.
  const { rows: designs } = await client.query<{
    release_id: string;
    desired_state: Buffer;
  }>(
    `SELECT release.release_id, revision.desired_state
       FROM platform.tenant_releases AS release
       JOIN platform.app_package_revisions AS revision
         ON revision.tenant_id = release.tenant_id
        AND revision.revision_id = release.app_package_revision_id
      WHERE release.tenant_id = $1 AND release.environment_id = $2
        AND release.release_id = ANY($3::uuid[])
        AND position('"partsAway"'::bytea IN revision.desired_state) > 0`,
    [scope.tenantId, scope.environmentId, [liveReleaseId, targetReleaseId]],
  );
  const designOf = (id: string): unknown => {
    const found = designs.find((one) => one.release_id === id);
    return found ? JSON.parse(found.desired_state.toString('utf8')) : {};
  };
  const next = designOf(targetReleaseId);
  const before = partsAwayOf(designOf(liveReleaseId));
  // What is away already with the same filler: no record got another one since.
  const was = new Set(
    before.flatMap((part) => [
      ...part.boxes
        .filter((box) => heldEverywhere(part, box))
        .map((box) => JSON.stringify(askOf(box))),
      ...part.choices.map(({ optionId }) => optionId),
    ]),
  );
  const retired = new Set(
    [...rows(next, 'fields'), ...rows(next, 'relations')].flatMap((one) =>
      one.lifecycle === 'retired'
        ? [String(one.fieldId ?? one.relationId)]
        : [],
    ),
  );
  const asks = partsAwayOf(next).flatMap((part) => [
    ...part.boxes
      .filter((box) => heldEverywhere(part, box) && !retired.has(boxId(box)))
      .map((box) => ({ part, ask: askOf(box) }))
      .filter(({ ask }) => !was.has(JSON.stringify(ask))),
    ...answersOf(part)
      .filter(
        ({ fieldId, optionId }) => !retired.has(fieldId) && !was.has(optionId),
      )
      .map(({ fieldId, optionId }) => ({
        part,
        ask: { box: fieldId, holds: 'this', value: optionId } as Ask,
      })),
  ]);
  if (!asks.length) return;
  const limits = await client.query<{ was: string }>(
    "SELECT current_setting('statement_timeout') AS was",
  );
  const limit = (to: string) =>
    client.query("SELECT set_config('statement_timeout', $1, true)", [to]);
  await limit(String(COUNT_LIMIT_MILLISECONDS));
  const found = await held(
    client,
    targetReleaseId,
    asks.map(({ ask }) => ask),
  ).catch((error: unknown) => {
    // Never skipped: a count that is not finished refuses the switch.
    if ((error as { code?: unknown }).code === '57014')
      throw new PartStillHeldRefusal(
        `What the records hold could not be counted in ${String(COUNT_LIMIT_MILLISECONDS / 1_000)} seconds, so nothing was switched. Nothing was changed. Try again when fewer people are at work.`,
      );
    throw error;
  });
  await limit(limits.rows[0]!.was);
  const at = found.findIndex(({ many }) => many > 0);
  if (at < 0) return;
  const { part } = asks[at]!;
  // Switching (including rollback) is a different decision from looking
  // at a draft. A switch has no current proof of the caller's record reads.
  throw new PartStillHeldRefusal(
    `“${part.label}” cannot be away. The records no longer agree with this change. Nothing was changed. In Customize, put “${part.label}” away again to see what has to be done first.`,
  );
}
const many = (count: number, one: string, more: string) =>
  `${String(count)} ${count === 1 ? one : more}`;

/** What a write would send for what a column holds, as text. */
function asWritten(field: Json): string | null {
  const column = `r.${physicalNameFor('column', String(field.fieldId))}`;
  const type = field.fieldType as Json;
  const fine = type.precision === 'millisecond' ? '.MS' : '';
  switch (type.kind) {
    case 'addressFieldType':
      return null;
    case 'integerFieldType':
    case 'exactDecimalFieldType':
    case 'moneyFieldType':
    case 'quantityFieldType':
      return `trim_scale(${column})::text`;
    case 'dateFieldType':
      return `to_char(${column}, 'YYYY-MM-DD')`;
    case 'timeFieldType':
      return `to_char(${column}, 'HH24:MI:SS${fine}')`;
    case 'dateTimeFieldType':
      return type.timezoneSemantics === 'offsetDateTime'
        ? `${column}::text`
        : `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS${fine}"Z"')`;
    default:
      return `${column}::text`;
  }
}
async function valueOf(
  client: PoolClient,
  scope: TrustedRequestContext,
  field: Json,
  recordId: string,
): Promise<string | null> {
  const said = asWritten(field);
  if (said === null) return null;
  const { rows: found } = await withModuleRuntimeRole(client, () =>
    client.query<{ value: string | null }>(
      `SELECT DISTINCT ${said} AS value
         FROM north_star_module.${physicalNameFor('table', target(field.entity))} r
        WHERE r.tenant_id = $1 AND r.environment_id = $2 AND r.record_id = $3 LIMIT 2`,
      [scope.tenantId, scope.environmentId, recordId],
    ),
  );
  // An ID can occur in several companies. Only a common candidate may
  // go on to the second count, which still checks every actual record.
  return found.length === 1 ? found[0]!.value : null;
}

/** Whether this person reads every record of a type, in every company, and all of
 * it. Anybody else is told of no record and no number: a count tells it too. */
export async function readsEvery(
  client: Query,
  scope: Pick<
    TrustedRequestContext,
    'tenantId' | 'environmentId' | 'principalId'
  >,
  live: unknown,
  entityId: string,
): Promise<boolean> {
  const read = rows(live, 'queries').find(
    (one) =>
      active(one) &&
      one.queryType === 'get' &&
      target(one.sourceEntity) === entityId,
  );
  if (!read) return false;
  const resource = target(
    rows(live, 'permissions').find(
      (one) => active(one) && one.permissionId === target(read.permission),
    )?.resource,
  );
  if (!resource) return false;
  const limited = rows(live, 'roleReads').flatMap((one) =>
    JSON.stringify(one).includes(JSON.stringify(entityId))
      ? [String(one.roleKey)]
      : [],
  );
  const { rows: found } = await client.query<{ all: boolean }>(
    `SELECT EXISTS (
       SELECT FROM platform.current_policy_memberships m
         JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
         JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
        WHERE (m.tenant_id, m.environment_id, m.principal_id) = ($1, $2, $3)
          AND m.legal_entity_id IS NULL AND g.permission_id = $4
          AND g.resource_id = $6
          AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
          AND NOT (r.role_key = ANY($5::text[]) OR split_part(r.role_key, ':', 2) = ANY($5::text[]))) AS all`,
    [
      scope.tenantId,
      scope.environmentId,
      scope.principalId,
      target(read.permission),
      limited,
      resource,
    ],
  );
  return found[0]!.all;
}

/**
 * A value copied into a design is visible in its signed review text.
 * Check before comparing a candidate, and again before showing that text.
 * An answer that is held is itself record data, even without a name or count.
 */
export async function partReadProblem(
  client: Query,
  scope: TrustedRequestContext,
  live: unknown,
  change: CustomizationPatch,
  design: unknown = live,
): Promise<string | null> {
  const words = boxWords(design);
  const types = new Set(
    rows(live, 'entities').map(({ entityId }) => String(entityId)),
  );
  const checked = new Set<string>();
  for (const member of change.kind === 'changeSet'
    ? change.patches
    : [change]) {
    if (
      member.kind === 'declareEnginePart' &&
      member.writes?.back &&
      partsAwayOf(live).some(
        (one) => one.partId === member.part && ofOneCompany(one),
      ) &&
      !(await mayChooseCompanies(client, scope, live))
    )
      return OWNER_NEEDED;
    if (member.kind !== 'declareEnginePart' || !member.writes?.away) continue;
    const part = member.writes.away;
    if (member.companies && !(await mayChooseCompanies(client, scope, live)))
      return OWNER_NEEDED;
    for (const entityId of [
      ...together(design, part.boxes)
        .filter((group) => group.some(isCounted))
        .flatMap((group) => group.map((box) => box.entityId)),
      ...part.choices.map(({ fieldId }) => words.typeOf(fieldId)),
    ]) {
      if (!types.has(entityId) || checked.has(entityId)) continue;
      if (!(await readsEvery(client, scope, live, entityId)))
        return `To put this part away, you need to see every box on every “${words.type(entityId)}” in every company. Ask someone who can, or keep “${part.label}”.`;
      checked.add(entityId);
    }
  }
  return null;
}

/** Records by the name their lists call them, for whoever may read them. */
async function named(
  client: PoolClient,
  scope: TrustedRequestContext,
  live: unknown,
  entityId: string,
  { many: count, few }: Held,
  company?: string,
): Promise<string> {
  const words = boxWords(live);
  const type = words.type(entityId);
  if (!(await readsEvery(client, scope, live, entityId)))
    return `records of “${type}”, which you may not all read`;
  const { name, code } = nameFieldsOf(live, entityId);
  const called = name ?? code;
  const { rows: found } = called
    ? await withModuleRuntimeRole(client, () =>
        client.query<{ name: string | null; gone: boolean }>(
          // The count returns bare IDs. An ambiguous ID contributes to the
          // count but cannot safely be named for either company.
          `SELECT min(r.${physicalNameFor('column', called)}::text) AS name, bool_or(r.archived_at IS NOT NULL) AS gone
             FROM north_star_module.${physicalNameFor('table', entityId)} r
            WHERE r.tenant_id = $1 AND r.environment_id = $2 AND r.record_id = ANY($3::uuid[])
            ${company ? 'AND r.legal_entity_id=$4::uuid AND r.archived_at IS NULL' : ''}
            GROUP BY r.record_id HAVING count(*) = 1
            ORDER BY gone, name`,
          [
            scope.tenantId,
            scope.environmentId,
            few,
            ...(company ? [company] : []),
          ],
        ),
      )
    : { rows: [] };
  const names = found.flatMap((one) =>
    one.name ? [`“${one.name}”${one.gone ? ' (archived)' : ''}`] : [],
  );
  const rest = count - names.length;
  return names.length
    ? `“${type}”: ${names.join(', ')}${rest > 0 ? ` and ${String(rest)} more` : ''}`
    : many(count, `record of “${type}”`, `records of “${type}”`);
}

/** Boxes that take one filler: a box on a form that is filled from another one
 * holds what that one does, or an engine would refuse every line. */
function together(live: unknown, boxes: readonly BoxAway[]): BoxAway[][] {
  const groups = boxes.map((box) => new Set([boxId(box)]));
  const at = (id: string) => groups.find((one) => one.has(id));
  const walk = (node: unknown, holder: string | undefined): void => {
    if (Array.isArray(node)) for (const one of node) walk(one, holder);
    else if (node && typeof node === 'object') {
      const row = node as Json;
      const own = typeof row.fieldId === 'string' ? row.fieldId : holder;
      const [mine, from] = [
        at(own ?? ''),
        typeof row.sourceFieldId === 'string'
          ? at(row.sourceFieldId)
          : undefined,
      ];
      if (mine && from && mine !== from) {
        for (const id of from) mine.add(id);
        groups.splice(groups.indexOf(from), 1);
      }
      for (const one of Object.values(row)) walk(one, own);
    }
  };
  walk(rows(live, 'surfaces'), undefined);
  return groups.map((ids) => boxes.filter((box) => ids.has(boxId(box))));
}

class CannotGo extends Error {}

/** The entry of a part with the value that all its records hold, or why not. */
async function countedEntry(
  client: PoolClient,
  scope: TrustedRequestContext,
  releaseId: string,
  live: unknown,
  /** The design it is put away from: a box may be new with the same change. */
  design: unknown,
  away: PartAway,
  had: PartAway | undefined,
): Promise<PartAway> {
  const words = boxWords(design);
  const inUse = new Map(
    [...rows(live, 'fields'), ...rows(live, 'relations')].map((one) => [
      String(one.fieldId ?? one.relationId),
      one,
    ]),
  );
  const types = new Set(
    rows(live, 'entities').map(({ entityId }) => String(entityId)),
  );
  const ask = (asked: readonly Ask[]) => held(client, releaseId, asked);
  /** A box that is new with this change is empty in every record there is. */
  const others = async (box: BoxAway, value: string | null): Promise<Held> => {
    if (inUse.has(boxId(box)))
      return (await ask([{ box: boxId(box), holds: 'other', value }]))[0]!;
    return value !== null && types.has(box.entityId)
      ? (await ask([{ box: box.entityId, holds: 'any' }]))[0]!
      : { many: 0, few: [] };
  };
  const refuse = (why: string) =>
    new CannotGo(
      `“${away.label}” cannot be put away yet, and nothing of it goes. ${why}`,
    );
  const fresh = away.boxes.filter(
    (box) => !had?.boxes.some((one) => boxId(one) === boxId(box)),
  );
  const settled = new Map<string, BoxAway>();
  for (const group of together(design, fresh)) {
    if (!group.some(isCounted)) continue;
    const fills = [
      ...new Set(
        group.flatMap((box) =>
          'fill' in box && box.fill ? [JSON.stringify(box.fill)] : [],
        ),
      ),
    ];
    const own = fills[0] ? (JSON.parse(fills[0]) as PartFill) : undefined;
    const differ = async (value: string | null) => {
      for (const box of group) {
        const found = await others(box, value);
        if (found.many) return { box, ...found };
      }
      return null;
    };
    const first = await differ(textOf(own));
    let fill = own;
    if (first) {
      // All may hold another one than the part's own: then that is the filler.
      const field = inUse.get(boxId(first.box));
      const value =
        field && 'fieldId' in field
          ? await valueOf(client, scope, field, first.few[0]!)
          : null;
      const link = !('fieldId' in first.box);
      const second = link ? first : await differ(value);
      if (second || value === '' || (value?.length ?? 0) > 4_000) {
        const name = words.box(boxId(first.box));
        throw refuse(
          `Not every record holds the same in “${name}”, and nobody would see it any more. These hold ${own ? `something other than “${words.value(boxId(first.box), own.value)}”` : 'something in it'}: ${await named(client, scope, live, first.box.entityId, first)}. ${own ? `Give them “${words.value(boxId(first.box), own.value)}” first (an archived one is restored for it)` : 'Empty it there first'}, or keep “${away.label}”.`,
        );
      }
      fill =
        value === null
          ? undefined
          : {
              kind: 'fixed',
              value:
                (field?.fieldType as Json).kind === 'booleanFieldType'
                  ? value === 'true'
                  : value,
            };
    } else if (fills.length > 1)
      throw refuse(
        `Its boxes ${group.map((box) => `“${words.box(boxId(box))}”`).join(', ')} hold the same in every record, and the part says something different for each.`,
      );
    for (const box of group) {
      if (!('fieldId' in box)) continue;
      const row = rows(design, 'fields').find(
        ({ fieldId }) => fieldId === box.fieldId,
      );
      if (fill === undefined && row?.defaultSemantics === 'declaredDefault')
        throw refuse(
          `“${words.box(box.fieldId)}” is empty, but a new record would get the default value. Change the default first, or keep “${away.label}”.`,
        );
      if (fill === undefined && mustBeGiven(row))
        throw refuse(
          `“${words.box(box.fieldId)}” has to be filled in, and no record has anything in it yet, so there is no value to go on with. Fill it in first, or keep “${away.label}”.`,
        );
      const { fill: _own, oneValue: _one, ...rest } = box;
      void [_own, _one];
      settled.set(box.fieldId, {
        ...rest,
        ...(fill ? { fill } : { oneValue: true as const }),
      });
    }
  }
  const answers = answersOf(away).filter(
    ({ fieldId, optionId }) =>
      inUse.has(fieldId) &&
      !had?.choices.some((one) => one.optionId === optionId),
  );
  const holding = await ask(
    answers.map(({ fieldId, optionId }) => ({
      box: fieldId,
      holds: 'this',
      value: optionId,
    })),
  );
  const at = holding.findIndex(({ many: count }) => count > 0);
  if (at >= 0) {
    const { fieldId, optionId } = answers[at]!;
    throw refuse(
      `“${words.value(fieldId, optionId)}” is still the answer in “${words.box(fieldId)}” here: ${await named(client, scope, live, words.typeOf(fieldId), holding[at]!)}. Choose another one there first, or keep “${away.label}”.`,
    );
  }
  return {
    ...away,
    boxes: away.boxes.map((box) => settled.get(boxId(box)) ?? box),
  };
}

/**
 * The change as it is stored: each part it puts away with what every record holds,
 * counted now; or in words why it cannot go.
 */
export async function countPartsAway(
  client: PoolClient,
  scope: TrustedRequestContext,
  releaseId: string,
  live: unknown,
  authored: Record<string, unknown>,
  change: CustomizationPatch,
): Promise<
  { readonly change: CustomizationPatch } | { readonly refused: string }
> {
  const members = change.kind === 'changeSet' ? change.patches : [change];
  const counted: (typeof members)[number][] = [];
  try {
    for (const member of members) {
      if (member.kind === 'declareEnginePart' && member.writes?.back) {
        const problem = await partReadProblem(client, scope, live, member);
        if (problem) return { refused: problem };
      }
      if (member.kind !== 'declareEnginePart' || !member.writes?.away) {
        counted.push(member);
        continue;
      }
      const at = counted.length
        ? applyCustomizationPatches(authored, [...counted])
        : null;
      const design = at?.status === 'applied' ? at.authored : authored;
      // A prior member may have made a field copy another one. Check the
      // same grouping we are about to count, with the rights of the live release.
      const unread = await partReadProblem(client, scope, live, member, design);
      if (unread) return { refused: unread };
      if (member.companies) {
        const question = await companyQuestion(
          client,
          releaseId,
          member.part,
          member.writes.away.open,
        );
        if (
          member.companies.some(
            ({ company }) =>
              !question.companies.some(
                (one) => one.active && one.company === company.toLowerCase(),
              ),
          )
        )
          return {
            refused: 'Choose only companies in use. Open the list again.',
          };
        if (
          counted.some(
            (one) =>
              one.kind === 'declareEnginePart' &&
              one.part === member.part &&
              one.companies,
          )
        )
          return {
            refused: 'Choose the companies of this part once in a change.',
          };
        counted.push({
          ...member,
          writes: { ...member.writes, companyReview: question.review },
        });
        continue;
      }
      const away = await countedEntry(
        client,
        scope,
        releaseId,
        live,
        design,
        member.writes.away,
        partsAwayOf(design).find(({ partId }) => partId === member.part),
      );
      counted.push({
        ...member,
        writes: { ...member.writes, away },
      } as typeof member);
    }
  } catch (error) {
    if (error instanceof CannotGo) return { refused: error.message };
    throw error;
  }
  return {
    change:
      change.kind === 'changeSet'
        ? ({ ...change, patches: counted } as CustomizationPatch)
        : (counted[0]! as CustomizationPatch),
  };
}

/**
 * Beside the change, for whoever reads it before the yes: how many records hold
 * something that nobody sees meanwhile, or came without what is a must again. It
 * is counted now and no part of what is signed: people go on working.
 */
export async function partsAwayCounted(
  client: PoolClient,
  scope: TrustedRequestContext,
  releaseId: string,
  live: unknown,
  change: CustomizationPatch,
): Promise<string | null> {
  const words = boxWords(live);
  const said: string[] = [];
  const there = new Set(
    [...rows(live, 'fields'), ...rows(live, 'relations')].map((one) =>
      String(one.fieldId ?? one.relationId),
    ),
  );
  const tell = async (
    part: Pick<EnginePart, 'label'>,
    boxes: readonly BoxAway[],
    holds: 'other' | 'this',
    sentence: (box: string, records: string, one: boolean) => string,
  ) => {
    const known: BoxAway[] = [];
    for (const box of boxes)
      if (
        there.has(boxId(box)) &&
        (await readsEvery(client, scope, live, box.entityId))
      )
        known.push(box);
    const found = await held(
      client,
      releaseId,
      known.map((box) => ({ box: boxId(box), holds, value: null })),
    );
    for (const [at, { many: count }] of found.entries())
      if (count) {
        const box = known[at]!;
        said.push(
          `“${part.label}”: ${sentence(
            words.box(boxId(box)),
            many(count, 'record', 'records'),
            count === 1,
          )}`,
        );
      }
  };
  for (const member of change.kind === 'changeSet'
    ? change.patches
    : [change]) {
    if (member.kind !== 'declareEnginePart') continue;
    if (member.companies && member.writes?.away) {
      if (!(await mayChooseCompanies(client, scope, live))) return OWNER_NEEDED;
      const part = member.writes.away;
      const question = await companyQuestion(
        client,
        releaseId,
        member.part,
        part.open,
      );
      if (question.review !== member.writes.companyReview) return REVIEW_MOVED;
      said.push(
        `“${part.label}” by company. Where it ends, nothing new starts and open work can still be finished.`,
      );
      const source = part.open && recordSourceList(part.open);
      const query =
        source &&
        target(
          rows(live, 'surfaces').find((surface) => surface.surfaceId === source)
            ?.dataSource,
        );
      const entity =
        query &&
        target(
          rows(live, 'queries').find((one) => one.queryId === query)
            ?.sourceEntity,
        );
      for (const one of question.companies) {
        const keep = member.companies.find(
          ({ company }) => company.toLowerCase() === one.company,
        );
        const next = keep
          ? keep.state === 'chosen' && one.ifChosen === 'chosen'
            ? 'chosen, waiting to begin'
            : 'begun'
          : one.ifOmitted;
        const open =
          one.many && entity && (await readsEvery(client, scope, live, entity))
            ? await named(client, scope, live, entity, one, one.company)
            : String(one.many);
        said.push(
          `“${one.label}” will be ${next}.${part.open ? ` Open here: ${open}.` : ''}`,
        );
      }
      continue;
    }
    const had = partsAwayOf(live).find(({ partId }) => partId === member.part);
    if (member.writes?.away)
      await tell(
        member.writes.away,
        member.writes.away.boxes.filter(
          (box) => !had?.boxes.some((one) => boxId(one) === boxId(box)),
        ) as readonly BoxAway[],
        'other',
        (box, records, one) =>
          `${records} ${one ? 'holds' : 'hold'} something in “${box}” now. That stays, and nobody sees it meanwhile.`,
      );
    else if (member.writes?.back && had) {
      const musts = new Set(
        [...rows(live, 'fields'), ...rows(live, 'relations')].flatMap((one) =>
          active(one) &&
          // CHANGE-MUST: an older one that may lack it is asked at its next edit.
          (one.presence === 'required' ||
            one.required === true ||
            one.olderMayLack === 'whenEdited')
            ? [String(one.fieldId ?? one.relationId)]
            : [],
        ),
      );
      await tell(
        enginePart(member.part) ?? had,
        had.boxes.filter((box) => musts.has(boxId(box))),
        'this',
        (box, records, one) =>
          `${records} ${one ? 'has' : 'have'} nothing in “${box}”, which has to be filled in again: it is asked when somebody changes ${one ? 'it' : 'one'}.`,
      );
    }
  }
  return said.length ? said.join(' ') : null;
}

const OWNER_NEEDED =
  'The owner who can read the companies must choose where this part belongs.';
export const REVIEW_MOVED =
  'The companies or their open work changed. Nothing was changed. Open the list again and review the new figures.';
interface PartCompany extends Held {
  readonly company: string;
  readonly label: string;
  readonly active: boolean;
  readonly state: 'chosen' | 'begun' | 'ending' | null;
  readonly ifChosen: 'chosen' | 'begun';
  readonly ifOmitted: 'ending' | 'away';
}
interface PartQuestion {
  readonly companies: readonly PartCompany[];
  readonly review: string;
}

/** Company names, even the name of one which is archived, belong only in a
 * review for someone who can read every company. The owner's seat is checked
 * separately by the database, including when a previously issued form returns. */
async function mayChooseCompanies(
  client: Query,
  scope: TrustedRequestContext,
  live: unknown,
): Promise<boolean> {
  const entity = target(
    rows(live, 'queries').find(
      (one) => one.queryId === companyQueryId && active(one),
    )?.sourceEntity,
  );
  if (!entity || !(await readsEvery(client, scope, live, entity))) return false;
  const { rows: owners } = await client.query<{ owner: boolean }>(
    'SELECT platform.stock_tracking_owner() AS owner',
  );
  return owners[0]?.owner === true;
}

export async function companyQuestion(
  client: Query,
  releaseId: string,
  part: string,
  source?: string,
): Promise<PartQuestion> {
  const { rows: asked } = await client.query<{ answer: PartQuestion }>(
    'SELECT box::jsonb AS answer FROM north_star_internal.part_boxes_held($1,$2::jsonb)',
    [
      releaseId,
      JSON.stringify([{ box: part, holds: 'partInCompanies', source }]),
    ],
  );
  const answer = asked[0]?.answer;
  if (
    asked.length !== 1 ||
    !answer ||
    !Array.isArray(answer.companies) ||
    !/^[0-9a-f]{64}$/u.test(answer.review)
  )
    throw new Error('The companies of the part could not be checked');
  return answer;
}

/** Only the active companies and the present choice go to the form. Counts
 * and record IDs stay on the server. A change never invents a company. */
export async function companyPartOffers(
  client: Query,
  scope: TrustedRequestContext,
  releaseId: string,
  live: unknown,
): Promise<EnginePartOffer[]> {
  if (!(await mayChooseCompanies(client, scope, live))) return [];
  const offers: EnginePartOffer[] = [];
  for (const part of engineParts()) {
    if ((part.width ?? 'design') === 'design') continue;
    const question = await companyQuestion(client, releaseId, part.partId);
    const companies = question.companies
      .filter(({ active }) => active)
      .map(({ company, label, state }) => ({ company, label, state }));
    if (companies.length)
      offers.push({
        part: part.partId,
        show: true,
        make: [],
        label: `${part.label} by company`,
        about: part.about,
        companies,
        ...(partsAwayOf(live).some(
          (one) => one.partId === part.partId && ofOneCompany(one),
        ) && { byCompany: true as const }),
      });
  }
  return offers;
}

/** One change of an already approved part, without a release. The owner
 * first reads what would happen. The yes takes the release row alone before
 * reading the same question again and writing that one company's answer. */
export async function decideCompanyPart(
  client: PoolClient,
  scope: TrustedRequestContext,
  releaseId: string,
  live: unknown,
  input: {
    readonly part: string;
    readonly company: string;
    readonly becomes: 'begun' | 'ending';
    readonly review?: string;
  },
): Promise<{ message: string; review?: string }> {
  const { part: partId, company, becomes, review } = input;
  const part = partsAwayOf(live).find(
    (one) => one.partId === partId && ofOneCompany(one),
  );
  if (
    !part ||
    !enginePart(partId) ||
    !['begun', 'ending'].includes(becomes) ||
    !(await mayChooseCompanies(client, scope, live))
  )
    throw new PartStillHeldRefusal(OWNER_NEEDED);
  if (review !== undefined) await aloneWithParts(client);
  const question = await companyQuestion(client, releaseId, partId, part.open);
  const one = question.companies.find(
    (row) => row.company === company && row.active,
  );
  if (!one) throw new PartStillHeldRefusal(REVIEW_MOVED);
  const current = createHash('sha256')
    .update(
      JSON.stringify([releaseId, partId, company, becomes, question.review]),
    )
    .digest('hex');
  if (review !== undefined) {
    if (current !== review) throw new PartStillHeldRefusal(REVIEW_MOVED);
    await addPartRow(client, { company, part: partId, becomes });
    return {
      message: `“${part.label}” ${becomes === 'begun' ? 'has begun' : 'is ending'} in “${one.label}”.`,
    };
  }
  if (
    becomes === 'begun'
      ? one.state === 'begun'
      : one.state !== 'begun' && one.state !== 'chosen'
  )
    throw new PartStillHeldRefusal(REVIEW_MOVED);
  const source = part.open && recordSourceList(part.open);
  const query =
    source &&
    target(
      rows(live, 'surfaces').find((surface) => surface.surfaceId === source)
        ?.dataSource,
    );
  const entity =
    query &&
    target(
      rows(live, 'queries').find((item) => item.queryId === query)
        ?.sourceEntity,
    );
  const open =
    one.many && entity && (await readsEvery(client, scope, live, entity))
      ? await named(client, scope, live, entity, one, one.company)
      : String(one.many);
  const what = becomes === 'begun' ? 'Begin' : 'End';
  const stays =
    becomes === 'ending'
      ? ' Nothing new starts. Work already open can still be finished.'
      : '';
  const present = part.open ? ` Open here: ${open}.` : '';
  return {
    review: current,
    message: `${what} “${part.label}” in “${one.label}”?${present}${stays} Only this company changes.`,
  };
}
