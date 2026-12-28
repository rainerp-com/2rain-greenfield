/**
 * TICK-ACT-1: a button over the ticked rows of a list, pressed as a browser does
 * it: every press sends the fields of the page it was on.
 */
import assert from 'node:assert/strict';

export interface TickPageShown {
  readonly status: number;
  readonly html: string;
}
const words = (value: string) =>
  value
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
/** The page as a person reads it. */
export const pageText = (html: string): string =>
  words(
    (/<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html)
      .replace(/<(script|style)[\s\S]*?<\/\1>/gu, ' ')
      .replace(/<[^>]+>/gu, ' '),
  )
    .replace(/\s+/gu, ' ')
    .trim();
const attribute = (tag: string, name: string) => {
  const found = new RegExp(` ${name}="([^"]*)"`, 'u').exec(tag)?.[1];
  return found === undefined ? undefined : words(found);
};
/** What a form sends when nothing was changed on it. */
export function tickFields(
  html: string,
  having: RegExp = /name="tickButton"/u,
): Record<string, string> {
  const form = [...html.matchAll(/<form[\s\S]*?<\/form>/gu)]
    .map(([one]) => one)
    .find((one) => having.test(one));
  assert.ok(
    form,
    `no form with ${String(having)}: ${pageText(html).slice(-1500)}`,
  );
  return Object.fromEntries([
    ...[...form.matchAll(/<input[^>]*>/gu)].flatMap(([tag]) => {
      const name = attribute(tag, 'name');
      return name ? [[name, attribute(tag, 'value') ?? '']] : [];
    }),
    ...[...form.matchAll(/<textarea([^>]*)>\n?([\s\S]*?)<\/textarea>/gu)].map(
      ([, tag, value]) => [attribute(` ${tag!}`, 'name')!, words(value!)],
    ),
    ...[...form.matchAll(/<select([^>]*)>([\s\S]*?)<\/select>/gu)].map(
      ([, tag, options]) => [
        attribute(` ${tag!}`, 'name')!,
        attribute(
          /<option[^>]* selected[^>]*>/u.exec(options!)?.[0] ?? '',
          'value',
        ) ?? '',
      ],
    ),
  ]) as Record<string, string>;
}
/** The boxes of these records as a list offers them. */
export const tickBoxes = (
  html: string,
  ids: readonly string[],
): Record<string, string> =>
  Object.fromEntries(
    ids.flatMap((id) => {
      const box = new RegExp(`<input[^>]*name="tick_${id}"[^>]*>`, 'u').exec(
        html,
      )?.[0];
      return box ? [[`tick_${id}`, attribute(box, 'value')!]] : [];
    }),
  );

export function tickPresses(
  page: (form?: Readonly<Record<string, string>>) => Promise<TickPageShown>,
  button: string,
) {
  /** Ticks them and presses the button: the page that asks, or the review. */
  const tick = async (ids: readonly string[]) => {
    const boxes = tickBoxes((await page()).html, ids);
    assert.equal(
      Object.keys(boxes).length,
      ids.length,
      'a row that should have a box has none',
    );
    return page({ tickButton: button, ...boxes });
  };
  const review = (
    asked: TickPageShown,
    answers: Readonly<Record<string, string>> = {},
  ) => page({ ...tickFields(asked.html), ...answers, tickStep: 'review' });
  /** What the yes of a review sends. */
  const yes = (read: TickPageShown) => ({
    ...tickFields(read.html, /name="tickKey"/u),
    tickStep: 'press',
  });
  return {
    tick,
    review,
    yes,
    press: (read: TickPageShown) => page(yes(read)),
    /** From the list to the review; what is asked stays as it starts. */
    read: async (
      ids: readonly string[],
      answers: Readonly<Record<string, string>> = {},
    ) => {
      const first = await tick(ids);
      return /name="tickStep" value="review"/u.test(first.html)
        ? review(first, answers)
        : first;
    },
  };
}
