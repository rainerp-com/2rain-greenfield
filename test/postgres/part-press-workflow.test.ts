// postgres-suite: postgres-901 (estimate 105 s)
/**
 * PARTS-2 PRESS by a company's own workflow: what it proposed while the part was
 * there, a person cannot say yes to after the ending; what ends something they can.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { inspect } from 'node:util';

import { lendingPart } from '../helpers/part-press-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { flowDesk } from '../helpers/workflow-flow-desk.js';
import {
  J,
  levyOver250,
  NEEDS_SERVICE,
  RAISE,
  read,
  trade,
  yes,
} from '../helpers/workflow-flow-levy.js';
import { COMPANY } from '../agent/agent-world.js';

test('a proposal of a workflow begins nothing after the ending', () =>
  withEphemeralPostgres(
    'part-press-workflow',
    async ({ connection, pool }) => {
      const desk = await flowDesk(connection, pool, 'part-press-workflow', [
        'outing',
        'zibbet',
        'levy',
      ]);
      try {
        await desk.automate(levyOver250());
        const at = trade(desk);
        const parts = await lendingPart(
          pool,
          {
            tenantId: desk.tenantId,
            environmentId: desk.scope.environment_id,
          },
          { acts: [RAISE, NEEDS_SERVICE], finishes: [NEEDS_SERVICE] },
        );
        await parts.row(COMPANY, 'begun');
        const { outing, zibbet } = await at.back('First', '260');
        const [service] = await at.open(zibbet);
        const [levy] = await at.open(outing);
        assert.equal(levy?.act, RAISE);
        await parts.row(COMPANY, 'ending');
        const no = await read(desk, levy.proposalId);
        assert.equal(no?.status, 'refused', J(no));
        assert.match(
          inspect((no as { readonly error?: unknown }).error),
          /“Lending” is ending/u,
        );
        assert.equal(await at.levies(outing), 0);
        const done = await yes(desk, service!.proposalId);
        assert.ok(
          done?.status === 'answered' &&
            'answer' in done &&
            done.answer === 'done',
          J(done),
        );
        assert.equal(await at.moves(zibbet), 1);
      } finally {
        await desk.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  ));
