/**
 * BUTTON-ACTS-1: the one form and the one review of every engine action behind
 * a company's own button: what it is now, what it becomes, what follows, and
 * one yes. Heading and buttons are the company's words. What stands here comes
 * from the entry and the engine; this file knows neither by name.
 */
import type {
  EngineActionAnswer,
  EngineActionButton,
  EngineActionConfirm,
  EngineActionPress,
  EngineActionValue,
} from '../../../packages/postgres-provider/src/engine-actions.js';
import { escapeHtml as h } from './html.js';

export type { EngineActionButton };
/** The gateway as the pages use it (structural, as the others). */
export interface EngineActionPageGateway {
  offered(
    view: never,
    at: Omit<EngineActionPress, 'actionId' | 'on'>,
  ): Promise<readonly EngineActionButton[]>;
  read(
    view: never,
    press: EngineActionPress,
    values: Readonly<Record<string, string>> | null,
  ): Promise<EngineActionAnswer | null>;
  confirm(
    view: never,
    press: EngineActionPress,
    values: Readonly<Record<string, string>>,
    yes: EngineActionConfirm,
  ): Promise<EngineActionAnswer | null>;
}

const ASK = 'ask:';
const hidden = (name: string, value: string) =>
  `<input type="hidden" name="${name}" value="${h(value)}">`;

/** The button, wherever it stands; `on` is the time entry it stands beside. */
export function engineButton(
  url: string,
  { actionId, label, count }: EngineActionButton,
  beside: { readonly on?: string; readonly described?: string | null } = {},
): string {
  return `<form method="post" class="engine-action" action="${h(url)}">${hidden('engineAction', actionId)}${beside.on ? hidden('engineOn', beside.on) : ''}<button class="secondary-action" data-action-id="${h(actionId)}"${beside.described ? ` aria-label="${h(`${label}: ${beside.described}`)}"` : ''}>${h(label)}${count === undefined ? '' : ` (${String(count)})`}</button></form>`;
}

export interface EngineActionSubmission {
  readonly actionId: string;
  readonly on: string | null;
  readonly step: 'open' | 'review' | 'edit' | 'confirm';
  readonly values: Readonly<Record<string, string>>;
  readonly yes: EngineActionConfirm;
}

/** What the page's own form sent; null for anything else. */
export function readEngineActionSubmission(
  submission: Readonly<Record<string, string>>,
): EngineActionSubmission | null {
  const {
    engineAction,
    engineOn,
    engineStep = 'open',
    engineDigest = '',
    engineProof,
    engineKey = '',
    engineCarry,
  } = submission;
  const steps = ['open', 'review', 'edit', 'confirm'] as const;
  const step = steps.find((one) => one === engineStep);
  if (
    !engineAction ||
    !step ||
    (step === 'confirm' && (!engineDigest || !engineKey))
  )
    return null;
  return {
    actionId: engineAction,
    on: engineOn || null,
    step,
    values: Object.fromEntries(
      Object.entries(submission).flatMap(([name, value]) =>
        name.startsWith(ASK) ? [[name.slice(ASK.length), value]] : [],
      ),
    ),
    yes: {
      digest: engineDigest,
      proof: engineProof || null,
      requestKey: engineKey,
      carry: engineCarry || null,
    },
  };
}

/** Refusals that say something else happened meanwhile: look again helps. */
const statusOf = (answer: EngineActionAnswer): number =>
  answer.kind === 'ask'
    ? answer.problem
      ? 422
      : 200
    : answer.kind !== 'refused'
      ? 200
      : answer.reason === 'notAllowed'
        ? 403
        : answer.reason === 'notFound' || answer.reason === 'unavailable'
          ? 404
          : answer.reason === 'changed'
            ? 409
            : 422;

export function engineActionPage(
  answer: EngineActionAnswer,
  from: Pick<EngineActionSubmission, 'on' | 'values'>,
  page: {
    /** The page the button stands on; its form comes back to it. */
    readonly url: string;
    readonly link: (entityId: string, recordId: string) => string | null;
    readonly requestKey: string;
  },
): { readonly title: string; readonly html: string; readonly status: number } {
  const { button } = answer;
  const title = button.label;
  const said = (value: EngineActionValue) => {
    if (typeof value === 'string') return h(value);
    const href = page.link(value.entityId, value.recordId);
    return href ? `<a href="${h(href)}">${h(value.label)}</a>` : h(value.label);
  };
  const form = (step: string, inner: string, attributes = '') =>
    `<form method="post"${attributes} action="${h(page.url)}">${hidden('engineAction', button.actionId)}${from.on ? hidden('engineOn', from.on) : ''}${hidden('engineStep', step)}${inner}</form>`;
  const typed = Object.entries(from.values)
    .map(([id, value]) => hidden(ASK + id, value))
    .join('');
  const back = `<p><a href="${h(page.url)}" data-engine-back>Back</a></p>`;
  const about = (rows: Extract<EngineActionAnswer, { kind: 'ask' }>['about']) =>
    `<dl class="record-fields">${rows.map(({ label, value }) => `<div><dt>${h(label)}</dt><dd>${said(value)}</dd></div>`).join('')}</dl>`;
  const paragraphs = (sentences: readonly string[], mark: string) =>
    sentences.map((one) => `<p ${mark}>${h(one)}</p>`).join('');
  const whole = (html: string) => ({
    title,
    status: statusOf(answer),
    html: `<header><h1>${h(title)}</h1></header>${html}${back}`,
  });
  switch (answer.kind) {
    case 'refused':
      return whole(
        `${paragraphs(answer.before ?? [], 'role="status" data-engine-done')}<p role="alert" data-engine-refused="${h(answer.reason)}">${h(answer.sentence)}</p>${
          answer.reason === 'notAllowed' || answer.reason === 'notFound'
            ? ''
            : form(
                'edit',
                `${typed}<button class="secondary-action">Look again</button>`,
              )
        }`,
      );
    case 'nothing':
      return whole(
        `<p role="status" data-engine-nothing>${h(answer.says)}</p>`,
      );
    case 'ask':
      return whole(
        `${answer.problem ? `<div role="alert" data-engine-problem><p>${h(answer.problem)}</p></div>` : ''}${about(answer.about)}${form(
          'review',
          `${answer.asks
            .map((ask) => {
              const name = `name="${h(ASK + ask.id)}"${ask.required ? ' required' : ''}`;
              const control =
                ask.type === 'choice'
                  ? `<select ${name}><option value="">Choose</option>${(ask.choices ?? []).map((one) => `<option value="${h(one.id)}"${one.id === ask.value ? ' selected' : ''}>${h(one.label)}</option>`).join('')}</select>`
                  : ask.type === 'minute'
                    ? `<input type="datetime-local" step="60" ${name} value="${h(ask.value.slice(0, 16))}">`
                    : `<input ${name}${ask.maximumLength ? ` maxlength="${String(ask.maximumLength)}"` : ''} value="${h(ask.value)}">`;
              return `<label class="field">${h(ask.label)}${control}</label>`;
            })
            .join(
              '',
            )}${answer.hints.map((hint) => `<small class="form-hint">${h(hint)}</small>`).join('')}<button class="primary-action">Review</button>`,
          ' data-engine-ask',
        )}`,
      );
    case 'review':
      return whole(
        `${about(answer.about)}<table data-engine-changes><thead><tr><th scope="col"></th><th scope="col">Now</th><th scope="col">Becomes</th></tr></thead><tbody>${answer.changes.map((one) => `<tr><th scope="row">${h(one.label)}</th><td>${said(one.now)}</td><td>${said(one.becomes)}</td></tr>`).join('')}</tbody></table><h2>What happens</h2><ul data-engine-follows>${answer.follows.map((one) => `<li>${h(one)}</li>`).join('')}</ul>${form(
          'confirm',
          `${typed}${hidden('engineDigest', answer.digest)}${answer.proof ? hidden('engineProof', answer.proof) : ''}${hidden('engineKey', page.requestKey)}<button class="primary-action">${h(button.label)}</button>`,
          ' data-engine-review',
        )}${Object.keys(from.values).length ? form('edit', `${typed}<button class="secondary-action">Edit</button>`) : ''}`,
      );
    case 'done':
      return whole(
        `${paragraphs(answer.says, 'role="status" data-engine-done')}${paragraphs(answer.left ?? [], 'data-engine-left')}${answer.stopped ? `<p role="alert" data-engine-stopped>${h(answer.stopped)}</p>` : ''}${
          answer.goesOn
            ? `<p>The page goes on by itself. Leave it to stop; what was done stays.</p>${form(
                'confirm',
                `${typed}${hidden('engineDigest', answer.goesOn.digest)}${hidden('engineCarry', answer.goesOn.carry)}${hidden('engineKey', page.requestKey)}<button class="primary-action">Go on</button>`,
                ' data-engine-go-on',
              )}`
            : answer.more
              ? engineButton(page.url, button)
              : ''
        }`,
      );
  }
}
