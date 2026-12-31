/**
 * CHAT-BLOCK-1: the blocks for a talk, for what runs and for tasks know no
 * engine, and what is done there at the press changes no record. Read from the
 * source; nothing is run.
 */
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext, Script } from 'node:vm';

import { LIVE_PARTS_SCRIPT } from '../../apps/web/src/live-parts-client.js';
import { SIDE_PARTS_SCRIPT } from '../../apps/web/src/side-parts-client.js';
import {
  ACT_CATALOGUE,
  engineProviderKeys,
  FORM_ACTS,
  STEP_CATALOG,
} from '../../packages/canonical-model/src/index.js';

const BLOCKS = [
  'apps/web/src/live-parts.ts',
  'apps/web/src/live-parts-client.ts',
  'apps/web/src/live-door.ts',
  'apps/web/src/side-place.ts',
  'packages/canonical-model/src/source-forms.ts',
  'packages/canonical-model/src/form-acts.ts',
  'packages/postgres-provider/src/form-act-engines.ts',
];
const read = (path: string) => readFileSync(path, 'utf8');
/** Without what is written for people who read the code. */
const code = (path: string) =>
  read(path)
    .replaceAll(/\/\*[\s\S]*?\*\//gu, '')
    .replaceAll(/(?<![:'"])\/\/[^\n]*/gu, '');

test('no block names an engine, by its key, by its file or by what it is about', () => {
  const engines = engineProviderKeys();
  assert.ok(engines.includes('northstar.aichats'));
  for (const path of BLOCKS) {
    const text = code(path);
    for (const key of engines)
      assert.ok(!text.includes(key), `${path} names ${key}`);
    assert.doesNotMatch(
      text,
      /assistant|employee|\bai\b|ai-chats|agent|work-?log|workflow|northstar\.app/iu,
      path,
    );
    assert.doesNotMatch(text, /from '[^']*-source(?:-read)?\.js'/u, path);
  }
});

test('one catalogue in two files: no act stands in both, each says what it does and refuses in words', () => {
  assert.equal(ACT_CATALOGUE.reviewed, STEP_CATALOG);
  assert.equal(ACT_CATALOGUE.atOnce, FORM_ACTS);
  for (const [kind, act] of Object.entries(FORM_ACTS)) {
    assert.ok(!Object.hasOwn(STEP_CATALOG, kind), `${kind} stands in both`);
    assert.ok(act.does && act.again && act.refusals.gone, kind);
    assert.ok(['talk', 'list'].includes(act.changes), kind);
  }
});

test('no act that is done at the press can change a record', () => {
  // What a half is handed has no way to an operation.
  const engines = code('packages/postgres-provider/src/form-act-engines.ts');
  assert.doesNotMatch(engines, /[Oo]peration|mediation|confirmation|gateway/u);
  // Nor does the door reach one, or a file that registers such a half.
  const halves = [
    'apps/web/src/live-door.ts',
    ...globSync('{apps,packages}/*/src/**/*.ts').filter(
      (path) =>
        !path.endsWith('form-act-engines.ts') &&
        read(path).includes('registerFormActs('),
    ),
  ];
  for (const path of halves)
    assert.doesNotMatch(
      code(path),
      /operationGateway|semantic-operation-gateway|commitConfirmedSteps|issueConfirmation|stepEngines/u,
      path,
    );
  // A half has the database of the pages: what it writes there stands here by
  // name, and is a table of a talk or of a list. Nothing that ships writes yet.
  const OF_TALKS: readonly string[] = [];
  const written = (text: string) =>
    [
      ...text.matchAll(
        /\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM|MERGE\s+INTO|TRUNCATE(?:\s+TABLE)?|COPY)\s+(?:ONLY\s+)?([a-z_"$][\w."${}]*)/giu,
      ),
    ].map(([, table]) => table!.toLowerCase());
  assert.deepEqual(
    written(
      'INSERT INTO platform.a(x) SELECT 1; update "erp"."b" SET x=1; DELETE FROM ${table} WHERE true',
    ),
    ['platform.a', '"erp"."b"', '${table}'],
  );
  for (const path of halves)
    for (const table of written(code(path)))
      assert.ok(OF_TALKS.includes(table), `${path} writes to ${table}`);
});

test('who may do what is proved by the door, so that no engine can forget it', () => {
  // An act on one row says so, and the door asks for that row and the one it is
  // put before. The clicks of `live-parts.test.ts` show each refusal.
  assert.deepEqual(
    Object.entries(FORM_ACTS)
      .filter(([, { row }]) => row)
      .map(([kind]) => kind),
    ['answer', 'stop', 'tick', 'drop', 'reorder'],
  );
  const door = code('apps/web/src/live-door.ts');
  // The record of a talk is asked for before any reading and any act.
  assert.ok(door.indexOf('recordReadState(') > 0);
  assert.ok(
    door.lastIndexOf('recordReadState(') < door.indexOf('options.rowsOfRecord'),
  );
});

test('the scripts of the place and of its parts are read by the engine of a browser', () => {
  for (const script of [LIVE_PARTS_SCRIPT, SIDE_PARTS_SCRIPT])
    assert.doesNotThrow(() => new Script(script));
});

test('an address with a control character is no link', () => {
  const [, given] = /const page = (\(href\) => .+);\n/u.exec(
    LIVE_PARTS_SCRIPT,
  )!;
  const page = runInNewContext(given!) as (href: unknown) => string | null;
  assert.equal(page('/?surface=a&record=b'), '/?surface=a&record=b');
  for (const other of [
    '//x.y',
    '/\\x.y',
    '/\t/x.y',
    '/\n/x.y',
    'https://x.y',
    1,
  ])
    assert.equal(page(other), null, JSON.stringify(other));
});

test('words are text and nothing else, and reading again is no activity', () => {
  assert.doesNotMatch(
    LIVE_PARTS_SCRIPT,
    /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|srcdoc|DOMParser/u,
  );
  // Every address a link gets went through the one look at it.
  for (const [, given] of LIVE_PARTS_SCRIPT.matchAll(/\.href = ([^;]+);/gu))
    assert.match(given!, /^(?:page\(|'\/\?customize')/u);
  assert.doesNotMatch(LIVE_PARTS_SCRIPT, /location\.(?:href|assign|replace)/u);
  // A sign-in lives on by a page a person opens and by a press on a form, which
  // carry these marks (`pilot-composition-root.ts`). A talk sends neither.
  const activity = read('apps/api/src/pilot-composition-root.ts');
  assert.match(activity, /foreground:[\s\S]{0,200}sec-fetch-user/u);
  assert.match(activity, /foreground:[\s\S]{0,300}x-rain-fragment/u);
  assert.doesNotMatch(LIVE_PARTS_SCRIPT, /x-rain-fragment|sec-fetch-user/u);
});

test('behind the real sign-in no page shows such a part: its door serves the panel alone', () => {
  assert.match(code('apps/api/src/staff-chat.ts'), /sideOnly: true/u);
  const signedIn = code('apps/api/src/pilot-composition-root.ts');
  assert.match(signedIn, /live: \[chat\.mount\]/u);
  assert.doesNotMatch(signedIn, /liveDoorOver|createLiveDoor/u);
  assert.match(
    code('apps/web/src/app-server.ts'),
    /filter\(\(\{ sideOnly \}\) => !sideOnly\)/u,
  );
});

test('the hand-drawn panel and its exception are gone', () => {
  assert.deepEqual(globSync('apps/web/src/*assistant-panel*'), []);
  assert.doesNotMatch(
    read('.agents/skills/ux-grammar/SKILL.md'),
    /assistant-panel/u,
  );
});
