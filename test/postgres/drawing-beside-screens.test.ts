// postgres-suite: postgres-691 (estimate 150 s)
/**
 * BATCH-284 joined with the screens: a company draws a view of its moorings its
 * own way, and beside it has a board, a timeline, a form that waits for an
 * answer and buttons on its rows. The drawing shows data and links and changes
 * nothing, whatever the address asks; the table beside it keeps every tool; and
 * no board, timeline, form or record page draws or runs a company's program.
 * The type is one the code never names. All names invented.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { showWhenCondition } from '../../packages/canonical-model/src/index.js';
import {
  boardTargets,
  defaultBoardChoices,
  draftBoardRevision,
} from '../../packages/customization/src/board-revision.js';
import {
  draftTimelineViewFromInput,
  layoutCommand,
} from '../../packages/customization/src/index.js';
import {
  presentationMember,
  presentationTargets,
} from '../../packages/customization/src/presentation-revision.js';
import {
  applyChain,
  authoredWith,
  historyRelease,
  NS,
} from '../helpers/change-history-fixture.js';
import { withHistoryWorld } from '../helpers/change-history-world.js';
import { startedDrawing } from '../helpers/drawing-start.js';
import { layoutOf } from '../helpers/fill-form-fixture.js';
import { scriptElements } from '../helpers/visible-text.js';

type Row = Record<string, unknown>;
type Asked = Record<string, string>;
const TYPE = 'custom_mooring';
const of = (kind: string, local: string) => `${NS}:${kind}.${TYPE}_${local}`;
const MOORING = `${NS}:entity.${TYPE}`;
const LIST = of('surface', 'list');
const DESIGN: readonly Row[] = [
  {
    kind: 'addRecordType',
    label: 'Berth',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'addRecordType',
    label: 'Mooring',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Kind', type: 'choice', options: ['Sail', 'Motor'] },
      { label: 'Mast', type: 'text' },
      { label: 'From', type: 'date' },
      { label: 'Until', type: 'date' },
    ],
  },
  {
    kind: 'addLink',
    entity: MOORING,
    label: 'Berth',
    target: `${NS}:entity.custom_berth`,
    required: false,
  },
  {
    kind: 'declareLifecycle',
    entity: MOORING,
    initial: 'Asked',
    states: [{ label: 'Asked' }, { label: 'Moored' }],
    transitions: [{ from: 'Asked', to: 'Moored', label: 'Moor' }],
  },
];

async function harbour() {
  const design = authoredWith(DESIGN);
  const timeline = draftTimelineViewFromInput(design, {
    kind: 'addTimelineViewRevision',
    label: 'Berth plan',
    entity: MOORING,
    relationId: of('relation', 'berth'),
    startFieldId: of('field', 'from'),
    endFieldId: of('field', 'until'),
  });
  const offer = boardTargets(design as never).find(
    (one) => one.frame.entityId === MOORING,
  )!;
  const board = draftBoardRevision(offer, 'Quay', defaultBoardChoices(offer));
  const form = layoutOf(design as never, of('surface', 'form'), 'create');
  const sail = form
    .answers!.find((one) => one.field === of('field', 'kind'))!
    .values.find(({ label }) => label === 'Sail')!.value;
  const waits = layoutCommand(form, {
    action: 'showWhen',
    member: of('field', 'mast'),
    when: showWhenCondition(of('field', 'kind'), [sail], false),
  });
  const pages = presentationTargets(design as never);
  const page = pages.find(
    (one) => one.surfaceId === of('surface', 'detail'),
  )!.page!;
  const look = presentationMember(pages, {
    kind: 'addPresentationRevision',
    surface: of('surface', 'detail'),
    buttons: [
      {
        button: page.buttons.find(({ label }) => label === 'Edit')!.id,
        at: 'rows',
      },
    ],
  });
  const before = [...DESIGN, timeline, board, waits, look] as Row[];
  const applied = applyChain(before);
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  const drawing = await startedDrawing(applied.authored, LIST, null);
  return {
    release: historyRelease([...before, drawing as never]),
    timeline: timeline.surfaceId,
    board: board.surfaceId,
  };
}

test(
  'a company’s drawing changes nothing beside a board, a timeline, a waiting form and row buttons, and none of them draws',
  { timeout: 600_000 },
  async (t) => {
    const at = await harbour();
    await withHistoryWorld(async ({ f, add }) => {
      const berth = await f.invoke(
        'custom_berth_create',
        {
          recordId: crypto.randomUUID(),
          values: { [`${NS}:field.custom_berth_name`]: 'North pier 7' },
          relations: {},
        },
        crypto.randomUUID(),
        'manager',
      );
      assert.equal(berth.outcome, 'succeeded', JSON.stringify(berth));
      const boat = await add(
        TYPE,
        { name: 'Sloop', from: '2031-05-05', until: '2031-05-07' },
        { berth: berth.readBack!.recordId },
        'manager',
      );
      await add(TYPE, { name: 'Ketch' }, {}, 'manager');
      const scope = of('parameter', 'list_legal_entity_scope');
      const get = async (
        address: string,
        headers: Record<string, string> = {},
      ) => {
        const answer = await fetch(new URL(address, f.app.baseUrl), {
          headers: { cookie: 'northstar-demo-actor=manager', ...headers },
        });
        // The page's own script names the marks it looks for; it is no tool.
        const page = await answer.text();
        const html = scriptElements(page).reduce(
          (rest, { body }) => (body ? rest.replace(body, () => '') : rest),
          page,
        );
        return { status: answer.status, html };
      };
      const address = (asked: Asked) =>
        `/?${new URLSearchParams({ [scope]: f.scope, ...asked }).toString()}`;
      const OURS = {
        'sec-fetch-dest': 'iframe',
        'sec-fetch-site': 'same-origin',
      };
      /** What the row tools of a list are made of. */
      const TOOLS =
        /data-list-typing|data-list-display|class="row-typing"|class="cell-edit"|data-row-buttons/u;

      await t.test('the drawn view has no tool of the rows', async () => {
        for (const asked of [
          {},
          { typing: 'on' },
          { typing: boat.recordId, cell: of('field', 'name') },
        ]) {
          const { status, html } = await get(
            address({ surface: LIST, ...asked }),
          );
          assert.equal(status, 200);
          assert.match(html, /<iframe class="drawing-frame"/u);
          assert.doesNotMatch(html, TOOLS, JSON.stringify(asked));
          assert.doesNotMatch(html, /name="expectedRevision"/u);
        }
      });

      await t.test('the frame holds data and links alone', async () => {
        const page = await get(address({ surface: LIST, typing: 'on' }));
        const src = /<iframe class="drawing-frame" src="([^"]+)"/u
          .exec(page.html)![1]!
          .replaceAll('&amp;', '&');
        const { html } = await get(src, OURS);
        assert.match(html, /id="drawing"/u);
        assert.doesNotMatch(
          html,
          /<(?:form|button|input|select|textarea|script)\b/u,
        );
        const links = [
          ...html.matchAll(/<a\b[^>]* href="([^"]+)"[^>]* title="([^"]+)"/gu),
        ];
        assert.deepEqual(links.map((one) => one[2]).sort(), ['Ketch', 'Sloop']);
        const sloop = await get(
          links.find((one) => one[2] === 'Sloop')![1]!.replaceAll('&amp;', '&'),
        );
        assert.match(sloop.html, /Sloop/u);
        assert.doesNotMatch(sloop.html, /<iframe class="drawing-frame"/u);
      });

      await t.test('the table beside it keeps every tool', async () => {
        const { html } = await get(
          address({ surface: LIST, drawing: 'table' }),
        );
        assert.match(html, /data-list-display/u);
        assert.match(html, /data-row-buttons/u);
        // “Edit rows” stays in the table instead of going back to the drawing.
        const typing = /data-list-typing="off" href="([^"]+)"/u
          .exec(html)![1]!
          .replaceAll('&amp;', '&');
        const open = await get(typing);
        assert.doesNotMatch(open.html, /<iframe/u);
        assert.match(open.html, /class="cell-edit"/u);
      });

      await t.test('no other screen draws, whatever is asked', async () => {
        const getScope = scope.replace('_list_', '_get_');
        const screens: Record<string, Asked> = {
          board: { surface: at.board },
          timeline: { surface: at.timeline, date: '2031-05-05' },
          form: { surface: of('surface', 'form'), [getScope]: f.scope },
          record: {
            surface: of('surface', 'detail'),
            record: boat.recordId,
            [getScope]: f.scope,
          },
        };
        for (const [name, screen] of Object.entries(screens))
          for (const drawing of [undefined, 'frame', 'wall']) {
            const { html } = await get(
              address({ ...screen, ...(drawing && { drawing }) }),
              drawing === 'frame' ? OURS : {},
            );
            assert.doesNotMatch(
              html,
              /id="drawing"|class="drawing-/u,
              `${name}, ${String(drawing)}`,
            );
            if (!drawing && name !== 'form')
              assert.match(html, /Sloop/u, `${name} shows the mooring`);
            if (!drawing && name === 'form')
              assert.match(html, /data-show-when/u, 'the form waits');
          }
      });
    }, at.release);
  },
);
