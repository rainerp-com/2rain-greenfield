/**
 * LINK-START-1 on PostgreSQL: contracts, jobs, sites, customers and people in
 * two companies. Ana may read everything; Ben is given less by each test. The
 * links of a saved record are set by actions written into the design by hand:
 * no change kind writes them yet.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { openComposedApplicationRuntime } from '../../apps/api/src/composition-root.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import {
  CONTRACTS,
  CUSTOMER_FIELD,
  entity,
  field,
  JOBS,
  LINK_START_TYPES,
  PEOPLE,
  relation,
  SITES,
} from './link-start-fixture.js';
import { composeSteps } from './three-in-one-setup.js';
import { SCOPE, timeWorld, type Person } from './time-clock-world.js';

type Json = Record<string, unknown>;
interface StoragePlan {
  readonly entities: readonly {
    readonly entityId: string;
    readonly physicalTableName: string;
  }[];
  readonly relations: readonly {
    readonly relationId: string;
    readonly relationColumn: { readonly physicalName: string };
  }[];
}
export const N = 'northstar.app:';
const SHARED = ['party', PEOPLE, 'custom_depots'];
/** The links of a contract and of a job that an action changes. */
const SETS = [
  [CONTRACTS, 'customer'],
  [CONTRACTS, 'site'],
  [CONTRACTS, 'salesperson'],
  [JOBS, 'customer'],
  [JOBS, 'site'],
] as const;

/** `custom_…`: the whole name of a link the design did not name itself. */
const named = (type: string, link: string) =>
  link.startsWith('custom_') ? link : `${type}_${link}`;

export async function openLinkStartShop(
  slug: string,
  changes: readonly unknown[],
  /** More links an action changes: the type, and the link's own words. */
  also: readonly (readonly [string, string])[] = [],
) {
  const releaseOf = (previous: unknown, design: readonly unknown[]) => {
    const { authored } = composeSteps(
      [CUSTOMER_FIELD, LINK_START_TYPES, ...design].map((change, at) => ({
        name: `Step ${String(at + 1)}`,
        // One that goes by the design so far is a function of it.
        draft: (so) =>
          typeof change === 'function'
            ? (change as (so: Json) => Json)(so)
            : (change as Json),
      })),
    );
    authored.package = (
      JSON.parse(
        readFileSync('apps/web/release/app.authored.json', 'utf8'),
      ) as Json
    ).package;
    const operations = authored.operations as Json[];
    for (const [type, link] of [...SETS, ...also]) {
      const update = operations.find(
        (o) => o.operationId === `${N}operation.${type}_update`,
      )!;
      operations.push({
        ...update,
        operationId: `${N}operation.${type}_set_${link}`,
        label: `Set the ${link}`,
        confirmation: 'humanRequired',
        effect: {
          ...(update.effect as Json),
          kind: 'setRelationEffect',
          relationId: relation(named(type, link)),
        },
      });
    }
    return nextPlatformRelease(
      previous,
      authored,
      customPermissionBindings(authored),
    );
  };
  let release: unknown = releaseOf(
    readCompiledRelease('apps/web/release/app.compiled'),
    changes,
  );
  const w = await timeWorld(slug, release);
  const invoke = (
    who: Person,
    operation: string,
    input: Json,
    company: string = COMPANY,
  ) =>
    w.run(who.actor, async (view) => {
      const operationId = `${N}operation.${operation}`;
      const { operationMediation, operationGateway } = w.world.runtime;
      return operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: input as never,
          idempotencyKey: randomUUID(),
          confirmationGrant: /_set_|_archive$/u.test(operation)
            ? operationMediation.issueConfirmationGrant(
                view,
                operationId,
                input as never,
              )
            : null,
        },
        operationMediation.issueInvocation(view, 'UI', company),
      );
    });
  const input = (
    type: string,
    values: Json,
    links: Readonly<Record<string, string>>,
    company: string,
    leftEmpty: readonly string[],
  ) => ({
    recordId: randomUUID(),
    ...(SHARED.includes(type) ? {} : { legalEntityId: company }),
    values: Object.fromEntries(
      Object.entries(values).map(([key, value]) => [
        field(key.startsWith('custom_') ? key : `${type}_${key}`),
        value,
      ]),
    ),
    relations: Object.fromEntries(
      Object.entries(links).map(([key, id]) => [
        relation(key.startsWith('custom_') ? key : `${type}_${key}`),
        id,
      ]),
    ),
    ...(leftEmpty.length ? { leftEmpty } : {}),
  });
  const create = async (
    type: string,
    values: Json = {},
    links: Readonly<Record<string, string>> = {},
    {
      who = w.ana,
      company = COMPANY,
      leftEmpty = [],
    }: {
      who?: Person;
      company?: string;
      leftEmpty?: readonly string[];
    } = {},
  ) => {
    const asked = input(
      type,
      {
        ...(type === 'party' || type.endsWith('_lines')
          ? {}
          : { name: 'Test' }),
        ...values,
      },
      links,
      company,
      leftEmpty,
    );
    const done = await invoke(who, `${type}_create`, asked, company);
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return asked.recordId;
  };
  const read = async (
    type: string,
    id: string,
    { who = w.ana, company = COMPANY }: { who?: Person; company?: string } = {},
  ) =>
    (
      await w.run(who.actor, (view) =>
        w.world.runtime.queryGateway.invoke(view, {
          schemaVersion: 'northstar.semantic-query-request/v1',
          queryId: `${N}query.${type}_get`,
          arguments: {
            recordId: id,
            ...(SHARED.includes(type) ? {} : { [SCOPE(type)]: company }),
          },
        } as never),
      )
    ).records[0]!;
  /** Where a link is stored, from the storage plan of the live release. */
  const plan = (
    await w.admin.query<{ plan: StoragePlan }>(
      `SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
         FROM platform.active_release_pointers p
         JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
         JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
         JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
          AND blob.artifact_kind = 'projectionChunk'
        WHERE p.tenant_id = $1
          AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`,
      [w.tenant],
    )
  ).rows[0]!.plan;
  const tableOf = (type: string) =>
    plan.entities.find(({ entityId }) => entityId === entity(type))!
      .physicalTableName;
  const columnOf = (relationId: string) =>
    plan.relations.find((one) => one.relationId === relationId)!.relationColumn
      .physicalName;
  /** The link as it is stored, and what the page says of it. */
  const linkOf = async (
    type: string,
    id: string,
    link: string,
    at: { who?: Person; company?: string } = {},
  ) => {
    const { rows } = await w.admin.query<{ id: string | null }>(
      `SELECT "${columnOf(relation(named(type, link)))}"::text AS id FROM north_star_module."${tableOf(type)}" WHERE record_id = $1`,
      [id],
    );
    const { values } = await read(type, id, at);
    return [
      rows[0]!.id,
      (values[field(`${type}_${link}_comes_from`)] ?? null) as string | null,
    ] as const;
  };
  const edit = async (type: string, id: string, values: Json, who = w.ana) => {
    const { revision } = await read(type, id);
    const done = await invoke(who, `${type}_update`, {
      recordId: id,
      expectedRevision: revision,
      patch: Object.fromEntries(
        Object.entries(values).map(([key, value]) => [
          field(key.startsWith('custom_') ? key : `${type}_${key}`),
          value,
        ]),
      ),
    });
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return done;
  };
  const relink = async (
    type: string,
    id: string,
    link: string,
    target: string | null,
    who = w.ana,
  ) => {
    const { revision } = await read(type, id);
    const done = await invoke(who, `${type}_set_${link}`, {
      recordId: id,
      expectedRevision: revision,
      target,
    });
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return done;
  };
  /** Archived behind every check, as a race would leave it. */
  const archived = (type: string, id: string) =>
    w.admin.query(
      `UPDATE north_star_module."${tableOf(type)}" SET archived_at = clock_timestamp() WHERE record_id = $1`,
      [id],
    );
  const act = async (type: string, verb: string, id: string) =>
    invoke(w.ana, `${type}_${verb}`, {
      recordId: id,
      expectedRevision: (await read(type, id)).revision,
    });
  /** The next release, with these changes instead of the first ones. */
  const ship = async (instead: readonly unknown[]) => {
    release = releaseOf(release, instead);
    const next = await openComposedApplicationRuntime({
      compiledApplication: release,
      databaseUrl: w.world.databaseUrl,
      tenantSlug: 'agent-world',
    });
    await next.close();
  };
  let parties = 0;
  const person = (name: string) => create(PEOPLE, { name });
  const customer = (salesperson?: string) => {
    parties += 1;
    return create(
      'party',
      { number: `L-${String(parties)}`, name: `Account L${String(parties)}` },
      salesperson ? { custom_party_salesperson: salesperson } : {},
    );
  };
  const site = (
    values: Json = {},
    links: Readonly<Record<string, string>> = {},
    company: string = COMPANY,
  ) => create(SITES, values, links, { company });
  return {
    w,
    invoke,
    create,
    read,
    linkOf,
    edit,
    relink,
    act,
    archived,
    ship,
    tableOf,
    person,
    customer,
    site,
  };
}
