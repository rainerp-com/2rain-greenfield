/**
 * BOOKS-PARTS-1: the acts of the books were Tasks of the company's page and are
 * ordinary buttons now. The tests that press them name an act and what it asks as
 * they always did (`books-act-names.json`, taken from the last release with
 * Tasks); this turns that into the button's own form. A design that still has the
 * Tasks (`use-orders-design.ts`) is pressed as before by who calls this.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { booksAct } from '../../packages/canonical-model/src/books-acts.js';
import {
  buttonEntry,
  type StepEngineKind,
} from '../../packages/canonical-model/src/step-catalog.js';
import { shippedApplication } from './design-in-use.js';
import {
  engineForm,
  engineHttp,
  placedButton,
  pressOnPage,
  type PageAnswer,
} from './engine-press.js';

interface Named {
  readonly kind: StepEngineKind;
  /** What its Task was called. */
  readonly label: string;
  /** The question by the name of the Task's input. */
  readonly inputs: Readonly<Record<string, string>>;
  /** What a question is called now, where that changed. */
  readonly labels: Readonly<Record<string, string>>;
}
const ACTS = JSON.parse(
  readFileSync(resolve('test/helpers/books-act-names.json'), 'utf8'),
) as Readonly<Record<string, Named>>;

const actOf = (name: string): Named => {
  const act = ACTS[name.replace(/^.*bookkeeping_/u, '')];
  if (!act) throw new Error(`the books have no act ${name}`);
  return act;
};
/** By the words on the Task's button; undefined for any other Task. */
export const booksActCalled = (label: string): Named | undefined =>
  Object.values(ACTS).find((act) => act.label === label);

/** What the button of an act of the books is called until a company renames it. */
export const calledAct = (kind: StepEngineKind): string =>
  buttonEntry(kind)!.button.label;

/** The button on the company's own page. */
export const booksButton = (name: string): string =>
  placedButton(actOf(name).kind, 'legal_entity', 'detail');

/** What a question of the Task is called on the form. */
export const booksWords = (name: string, label: string): string =>
  actOf(name).labels[label] ?? label;

/** The answers of its form, from what was typed into the Task's inputs. */
export const booksAnswers = (
  name: string,
  company: string,
  typed: Readonly<Record<string, string>>,
): Record<string, string> => {
  const { inputs } = actOf(name);
  return {
    company,
    ...Object.fromEntries(
      Object.entries(typed).map(([input, value]) => {
        // One of several, ticked by itself: `receipts@21:2`.
        const [asked = '', one] = input
          .replace(/^.*bookkeeping_/u, '')
          .split('@');
        const ask = inputs[asked];
        if (!ask) throw new Error(`${name} does not ask ${input}`);
        return [one ? `${ask}@${one}` : ask, value];
      }),
    ),
  };
};

export const pressBooksAct = <A extends PageAnswer>(
  send: (form: Readonly<Record<string, string>>) => Promise<A>,
  name: string,
  company: string,
  typed: Readonly<Record<string, string>>,
): Promise<{ readonly asked: A; readonly done: A }> =>
  pressOnPage(send, booksButton(name), booksAnswers(name, company, typed));

/** Whether the page a press ended on says that it was done. */
export const booksActDone = (html: string): boolean =>
  /role="status" data-step-done/u.test(html);
/** Whether there is something to say yes to. */
export const hasYes = (html: string): boolean =>
  engineForm(html, 'review').stepDigest !== undefined;

/** The company's own page over HTTP, as a person presses an act of the books
 * there: what the review says, and what the yes to that review does. */
export function booksPage(
  baseUrl: string,
  company: string,
  headers: Readonly<Record<string, string>> = {
    cookie: 'northstar-demo-actor=manager',
  },
) {
  const { post } = engineHttp(baseUrl, headers);
  const path = `/?${new URLSearchParams({
    surface: 'northstar.app:surface.legal_entity_detail',
    record: company,
  }).toString()}`;
  return {
    form: (name: string) => post(path, { stepButton: booksButton(name) }),
    prepare: (name: string, typed: Readonly<Record<string, string>>) =>
      post(path, {
        stepButton: booksButton(name),
        stepStage: 'review',
        ...Object.fromEntries(
          Object.entries(
            booksAnswers(
              name,
              company,
              Object.fromEntries(
                Object.entries(typed).map(([key, value]) => [
                  `${name}_${key}`,
                  value,
                ]),
              ),
            ),
          ).map(([ask, value]) => [`ask:${ask}`, value]),
        ),
      }),
    confirm: (review: { readonly html: string }) =>
      post(path, engineForm(review.html, 'review')),
  };
}

/** An act as its review knows it: an input by its argument. */
export const reviewedAct = (name: string) => {
  const { capabilityId, asks, found = [] } = booksAct(actOf(name).kind)!;
  const operation = (
    shippedApplication().operations as {
      operationId: string;
      effect: { capability?: { targetId: string } };
    }[]
  ).find(({ effect }) => effect.capability?.targetId === capabilityId)!;
  return {
    steps: [
      {
        operation: { targetId: operation.operationId },
        bindings: [...asks, ...found].map(({ id }) => ({
          path: ['arguments', id],
          value: { source: 'input', inputId: id },
        })),
      },
    ],
  };
};
