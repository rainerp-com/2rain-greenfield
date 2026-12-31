// postgres-suite: postgres-918 (estimate 210 s)
/**
 * PART-OPEN-1: a company set up while the acts of the books were Tasks of its
 * page, in the real sign-in. Once the kind is opened its owner reads which parts
 * the next version waits for, adds all of them in one press, and after another
 * person's yes each act has its button beside its Task. With several parts it is
 * a set, which only holds kinds that are open.
 */
import '../helpers/use-shipped-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { engineParts } from '../../packages/canonical-model/src/engine-parts.js';
import { partsInTasks } from '../../packages/customization/src/acts-that-go.js';
import { authoredBefore, older } from '../helpers/older-shipped-release.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  COMPANY_PAGE,
  CUSTOMIZE,
  signedInOwnerOf,
} from '../helpers/staff-engine-part.js';
import { visibleText } from '../helpers/visible-text.js';

const KEEP = { action: 'draft', kind: 'declareEnginePart', keep: 'yes' };

test(
  'a signed-in owner keeps every button of an older company in one press',
  { timeout: 900_000 },
  async () => {
    const waiting = partsInTasks(authoredBefore);
    assert.ok(waiting.length > 1, 'the older design has no Tasks of the books');
    await withStaffBrowser(
      async (f) => {
        const who = await signedInOwnerOf(f);
        assert.doesNotMatch(
          (await who.visit(CUSTOMIZE)).html,
          /data-keep-buttons/u,
        );
        assert.doesNotMatch(
          (await who.visit(CUSTOMIZE, KEEP)).html,
          /data-customize-result="drafted"/u,
          'closed, and it was drafted',
        );

        await who.installer('open-kinds', 'declareEnginePart');
        const offered = (await who.visit(CUSTOMIZE)).html;
        const kept = /<form[^>]*data-keep-buttons>.*?<\/form>/su.exec(
          offered,
        )?.[0];
        assert.ok(
          kept,
          'the page does not say what the next version waits for',
        );
        for (const { part } of waiting)
          assert.ok(kept.includes(part.label), part.label);
        const drafted = await who.visit(CUSTOMIZE, KEEP);
        assert.match(
          drafted.html,
          /data-customize-result="drafted"/u,
          visibleText(drafted.html).slice(0, 1500),
        );
        await who.live(drafted.html);

        await who.signInAgain();
        const after = (await who.visit(CUSTOMIZE)).html;
        assert.doesNotMatch(after, /data-keep-buttons/u, 'it still waits');
        const { rows } = await f.pool.query<{ acts: string[] }>(
          `SELECT array_agg(DISTINCT b#>>'{target,action}') AS acts
             FROM platform.active_release_pointers p,
                  jsonb_array_elements(platform.document_app(p.tenant_id,p.environment_id,p.release_id)->'surfaces') s,
                  jsonb_array_elements(coalesce(s->'popupActions','[]')) b
            WHERE p.tenant_id=$1 AND s->>'surfaceId'=$2 AND b->>'status'='active'`,
          [f.realm.tenantId, COMPANY_PAGE],
        );
        const acts = new Set(rows[0]!.acts);
        for (const { part } of waiting)
          assert.ok(
            engineParts()
              .find(({ partId }) => partId === part.partId)!
              .acts!.some((act) => acts.has(act)),
            part.label,
          );
      },
      {
        drafts: true,
        customize: {},
        initial: { authored: authoredBefore, compiled: older },
      },
    );
  },
);
