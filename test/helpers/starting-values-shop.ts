/**
 * LOOKUP-KEEP-1: jobs, parts and mark-ups in two companies, with two people.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';
import {
  BANDS,
  DEAR_ITEMS,
  field,
  HOURLY,
  ITEM_STEPS,
  JOBS,
  OWN_PRICE,
  PAYER_STEPS,
  relation,
  STARTING_RULES,
  STARTING_SETUP,
} from './starting-values-fixture.js';
import { typed } from './starting-values-world.js';
import { composeSteps } from './three-in-one-setup.js';
import { SCOPE, timeWorld, type Person } from './time-clock-world.js';

type Json = Record<string, unknown>;
export const N = 'northstar.app:';
const SET = (link: string) => `${JOBS}_set_${link}`;
export const FROM = 'Hourly price of Customer';

/** `setLink`: with the actions, written by hand, that change the customer or
 * the payer of a saved job. No page can show a release that holds one yet. */
export async function openStartingShop(slug: string, setLink: boolean) {
  const { authored } = composeSteps([
    ...STARTING_SETUP,
    ...STARTING_RULES,
    ...ITEM_STEPS,
    DEAR_ITEMS,
    ...(setLink ? PAYER_STEPS : []),
  ]);
  authored.package = (
    JSON.parse(
      readFileSync('apps/web/release/app.authored.json', 'utf8'),
    ) as Json
  ).package;
  if (setLink) {
    // Design data no change kind writes yet: the link of a saved job is set.
    const operations = authored.operations as Json[];
    const update = operations.find(
      (o) => o.operationId === `${N}operation.${JOBS}_update`,
    )!;
    for (const link of ['customer', 'payer'])
      operations.push({
        ...update,
        operationId: `${N}operation.${SET(link)}`,
        label: `Set the ${link}`,
        confirmation: 'humanRequired',
        effect: {
          ...(update.effect as Json),
          kind: 'setRelationEffect',
          relationId: relation(`${JOBS}_${link}`),
        },
      });
  }
  const release = nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    authored,
    customPermissionBindings(authored),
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
      return w.world.runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: input as never,
          idempotencyKey: randomUUID(),
          ...([SET('customer'), SET('payer')].includes(operation)
            ? {
                confirmationGrant:
                  w.world.runtime.operationMediation.issueConfirmationGrant(
                    view,
                    operationId,
                    input as never,
                  ),
              }
            : { confirmationGrant: null }),
        },
        w.world.runtime.operationMediation.issueInvocation(view, 'UI', company),
      );
    });
  const create = async (
    type: string,
    values: Json,
    links: Record<string, string> = {},
    company: string = COMPANY,
    who = w.ana,
  ) => {
    const recordId = randomUUID();
    const done = await invoke(
      who,
      `${type}_create`,
      {
        recordId,
        ...(['party', 'item'].includes(type) ? {} : { legalEntityId: company }),
        values: typed(
          Object.fromEntries(
            Object.entries(values).map(([key, value]) => [
              key.includes(':') ? key : field(`${type}_${key}`),
              value,
            ]),
          ),
        ),
        relations: Object.fromEntries(
          Object.entries(links).map(([key, id]) => [
            relation(`${type}_${key}`),
            id,
          ]),
        ),
      },
      company,
    );
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return { recordId, readBack: done.readBack! };
  };
  // A mark-up table of its own in each of two companies.
  await create(BANDS, { name: 'Ours', percent: '60' });
  await create(BANDS, { name: 'Theirs', percent: '10' }, {}, w.companyB);
  const read = async (
    who: Person,
    type: string,
    id: string,
    company: string = COMPANY,
  ) =>
    (
      await w.run(who.actor, (view) =>
        w.world.runtime.queryGateway.invoke(view, {
          schemaVersion: 'northstar.semantic-query-request/v1',
          queryId: `${N}query.${type}_get`,
          arguments: {
            recordId: id,
            ...(['party', 'item'].includes(type)
              ? {}
              : { [SCOPE(type)]: company }),
          },
        } as never),
      )
    ).records[0]!;
  const shown = async (id: string, of = HOURLY) => {
    const { values } = await read(w.ana, JOBS, id);
    const at = (suffix: string) => values[`${of}${suffix}`] ?? null;
    return [
      at('') === null ? null : Number(at('')),
      at('_looked_up') === null ? null : Number(at('_looked_up')),
      at('_comes_from'),
    ];
  };
  const relink = async (
    id: string,
    target: string | null,
    link = 'customer',
  ) => {
    const { revision } = await read(w.ana, JOBS, id);
    return invoke(w.ana, SET(link), {
      recordId: id,
      expectedRevision: revision,
      target,
    });
  };
  let parties = 0;
  const customer = (price?: string) => {
    parties += 1;
    return create('party', {
      number: `S-${String(parties)}`,
      name: `Account S${String(parties)}`,
      ...(price === undefined ? {} : { [OWN_PRICE]: price }),
    });
  };
  return { w, release, invoke, create, read, shown, relink, customer };
}
