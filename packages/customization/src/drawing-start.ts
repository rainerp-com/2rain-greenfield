import { CLOSES_A_QUOTATION } from '../../canonical-model/src/company-code.js';
import { DRAWN_RECORD_COLUMN } from '../../canonical-model/src/logic-block.js';
import type { LogicBlockForm } from './logic-block-draft.js';

/**
 * CODE-SCREEN-1: the drawing a person starts from in Customize: a card for each
 * record of the view they chose, with every column they see in it as text. It
 * works as it stands, so whoever writes it (by hand or with the assistant)
 * changes a picture that is there. Made from the list alone, for any list.
 */
export interface DrawableList {
  readonly surfaceId: string;
  readonly label: string;
  readonly columns: readonly {
    readonly columnId: string;
    readonly label: string;
    readonly title: boolean;
  }[];
}
/** So many that 500 records still fit one drawing (5,000 parts, nine a card);
 * the author adds what is missing. */
const FIRST_COLUMNS = 4;

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^[^a-z]+|-+$/gu, '')
    .slice(0, 48);
/** A name for the program, out of the column's own words. */
function keyOf(label: string, taken: ReadonlySet<string>): string {
  const words = label.toLowerCase().match(/[a-z0-9]+/gu) ?? [];
  const plain = words
    .map((word, at) => (at ? word[0]!.toUpperCase() + word.slice(1) : word))
    .join('')
    .slice(0, 30);
  const base = /^[a-z]/u.test(plain) ? plain : `column${plain}`.slice(0, 30);
  let key = base;
  for (let at = 2; taken.has(key); at += 1) key = `${base}${String(at)}`;
  return key;
}

export function drawingStart(
  list: DrawableList,
  view: { readonly viewId: string; readonly label: string } | null,
): LogicBlockForm {
  const chosen = [
    ...list.columns.filter(({ title }) => title),
    ...list.columns.filter(({ title }) => !title),
  ].slice(0, FIRST_COLUMNS);
  const taken = new Set([DRAWN_RECORD_COLUMN]);
  const columns = chosen.map((column) => {
    const key = keyOf(column.label, taken);
    taken.add(key);
    return { ...column, key, hidden: `${key}Hidden` };
  });
  const [title, ...others] = columns;
  const name = `${view ? `${view.label}, ` : ''}${list.label}`
    .replace(new RegExp(CLOSES_A_QUOTATION, 'gu'), '')
    .slice(0, 60);
  const row = (at: number) => ({
    [DRAWN_RECORD_COLUMN]: `row-${String(at)}`,
    ...Object.fromEntries(
      columns.flatMap(({ key, hidden, label }) => [
        [key, `${label} ${String(at)}`.slice(0, 80)],
        [hidden, false],
      ]),
    ),
  });
  const kept = {
    [DRAWN_RECORD_COLUMN]: 'row-3',
    ...Object.fromEntries(
      columns.flatMap(({ key, hidden }) => [
        [key, null],
        [hidden, true],
      ]),
    ),
  };
  const shown = (key: string, hidden: string) =>
    `row.${hidden} ? 'not shown' : row.${key} ?? '–'`;
  return {
    id: `draw-${slug(name) || 'list'}`.slice(0, 63),
    label: `Drawing of ${name}`.slice(0, 80),
    description: `A card for each record of ${name}.`,
    inputs: [
      `rows | rows | ${list.label.replaceAll('|', '/').slice(0, 80)}`,
      `  ${DRAWN_RECORD_COLUMN} | text | The record of the row`,
      ...columns.flatMap(({ key, hidden, label }) => [
        `  ${key} | text? | ${label.replaceAll('|', '/').slice(0, 60)}`,
        `  ${hidden} | boolean | ${label.replaceAll('|', '/').slice(0, 60)} is not shown`,
      ]),
      'today | date | Today',
    ].join('\n'),
    outputs: 'drawing | picture | The drawing',
    body: [
      'const cards: PictureNode[] = input.rows.map((row) => ({',
      "  tag: 'div', record: row.record, class: 'card', children: [",
      ...(title
        ? [
            `    { tag: 'strong', children: [${shown(title.key, title.hidden)}] },`,
          ]
        : []),
      ...others.map(
        ({ key, hidden, label }) =>
          `    { tag: 'span', children: [${JSON.stringify(`${label}: `)} + (${shown(key, hidden)})] },`,
      ),
      '  ],',
      '}));',
      'return { drawing: {',
      "  children: [{ tag: 'div', class: 'cards', children: cards }],",
      '  rules: [',
      "    { class: 'cards', style: { display: 'grid', 'grid-template-columns': 'repeat(auto-fill, minmax(11rem, 1fr))', gap: '12px', padding: '12px' } },",
      "    { class: 'card', style: { display: 'grid', gap: '4px', padding: '12px', border: '1px solid gray', 'border-radius': '8px' } },",
      "    { class: 'card', when: 'hover', style: { 'border-color': 'blue' } },",
      '  ],',
      '} };',
    ].join('\n'),
    examples: [
      `Two records | ${JSON.stringify({ rows: [row(1), row(2)], today: '2030-01-15' })} | ${JSON.stringify({ drawing: { links: ['row-1', 'row-2'], texts: title ? [`${title.label} 1`.slice(0, 80)] : [] } })}`,
      `Nothing in it is shown to the person looking | ${JSON.stringify({ rows: [kept], today: '2030-01-15' })} | ${JSON.stringify({ drawing: { links: ['row-3'], texts: ['not shown'] } })}`,
    ].join('\n'),
    uses: '',
    looksUp: '',
    ring: '',
    draws: JSON.stringify(
      {
        surfaceId: list.surfaceId,
        ...(view && { viewId: view.viewId }),
        rows: 'rows',
        columns: columns.map(({ key, hidden, columnId }) => ({
          port: key,
          columnId,
          hidden,
        })),
        today: 'today',
        height: { narrow: 'large', wide: 'medium' },
      },
      null,
      2,
    ),
  };
}
