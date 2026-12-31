import {
  COMPANY_LOOKS,
  outsideStanding,
  type BoundOutsideBox,
  type BoundOutsideForm,
  type OutsideAsk,
} from '../../../packages/canonical-model/src/outside-form.js';
import type { StepNeed } from '../../../packages/canonical-model/src/step-needs.js';

/**
 * OUTSIDE-1-C6: how a form of “Ask outside” is drawn for people outside, by the
 * kind of each box alone. It has no address to send to and its button is off:
 * what sends one day draws with the same parts. Everything comes in as words of
 * the design, and every word is escaped.
 */
export interface OutsideFormShown {
  readonly kind: 'form' | 'dates' | 'basket';
  readonly form: BoundOutsideForm;
  /** Before somebody began, nothing is told as missing. */
  readonly stands?: {
    readonly missing: readonly string[];
    readonly unsure: boolean;
  };
  /** What the company looks at, whatever it is and however it stands. */
  readonly company: boolean;
  /** For staff who look at the preview. */
  readonly note?: string;
}

/** What people read of a record they are making, out of what the step's own
 * reader says of it. */
export function outsideFormStands(
  asks: readonly OutsideAsk[],
  needs: readonly Pick<StepNeed, 'key' | 'asked' | 'state'>[],
): Pick<OutsideFormShown, 'stands' | 'company'> {
  const { missing, company, unsure } = outsideStanding(asks, needs);
  return {
    stands: { missing: missing.map(({ about }) => about ?? ''), unsure },
    company,
  };
}

/** A form as staff look at it before anybody does. */
export const outsideFormPreview = (
  form: BoundOutsideForm,
  kind: OutsideFormShown['kind'],
): OutsideFormShown => {
  const looks = form.step?.looks ?? [];
  const some = [
    ...form.fields.flatMap(({ label, only }) =>
      only ? [`“${label}” is asked only of some: ${only}.`] : [],
    ),
    ...form.words.flatMap(({ title, only }) =>
      only ? [`“${title}” is asked only of some: ${only}.`] : [],
    ),
  ];
  const note = [
    'Nothing can be sent from here.',
    ...(looks.length
      ? [
          `“${COMPANY_LOOKS}” stands for what “${form.step!.label}” asks and only your company answers: ${looks.join('; ')}. It stands there whether that is so or not.`,
        ]
      : []),
    ...some,
    ...(form.said
      ? [`The price they were told is kept in “${form.said}”.`]
      : []),
    `Kept ${String(form.keepDays)} days when nothing comes of it.`,
    `When it was sent they read: ${form.after}`,
  ].join(' ');
  return {
    kind,
    form,
    company: looks.length > 0,
    ...(kind === 'form' && { note }),
  };
};

export const OUTSIDE_FORM_STYLES = `
.outside-form{max-width:680px;display:grid;gap:22px}
.outside-form h2,.outside-basket h2{font-size:26px;line-height:1.2;letter-spacing:-.02em;margin:0;text-wrap:balance}
.outside-form p{margin:0}
.outside-form fieldset{border:1px solid var(--rule);border-radius:16px;padding:18px 22px 22px;margin:0;display:grid;gap:18px;min-width:0}
.outside-form legend{font-weight:600;padding:0 6px}
.outside-box{display:grid;gap:6px}
.outside-box label,.outside-box .outside-label{font-weight:600}
.outside-box small{color:var(--muted);font-weight:400;font-size:14px}
.outside-box input,.outside-box select,.outside-box textarea{font:inherit;color:var(--ink);background:var(--sheet);border:1px solid var(--muted);border-radius:12px;min-height:48px;padding:10px 14px;width:100%}
.outside-box textarea{min-height:96px;resize:vertical}
.outside-agree{display:flex;gap:12px;align-items:flex-start}
.outside-agree input{width:24px;height:24px;flex:none;margin:2px 0 0}
.outside-terms{white-space:pre-wrap;max-height:220px;overflow:auto;background:var(--sunk);border-radius:12px;padding:14px 16px}
.outside-form button{justify-self:start;font:inherit;font-weight:600;min-height:48px;padding:0 24px;border:0;border-radius:999px;background:var(--accent);color:var(--on-accent)}
.outside-form button:disabled{background:var(--sunk);color:var(--ink-2)}
.outside-missing{color:var(--ink);border-left:4px solid var(--accent);padding-left:12px}
`;

const INPUTS = {
  number: 'type="number" inputmode="numeric" step="1" min="0"',
  date: 'type="date"',
  moment: 'type="datetime-local"',
  time: 'type="time"',
  file: 'type="file" accept="image/jpeg,image/png,application/pdf"',
} as const;

const MISSING = 'This is still needed.';
const UNSURE = 'We cannot tell just now whether everything is there.';

/** One box by its kind. `name` tells boxes of one page apart. */
function box(
  h: (text: string) => string,
  one: BoundOutsideBox,
  name: string,
  missing = false,
): string {
  const says = missing ? `${name}-says` : '';
  const more = ` id="${name}"${one.must ? ' required' : ''}${missing ? ` aria-invalid="true" aria-describedby="${says}"` : ''}`;
  const field =
    one.box === 'choice' || one.box === 'yesNo'
      ? `<select${more}><option value="">Choose</option>${(one.box === 'yesNo'
          ? ['Yes', 'No']
          : (one.options ?? []).map(({ label }) => label)
        )
          .map((label) => `<option>${h(label)}</option>`)
          .join('')}</select>`
      : one.box === 'text'
        ? `<input type="text"${more}>`
        : one.box === 'address'
          ? `<textarea rows="3" autocomplete="street-address"${more}></textarea>`
          : `<input ${INPUTS[one.box]}${more}>`;
  return `<div class="outside-box"><label for="${name}">${h(one.label)}${one.must ? '' : ' <small>(may stay empty)</small>'}</label>${field}${missing ? `<p class="outside-missing" id="${says}">${MISSING}</p>` : ''}</div>`;
}

const chosenFrom = (
  h: (text: string) => string,
  { lines }: BoundOutsideForm,
): string =>
  lines?.chosen.length
    ? `<p class="outside-quiet">Nothing is kept here yet. Choose from ${lines.chosen.map(({ title }) => `“${h(title)}”`).join(' or ')}.</p>`
    : '';

/** `at`: the place of the part on its page. */
export function drawOutsideForm(
  h: (text: string) => string,
  { kind, form, stands, company, note }: OutsideFormShown,
  at: number,
): string {
  const name = (part: string) => `outside-${String(at)}-${part}`;
  const missing = new Set(stands?.missing);
  const own = (fields: readonly BoundOutsideBox[], from: string) =>
    fields
      .map((one, n) =>
        box(h, one, name(`${from}${String(n)}`), missing.has(one.id)),
      )
      .join('');
  const { dates, lines } = form;
  const staff = note
    ? `<aside class="outside-quiet" aria-label="For staff only">For staff only: ${h(note)}</aside>`
    : '';
  const section = (what: string, body: string) =>
    `<section class="outside-${what}" data-outside-part="${kind}">${body}${staff}</section>`;
  if (kind === 'dates')
    return section(
      'form',
      `<fieldset><legend>When</legend>${own(
        form.fields.filter(
          ({ id }) => id === dates?.from || id === dates?.until,
        ),
        'd',
      )}</fieldset>`,
    );
  const kept = lines
    ? `<fieldset><legend>${h(lines.label)}${lines.must ? '' : ' <small>(may stay empty)</small>'}</legend>${chosenFrom(h, form)}${lines.many ? box(h, { id: '', label: lines.many, box: 'number', must: true }, name('many')) : ''}${own(lines.fields, 'l')}</fieldset>`
    : '';
  if (kind === 'basket')
    return section(
      'basket',
      `<h2>${h(form.title)}</h2>${chosenFrom(h, form) || '<p class="outside-quiet">Nothing is kept here yet.</p>'}`,
    );
  const agree = form.words
    .map(
      ({ id, title, text, only }, n) =>
        `<fieldset><legend>${h(title)}</legend><div class="outside-terms" tabindex="0" role="region" aria-label="${h(title)}">${h(text)}</div><label class="outside-agree"><input type="checkbox" id="${name(`w${String(n)}`)}"${only ? '' : ' required'}><span>I agree</span></label>${missing.has(id) ? `<p class="outside-missing">${MISSING}</p>` : ''}</fieldset>`,
    )
    .join('');
  return section(
    'form',
    `<h2>${h(form.title)}</h2>${form.intro ? `<p>${h(form.intro)}</p>` : ''}${own(form.fields, 'f')}${kept}${agree}${company ? `<p data-company-looks>${COMPANY_LOOKS}</p>` : ''}${stands?.unsure ? `<p class="outside-missing">${UNSURE}</p>` : ''}<button type="button" disabled>Send</button>`,
  );
}
