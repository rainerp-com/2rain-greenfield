/**
 * LOT-TRACE-1 in Customize: “Follow a number”, “Held stock” and the buttons to
 * hold and to release are ordinary design over record types a company made up.
 * They are set up, changed and taken off by hand, and the assistant drafts the
 * same change. A company that did not ask for them has none.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import type { LayoutDefinition } from '../../packages/canonical-model/src/layout.js';
import {
  allPopupOptions,
  type PopupRevision,
} from '../../packages/canonical-model/src/popup-actions.js';
import {
  STOCK_COLUMNS as C,
  STOCK_HOLDS_SOURCE,
  STOCK_TRACE_SOURCE,
} from '../../packages/canonical-model/src/stock-sources.js';
import * as customization from '../../packages/customization/src/index.js';
import { finishDesign } from '../helpers/finish-world.js';
import {
  JOB,
  withGoodsBack,
  type Json,
} from '../helpers/part-for-record-designs.js';
import { readyList } from '../helpers/source-lists.js';

const N = 'northstar.app:';
const plain = withGoodsBack(finishDesign());
const normal = (authored: Json) =>
  normalizeApplicationPackage(structuredClone(authored) as never) as never;
const applied = (base: Json, ...changes: readonly unknown[]): Json => {
  const result = customization.applyCustomizationPatches(
    base,
    changes.map((change) =>
      customization.CustomizationPatchSchema.parse(change),
    ),
  );
  assert.ok(result.status === 'applied', JSON.stringify(result).slice(0, 600));
  return result.authored as Json;
};
const surface = (authored: Json, id: string) =>
  (authored.surfaces as Json[]).find(({ surfaceId }) => surfaceId === id) as
    | (Json & {
        label: string;
        lifecycle?: string;
        list: { views: { viewId: string; label: string }[] };
        popupActions?: PopupRevision[];
      })
    | undefined;
const next = ({ revisionId }: PopupRevision, end: string) =>
  revisionId.replace(/.{12}$/u, end.repeat(12));
const SETS = [
  [STOCK_TRACE_SOURCE, 'custom_follow_a_number_list', 'holdTraced', C.itemName],
  [STOCK_HOLDS_SOURCE, 'custom_held_stock_list', 'releaseStock', C.whatName],
] as const;

test('each list comes with its button, is changed in its place, and goes with its last view', () => {
  for (const [source, local, act, column] of SETS) {
    const id = `${N}surface.${local}`;
    assert.equal(surface(plain, id), undefined);
    const on = applied(plain, readyList(source)(plain));
    normal(on);
    const { views } = surface(on, id)!.list;
    assert.ok(views.length >= 2);
    assert.deepEqual(
      surface(on, id)!.popupActions!.map(
        ({ target }) => (target as { action?: string }).action,
      ),
      [act],
    );
    const own = applied(on, {
      kind: 'saveListView',
      surface: id,
      view: views[0]!.viewId,
      listLabel: 'Our recalls',
      label: 'For the phone',
      columns: [column, C.number],
      sort: [],
      filters: [],
    });
    normal(own);
    assert.equal(surface(own, id)!.label, 'Our recalls');
    assert.equal(surface(own, id)!.list.views[0]!.label, 'For the phone');
    let off = own;
    for (const { viewId, label } of surface(own, id)!.list.views)
      off = applied(off, {
        kind: 'saveListView',
        surface: id,
        view: viewId,
        label,
        columns: [column, C.number],
        sort: [],
        filters: [],
        off: true,
      });
    normal(off);
    assert.equal(surface(off, id)!.lifecycle, 'retired');
  }
});

test('the button to hold stands on any page the company chooses, in its own words, and goes', () => {
  const options = allPopupOptions(plain as unknown as LayoutDefinition).filter(
    ({ engine }) => engine?.kind === 'holdStock',
  );
  for (const type of ['item', 'location', JOB]) {
    const page = `${N}surface.${type}_detail`;
    const option = options.find((one) => one.surface === page);
    assert.ok(option, `${type} has no button to hold`);
    const change = customization.addPlainButtons([option])!;
    const on = applied(plain, change);
    normal(on);
    const [button] = surface(on, page)!.popupActions!.filter(
      ({ target }) => (target as { action?: string }).action === 'holdStock',
    );
    assert.ok(button);
    const own = applied(on, {
      kind: 'addPopupActionRevision',
      ...button,
      label: { schemaVersion: 'v6', text: 'Put it aside' },
      predecessor: button.revisionId,
      revisionId: next(button, 'a'),
    });
    normal(own);
    assert.ok(
      surface(own, page)!.popupActions!.some(
        ({ label }) => label.text === 'Put it aside',
      ),
    );
    const [now] = surface(own, page)!.popupActions!.filter(
      ({ actionId }) => actionId === button.actionId,
    );
    const off = applied(own, {
      kind: 'addPopupActionRevision',
      ...now,
      predecessor: now!.revisionId,
      revisionId: next(button, 'b'),
      status: 'retired',
    });
    normal(off);
    assert.ok(
      surface(off, page)!.popupActions!.every(
        ({ actionId, status }) =>
          actionId !== button.actionId || status === 'retired',
      ),
    );
  }
});

test('the assistant drafts the same list as the form, and its reader says what a row is', async () => {
  const targets = customization.customizationTargets(normal(plain));
  for (const [source, , , column] of SETS) {
    const input = {
      kind: 'saveListView',
      surface: source,
      listLabel: 'Our recalls',
      label: 'All of it',
      columns: [column, C.number],
      sort: [],
      filters: [],
    };
    const answers = [
      {
        name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
        input: { kinds: ['saveListView'] },
      },
      { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    const asked: string[] = [];
    const result = await customization.draftPatchFromRequest(
      {
        modelId: 'held-stock',
        next(request) {
          asked.push(JSON.stringify(request));
          const answer = answers[asked.length - 1];
          return Promise.resolve({
            text: answer ? '' : 'no tool',
            toolCalls: answer
              ? [{ id: `c${String(asked.length)}`, ...answer }]
              : [],
          });
        },
      },
      'Show me where a bad lot went, so that I can call them',
      targets,
      { maximumRepairs: 0 },
    );
    assert.ok(
      'status' in result && result.status === 'parsed',
      JSON.stringify(result).slice(0, 600),
    );
    assert.ok(asked[1]!.includes(source), 'the assistant is not told of it');
    assert.deepEqual(applied(plain, result.patch), applied(plain, input));
  }
});
