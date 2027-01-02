/**
 * GATE-1: what the check of a set-up tells on the review of a change. Made-up
 * types only; no code names them.
 */
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve as resolvePath } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

import ts from 'typescript';

import { handOff } from '../../apps/api/src/assistant-endpoint.js';
import { SpendMeter } from '../../packages/operations-agent/src/index.js';
import {
  findingsList,
  FINDINGS_SHOWN,
} from '../../apps/web/src/findings-list.js';
import { pageOf } from '../../apps/web/src/setup-findings-page.js';
import { setupFindingsPanel } from '../../apps/web/src/customize-screen.js';
import {
  checkedSetUp,
  isCheckedSetUp,
  setupSentences,
  toldChange,
  toldDesign,
  toldTo,
  type CheckedSetUp,
  type ToldSetUp,
} from '../../packages/canonical-model/src/config-told.js';
import { setUpChecker } from '../../packages/postgres-provider/src/setup-check.js';
import {
  choice,
  designOf,
  entity,
  lines,
  link,
  operation,
  role,
  stages,
  type,
  waits,
} from '../helpers/config-made-up.js';
import { storedBytes } from '../helpers/config-cure-run.js';

/** A wick is trimmed, and with that its lamp is lit: the lamp may be left out,
 * and nobody says that it will be needed. */
const WICK = [
  type('Lamp', [{ label: 'Oil', type: 'number' }]),
  stages('lamp', ['Dark', 'Lit', 'Light']),
  type('Wick', [{ label: 'Length', type: 'number' }]),
  link('wick', 'Lamp', 'lamp'),
  stages('wick', ['Whole', 'Trimmed', 'Trim']),
];
const TRIM_LIGHTS = {
  kind: 'addLinkedStep',
  entity: entity('wick'),
  action: 'Trim',
  link: 'northstar.app:relation.custom_wick_lamp',
  operation: operation('lamp_action_light'),
};
const before = checkedSetUp(designOf(WICK));
const after = checkedSetUp(designOf([...WICK, TRIM_LIGHTS]));
const later = checkedSetUp(
  designOf([...WICK, TRIM_LIGHTS, type('Snuffer', [])]),
);
const nowhere = () => undefined;

test('what the change brings is told, and what stood already is counted apart', () => {
  const brought = toldChange(before, after);
  assert.equal(brought.brings.length, 1, JSON.stringify(brought.brings));
  const [fault] = brought.brings;
  assert.match(fault!.says, /“Trim”: “Lamp” has to be filled in/u);
  assert.match(fault!.cure, /\.$/u);
  assert.ok(fault!.about.includes(operation('wick_action_trim')));
  // The same fault is no news with the next change.
  const next = toldChange(after, later);
  assert.deepEqual(next.brings, []);
  assert.deepEqual(next.stood, brought.brings);
  assert.deepEqual(toldDesign(after).stood, brought.brings);
});

test('what can be stuck for good comes before what was only not said', () => {
  const finding = (question: 'when' | 'marked', subject: string) => ({
    ...{ answer: 'doesNotHold' as const, question, block: 'rule', subject },
    ...{ story: `${subject} stops.`, cure: 'Mend it.' },
  });
  const nothing: CheckedSetUp = { findings: [], hints: [], unknown: [] };
  const both = {
    ...nothing,
    findings: [finding('marked', 'The first'), finding('when', 'The second')],
  };
  assert.deepEqual(
    toldChange(nothing, both).brings.map(({ says }) => says),
    ['The second stops.', 'The first stops.'],
  );
});

test('what people still answer on a line as they work is good to know, and no fault', () => {
  const round = [
    type('Round', []),
    lines('round', 'Questions', [
      { label: 'Question', type: 'text', required: true },
      choice('Answer', 'Good', 'Bad'),
    ]),
    stages('round', ['Begun', 'Done', 'Finish']),
  ];
  const { brings, hints } = toldChange(
    checkedSetUp(designOf(round)),
    checkedSetUp(
      designOf([
        ...round,
        waits('round', 'Finish', {
          kind: 'linesIn',
          lines: 'northstar.app:relation.custom_round_lines_parent',
          field: 'northstar.app:field.custom_round_lines_answer',
          answers: ['Good', 'Bad'],
        }),
      ]),
    ),
  );
  assert.deepEqual(brings, []);
  const [first] = hints;
  assert.equal(first?.kind, 'fillInLater');
  assert.match(first.says, /“Finish”: every line needs one of the asked/u);
});

test('a way back that is shut for good is no fault, and a way on that is, is one', () => {
  // A wick is trimmed in the light; once its lamp is spent, no light comes back,
  // and nobody here may archive a wick.
  const spent = (from: string, to: string, label: string, shortcut = false) =>
    checkedSetUp(
      designOf([
        type('Lamp', []),
        stages('lamp', ['Lit', 'Spent', 'Burn']),
        type('Wick', []),
        link('wick', 'Lamp', 'lamp', true),
        stages(
          'wick',
          ['Whole', 'Trimmed', 'Trim'],
          [from, to, label],
          ...(shortcut ? [['Whole', 'Burning', 'Ignite'] as const] : []),
        ),
        waits('wick', label, {
          kind: 'linkedIn',
          link: 'northstar.app:relation.custom_wick_lamp',
          states: ['Lit'],
        }),
        role('keeper', 'Keeper', [
          ...['lamp', 'wick'].flatMap((of) =>
            ['create', 'read', 'update'].map((does) => `${of}_${does}`),
          ),
          ...['lamp_action_burn', 'wick_action_trim'],
          ...(shortcut ? ['wick_action_ignite'] : []),
          `wick_action_${label.toLowerCase()}`,
        ]),
      ]),
      [{ name: 'Lou', roles: [{ roleKey: 'keeper', companies: 'all' }] }],
    );
  const stuck = (said: CheckedSetUp) =>
    toldDesign(said).stood.filter(({ says }) => /for ever/u.test(says));
  const back = spent('Trimmed', 'Whole', 'Undo');
  assert.deepEqual(stuck(back), []);
  const [one] = back.hints.filter(({ kind }) => kind === 'wayBack');
  assert.match(one?.says ?? '', /it stays “Trimmed” for ever/u);
  assert.match(one?.cure ?? '', /^If the work is not over there: /u);
  const on = spent('Trimmed', 'Burning', 'Light');
  assert.equal(stuck(on).length, 1, JSON.stringify(on.findings));
  assert.match(stuck(on)[0]!.says, /it is stuck for ever/u);
  const shortcut = spent('Trimmed', 'Burning', 'Light', true);
  assert.equal(stuck(shortcut).length, 1, JSON.stringify(shortcut.findings));
  assert.match(stuck(shortcut)[0]!.says, /it is stuck for ever/u);
  assert.ok(!shortcut.hints.some(({ kind }) => kind === 'wayBack'));
});

test('one cause is told once: stuck for good says more than that no box said so', () => {
  const both = (['marked', 'when'] as const).map((question) => ({
    ...{ answer: 'doesNotHold' as const, question, block: 'rule', of: 'a' },
    ...{ subject: 'the act', story: `It is ${question}.`, cure: 'Mend it.' },
  }));
  const { brings } = toldChange(
    { findings: [], hints: [], unknown: [] },
    { findings: both, hints: [], unknown: [] },
  );
  assert.deepEqual(
    brings.map(({ says }) => says),
    ['It is when.'],
  );
});

test('a person is not told of what they may not see, and reads how many that are', () => {
  const said = toldChange(before, after);
  const seen = toldTo(
    said,
    (one) =>
      JSON.stringify(one).includes(entity('lamp')) ||
      JSON.stringify(one).includes('“Lamp”'),
  );
  assert.ok(seen.state === 'checked');
  assert.deepEqual(seen.brings, []);
  assert.ok(seen.leftOut >= 1);
  const html = setupFindingsPanel(seen, nowhere);
  assert.doesNotMatch(html, /Lamp/u);
  assert.match(html, /data-setup-left-out="\d+"/u);
});

test('the page says “nothing found”, never that it works, and stops nothing', () => {
  const html = setupFindingsPanel(toldChange(before, before), nowhere);
  assert.match(html, /In what this change brings: Nothing found\./u);
  assert.match(html, /it stops nothing/u);
  assert.doesNotMatch(html, /\bworks\b(?! in every role)/u);
  assert.doesNotMatch(html, /<button|<form/u);
  assert.equal(setupFindingsPanel(null, nowhere), '');
  for (const state of ['notInTime', 'notChecked'] as const) {
    const told = setupFindingsPanel({ state }, nowhere);
    assert.match(told, /not checked/u);
    assert.doesNotMatch(told, /<li|Nothing found/u);
  }
});

test('a type that the check cannot follow is said once, by its name', () => {
  const unknown = [{ typeId: entity('lamp'), label: 'Lamp <b>' }];
  const html = setupFindingsPanel(
    toldChange(before, { ...before, unknown }),
    nowhere,
  );
  assert.equal(
    html.split('This check cannot follow “Lamp &lt;b&gt;”, so').length,
    2,
    html,
  );
});

test('a cure leads to the part of Customize that has a form for it', () => {
  const places = [
    { id: 'one', title: 'One', content: '<input name="kind" value="aKind">' },
    { id: 'two', title: 'Two', content: '<select name="arrange">' },
  ];
  const editors = { arrange: 'another' };
  assert.deepEqual(pageOf(['none', 'another'], places, editors), {
    href: '/?customize#two',
    label: 'Customize: Two',
  });
  assert.equal(pageOf(['none'], places, editors), undefined);
  const said = toldChange(before, after);
  assert.match(
    setupFindingsPanel(said, (changes) => pageOf(changes, places, editors)),
    /tell whoever runs your application/u,
  );
});

test('the list shows a screen, folds the rest away, and writes no mark-up of a name', () => {
  const rows = Array.from({ length: FINDINGS_SHOWN + 2 }, (_, at) => ({
    says: `<i>${String(at)}</i>`,
    page: { href: '/?a=1&b=2', label: 'There' },
  }));
  const html = findingsList(rows);
  assert.match(html, /<summary>2 more<\/summary>/u);
  assert.doesNotMatch(html, /<i>/u);
  assert.match(html, /href="\/\?a=1&amp;b=2"/u);
  assert.equal(findingsList([]), '');
});

// --------------------------------------------------------------- the worker

const bytes = (design: unknown) =>
  Promise.resolve(new Uint8Array(Buffer.from(JSON.stringify(design))));

test('the thread gives the same answer, and the same design is worked out once', async () => {
  const broke: unknown[] = [];
  const check = setUpChecker({ broke: (error) => broke.push(error) });
  const design = designOf([...WICK, TRIM_LIGHTS]);
  const first = await check('a', () => bytes(design), 60_000);
  assert.ok(first.is === 'checked', String(broke[0]));
  assert.deepEqual(first.design, structuredClone(after));
  const again = await check(
    'a',
    () => Promise.reject(new Error('read again')),
    0,
  );
  assert.equal(again, first);
  assert.deepEqual(broke, []);
});

test('the built thread finds its packages, as the server is started', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'setup-check-built-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await symlink(resolvePath('packages'), join(root, 'packages'));
  await cp(
    'scripts/production-resolve.mjs',
    `${root}/scripts/production-resolve.mjs`,
  );
  await mkdir(join(root, 'dist'));
  await writeFile(join(root, 'dist/package.json'), '{"type":"module"}');
  // Every file that the two reach, made into JavaScript where the build puts it.
  const from = 'packages/postgres-provider/src/';
  const files = new Set([
    `${from}setup-check.ts`,
    `${from}setup-check-worker.ts`,
    `${from}setup-cure-worker.ts`,
  ]);
  for (const file of files) {
    if (file.endsWith('.json')) {
      await cp(file, join(root, 'dist', file));
      continue;
    }
    const { outputText } = ts.transpileModule(await readFile(file, 'utf8'), {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
      },
    });
    const to = join(root, 'dist', file.replace(/\.ts$/u, '.js'));
    await mkdir(dirname(to), { recursive: true });
    // A package of ours stands behind a link here, and not where the build puts it.
    const built = outputText.replaceAll(
      /(['"])@north-star\/([a-z-]+)\1/gu,
      (_, quote: string, name: string) => {
        files.add(`packages/${name}/src/index.ts`);
        return `${quote}${pathToFileURL(join(root, `dist/packages/${name}/src/index.js`)).href}${quote}`;
      },
    );
    await writeFile(to, built);
    for (const { fileName } of ts.preProcessFile(outputText).importedFiles)
      if (fileName.startsWith('.'))
        files.add(join(dirname(file), fileName.replace(/\.js$/u, '.ts')));
  }
  await writeFile(
    join(root, 'ask.mjs'),
    `import { readFile } from 'node:fs/promises';
     import { register } from 'node:module';
     register('./scripts/production-resolve.mjs', import.meta.url);
     const { inThread, setUpChecker } = await import('./dist/${from}setup-check.js');
     const check = setUpChecker({ broke: (error) => console.error(error) });
     const design = await readFile(new URL('./design.json', import.meta.url));
     const live = new Uint8Array(await readFile(new URL('./stored.json', import.meta.url)));
     const nothing = { chain: [], origins: [], standing: [], pending: [], worked: [] };
     console.log(JSON.stringify([
       await check('a', async () => design, 60_000),
       await inThread({ live, ...nothing, fault: 'none' }, 60_000, 'setup-cure-worker'),
     ]));`,
  );
  await writeFile(
    join(root, 'design.json'),
    JSON.stringify(designOf([...WICK, TRIM_LIGHTS])),
  );
  await writeFile(
    join(root, 'stored.json'),
    storedBytes(designOf([...WICK, TRIM_LIGHTS])),
  );
  const { stdout } = await promisify(execFile)(process.execPath, [
    join(root, 'ask.mjs'),
  ]);
  assert.deepEqual(JSON.parse(stdout), [
    {
      is: 'checked',
      design: JSON.parse(JSON.stringify(after)) as unknown,
    },
    // CURE-1: the thread that looks for fixes starts there as well.
    { is: 'gone' },
  ]);
});

test('nobody waits longer than they said; the answer is there the next time', async () => {
  let runs = 0;
  let finish: (value: unknown) => void = () => undefined;
  const check = setUpChecker({
    broke: (error) => assert.fail(String(error)),
    run: () => {
      runs += 1;
      return new Promise((resolve) => (finish = resolve));
    },
  });
  const ask = (waitMs: number) => check('a', () => bytes({}), waitMs);
  assert.deepEqual(await ask(1), { is: 'notInTime' });
  const waiting = ask(60_000);
  await new Promise((resolve) => setImmediate(resolve));
  finish(before);
  assert.equal((await waiting).is, 'checked');
  assert.equal((await ask(0)).is, 'checked');
  assert.equal(runs, 1);
});

test('a blocked design read cannot hold up the warning', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const check = setUpChecker({ broke: (error) => assert.fail(String(error)) });
  const read = check('stalled', () => new Promise(() => {}), 3_000);
  t.mock.timers.tick(3_000);
  assert.deepEqual(await read, { is: 'notInTime' });
});

test('a break and an answer nobody knows are “broke”, told of, and not kept', async () => {
  const broke: unknown[] = [];
  const answers: (() => Promise<unknown>)[] = [
    () => Promise.reject(new Error('it broke')),
    () => Promise.resolve({ ...before, findings: [{ answer: 'maybe' }] }),
    () => Promise.resolve(before),
  ];
  const check = setUpChecker({
    broke: (error) => broke.push(error),
    run: () => answers.shift()!(),
  });
  const ask = () => check('a', () => bytes({}), 60_000);
  assert.deepEqual(await ask(), { is: 'broke' });
  assert.deepEqual(await ask(), { is: 'broke' });
  assert.equal((await ask()).is, 'checked');
  assert.equal(broke.length, 2);
  assert.deepEqual(
    await check('b', () => Promise.reject(new Error('unread')), 60_000),
    { is: 'broke' },
  );
  assert.equal(broke.length, 3);
});

test('a thread that does not end is ended, and is not started again', async () => {
  const broke: unknown[] = [];
  const check = setUpChecker({
    broke: (error) => broke.push(error),
    longestMs: 1,
  });
  const ask = () => check('a', () => bytes(designOf(WICK)), 60_000);
  assert.deepEqual(await ask(), { is: 'tooLong' });
  assert.deepEqual(await ask(), { is: 'tooLong' });
  assert.equal(broke.length, 1);
});

test('two run at once, a few wait, and one more is told so at once', async () => {
  const ends: ((value: unknown) => void)[] = [];
  const check = setUpChecker({
    broke: (error) => assert.fail(String(error)),
    run: () => new Promise((resolve) => ends.push(resolve)),
  });
  const all = Array.from({ length: 9 }, (_, at) =>
    check(String(at), () => bytes({}), 60_000),
  );
  assert.deepEqual(await all[8], { is: 'busy' });
  assert.equal(ends.length, 2);
  for (let at = 0; at < 8; at += 1) {
    ends[at]!(before);
    await all[at];
  }
  assert.deepEqual(
    (await Promise.all(all.slice(0, 8))).map(({ is }) => is),
    Array(8).fill('checked'),
  );
});

test('an answer is known by its whole form', () => {
  assert.ok(isCheckedSetUp(structuredClone(after)));
  for (const wrong of [
    null,
    {},
    { ...after, hints: [{ kind: 'new', says: 'a' }] },
    { ...after, findings: [{ ...after.findings[0], story: '' }] },
  ])
    assert.equal(isCheckedSetUp(wrong), false);
});

// ------------------------------------------------------------ the assistant

test('the assistant hands on the same findings, in words and as data', async () => {
  const setup: ToldSetUp = toldChange(before, after);
  const drafted = (more: object) =>
    handOff(
      {
        customize: () =>
          Promise.resolve({
            draftFromRequest: () =>
              Promise.resolve({
                ...{ status: 'drafted', renderedDiff: 'It changes.' },
                ...{ reused: false, ...more },
              }),
          }),
      },
      { meter: new SpendMeter(null, 1), cookie: '' },
      1,
      'Light the lamp with it',
      new AbortController().signal,
    );
  const told = await drafted({ setup });
  assert.deepEqual(told.draft, { diff: 'It changes.', setup });
  for (const sentence of setupSentences(setup))
    assert.ok(told.text.includes(sentence), sentence);
  assert.match(told.text, /a warning and stops nothing/u);
  assert.deepEqual((await drafted({})).draft, { diff: 'It changes.' });
});
