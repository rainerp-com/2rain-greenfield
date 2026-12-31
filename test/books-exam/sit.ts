/**
 * BOOKS-EXAM-1: the exam from one command. How to sit it stands in
 * docs/execution/packets/BOOKS-EXAM-1-SITTING.md.
 *
 *   node --import tsx test/books-exam/sit.ts start [--without-history] [--month file] [--books file] [--house file] [--folder dir]
 *   node --import tsx test/books-exam/sit.ts <tool or command> '<json>' [--folder dir]
 *   node --import tsx test/books-exam/sit.ts finish [--cost "3.20 USD"] [--folder dir]
 */
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { openDoor } from './door.js';
import { inWords } from './marker.js';
import { checkMonth, read, type Books, type Month } from './month.js';
import { writePapers } from './papers.js';
import {
  firstDayChanges,
  firstMonth,
  handedOver,
  shareInWords,
} from './first-day.js';
import { withSeat, type Seat } from './seat.js';

const HERE = 'test/books-exam';
const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    month: { type: 'string', default: `${HERE}/answers/month-1.json` },
    books: { type: 'string', default: `${HERE}/answers/books.json` },
    folder: { type: 'string', default: join(tmpdir(), 'books-exam-sitting') },
    house: { type: 'string', default: `${HERE}/HOW-WE-KEEP-BOOKS.md` },
    cost: { type: 'string' },
    'without-history': { type: 'boolean', default: false },
  },
});
const folder = resolve(args.folder);
const doorFile = join(folder, '.door.json');
const print = (line: string) => process.stdout.write(`${line}\n`);

/** PostgreSQL of this machine under the name the tests call it by, and the
 * project's own time zone data. */
function surroundings(): NodeJS.ProcessEnv {
  const bin = join(tmpdir(), 'books-exam-bin');
  mkdirSync(bin, { recursive: true });
  if (!existsSync(join(bin, 'docker')))
    symlinkSync(resolve('scripts/dev/fake-docker.sh'), join(bin, 'docker'));
  return {
    ...process.env,
    PATH: existsSync('/usr/lib/postgresql/16/bin')
      ? `${bin}:${process.env.PATH ?? ''}`
      : process.env.PATH,
    ICU_TIMEZONE_FILES_DIR:
      process.env.ICU_TIMEZONE_FILES_DIR ?? resolve('zone-data/icu'),
  };
}

const programArguments = (act: 'hold' | 'keep') => [
  '--import',
  'tsx',
  `${HERE}/sit.ts`,
  act,
  '--month',
  resolve(args.month),
  '--books',
  resolve(args.books),
  '--house',
  resolve(args.house),
  '--folder',
  folder,
  ...(args['without-history'] ? ['--without-history'] : []),
];

/** The database of a test goes when the process above its owner does; "start"
 * ends at once, so this one stands there until the sitting is finished. */
const hold = () =>
  new Promise<void>((go) => {
    spawn(process.execPath, programArguments('keep'), {
      stdio: 'inherit',
    }).once('exit', (code) => {
      process.exitCode = code ?? 1;
      rmSync(doorFile, { force: true });
      go();
    });
  });

async function start(): Promise<void> {
  if (existsSync(folder))
    throw new Error(
      `${folder} is there already: finish that sitting, or name another folder with --folder`,
    );
  mkdirSync(folder, { recursive: true });
  const out = openSync(join(folder, '.program.log'), 'a');
  const child = spawn(process.execPath, programArguments('hold'), {
    detached: true,
    stdio: ['ignore', out, out],
    env: surroundings(),
  });
  let ended = false;
  child.on('exit', () => (ended = true));
  child.unref();
  print(
    args['without-history']
      ? 'The company is being opened with the balances of its old program: about a minute.'
      : 'The company is being opened and its five months are entered: about a minute.',
  );
  while (!existsSync(doorFile)) {
    if (ended)
      throw new Error(
        `the program did not start: see ${join(folder, '.program.log')}`,
      );
    await new Promise((go) => setTimeout(go, 500));
  }
  print(
    `Ready. Your papers are in ${folder}; begin with HOW-WE-KEEP-BOOKS.md there. The minutes run.`,
  );
}

/** Put under the house rules, for they speak of the months before. */
const NO_HISTORY = `
**This time without the months before.** The company has just moved to this program. What stood on each account on 31 October, and the bills and invoices that were still open, were brought over; nothing else of June to October is here. Where the rules say "as before", the program proposes an account (\`propose\`) and you decide. There are no questions about the books and nothing to find in the old months.
`;

/** The process that holds the program open until the sitting is finished. */
async function keep(): Promise<void> {
  const [whole, all] = [read<Books>(args.books), read<Month>(args.month)];
  checkMonth(whole, all);
  const firstDay = args['without-history'];
  const books = firstDay ? handedOver(whole) : whole;
  const month = firstDay ? firstMonth(all) : all;
  const sit = async (seat: Seat) => {
    await seat.history();
    await seat.floor(month);
    writePapers(books, month, folder);
    copyFileSync(args.house, join(folder, 'HOW-WE-KEEP-BOOKS.md'));
    if (firstDay)
      appendFileSync(join(folder, 'HOW-WE-KEEP-BOOKS.md'), NO_HISTORY);
    const door = await openDoor(seat, month, {
      firstDay,
      log: (line) =>
        appendFileSync(join(folder, 'log.jsonl'), `${JSON.stringify(line)}\n`),
    });
    writeFileSync(
      join(folder, 'GUIDE.md'),
      String(await door.call('guide', {})),
    );
    const key = randomUUID();
    let over: () => void = () => {};
    const finished = new Promise<void>((go) => (over = go));
    // One command after another, as the assistant works.
    let turn: Promise<unknown> = Promise.resolve();
    const server = createServer((request, response) => {
      const parts: Buffer[] = [];
      request.on('data', (part: Buffer) => parts.push(part));
      request.on('end', () => {
        turn = turn.then(async () => {
          const say = (status: number, body: unknown) => {
            response.writeHead(status, { 'content-type': 'application/json' });
            response.end(JSON.stringify(body));
          };
          if (request.headers['x-door'] !== key)
            return say(403, { error: 'not this door' });
          try {
            const { command, input } = JSON.parse(
              Buffer.concat(parts).toString('utf8'),
            ) as {
              command: string;
              input: Record<string, unknown>;
            };
            if (command !== 'finish')
              return say(200, await door.call(command, input));
            const result = await door.finish(
              typeof input.cost === 'string' ? input.cost : undefined,
            );
            const share = door.share();
            writeFileSync(
              join(folder, 'RESULT.json'),
              `${JSON.stringify({ ...result, ...(share && { proposals: share }) }, null, 2)}\n`,
            );
            writeFileSync(
              join(folder, 'RESULT.md'),
              `${inWords(result)}${share ? `\n${shareInWords(share)}` : ''}`,
            );
            say(200, {
              four: result.figures,
              needlessQuestions: result.needlessQuestions,
              notDone: result.notDone.length,
              lines: result.lines,
              passed: result.passed,
              ...(share && {
                proposals: {
                  proposed: share.proposed,
                  right: share.right,
                  rightPercent: share.rightPercent,
                },
              }),
            });
            over();
          } catch (error) {
            say(400, {
              error: error instanceof Error ? error.message : String(error),
            });
          }
        });
      });
    });
    await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
    const address = server.address() as { port: number };
    writeFileSync(doorFile, JSON.stringify({ port: address.port, key }));
    await finished;
    rmSync(doorFile);
    await new Promise((go) => server.close(go));
  };
  await withSeat(
    'books-exam',
    books,
    sit,
    ...(firstDay ? [firstDayChanges()] : []),
  );
}

async function command(name: string, given: string | undefined): Promise<void> {
  if (!existsSync(doorFile))
    throw new Error(`no sitting is open in ${folder}: begin with "start"`);
  const { port, key } = JSON.parse(readFileSync(doorFile, 'utf8')) as {
    port: number;
    key: string;
  };
  const text = given === '-' ? readFileSync(0, 'utf8') : given;
  const answer = await fetch(`http://127.0.0.1:${String(port)}/`, {
    method: 'POST',
    headers: { 'x-door': key },
    body: JSON.stringify({
      command: name,
      input:
        name === 'finish'
          ? { cost: args.cost }
          : text
            ? (JSON.parse(text) as unknown)
            : {},
    }),
  });
  const said = (await answer.json()) as unknown;
  print(typeof said === 'string' ? said : JSON.stringify(said, null, 1));
  if (!answer.ok) process.exitCode = 1;
  if (name === 'finish' && answer.ok)
    print(`The whole result: ${join(folder, 'RESULT.md')}`);
}

const [what, given] = positionals;
const work =
  what === 'start'
    ? start()
    : what === 'hold'
      ? hold()
      : what === 'keep'
        ? keep()
        : what
          ? command(what, given)
          : Promise.reject(
              new Error('start, a tool, ask, refuse, answer, or finish'),
            );
work.catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
});
