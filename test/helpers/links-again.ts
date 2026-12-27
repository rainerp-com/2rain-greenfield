/**
 * SMART-LIST-1: “Links to send again” as a company makes and reads it: one press
 * on its ready-made design in Customize, then the ordinary list.
 */
import assert from 'node:assert/strict';

import {
  LINK_STATES,
  LINKS,
  LINKS_SOURCE,
} from '../../packages/canonical-model/src/index.js';
import type { ComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import type { CustomizationTargets } from '../../packages/customization/src/index.js';
import { readSourceView } from './source-lists.js';

export const LINKS_LIST =
  'northstar.app:surface.custom_links_to_send_again_list';

export const linksAgain = (
  f: {
    readonly live: (change: unknown) => Promise<unknown>;
    readonly customize: {
      readonly service: { targets(): Promise<CustomizationTargets> };
    };
    readonly app: {
      readonly runtime: Pick<
        ComposedApplicationRuntime,
        'entry' | 'queryGateway'
      >;
    };
  },
  company: string,
) => ({
  make: async () => {
    const { lists } = await f.customize.service.targets();
    const ready = lists.find(({ surfaceId }) => surfaceId === LINKS_SOURCE)
      ?.ofSource?.ready?.[0];
    assert.ok(ready, 'Customize does not offer “Links to send again”');
    await f.live({ kind: 'changeSet', patches: ready.patches });
  },
  /** What stands there, of one view of the list or of all. */
  read: async (label = 'All', companyId = company) =>
    (
      await f.app.runtime.entry.run({}, (view) =>
        readSourceView(
          f.app.runtime.queryGateway,
          view as never,
          LINKS_LIST,
          label,
          companyId,
        ),
      )
    ).rows.map(({ recordId, values }) => {
      const at = values[LINKS.send];
      const version =
        typeof at === 'string'
          ? new URLSearchParams(at.split('#')[1]).get('version')
          : null;
      assert.equal(
        values[LINKS.state],
        version ? LINK_STATES.send : LINK_STATES.changed,
      );
      return {
        recordId,
        record: values[LINKS.title],
        versionId: version,
        lapsed: values[LINKS.lapsed],
        again: values[LINKS.again],
      };
    }),
});
