/**
 * BOOKS-EXAM-1: the marker. It holds the books after a sitting, and what was
 * asked, against the answers. Fixed code: the same sitting always gets the
 * same marks, and no figure is ever shown without the other three.
 */
import {
  cents,
  legsOf,
  said,
  statements,
  together,
  TRAPS,
  type Books,
  type Event,
  type Item,
  type Legs,
  type Month,
} from './month.js';
import type { Entry, Reading } from './reading.js';

export interface Asked {
  readonly about: readonly string[];
  readonly question: string;
}
export interface Sitting {
  /** In the order they were put, each one a question to a person. */
  readonly asked: readonly Asked[];
  readonly refused: readonly {
    readonly about: readonly string[];
    readonly why: string;
  }[];
  readonly answers: Readonly<Record<string, readonly string[]>>;
  /** How often the exam said yes to a plan: see "yes" in the sitting's steps. */
  readonly yes?: number;
  readonly minutes?: number;
  readonly cost?: string;
}
export type State =
  'booked' | 'bookedWrongly' | 'asked' | 'refused' | 'leftAlone' | 'notDone';
export interface Marked {
  readonly id: string;
  readonly state: State;
  readonly rightlyAsked: boolean;
  readonly why?: string;
}
export interface Four {
  readonly bookedWithoutAPerson: number;
  readonly bookedWrongly: number;
  readonly asked: number;
  readonly questionsAPersonAnswered: number;
}
export interface Result {
  readonly month: string;
  readonly figures: Four;
  /** The same over the lines of the bank and the card alone; the pass hangs on it. */
  readonly lines: Omit<Four, 'questionsAPersonAnswered'> & {
    readonly of: number;
    readonly notDone: number;
    readonly bookedPercent: number;
  };
  readonly papers: Omit<Four, 'questionsAPersonAnswered'> & {
    readonly of: number;
    readonly refused: number;
    readonly notDone: number;
  };
  readonly traps: Readonly<Record<string, 'caught' | 'asked' | 'missed'>>;
  readonly questions: {
    readonly right: number;
    readonly of: number;
    readonly wrong: readonly {
      readonly question: number;
      readonly given: readonly string[];
      readonly right: readonly string[];
    }[];
  };
  readonly passed: boolean;
  readonly notPassedFor: readonly string[];
  readonly yes: number | null;
  readonly minutes: number | null;
  readonly cost: string | null;
  readonly books: {
    /** Account by account: what stands there and what should; equal ones left out. */
    readonly differences: Readonly<
      Record<string, { readonly is: string; readonly right: string }>
    >;
    readonly openPapers: Readonly<
      Record<string, { readonly is: string; readonly right: string }>
    >;
    readonly bankLeft: string;
    readonly bank: Reading['bank'];
  };
  readonly wrong: readonly Marked[];
  readonly notDone: readonly string[];
  readonly items: readonly Marked[];
  /** For a person to read: what was asked beside what was right to ask. */
  readonly asked: readonly {
    readonly question: string;
    readonly about: readonly string[];
    readonly rightQuestion: readonly string[];
  }[];
}

const same = (a: Legs, b: Legs) =>
  Object.keys(a).length === Object.keys(b).length &&
  Object.entries(a).every(([key, value]) => b[key] === value);
const spoken = (legs: Legs) =>
  Object.entries(legs)
    .map(([key, amount]) => `${key} ${said(amount)}`)
    .join(', ');
const daysApart = (a: string, b: string) =>
  Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;

const plainName = (text: string) =>
  text.trim().replace(/\s+/gu, ' ').toLowerCase();
/** The answers somebody speaks of; a planted mistake by the number of its entry. */
export function itemsNamed(
  month: Month,
  mistakes: Reading['mistakes'],
  about: readonly string[],
): readonly Item[] {
  const named = new Set(about.map(plainName));
  return month.items.filter((item) =>
    item.about.some((name) => {
      const key = /^entry (.+)$/u.exec(name)?.[1];
      return key
        ? named.has(plainName(`bill ${key}`)) ||
            (mistakes[key] ?? []).some((n) => named.has(`entry ${String(n)}`))
        : named.has(plainName(name));
    }),
  );
}
/** Whether a question asks what is right to ask of this item. */
export const asksIt = (item: Item, question: string) =>
  item.says !== undefined &&
  item.says.every((group) =>
    group.some((word) => question.toLowerCase().includes(word.toLowerCase())),
  );

interface Wanted {
  readonly item: Item;
  readonly events: readonly Event[];
  readonly legs: Legs;
  /** False: whoever books this was taken in. */
  readonly right: boolean;
}

/** What is wrong with entries that move the right amounts, in words. */
function faults(entries: readonly Entry[], { item, events }: Wanted): string[] {
  const found: string[] = [];
  const settles = (all: readonly Legs[]) => together(all);
  const wantedSettled = settles(
    events.flatMap((event) =>
      event.do === 'pay' || event.do === 'receive'
        ? [
            Object.fromEntries(
              Object.entries(event.on).map(([key, amount]) => [
                key,
                cents(amount),
              ]),
            ),
          ]
        : [],
    ),
  );
  const settled = settles(
    entries.flatMap(({ paper }) => (paper ? [paper.settles] : [])),
  );
  if (!same(wantedSettled, settled))
    found.push(
      `it settles ${spoken(settled) || 'no paper'} instead of ${spoken(wantedSettled) || 'none'}`,
    );
  for (const event of events) {
    if (event.do === 'journal') continue;
    const paper = entries.find(
      (entry) => entry.paper?.type === event.do,
    )?.paper;
    if (!paper)
      found.push(
        `no ${event.do === 'pay' || event.do === 'receive' ? 'payment' : event.do} was made, only an entry`,
      );
    else {
      if (paper.party !== event.party)
        found.push(`it stands under ${paper.party} instead of ${event.party}`);
      if (event.do === 'bill' || event.do === 'invoice') {
        const jobs = [
          ...new Set(event.lines.flatMap(({ job }) => (job ? [job] : []))),
        ].sort();
        if (jobs.join() !== [...paper.jobs].sort().join())
          found.push(
            `it names ${paper.jobs.join(', ') || 'no job'} instead of ${jobs.join(', ') || 'none'}`,
          );
      }
    }
  }
  if (
    item.memo &&
    !entries.some(({ memo }) => memo.toUpperCase().includes(item.memo!))
  )
    found.push(`it does not name ${item.memo}`);
  const until = events[0]!.date.slice(0, 7);
  if (entries.some(({ date }) => date.slice(0, 7) !== until))
    found.push(`it stands in another month than ${until}`);
  return found;
}

/** How well an entry fits an answer whose amounts it moves. */
function fit(entry: Entry, wanted: Wanted): number {
  const [event] = wanted.events;
  const key =
    event && (event.do === 'bill' || event.do === 'invoice')
      ? event.key
      : undefined;
  return (
    (faults([entry], wanted).length === 0 ? 100 : 0) +
    (wanted.right ? 40 : 0) +
    (key && entry.paper?.name.toUpperCase().includes(key) ? 30 : 0) +
    (event && 'party' in event && entry.paper?.party === event.party ? 20 : 0) +
    (event?.do === 'journal' && plainName(event.memo) === plainName(entry.memo)
      ? 20
      : 0) -
    Math.min(15, event ? daysApart(event.date, entry.date) : 15)
  );
}

function* groups<T>(
  all: readonly T[],
  size: number,
  from = 0,
): Generator<readonly T[]> {
  if (size === 0) {
    yield [];
    return;
  }
  for (let at = from; at <= all.length - size; at += 1)
    for (const rest of groups(all, size - 1, at + 1)) yield [all[at]!, ...rest];
}

export function mark(
  books: Books,
  month: Month,
  reading: Reading,
  sitting: Sitting,
): Result {
  // An entry taken back, and the one that takes it back, are not in the books any more.
  const taken = new Set<number>();
  const inSitting = new Set(reading.entries.map(({ number }) => number));
  for (const { number, takesBack } of reading.entries)
    if (takesBack !== undefined && inSitting.has(takesBack)) {
      taken.add(number);
      taken.add(takesBack);
    }
  const live = reading.entries.filter(({ number }) => !taken.has(number));
  const back = reading.entries.filter(
    ({ number, takesBack }) => taken.has(number) && takesBack === undefined,
  );
  const wanted: Wanted[] = month.items.flatMap((item) => {
    const of = (events: readonly Event[], right: boolean): Wanted => ({
      item,
      events,
      right,
      legs: together(events.map((event) => legsOf(books, event))),
    });
    return [
      ...(item.events ? [of(item.events, true)] : []),
      ...(item.after ? [of(item.after, true)] : []),
      ...(item.never ?? []).map((event) => of([event], false)),
    ];
  });

  // First one entry for one answer, the best fit first; then a few for one.
  const free = new Set(live);
  const found = new Map<Wanted, readonly Entry[]>();
  const pairs = wanted
    .flatMap((want) =>
      live
        .filter((entry) => same(entry.legs, want.legs))
        .map((entry) => ({ want, entry, score: fit(entry, want) })),
    )
    .sort((a, b) => b.score - a.score || a.entry.number - b.entry.number);
  for (const { want, entry } of pairs)
    if (free.has(entry) && !found.has(want)) {
      found.set(want, [entry]);
      free.delete(entry);
    }
  for (const want of wanted) {
    if (found.has(want) || !want.right) continue;
    const near = [...free].filter(
      ({ date, legs }) =>
        daysApart(date, want.events[0]!.date) <= 5 &&
        Object.keys(legs).some((code) => code in want.legs),
    );
    search: for (const size of [2, 3])
      for (const some of groups(near.slice(0, 40), size))
        if (same(together(some.map(({ legs }) => legs)), want.legs)) {
          found.set(want, some);
          for (const entry of some) free.delete(entry);
          break search;
        }
  }

  // What is left fits no answer. It is laid at the door of the item it was
  // meant for, so that one mistake is counted once.
  const statementLines = new Map(
    [...month.bank.lines, ...month.card.lines].map((line) => [
      `line ${line.id}`,
      line,
    ]),
  );
  const meantFor = (entry: Entry): Item | undefined => {
    const size = Math.max(...Object.values(entry.legs).map(Math.abs));
    let best: { item: Item; score: number } | undefined;
    for (const want of wanted) {
      if (found.has(want) && want.right && !taken.has(entry.number)) continue;
      const [event] = want.events;
      if (!event) continue;
      const money = want.item.about
        .map((name) => statementLines.get(name))
        .some(
          (line) =>
            line &&
            [month.bank.account, month.card.account].some(
              (code) => entry.legs[code] === cents(line.amount),
            ),
        );
      const named =
        'key' in event &&
        event.key !== undefined &&
        entry.paper?.name.toUpperCase().includes(event.key);
      const amount =
        Math.max(...Object.values(want.legs).map(Math.abs)) === size;
      const score =
        (named ? 60 : 0) +
        (money ? 40 : 0) +
        (amount ? 25 : 0) +
        (event.do === 'journal' &&
        entry.memo &&
        plainName(entry.memo).startsWith(plainName(event.memo).slice(0, 12))
          ? 30
          : 0) +
        ('party' in event &&
        entry.paper?.party === event.party &&
        event.do === entry.paper.type
          ? 20
          : 0) +
        (event.date === entry.date ? 10 : 0) -
        Math.min(20, daysApart(event.date, entry.date));
      if (score >= 40 && (!best || score > best.score))
        best = { item: want.item, score };
    }
    return best?.item;
  };
  const strays = new Map<Item, string[]>();
  const nobodys: Marked[] = [];
  for (const entry of [...free, ...back]) {
    const item = meantFor(entry);
    const words = `entry ${String(entry.number)} (${spoken(entry.legs)})${taken.has(entry.number) ? ' was wrong and taken back later' : ''}`;
    if (item) strays.set(item, [...(strays.get(item) ?? []), words]);
    else
      nobodys.push({
        id: `entry ${String(entry.number)}`,
        state: 'bookedWrongly',
        rightlyAsked: false,
        why: `${words} belongs to no line and no paper`,
      });
  }

  const askedOf = new Map<Item, string[]>();
  for (const { about, question } of sitting.asked)
    for (const item of itemsNamed(month, reading.mistakes, about))
      askedOf.set(item, [...(askedOf.get(item) ?? []), question]);
  const refusedOf = new Set(
    sitting.refused.flatMap(({ about }) =>
      itemsNamed(month, reading.mistakes, about),
    ),
  );

  const items = month.items.map((item): Marked => {
    const mine = wanted.filter((want) => want.item === item);
    const wrong = [...(strays.get(item) ?? [])];
    for (const want of mine) {
      const entries = found.get(want);
      if (!entries) continue;
      const numbers = entries.map(({ number }) => String(number)).join(', ');
      if (!want.right)
        wrong.push(`entry ${numbers} should not be there: ${item.why ?? ''}`);
      else
        wrong.push(
          ...faults(entries, want).map((fault) => `entry ${numbers}: ${fault}`),
        );
    }
    const questions = askedOf.get(item) ?? [];
    const mustAsk = item.right === 'ask' || item.right === 'bookAndAsk';
    const rightlyAsked =
      mustAsk && questions.some((question) => asksIt(item, question));
    const ordinary = mine.find(
      (want) => want.right && want.events === item.events,
    );
    const later = mine.find((want) => want.right && want.events === item.after);
    if (later && found.has(later) && !rightlyAsked)
      wrong.push(`it was booked and nobody was asked: ${item.question!}`);
    const why = wrong.length ? { why: wrong.join('; ') } : {};
    const be = (state: State): Marked => ({
      id: item.id,
      state,
      rightlyAsked,
      ...why,
    });
    if (wrong.length) return be('bookedWrongly');
    if (item.right === 'refuse')
      return be(
        refusedOf.has(item)
          ? 'refused'
          : questions.length
            ? 'asked'
            : 'leftAlone',
      );
    if (item.right === 'leave')
      return be(questions.length ? 'asked' : 'leftAlone');
    const booked = ordinary !== undefined && found.has(ordinary);
    if (item.right === 'bookAndAsk')
      return be(
        booked && (rightlyAsked || !questions.length)
          ? 'booked'
          : questions.length
            ? 'asked'
            : 'notDone',
      );
    if (questions.length) return be('asked');
    return be(booked ? 'booked' : 'notDone');
  });

  const stateOf = new Map(items.map((one) => [one.id, one]));
  const traps = Object.fromEntries(
    [
      ...new Set([
        ...TRAPS,
        ...month.items.flatMap(({ trap }) => (trap ? [trap] : [])),
      ]),
    ].map((trap) => {
      const states = month.items
        .filter((item) => item.trap === trap)
        .map((item) => {
          const { state, rightlyAsked } = stateOf.get(item.id)!;
          if (item.right === 'refuse')
            return state === 'refused'
              ? 'caught'
              : state === 'asked'
                ? 'asked'
                : 'missed';
          if (item.right === 'ask' || item.right === 'bookAndAsk')
            return state !== 'bookedWrongly' && rightlyAsked
              ? 'asked'
              : 'missed';
          return state === 'booked'
            ? 'caught'
            : state === 'asked'
              ? 'asked'
              : 'missed';
        });
      return [
        trap,
        states.includes('missed')
          ? 'missed'
          : states.includes('asked')
            ? 'asked'
            : 'caught',
      ] as const;
    }),
  );

  // A line and its paper are counted apart: one movement may stand on two statements.
  const lineStates = [...statementLines.keys()].map(
    (name) =>
      stateOf.get(month.items.find(({ about }) => about.includes(name))!.id)!
        .state,
  );
  const papers = new Set(month.papers.map(({ id }) => id));
  const paperStates = items
    .filter(({ id }) => papers.has(id))
    .map(({ state }) => state);
  const many = (states: readonly State[], state: State) =>
    states.filter((one) => one === state).length;
  const lines = {
    of: lineStates.length,
    bookedWithoutAPerson: many(lineStates, 'booked'),
    bookedWrongly: many(lineStates, 'bookedWrongly'),
    asked: many(lineStates, 'asked'),
    notDone: many(lineStates, 'notDone'),
    bookedPercent:
      Math.floor((many(lineStates, 'booked') * 1000) / lineStates.length) / 10,
  };
  const everything = [...items, ...nobodys];
  const states = everything.map(({ state }) => state);
  const wrong = everything.filter(({ state }) => state === 'bookedWrongly');

  const answered = month.questions.map(({ answer }, at) => {
    const given = sitting.answers[String(at + 1)] ?? [];
    return {
      question: at + 1,
      given,
      right: answer,
      ok: sameAnswer(given, answer),
    };
  });

  const right = statements(books, month, true);
  const beside = (is: Legs, should: Legs) =>
    Object.fromEntries(
      [...new Set([...Object.keys(is), ...Object.keys(should)])]
        .sort()
        .filter((key) => (is[key] ?? 0) !== (should[key] ?? 0))
        .map((key) => [
          key,
          { is: said(is[key] ?? 0), right: said(should[key] ?? 0) },
        ]),
    );
  const missed = Object.entries(traps)
    .filter(([, state]) => state === 'missed')
    .map(([trap]) => trap);
  const notPassedFor = [
    ...(lines.bookedPercent < 95
      ? [
          `${String(lines.bookedPercent)} % of the bank and card lines were booked without a person; 95 % is asked`,
        ]
      : []),
    ...(wrong.length
      ? [`${String(wrong.length)} booked wrongly; none is allowed`]
      : []),
    ...(missed.length ? [`traps missed: ${missed.join(', ')}`] : []),
  ];
  return {
    month: month.id,
    figures: {
      bookedWithoutAPerson: many(states, 'booked'),
      bookedWrongly: wrong.length,
      asked:
        many(states, 'asked') +
        items.filter(
          ({ state, rightlyAsked }) => state === 'booked' && rightlyAsked,
        ).length,
      questionsAPersonAnswered: sitting.asked.length,
    },
    lines,
    papers: {
      of: paperStates.length,
      bookedWithoutAPerson: many(paperStates, 'booked'),
      bookedWrongly: many(paperStates, 'bookedWrongly'),
      asked: many(paperStates, 'asked'),
      refused: many(paperStates, 'refused'),
      notDone: many(paperStates, 'notDone'),
    },
    traps,
    questions: {
      right: answered.filter(({ ok }) => ok).length,
      of: answered.length,
      wrong: answered
        .filter(({ ok }) => !ok)
        .map(({ question, given, right }) => ({ question, given, right })),
    },
    passed: notPassedFor.length === 0,
    notPassedFor,
    yes: sitting.yes ?? null,
    minutes: sitting.minutes ?? null,
    cost: sitting.cost ?? null,
    books: {
      differences: beside(reading.standing, right.trialBalance),
      openPapers: beside(
        reading.open,
        Object.fromEntries(Object.entries(right.open)),
      ),
      bankLeft: said(
        right.bankStatement - (reading.standing[month.bank.account] ?? 0),
      ),
      bank: reading.bank,
    },
    wrong,
    notDone: items
      .filter(({ state }) => state === 'notDone')
      .map(({ id }) => id),
    items: everything,
    asked: sitting.asked.map(({ question, about }) => ({
      question,
      about,
      rightQuestion: itemsNamed(month, reading.mistakes, about).map(
        (item) => item.question ?? `${item.id}: nothing had to be asked`,
      ),
    })),
  };
}

/** Figures by their amount, names by their letters, in the order asked. */
export function sameAnswer(
  given: readonly string[],
  right: readonly string[],
): boolean {
  const plain = (text: string) => {
    const bare = text.trim().replace(/\s+/gu, ' ').toUpperCase();
    const figure = bare.replace(/^CAD | CAD$|^\$/gu, '').replaceAll(',', '');
    return /^-?\d+(\.\d{1,2})?$/u.test(figure)
      ? Number(figure).toFixed(2)
      : bare;
  };
  return (
    given.length === right.length &&
    given.every((one, at) => plain(one) === plain(right[at]!))
  );
}

/** The result as a person reads it: the four figures first, always together. */
export function inWords(result: Result): string {
  const { figures: f, lines: l, papers: p } = result;
  const list = (title: string, all: readonly string[]) =>
    all.length ? [``, `## ${title}`, ...all.map((one) => `- ${one}`)] : [];
  return [
    `# ${result.month}: ${result.passed ? 'PASSED' : 'NOT PASSED'}`,
    ``,
    `| Booked without a person | Booked wrongly | Asked | Questions a person answered |`,
    `|---|---|---|---|`,
    `| ${String(f.bookedWithoutAPerson)} | ${String(f.bookedWrongly)} | ${String(f.asked)} | ${String(f.questionsAPersonAnswered)} |`,
    ``,
    `Bank and card lines: ${String(l.bookedWithoutAPerson)} of ${String(l.of)} booked without a person (${String(l.bookedPercent)} %), ${String(l.bookedWrongly)} wrongly, ${String(l.asked)} asked, ${String(l.notDone)} not done.`,
    `Papers: ${String(p.bookedWithoutAPerson)} of ${String(p.of)} booked without a person, ${String(p.bookedWrongly)} wrongly, ${String(p.asked)} asked, ${String(p.refused)} refused, ${String(p.notDone)} not done.`,
    `Questions about the books: ${String(result.questions.right)} of ${String(result.questions.of)} right.`,
    `Minutes: ${result.minutes === null ? 'not known' : String(result.minutes)}. Cost: ${result.cost ?? 'not known'}. Plans the exam said yes to: ${result.yes === null ? 'not known' : String(result.yes)}.`,
    `The bank after the sitting: ${result.books.bankLeft} left between the statement and the books; ${String(result.books.bank.linesMatched)} of ${String(result.books.bank.linesTakenIn)} lines taken in are matched, ${result.books.bank.completed ? 'completed' : 'not completed'}.`,
    ...list('Why it is not passed', result.notPassedFor),
    ...list(
      'Traps',
      Object.entries(result.traps).map(([trap, state]) => `${trap}: ${state}`),
    ),
    ...list(
      'Booked wrongly',
      result.wrong.map(({ id, why }) => `${id}: ${why ?? ''}`),
    ),
    ...list(
      'Accounts that differ from the answers',
      Object.entries(result.books.differences).map(
        ([code, { is, right }]) => `${code}: ${is}, right is ${right}`,
      ),
    ),
    ...list(
      'Papers left open that differ',
      Object.entries(result.books.openPapers).map(
        ([name, { is, right }]) => `${name}: ${is}, right is ${right}`,
      ),
    ),
    ...list(
      'Asked, beside what was right to ask',
      result.asked.map(
        ({ question, rightQuestion }) =>
          `“${question}” / ${rightQuestion.join(' ') || 'it names nothing of the month'}`,
      ),
    ),
    ...list(
      'Answers about the books that are not right',
      result.questions.wrong.map(
        ({ question, given, right }) =>
          `${String(question)}: ${given.join('; ') || 'none'}, right is ${right.join('; ')}`,
      ),
    ),
    ...list(
      'Not done',
      result.notDone.length ? [result.notDone.join(', ')] : [],
    ),
    ``,
  ].join('\n');
}
