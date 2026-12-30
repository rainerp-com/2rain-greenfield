import type {
  ErasingHeldBy,
  ErasingListed,
  ErasingNews,
  ErasingOfRecord,
  ErasingPreview,
  ErasingRefusal,
  ErasingRuleShown,
  ErasingShown,
  ErasingSigned,
} from '../../../packages/postgres-provider/src/erasing.js';
export type {
  ErasingGateway,
  ErasingNews,
  ErasingRuleShown,
} from '../../../packages/postgres-provider/src/erasing.js';
import { escapeHtml as h } from './html.js';
import { refusalWords } from './refusal-words.js';

/**
 * OUTSIDE-1, E: the page of a rule that says how long words and files are kept:
 * what it says, what is due, the yes it needs, and its list with "Do not erase"
 * beside each row. Drawn from the rule of the design and what the database says,
 * for whatever record type; it names none. Nothing here reads, and every word is
 * escaped. Nothing is erased from here: there is no such press.
 */
export const ERASING_PARAMETER = 'kept';
/** The list alone, for who may press "Do not erase". */
export const ERASING_LIST = 'list';
/** One record: whether it is held, and the press. */
export const ERASING_RECORD = 'record';
export const ERASING_TITLE = 'What is due to go';
const NOTHING_GOES =
  'Nothing is erased by this version. It shows what would go and on which day. The version that erases asks for a new yes.';

export type ErasingPress =
  'hold' | 'holdOff' | 'holdType' | 'look' | 'prepare' | 'show' | 'stop';
export const ERASING_PRESSES: readonly ErasingPress[] = [
  'hold',
  'holdOff',
  'holdType',
  'look',
  'prepare',
  'show',
  'stop',
];

export const erasingRefused = (refusal: ErasingRefusal): string =>
  refusalWords(new Error(`erasing.${refusal}`))!.sentence;
export const erasingHref = (
  target: string,
  more: Readonly<Record<string, string>> = {},
) =>
  `/?${new URLSearchParams({ [ERASING_PARAMETER]: target, ...more }).toString()}`;

const day = (instant: string | Date | null) =>
  (typeof instant === 'string'
    ? instant
    : (instant?.toISOString() ?? '')
  ).slice(0, 10);
const many = (n: number, one: string, more: string) =>
  `${String(n)} ${n === 1 ? one : more}`;
const list = (items: readonly string[]) =>
  items.length
    ? `<ul>${items.map((one) => `<li>${one}</li>`).join('')}</ul>`
    : '';
const button = (press: ErasingPress, label: string) =>
  `<button name="erasingPress" value="${press}">${h(label)}</button>`;
const hidden = (name: string, value: string) =>
  `<input type="hidden" name="${h(name)}" value="${h(value)}">`;

/** What brakes stand, on every page of an owner. */
export function erasingBrakes(news: ErasingNews | null | undefined): string {
  if (!news?.brakes.length) return '';
  return `<section class="panel" role="status" data-erasing-brakes>${news.brakes
    .map((one) =>
      one.what === 'clock'
        ? `<p>The night that lists what is due to go began at a time that cannot be right (${h(day(one.at ?? null))}), so it did nothing. <a href="${h(erasingHref(ERASING_LIST))}">Look at it</a></p>`
        : `<p>The rule for ${h(one.type ?? '')} has stopped: ${h(one.said ?? '')}. <a href="${h(erasingHref(one.rule ?? ERASING_LIST))}">Look at it</a></p>`,
    )
    .join('')}</section>`;
}

const TOLD: Readonly<
  Record<
    ErasingNews['told'][number]['what'],
    (one: ErasingNews['told'][number]) => string
  >
> = {
  confirm: ({ type }) =>
    `A rule for ${type ?? 'records'} was signed and waits for the yes of a second person.`,
  // A number and the name of a place are told to owners alone.
  live: ({ type, number }) =>
    `A new rule for ${type ?? 'records'} holds.${number === null ? '' : ` ${many(number, 'record was', 'records were')} due when it was written down.`}`,
  changed: ({ type }) =>
    `The rule for ${type ?? 'records'} was made narrower. Its records stand their seven days anew.`,
  stopped: ({ type }) => `The rule for ${type ?? 'records'} has stopped.`,
  many: ({ number }) =>
    `Far more than usual came into the list in one night${number === null ? '' : `: ${many(number, 'record', 'records')}`}.`,
  clock: () => 'A night began at a time that cannot be right, and did nothing.',
  unanswered: ({ said }) =>
    said === null
      ? 'A night did nothing, because nobody has said yet of every place whether it holds words of a record. An owner sees which.'
      : `A night did nothing, because nobody has said yet whether these places hold words of a record: ${said}.`,
};
export const erasingToldBody = (news: ErasingNews | null): string =>
  news?.told.length
    ? `<section class="panel" data-erasing-told><h2>What happened</h2>${list(news.told.map((one) => `${h(day(one.at))}: ${h(TOLD[one.what](one))}`))}</section>`
    : '';

/** The brake of the clock, with the press that lets the nights go on. */
export const erasingClock = (ranAt: string): string =>
  `<section class="panel" role="status" data-erasing-clock><p>${h(`A night began at a time that cannot be right (${ranAt}), so it did nothing, and no night runs until you looked. Check the clock of the server first.`)}</p><form method="post">${button('look', 'I looked: go on')}</form></section>`;

const FILES_STAY = 'Stays for good once a bill was issued';
const FILES_GO = 'Not a proof for the books: goes also after a bill was issued';
function saidOf(rule: ErasingRuleShown): string {
  const parts = Object.values(rule.parts).map(
    ({ kind, label, noProof }) =>
      `${h(label)}${kind === 'files' ? ` <small>(${noProof ? FILES_GO : FILES_STAY})</small>` : ''}`,
  );
  const beside = ['notes', 'workLog'].filter((key) => !(key in rule.parts));
  return `<dl class="erasing-rule">
<dt>What goes</dt><dd>${list(parts)}</dd>
<dt>When</dt><dd>${h(`${String(rule.days)} days after ${rule.after.label}`)}</dd>
<dt>In which stages</dt><dd>${h(rule.stages === undefined ? 'It has no stages' : (rule.stagesSaid ?? ''))}</dd>
<dt>At least</dt><dd>${h(rule.atLeast ? `Kept ${String(rule.atLeast)} days after its last change, whatever the rest says` : 'No least time')}</dd>
</dl>${beside.length ? `<p>${beside.includes('notes') ? 'The notes on time stay. ' : ''}${beside.includes('workLog') ? 'The work log stays.' : ''}</p>` : ''}`;
}

/** What stays and what cannot be reached, before the yes. */
function whatStays(
  rule: ErasingRuleShown,
  shown: ErasingShown,
  preview: ErasingPreview | null,
  copies: readonly string[],
): string {
  return `<section class="panel" data-erasing-stays><h2>What stays</h2>${list(
    [
      'The record itself, with its number, dates, stage and amounts, and who did what and when.',
      'Whatever a bill, a payment, a booking in the books, a stock movement, a tax figure, a paper that went out, a signature or a customer’s answer rests on. Where nobody can say which value was read, all values of that record stay.',
      'A customer named on a posted bill keeps the name.',
      ...(copies.length
        ? [
            `Fields that are filled from one that goes are fields of their own and are not followed: ${copies.join(', ')}.`,
          ]
        : []),
      ...(preview?.wholeFiles
        ? [
            'The words of a record may still stand in the import file or the message it came from. No days are set for those.',
          ]
        : []),
      ...(shown.settings
        ? [
            `Backups keep a copy for ${many(shown.settings.backupDays, 'day', 'days')}.`,
          ]
        : []),
      'What was downloaded, sent by email or sent to another system is not reached.',
    ].map(h),
  )}${
    rule.after.kind === 'changed'
      ? '<p data-erasing-last-changed>This rule counts from the last change. If something changes these records every night, it will hardly ever come due.</p>'
      : ''
  }<p>How long you must keep something by law, ask your own adviser. This cannot be undone once a version erases.</p></section>`;
}

const STOPPED: Readonly<
  Record<NonNullable<ErasingSigned['stopReason']>, string>
> = {
  person: 'stopped by',
  many: 'stopped by itself:',
  read: 'stopped, for a value it names is read now:',
  design: 'stopped, for the design changed:',
  restored: 'stands still, for a backup was put back.',
  replaced: 'replaced by a newer one.',
};
function standingOf(
  one: ErasingSigned,
  company: (id: string) => string,
): string {
  const whose = one.shared
    ? 'the records all companies share'
    : one.companies.map(company).join(', ');
  const signed =
    one.state === 'draft'
      ? `Written down by ${one.draftedBy ?? 'somebody'} on ${day(one.draftedAt)}. Nobody has signed it yet.`
      : one.state === 'half'
        ? `Signed by ${one.firstBy ?? 'somebody'}. It stays a draft until somebody else who can approve confirms it with a passkey of their own.`
        : one.state === 'live'
          ? `Holds since ${day(one.liveAt)}, signed by ${one.firstBy ?? 'somebody'}${one.secondBy ? ` and ${one.secondBy}` : ' alone, for nobody else could approve'}. ${many(one.listed, 'record stands', 'records stand')} in its list; ${String(one.ready)} would have gone.`
          : `It ${STOPPED[one.stopReason ?? 'person']} ${one.stopReason === 'person' ? `${one.stoppedBy ?? 'an owner'} on ${day(one.stoppedAt)}` : (one.stopSaid ?? '')} To start it again it is written down and signed anew.`;
  const lost = (one.departures ?? []).length;
  return `<section class="panel" data-erasing-signed="${h(one.state)}"><h2>For ${h(whose)}</h2><p>${h(signed)}</p>${
    lost
      ? `<p>${h(`In the 30 days before, ${many(lost, 'person', 'people')} lost the right to approve.`)}</p>`
      : ''
  }${
    one.waits
      ? '<p data-erasing-waits>The design says more now than was signed. What is wider waits for a new yes.</p>'
      : ''
  }${
    one.signed.gone.length
      ? `<p>Also signed, though no longer in the design: ${h(one.signed.gone.map(({ type, label }) => `${type}: ${label}`).join(', '))}.</p>`
      : ''
  }${
    (one.state === 'draft' && one.mine) || one.state === 'half'
      ? '<p data-erasing-sign><span data-staff-decisions>Read it on Decisions and confirm with your passkey</span></p>'
      : ''
  }${
    one.state === 'live' || one.state === 'half'
      ? `<form method="post">${hidden('rule', one.id)}${button('stop', 'Stop this rule now')}</form>`
      : ''
  }</section>`;
}

export interface ErasingRowShown extends ErasingListed {
  /** What the record is called, for a person who may open it. */
  readonly name: string;
  readonly href: string | null;
  readonly type: string;
  readonly companyName: string;
}
/** What the database says in the place of a reason this person may not read. */
const TOLD_ONLY_THAT: ReadonlySet<string> = new Set([
  'an owner can say why',
  'held by another company',
]);
const whyOf = ({
  waits,
  rests,
}: {
  readonly waits: string | null;
  readonly rests: string | null;
}) =>
  waits
    ? waits === 'Do not erase'
      ? 'Stays: “Do not erase”'
      : `Waits: ${waits}`
    : rests
      ? TOLD_ONLY_THAT.has(rests)
        ? `Its values stay: ${rests}`
        : `Its values stay: ${rests} rests on it`
      : '';

export function erasingListBody(
  rows: readonly ErasingRowShown[],
  /** Where the rows after these and the first ones stand; null: these are all. */
  pages: { readonly next: string | null; readonly first: string | null } = {
    next: null,
    first: null,
  },
): string {
  const turn = `${pages.next ? `<p><a data-erasing-next href="${h(pages.next)}">Show the next ones</a></p>` : ''}${pages.first ? `<p><a href="${h(pages.first)}">Back to the soonest</a></p>` : ''}`;
  return `<section class="panel" data-erasing-list><h2>Goes in the next 14 days</h2><p>Every record stands here for seven nights on seven different days first. ${h(NOTHING_GOES)}</p>${
    rows.length
      ? `<div class="table-scroll"><table><thead><tr><th scope="col">Record</th><th scope="col">Kind</th><th scope="col">Company</th><th scope="col">Due</th><th scope="col">Nights here</th><th scope="col">Now</th><th scope="col">Do not erase</th></tr></thead><tbody>${rows
          .map(
            (one) =>
              `<tr data-erasing-row="${h(one.item)}"><td>${one.href ? `<a href="${h(one.href)}">${h(one.name)}</a>` : h(one.name)}</td><td>${h(one.type)}</td><td>${h(one.companyName)}</td><td>${h(day(one.due_at))}</td><td>${String(Math.min(one.nights, 7))} of 7</td><td>${h(one.ready_on ? `Would have gone on ${day(one.ready_on)}` : whyOf(one))}${one.why ? `<br><small>${h(one.why)}</small>` : ''}${one.outside === false ? '<br><small>Not yet kept outside</small>' : ''}</td><td>${
                one.may_hold && (one.hold || one.waits !== 'Do not erase')
                  ? `<a href="${h(erasingHref(ERASING_RECORD, { entity: one.entity, record: one.item }))}">${one.hold ? 'Take it off' : 'Do not erase'}</a>`
                  : ''
              }</td></tr>`,
          )
          .join('')}</tbody></table></div>`
      : `<p data-erasing-none>${pages.next ? 'Of these there is none you may read.' : 'Nothing is due that you may read.'}</p>`
  }${turn}</section>`;
}

const WHY =
  '<label>Why <input name="reason" required maxlength="500" autocomplete="off"></label>';
/** Who holds something, since when, and the press that takes it off. */
const heldBy = (one: ErasingHeldBy, mayTakeOff: boolean): string =>
  `<div class="erasing-hold"><p>${h(one.reason)}${one.at ? ` <small>${h(`${one.by ?? 'Taken over from the copy kept outside'}, ${day(one.at)}${one.type ? ', for the whole type' : ''}`)}</small>` : ''}${one.keptOutside === false ? ' <small>Not yet kept outside.</small>' : ''}</p>${mayTakeOff && one.hold ? `<form method="post">${hidden('hold', one.hold)}${WHY}${button('holdOff', one.type ? 'Take it off the whole type' : 'Take it off')}</form>` : ''}</div>`;

/** One record, or its whole type: who holds it, and the press. */
export function erasingRecordBody(
  record: {
    readonly name: string;
    readonly entity: string;
    readonly id: string;
  },
  held: ErasingOfRecord,
  said: string | null,
): string {
  return `<header class="surface-head"><h1>${h(record.name)}</h1></header>${said === null ? '' : `<p role="status" data-erasing-said>${h(said)}</p>`}<section class="panel" data-erasing-holds><h2>Do not erase</h2>${
    held.line
      ? '<p>This is a line of another record and goes with it. Press “Do not erase” on that record.</p>'
      : held.holds.length
        ? held.holds
            // What holds a whole type is the owner's to take off.
            .map((one) => heldBy(one, one.type ? held.owner : held.mayHold))
            .join('') +
          '<p>When it is taken off, the record stands its seven days anew.</p>'
        : '<p>Nothing holds this record. A signed rule may list it.</p>'
  }${held.mayHold ? `<form method="post">${WHY}${button('hold', 'Do not erase')}</form>` : ''}</section>`;
}

export interface ErasingRulePage {
  readonly rule: ErasingRuleShown;
  readonly shown: ErasingShown;
  readonly preview: ErasingPreview | null;
  readonly companies: readonly { readonly id: string; readonly name: string }[];
  /** Those the page looks at now. */
  readonly chosen: readonly string[];
  readonly names: ReadonlyMap<
    string,
    { readonly name: string; readonly href: string | null }
  >;
  readonly copies: readonly string[];
  readonly said: string | null;
}
/** The page of one rule, for an owner. */
export function erasingRuleBody(page: ErasingRulePage): string {
  const { rule, shown, preview, companies, chosen, names } = page;
  const company = (id: string) =>
    companies.find((one) => one.id === id)?.name ?? 'a company';
  const ready = shown.settings !== null && shown.checked && !shown.readBy;
  const whose = shown.shared
    ? '<p>These records belong to all companies. The rule holds for all of them, and only an owner of all of them signs it.</p>'
    : `<fieldset><legend>For which companies</legend>${companies
        .map(
          ({ id, name }) =>
            `<label><input type="checkbox" name="company:${h(id)}" value="yes"${chosen.includes(id) ? ' checked' : ''}> ${h(name)}</label>`,
        )
        .join('')}</fieldset>`;
  const left = preview?.left ?? [];
  const shownRows = (preview?.records ?? [])
    .flatMap((one) => {
      const name = names.get(one.record);
      return name ? [{ ...one, ...name }] : [];
    })
    .slice(0, 20);
  return `<header class="surface-head"><h1>${h(rule.title)}</h1><p>${h(`How long ${rule.type} are kept`)}</p></header>${
    page.said === null
      ? ''
      : `<p role="status" data-erasing-said>${h(page.said)}</p>`
  }<p class="panel" data-erasing-nothing-goes><strong>${h(NOTHING_GOES)}</strong></p>${
    shown.clock ? erasingClock(shown.clock.ranAt) : ''
  }${
    shown.lastNight?.outcome === 'unanswered'
      ? `<p class="panel" role="status">${h(`The last night did nothing: nobody has said yet whether these places hold words of a record: ${shown.lastNight.said ?? ''}.`)}</p>`
      : ''
  }<section class="panel"><h2>What the rule says</h2>${saidOf(rule)}${shown.readBy ? `<p role="status" data-erasing-read>${h(`${shown.readBy}, so this rule cannot hold. Change it in Customize.`)}</p>` : ''}${
    shown.settings
      ? ''
      : '<p role="status" data-erasing-no-settings>No rule can be signed yet: whoever set this system up has not said how long backups stay and where the copy outside stands.</p>'
  }</section>${shown.rules.map((one) => standingOf(one, company)).join('')}${
    ready
      ? `<form method="post" class="panel" data-erasing-form><h2>${shown.rules.some(({ state }) => state === 'live') ? 'Sign it anew' : 'Look at it, then sign'}</h2>${whose}${
          preview
            ? `<p data-erasing-due>${h(`${many(preview.due, 'record is', 'records are')} due today, and ${String(preview.soon)} more in the next 30 days.`)}</p>${
                shownRows.length
                  ? `<h3>The first ${String(shownRows.length)} you may read</h3>${list(
                      shownRows.map(
                        (one) =>
                          `${one.href ? `<a href="${h(one.href)}">${h(one.name)}</a>` : h(one.name)}, ${h(day(one.due))}${whyOf(one) ? `. ${h(whyOf(one))}` : ''}`,
                      ),
                    )}`
                  : ''
              }${
                left.length
                  ? `<fieldset data-erasing-left><legend>Fields that are no longer in your design, still filled. They stay until you tick them</legend>${left
                      .map(
                        (one) =>
                          `<label><input type="checkbox" name="old:${h(`${one.entityId} ${one.fieldId}`)}" value="yes"> ${h(`${one.type}${one.typeGone ? ' (a type that is gone too)' : ''}: ${one.label}, still filled on ${many(one.filled, 'record', 'records')}`)}</label>`,
                      )
                      .join('')}</fieldset>`
                  : ''
              }${preview.unanswered.length ? `<p role="status">${h(`It cannot be signed now: nobody has said yet whether these places hold words of a record: ${preview.unanswered.join(', ')}.`)}</p>` : ''}`
            : ''
        }${button('show', 'Show what is due')}${preview ? button('prepare', 'Write it down to sign') : ''}</form>`
      : ''
  }${whatStays(rule, shown, preview, page.copies)}${
    shown.holds.length
      ? `<section class="panel" data-erasing-type-held><h2>${h(`None of the ${rule.type} may go`)}</h2>${shown.holds.map((one) => heldBy(one, true)).join('')}<p>When it is taken off, each of them stands its seven days anew.</p></section>`
      : ''
  }${
    shown.rules.some(({ state }) => state === 'live')
      ? `<section class="panel"><h2>Do not erase</h2><form method="post"><label>Why none of the ${h(rule.type)} may go <input name="reason" required maxlength="500" autocomplete="off"></label>${button('holdType', 'Do not erase any of them')}</form></section>`
      : ''
  }`;
}
