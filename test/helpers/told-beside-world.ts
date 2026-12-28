/**
 * SOURCES-MORE-1: the shop of `role-reads-fixture.ts` with its pages over HTTP
 * and its lists as they are read, for what stands beside a list.
 */
import type { AddressInfo } from 'node:net';

import { createSurfaceRuntimeServer } from '../../apps/web/src/app-server.js';
import type { ApprovalPlan } from '../../packages/runtime/src/workflow-plans.js';
import { releaseWithGiving } from './role-reads-fixture.js';
import { COMPANY, roleReadsWorldOf } from './role-reads-world.js';
import { readSourceView } from './source-lists.js';
import { headers, type Person } from './time-clock-world.js';

export { COMPANY };
/** The shop of these changes, its pages over HTTP, and its lists as read. */
export async function openShop(name: string, ...changes: readonly unknown[]) {
  const w = await roleReadsWorldOf(name, releaseWithGiving(...changes));
  const { runtime } = w.world;
  let plans: readonly ApprovalPlan[] = [];
  let listsAreMade = false;
  let offered: readonly string[] | null = null;
  const server = createSurfaceRuntimeServer(
    runtime.entry,
    // As the real sign-in until a test says otherwise: no list can be made.
    Object.defineProperty({ ...runtime }, 'listsAreMade', {
      enumerable: true,
      get: () => listsAreMade,
    }) as never,
    undefined,
    // Customize, as far as the address asks it: null for whoever may not.
    () =>
      Promise.resolve(
        offered && {
          targets: () =>
            Promise.resolve({
              lists: offered!.map((surfaceId) => ({
                surfaceId,
                ofSource: { row: '', isNew: true, ready: [] },
              })),
            }),
        },
      ) as never,
    {
      workflowApprovals: {
        worklist: () => Promise.resolve({ approvals: plans, suspended: [] }),
        decide: () => Promise.resolve(false),
        remedy: () => Promise.resolve(null),
      },
    },
  );
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve()),
  );
  const base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  return {
    ...w,
    /** A type's own list. */
    records: w.list,
    runtime,
    close: () => new Promise((resolve) => server.close(resolve)),
    /** Whether whoever may change the application can make such lists here. */
    makesLists: (can: boolean, sources: readonly string[] | null = null) => {
      listsAreMade = can;
      offered = sources;
    },
    waiting: (these: readonly ApprovalPlan[]) => {
      plans = these;
    },
    /** A page, or with `form` what it says once that was sent to it. */
    open: async (who: Person, path: string, form?: Record<string, string>) => {
      const response = await fetch(`${base}${path}`, {
        redirect: 'manual',
        headers: {
          ...headers(who.actor).headers,
          ...(form && { origin: base }),
        },
        ...(form && { method: 'POST', body: new URLSearchParams(form) }),
      });
      return {
        status: response.status,
        to: decodeURIComponent(response.headers.get('location') ?? ''),
        html: await response.text(),
      };
    },
    list: (
      who: Person,
      surface: string,
      label: string,
      company: string = COMPANY,
    ) =>
      w.run(who.actor, async (view) => {
        let untold: string | undefined;
        const read = await readSourceView(
          {
            invoke: async (...asked) => {
              const answer = await runtime.queryGateway.invoke(...asked);
              untold = answer.listCoverage?.untold;
              return answer;
            },
          },
          view,
          surface,
          label,
          company,
        );
        return { ...read, untold };
      }),
  };
}
