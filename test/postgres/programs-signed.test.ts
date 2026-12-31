// postgres-suite: postgres-900 (estimate 300 s)
/**
 * PROGRAMS-SIGNED-1: a company's own workflow in the real sign-in, from its making
 * to a person's yes, with the word on in this test alone.
 */
import test from 'node:test';

import { companyCodeRunsIn } from '../../packages/postgres-provider/src/company-code-place.js';
import { hireBase } from '../helpers/company-rule-fixture.js';
import { engineForm } from '../helpers/engine-press.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  asOpened,
  openAll,
  openedForOwner,
  programsWalk,
} from '../helpers/programs-walk.js';
import { roomThatComesAndGoes } from '../helpers/room-that-comes-and-goes.js';
import { visibleText } from '../helpers/visible-text.js';
import { flowPage, pageOf } from '../helpers/workflow-flow-pages.js';
import { levyOver250 } from '../helpers/workflow-flow-text.js';
import { flowRelease } from '../helpers/workflow-flow-world.js';

test(
  'a workflow of a company, from its making to a yes',
  { timeout: 900_000 },
  async () => {
    const { authored: drawn, compiled } = flowRelease();
    const authored = { ...drawn, package: hireBase().package };
    const rooms = roomThatComesAndGoes();
    companyCodeRunsIn(rooms.room);
    const listed = asOpened();
    try {
      await withStaffBrowser(
        async (f) => {
          const walk = await programsWalk(f);
          const { who } = walk;
          const made = levyOver250();
          const programs = await walk.programs();
          try {
            await openAll(f.pool, walk.scope);
            const saved = await walk.written(made);
            const signed = await walk.live(saved);
            console.log(
              'SIGNED',
              JSON.stringify(signed.ownApproval),
              String(signed.whatItsProgramsDo).slice(0, 1500),
            );
            const second = await walk.secondOwner();
            const T = Date.now();
            const buttons = { sayYes: 'Say yes', sayNo: 'Say no' };
            const changes = [
              ...flowPage(saved, 'outing', ['open'], buttons),
            ] as {
              kind: string;
              surface: string;
              actionId?: string;
              revision?: unknown;
              target?: { action: string };
            }[];
            for (const one of changes)
              if (one.kind === 'addLayoutRevision')
                await walk.live(one, second);
            const placed = changes.filter(
              ({ kind }) => kind !== 'addLayoutRevision',
            );
            await walk.live({ kind: 'changeSet', patches: placed }, second);
            const button = (type: string, act: string) =>
              placed.find(
                (one) =>
                  one.surface === pageOf(type) && one.target?.action === act,
              )!.actionId!;
            console.log('pages live', Date.now() - T);
            await walk.robotMay(made.workflowId, [
              ['outing', 'read'],
              ['zibbet', 'read'],
            ]);
            const zibbet = await walk.create('zibbet', { name: 'Zed' });
            const outing = await walk.create(
              'outing',
              {
                name: 'Trip',
                hours_used: '260',
                levy_quantity: '10',
                levy_price: '2',
              },
              { zibbet },
            );
            await walk.move('outing', 'came_back', outing);
            for (let n = 0; n < 6; n += 1) await programs.worker.poll();
            console.log('RUN', await walk.run(made.workflowId), walk.lines);
            const asks = (
              await f.pool.query(
                'SELECT proposal_id, act, status, record_id FROM platform.workflow_proposals',
              )
            ).rows;
            console.log(asks);
            for (const [type, record, act] of [
              ['outing', outing, 'sayYes'],
            ] as const) {
              const path = walk.page(type, record);
              const page = await who.visit(path);
              console.log(
                type,
                page.status,
                visibleText(page.html).split('// ')[0],
              );
              const row = asks.find(({ record_id }) => record_id === record)
                ?.proposal_id as string;
              let at = await who.visit(path, {
                stepButton: button(type, act),
                stepRow: row,
              });
              console.log(
                'OPENED',
                at.status,
                visibleText(at.html).slice(0, 1800),
              );
              at = await who.visit(path, {
                stepButton: button(type, act),
                stepRow: row,
                stepStage: 'review',
                'ask:reason': 'Not this one',
              });
              console.log(
                'REVIEW',
                at.status,
                visibleText(at.html).slice(0, 1800),
              );
              const form = engineForm(at.html, 'review');
              const done = await who.visit(path, form);
              console.log(
                'DONE',
                done.status,
                visibleText(done.html).slice(0, 1800),
              );
              for (let n = 0; n < 3; n += 1) await programs.worker.poll();
              console.log(
                'RUN',
                await walk.run(made.workflowId),
                (
                  await f.pool.query(
                    'SELECT act, status FROM platform.workflow_proposals',
                  )
                ).rows,
              );
            }
          } finally {
            await programs.close();
          }
        },
        {
          drafts: true,
          customize: { openKinds: openedForOwner },
          initial: { authored, compiled },
        },
      );
    } finally {
      listed();
    }
  },
);
