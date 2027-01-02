/**
 * CHANGE-JOIN-1, slice 4: the page of one change that is live. Each part of it
 * ends from today by one press, and each box it made can be made a must, or no
 * must any more, with what holds for the records that are there. What it does is
 * worked out when it is drafted, and read before anybody says yes. It knows the
 * form of a change and no kind.
 */
import type {
  LiveBox,
  LiveChangeShown,
} from '../../../packages/customization/src/live-change-shown.js';
import { escapeHtml } from './html.js';

const change = (of: string, more: object) =>
  escapeHtml(JSON.stringify({ kind: 'declareLiveChange', of, ...more }));
const press = (value: string, label: string, name: string) =>
  `<form method="post"><input type="hidden" name="action" value="draft"><input type="hidden" name="suggested" value="${value}"><button class="secondary-action" data-live-press="${name}">${escapeHtml(label)}</button></form>`;

const review = (words: LiveChangeShown['parts'][number]['beforeEnding']) =>
  words.length
    ? `<dl>${words
        .map(
          ([title, detail]) =>
            `<dt>${escapeHtml(title)}</dt><dd>${escapeHtml(detail)}</dd>`,
        )
        .join('')}</dl>`
    : '';

/** What holds for the records that are there; none is chosen beforehand. */
const ANSWERS = [
  ['newOnly', 'Leave them as they are'],
  ['whenEdited', 'Ask for it when one is edited next'],
  ['every', 'Every one has it; that is counted when this goes live'],
] as const;

const boxForm = (of: string, member: number, box: LiveBox): string => {
  const name = escapeHtml(box.label);
  if (box.required)
    return `<div data-live-box="${name}"><h3>${name}</h3><p>It has to be filled in.</p>${press(
      change(of, { member, instead: box.instead }),
      `“${box.label}” may be left empty`,
      'free',
    )}</div>`;
  return `<form method="post" data-live-box="${name}"><input type="hidden" name="action" value="draft"><fieldset><legend>“${name}” has to be filled in on every new record</legend><p>What of the records that are there and have nothing in it?</p>${ANSWERS.map(
    ([old, words]) =>
      `<label><input type="radio" name="suggested" required data-live-old="${old}" value="${change(of, { member, instead: box.instead, old })}"> ${escapeHtml(words)}</label>`,
  ).join(
    '',
  )}<button class="secondary-action" data-live-press="must">Review this</button></fieldset></form>`;
};

/** The way to it, beside a live change in the list of changes. */
export const liveChangeLink = (patchId: string): string =>
  `<a href="/?customize&amp;liveChange=${encodeURIComponent(patchId)}">End or change this</a>`;

export function liveChangePage(shown: LiveChangeShown | null): string {
  if (!shown)
    return '<p data-live-change="none">This change is not in your live design any more, so there is nothing of it to end.</p>';
  const { patchId, parts, whole } = shown;
  return [
    '<p>Choose a change to see what it would do or why it can’t go ahead. Nothing changes until the approved design goes live.</p>',
    ...parts.map(
      ({ member, title, ending, boxes, beforeEnding }) =>
        `<section class="panel" data-live-part="${String(member)}"><h2>${escapeHtml(title)}</h2>${review(beforeEnding)}${press(
          change(patchId, whole ? { member } : {}),
          ending ? 'Take this ending or change back' : 'End this from today',
          'end',
        )}${boxes.map((box) => boxForm(patchId, member, box)).join('')}</section>`,
    ),
    ...(whole
      ? [
          `<section class="panel" data-live-whole><h2>All of it</h2>${press(
            change(patchId, {}),
            'End all of this from today',
            'end',
          )}</section>`,
        ]
      : []),
  ].join('');
}
