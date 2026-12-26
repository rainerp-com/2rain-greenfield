/**
 * TASKS-MAKING: a company with nothing entered in it (`blank`), and its design
 * saved, approved and made live by the Customize service from the drafts of its
 * forms. Two changes hold the whole of it: one change takes 100 members.
 */
import assert from 'node:assert/strict';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import type { withEphemeralPostgres } from './postgres.js';
import { N, type Json } from './proof-names.js';
import { composeSteps, type Step } from './three-in-one-setup.js';

type Database = Parameters<Parameters<typeof withEphemeralPostgres>[1]>[0];

export async function openBlank(
  { connection, pool }: Database,
  slug: string,
  steps: readonly Step[],
) {
  const options = {
    databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
    tenantSlug: slug,
  };
  const app = await startComposedApplication({
    ...options,
    port: 0,
    seedProfile: 'blank',
  });
  const opened = await openCustomizeService(options);
  const close = async () => {
    await opened.close();
    await app.close();
  };
  try {
    // Each draft as its form sends it: made on what the ones before it left.
    const drafts: CustomizationPatch[] = [];
    const { authored } = composeSteps(
      steps.map((step) => ({
        name: step.name,
        draft: (at: Json) => {
          const draft = step.draft(at);
          drafts.push(draft as CustomizationPatch);
          return draft;
        },
      })),
    );
    const save = async (patches: readonly CustomizationPatch[]) => {
      const change = await opened.service.draft(
        { kind: 'changeSet', patches } as CustomizationPatch,
        'visualBuilder',
      );
      assert.ok(change.status === 'drafted', JSON.stringify(change));
      await opened.service.approve(change.patchId);
      const live = await opened.service.activate(change.patchId);
      assert.equal(live.status, 'activated', JSON.stringify(live));
    };
    let together: CustomizationPatch[] = [];
    for (const patch of drafts) {
      const members = (
        patch.kind === 'changeSet' ? patch.patches : [patch]
      ) as readonly CustomizationPatch[];
      if (together.length + members.length > 100) {
        await save(together);
        together = [];
      }
      together.push(...members);
    }
    await save(together);

    const world = worldOver(app.runtime, String(connection.database));
    const onRecord = async (type: string, recordId: string, args?: Json) => ({
      recordId,
      expectedRevision: (await world.read(type, recordId)).revision,
      ...(args && { arguments: args }),
    });
    const urlOf = (type: string, recordId: string) => {
      const url = new URL('/', app.baseUrl);
      url.searchParams.set('surface', `${N}surface.${type}_detail`);
      url.searchParams.set('record', recordId);
      url.searchParams.set(
        `${N}parameter.${type}_get_legal_entity_scope`,
        COMPANY,
      );
      return url;
    };
    const state = async (type: string, recordId: string) => {
      const { values } = await world.read(type, recordId);
      return String(values[`${N}derived_state_field.machine.${type}`]).split(
        `state.${type}_`,
      )[1];
    };
    return {
      app,
      pool,
      world,
      service: opened.service,
      authored: authored as Json,
      onRecord,
      urlOf,
      state,
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}
export type Blank = Omit<Awaited<ReturnType<typeof openBlank>>, 'close'>;
