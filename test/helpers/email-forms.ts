/** BUTTON-ACTS-2, door 2b: the email of a record's paper as its button asks it.
 * A test fills in `to`, `subject` and `words`; a statement of a customer still
 * has the page of its own (`emailAction`). */
import assert from 'node:assert/strict';

const ASKS = {
  to: 'ask:address',
  subject: 'ask:subject',
  words: 'ask:words',
} as const;
const STAGES = {
  prepare: 'name="stepButton" value="',
  review: ' data-step-ask',
  confirm: ' data-step-review',
} as const;

const plain = (value: string) =>
  value
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');

/** The fields of the form with this action, as a browser posts them. */
export function emailForm(
  html: string,
  action: string,
): Record<string, string> {
  const forms = [...html.matchAll(/<form\b[\s\S]*?<\/form>/gu)].map(
    ([whole]) => whole,
  );
  const form =
    forms.find((one) => one.includes(`name="emailAction" value="${action}"`)) ??
    forms.find((one) =>
      one.includes('.custom_email_paper_') ||
      one.includes(':action.custom_email_paper_')
        ? one.includes(STAGES[action as keyof typeof STAGES])
        : false,
    );
  assert.ok(form, `no form offers ${action}: ${html.slice(0, 3000)}`);
  const found = Object.fromEntries([
    ...[...form.matchAll(/<input\b[^>]*>/gu)].flatMap(([input]) => {
      const name = /\bname="([^"]*)"/u.exec(input)?.[1];
      return name
        ? [[name, plain(/\bvalue="([^"]*)"/u.exec(input)?.[1] ?? '')]]
        : [];
    }),
    ...[
      ...form.matchAll(
        /<textarea name="([^"]*)"[^>]*>\n?([\s\S]*?)<\/textarea>/gu,
      ),
    ].map(([, name, value]) => [name!, plain(value!)]),
  ]) as Record<string, string>;
  if (!found.stepButton) return found;
  for (const [name, ask] of Object.entries(ASKS))
    if (found[ask] !== undefined) {
      found[name] = found[ask];
      delete found[ask];
    }
  return action === 'review' ? { ...found, stepStage: 'review' } : found;
}

/** What goes over the wire of it. */
export const emailBody = (
  form: Readonly<Record<string, string>>,
): Record<string, string> =>
  form.stepButton
    ? Object.fromEntries(
        Object.entries(form).map(([name, value]) => [
          Object.hasOwn(ASKS, name) ? ASKS[name as keyof typeof ASKS] : name,
          value,
        ]),
      )
    : { ...form };

/** Whether that answer says that the yes was taken. */
export const emailSent = ({
  status,
  html,
}: {
  readonly status: number;
  readonly html: string;
}): boolean => status === 303 || / data-step-done/u.test(html);
