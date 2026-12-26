/**
 * LINK-SET-LATER slice 3: the page on which a link of a saved record goes to
 * another one: search, read what changes with it, say yes. What may change and
 * what does is the server's to say (`link-change-gateway.ts` of the provider);
 * here stand its address, its words and its markup.
 */
import type { RecordChanges } from '../../../packages/canonical-model/src/change-history.js';
import type { ChangeWords } from './record-changes.js';
import { escapeHtml } from './html.js';

export const LINK_CHANGE_PARAMETER = 'changeLink';
/** In the address: leave it empty. */
const EMPTY = 'none';
/** In the address: what is suggested with it stays as it is. */
const LEAVE = 'stay';

interface Side {
  readonly recordId: string;
  readonly label: string;
}
interface About {
  readonly record: Side & { readonly entityId: string };
  readonly relationId: string;
  readonly targetEntityId: string;
  readonly required: boolean;
  readonly from: Side | null;
}
export type LinkChangePageAnswer =
  | {
      readonly kind: 'refused';
      readonly reason: string;
      readonly about?: About;
      readonly to?: Side | null;
      readonly sentence?: string;
      readonly rests?: readonly {
        readonly how: string;
        readonly entityId?: string;
        readonly record: Side | null;
      }[];
    }
  | { readonly kind: 'choose'; readonly about: About }
  | {
      readonly kind: 'preview';
      readonly about: About;
      readonly to: Side | null;
      readonly changes: RecordChanges | null;
      readonly more: boolean;
      readonly waits: number;
      readonly agreed: boolean;
      readonly stops: number;
      readonly papers: number;
      readonly suggested: readonly {
        readonly relationId: string;
        readonly from: Side | null;
        readonly to: Side;
        readonly taken: boolean;
        readonly closed?: true;
      }[];
      readonly stays: readonly {
        readonly relationId: string;
        readonly now: Side;
      }[];
      readonly opensFor: readonly string[];
      readonly followers: readonly string[];
      readonly billed: boolean;
      readonly confirmation: {
        readonly token: string;
        readonly digest: string;
        readonly revision: number;
        readonly follows: readonly string[];
        readonly takes: readonly string[];
      };
    }
  | {
      readonly kind: 'changed';
      readonly about: About;
      readonly to: Side | null;
    };

export interface LinkChangePageAsk {
  readonly entityId: string;
  readonly recordId: string;
  readonly relationId: string;
  readonly company: string | null;
  readonly to?: string | null | undefined;
  readonly leave?: true | undefined;
}
export interface LinkChangePageGateway {
  preview(view: never, ask: LinkChangePageAsk): Promise<LinkChangePageAnswer>;
  confirm(
    view: never,
    ask: LinkChangePageAsk & {
      readonly token: string;
      readonly digest: string;
      readonly revision: number;
      readonly follows: readonly string[];
      readonly takes: readonly string[];
      readonly requestKey: string;
    },
  ): Promise<LinkChangePageAnswer>;
  offered(
    view: never,
    record: never,
    company: string | null,
  ): Promise<readonly string[]>;
}

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
const named = (kind: 'entity' | 'relation') =>
  new RegExp(`^[a-z0-9_.-]{1,120}:${kind}\\.[a-z0-9_.-]{1,200}$`, 'u');

/** The page's own address; each value may be given once. */
export function readLinkChangeAsk(
  url: URL,
): (LinkChangePageAsk & { readonly search: string }) | null {
  const one = (name: string) => {
    const all = url.searchParams.getAll(name);
    return all.length > 1 ? undefined : (all[0] ?? '');
  };
  const recordId = one(LINK_CHANGE_PARAMETER);
  const entityId = one('type');
  const relationId = one('link');
  const company = one('company');
  const to = one('to');
  const search = one('find');
  const others = one('others');
  return recordId !== undefined &&
    UUID.test(recordId) &&
    entityId !== undefined &&
    named('entity').test(entityId) &&
    relationId !== undefined &&
    named('relation').test(relationId) &&
    company !== undefined &&
    (company === '' || UUID.test(company)) &&
    to !== undefined &&
    (to === '' || to === EMPTY || UUID.test(to)) &&
    (others === '' || others === LEAVE) &&
    search !== undefined
    ? {
        entityId,
        recordId,
        relationId,
        company: company || null,
        ...(to && { to: to === EMPTY ? null : to }),
        ...(others === LEAVE && { leave: true as const }),
        search: search.trim().slice(0, 64),
      }
    : null;
}

export function linkChangeHref(ask: LinkChangePageAsk): string {
  return `/?${new URLSearchParams({
    [LINK_CHANGE_PARAMETER]: ask.recordId,
    type: ask.entityId,
    link: ask.relationId,
    ...(ask.company && { company: ask.company }),
    ...(ask.to !== undefined && { to: ask.to ?? EMPTY }),
    ...(ask.to !== undefined && ask.leave && { others: LEAVE }),
  }).toString()}`;
}

const lower = (label: string) =>
  /^[A-Z][a-z]/u.test(label)
    ? label.charAt(0).toLowerCase() + label.slice(1)
    : label;
/** "Change customer", or "Set home shop" where it is empty. */
export const linkChangeTitle = (label: string, empty: boolean) =>
  `${empty ? 'Set' : 'Change'} ${lower(label)}`;

/** On the record's own page: every link this person may change now. */
export function linkChangesPanel(
  links: readonly {
    readonly label: string;
    /** Null: it is empty. */
    readonly now: string | null;
    readonly href: string;
  }[],
): string {
  return links.length
    ? `<section class="panel" aria-label="Links that may be changed" data-link-changes><h2>Links that may be changed</h2><dl class="record-fields">${links
        .map(
          ({ label, now, href }) =>
            `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(now ?? 'empty')} <a class="secondary-action" href="${escapeHtml(href)}">${escapeHtml(linkChangeTitle(label, now === null))}</a></dd></div>`,
        )
        .join('')}</dl></section>`
    : '';
}

const REFUSED: Readonly<Record<string, string>> = {
  unavailable: 'This link cannot be changed on a saved record.',
  notFound: 'That record does not exist, or you cannot open it.',
  notAllowed:
    'You cannot change this link. Ask somebody who may edit this record, or the owner.',
  stage: 'This link cannot be changed at the stage the record is in.',
  moved: 'Something changed since you looked. Nothing was changed.',
  already: 'It points there already. Nothing was changed.',
};

/** What stands on the record, and the way out of it. A record is named only
 * where the person may open it. */
const RESTS: Readonly<
  Record<string, (what: string, seen: boolean, own: string) => string>
> = {
  from: (what, seen, own) =>
    seen
      ? `It was made from ${what}, for the one named there. Cancel this ${own} and make it from the right one.`
      : `It was made from another record, one that you may not open, for the one named there. Cancel this ${own} and make it from the right one.`,
  named: (what, seen, own) =>
    seen
      ? `${what} belongs to it and names the same one as now. Change, cancel or archive that one first, or leave this ${own} and make a new one.`
      : `Another record belongs to it and names the same one as now, one that you may not open. Somebody who may has to change or cancel it first.`,
  made: (what, seen, own) =>
    seen
      ? `${what} was made from it. Cancel or archive that one first, or leave this ${own} and make a new one.`
      : `Another record was made from it, one that you may not open. Somebody who may has to cancel it first, or leave this ${own} and make a new one.`,
  drafted: (what, seen) =>
    seen
      ? `${what} is drafted from it. Take its lines off or archive the draft first, then change this and bill it again.`
      : 'A bill is drafted from it, one that you may not open. Somebody who may has to archive that draft first.',
  billed: (what, seen, own) =>
    seen
      ? `It is billed on ${what}. Void that bill first; then change this and bill it again. If the bill cannot be voided any more, cancel this ${own} and make a new one.`
      : 'It is billed. Somebody who may see the bill has to void it first.',
  paid: (what, seen) =>
    seen
      ? `Money is held for it: ${what}. Give it back or void it first.`
      : 'Money is held for it. Somebody who may see it has to give it back or void it first.',
  paying: (what, seen) =>
    seen
      ? `Money is about to be held for it: ${what} is a draft. Archive that draft first.`
      : 'Money is about to be held for it. Somebody who may see that draft has to archive it first.',
  posted: (_what, _seen, own) =>
    `It stands in the books. Take the posting back first, or make a new ${own}.`,
  sent: (_what, _seen, own) =>
    `It was sent by email already. Cancel this ${own} and make a new one.`,
  signed: (_what, _seen, own) =>
    `The customer signed or approved it. Void the signature first, or cancel this ${own} and make a new one.`,
  booked: () => 'Something is booked for it. Cancel the booking first.',
  out: () =>
    'Something is out on it now. Take it back first; what was used until then belongs to the one it names now.',
  used: (_what, _seen, own) =>
    `It was booked and used, and whoever had it owes for it: that is not billed yet. Bill it first, to the one it names now, and make a new ${own} for the other one.`,
  held: (what, seen) =>
    seen
      ? `${what} is held for it. Let it go first.`
      : 'Something is held for it, that you may not open. It has to be let go first.',
  taken: (what, seen, own) =>
    seen
      ? `Goods went out for it: ${what}. Take them back first, or leave this ${own} and make a new one.`
      : `Goods went out for it. They have to come back first, or leave this ${own} and make a new one.`,
  counted: (what, seen, own) =>
    seen
      ? `It is counted on ${what}. Take that one back first, or leave this ${own} and make a new one.`
      : `Another document counts what was delivered or came in for it, one that you may not open. Somebody who may has to take it back first, or leave this ${own} and make a new one.`,
  waiting: (what, seen) =>
    seen
      ? `Goods are about to go out for it: ${what} waits to be confirmed. Discard it first.`
      : 'Goods are about to go out for it. That slip has to be discarded first.',
  kept: () => 'Stock is kept for it. Let that stock go first.',
};

export function linkChangeBody(input: {
  readonly ask: LinkChangePageAsk & { readonly search: string };
  readonly answer: LinkChangePageAnswer;
  /** What the link is called on its forms. */
  readonly label: string;
  /** What another link of the record is called there. */
  readonly linkLabel: (relationId: string) => string;
  readonly typeName: (entityId: string) => string;
  readonly link: (entityId: string, recordId: string) => string | null;
  readonly found: readonly {
    readonly recordId: string;
    readonly name: string;
    readonly detail: string;
  }[];
  /** More match than are shown. */
  readonly moreFound: boolean;
  /** `answer.changes` in the words of the record's own page. */
  readonly words: ChangeWords | null;
  readonly requestKey: string;
}): { readonly title: string; readonly html: string } {
  const { ask, answer, label, link } = input;
  const about = 'about' in answer ? answer.about : undefined;
  const title = linkChangeTitle(label, about?.from === null);
  const page = (html: string) => ({
    title,
    html: `<header><h1>${escapeHtml(title)}</h1></header>${html}`,
  });
  const to = (entityId: string, side: Side) => {
    const href = link(entityId, side.recordId);
    return href
      ? `<a href="${escapeHtml(href)}">${escapeHtml(side.label)}</a>`
      : escapeHtml(side.label);
  };
  const start = { ...ask, to: undefined, leave: undefined };
  const again = `<p><a href="${escapeHtml(linkChangeHref(start))}">Choose another one</a></p>`;
  const record = about ? to(about.record.entityId, about.record) : null;
  const back = record ? `<p>Back to ${record}</p>` : '';
  const own = lower(input.typeName(ask.entityId));
  if (answer.kind === 'refused') {
    const rests = answer.rests?.map((one) => {
      const what =
        one.entityId && one.record
          ? `${escapeHtml(input.typeName(one.entityId))} ${to(one.entityId, one.record)}`
          : '';
      return `<li data-rest="${escapeHtml(one.how)}">${(RESTS[one.how] ?? RESTS.made!)(what, what !== '', escapeHtml(own))}</li>`;
    });
    return page(
      `<p role="alert" data-link-change-refused="${escapeHtml(answer.reason)}">${escapeHtml(
        rests
          ? `${label} cannot be changed now. Nothing was changed.`
          : (answer.sentence ?? REFUSED[answer.reason] ?? REFUSED.unavailable!),
      )}</p>${rests ? `<ul>${rests.join('')}</ul>` : ''}${
        answer.reason === 'moved'
          ? `<p><a href="${escapeHtml(linkChangeHref(ask))}">Look at it again</a></p>`
          : answer.reason === 'said' && ask.to !== undefined
            ? again
            : ''
      }${back}`,
    );
  }
  const from = about!.from ? to(about!.targetEntityId, about!.from) : 'empty';
  if (answer.kind === 'changed')
    return page(
      `<p role="status" data-link-changed>${escapeHtml(label)} of ${record!} is ${answer.to ? to(about!.targetEntityId, answer.to) : 'empty'} now.</p>${back}`,
    );
  if (answer.kind === 'choose')
    return page(
      `<p>${escapeHtml(label)} of ${record!}: ${from}. Which one should it be?</p><form method="get" action="/">${[
        [LINK_CHANGE_PARAMETER, ask.recordId],
        ['type', ask.entityId],
        ['link', ask.relationId],
        ...(ask.company ? [['company', ask.company]] : []),
      ]
        .map(
          ([name, value]) =>
            `<input type="hidden" name="${escapeHtml(name!)}" value="${escapeHtml(value!)}">`,
        )
        .join(
          '',
        )}<label>Search by name or code <input type="search" name="find" maxlength="64" value="${escapeHtml(ask.search)}"></label> <button type="submit" class="secondary-action">Search</button></form>${
        input.found.length
          ? `<ul data-link-choices>${input.found
              .map(
                (one) =>
                  `<li><a href="${escapeHtml(linkChangeHref({ ...start, to: one.recordId }))}">${escapeHtml(one.name)}</a>${one.detail ? ` <span>${escapeHtml(one.detail)}</span>` : ''}</li>`,
              )
              .join(
                '',
              )}</ul>${input.moreFound ? '<p>There are more. Search to find another one.</p>' : ''}`
          : '<p>No other one that you may choose matches.</p>'
      }${
        !about!.required && about!.from
          ? `<p><a href="${escapeHtml(linkChangeHref({ ...start, to: null }))}">Leave it empty</a></p>`
          : ''
      }${back}`,
    );
  const heads = ['What', 'Now', 'After'];
  const rows = (input.words?.rows ?? []).map(
    ({ cells }) =>
      `<tr role="row" data-link-effect>${cells
        .slice(2)
        .map(
          (cell, at) =>
            `<td role="cell" data-column-label="${heads[at]!}">${escapeHtml(cell)}</td>`,
        )
        .join('')}</tr>`,
  );
  const { suggested, confirmation } = answer;
  const count = (many: number, one: string, more: string) =>
    many === 1 ? `1 ${one}` : `${String(many)} ${more}`;
  const notes = [
    ...(answer.more
      ? ['You may not see everything that follows this change.']
      : []),
    ...answer.followers,
    ...answer.opensFor.map(
      (relationId) =>
        `Who may open this ${own} goes by ${lower(relationId === ask.relationId ? label : input.linkLabel(relationId))}: whoever sees only their own records may lose it or get it with this change.`,
    ),
    ...(answer.stops
      ? [
          `${count(answer.stops, 'open customer link of this record stops', 'open customer links of this record stop')} working. Send a new one afterwards.`,
        ]
      : []),
    ...(answer.papers
      ? [
          `${count(answer.papers, 'paper was made for the one it names now. It stays here, but no customer link shows it any more', 'papers were made for the one it names now. They stay here, but no customer link shows them any more')}. Make a new one afterwards.`,
        ]
      : []),
    ...(answer.waits
      ? [
          `${count(answer.waits, 'approval that was not used yet falls', 'approvals that were not used yet fall')} away. Ask for it again.`,
        ]
      : []),
    ...(answer.agreed
      ? [
          'An approval brought it to the stage it is in. It stays approved, now for the new one.',
        ]
      : []),
    ...(answer.billed
      ? [
          'Days to pay and tax are worked out for the new one when it is billed.',
        ]
      : []),
    'What a person typed stays as it is.',
  ];
  const offered = suggested.map((one) => {
    const name = input.linkLabel(one.relationId);
    const shown = `${escapeHtml(name)}: ${one.from ? escapeHtml(one.from.label) : 'empty'}, and for the new one ${escapeHtml(one.to.label)}.`;
    return `<li data-link-suggested="${one.taken ? 'taken' : 'left'}">${shown} ${
      one.closed
        ? 'It stays as it is: it cannot change with this, or you may not change it.'
        : one.taken
          ? `Your yes changes it too. <a href="${escapeHtml(linkChangeHref({ ...ask, leave: true }))}">Leave it as it is</a>`
          : `It stays as it is. <a href="${escapeHtml(linkChangeHref({ ...ask, leave: undefined }))}">Change it too</a>`
    }</li>`;
  });
  const stays = answer.stays.map(
    (one) =>
      `<li>${escapeHtml(input.linkLabel(one.relationId))}: ${escapeHtml(one.now.label)}</li>`,
  );
  const hidden = Object.entries({
    Token: confirmation.token,
    Digest: confirmation.digest,
    Revision: String(confirmation.revision),
    Follows: confirmation.follows.join(','),
    Takes: confirmation.takes.join(','),
    Key: input.requestKey,
  }).map(
    ([name, value]) =>
      `<input type="hidden" name="linkChange${name}" value="${escapeHtml(value)}">`,
  );
  return page(
    `<dl class="record-fields"><div><dt>Record</dt><dd>${record!}</dd></div><div><dt>${escapeHtml(label)} now</dt><dd>${from}</dd></div><div><dt>${escapeHtml(label)} after</dt><dd>${answer.to ? to(about!.targetEntityId, answer.to) : 'empty'}</dd></div></dl><h2>What changes</h2>${
      rows.length
        ? `<div class="data-table-wrap"><table class="review-pairs" role="table"><thead role="rowgroup"><tr role="row">${heads.map((head) => `<th scope="col" role="columnheader">${head}</th>`).join('')}</tr></thead><tbody role="rowgroup">${rows.join('')}</tbody></table></div>`
        : ''
    }${offered.length ? `<h2>Suggested with it</h2><ul>${offered.join('')}</ul>` : ''}<ul data-link-notes>${notes.map((note) => `<li>${escapeHtml(note)}</li>`).join('')}</ul>${
      stays.length
        ? `<h2>What stays</h2><p>Check that these still fit. Each is changed by itself.</p><ul data-link-stays>${stays.join('')}</ul>`
        : ''
    }<form method="post" action="${escapeHtml(linkChangeHref(ask))}">${hidden.join('')}<button type="submit" class="primary-action">${escapeHtml(title)}</button></form>${again}${back}`,
  );
}
