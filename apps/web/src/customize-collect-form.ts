import {
  COLLECT_COPY_LIMIT,
  COLLECT_LOOKUP_LIMIT,
  COLLECT_MATCH_LIMIT,
  COLLECT_SOURCE_LIMIT,
  type CollectChoiceInput,
  type CollectTarget,
} from '../../../packages/customization/src/collect-draft.js';
import type { LineWords } from '../../../packages/customization/src/document-generation.js';
import { WORDS_NONE } from '../../../packages/customization/src/line-words-draft.js';
import { parseFormula } from '../../../packages/customization/src/formula-text.js';
import { escapeHtml } from './html.js';

/**
 * RATED-SOURCES-1: the Customize screen form for a collect button on a
 * draft invoice, one fieldset per invoice type. It offers exactly what the AI
 * drafter may draft (the shared catalog `collectTargets`, the same limits),
 * and its submission is the drafter's `collect` choice, so both reach the one
 * builder (`draftCollect`) and the one binder.
 */

type Form = Readonly<Record<string, string>>;
const SEP = '|';

const option = (value: string, label: string) =>
  `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`;
const select = (name: string, label: string, choices: string, blank: string) =>
  `<label>${escapeHtml(label)} <select name="${escapeHtml(name)}"><option value="">${escapeHtml(blank)}</option>${choices}</select></label>`;

function sourceSlot(t: CollectTarget, k: number): string {
  const p = `src${String(k)} `;
  const each = <T>(
    pick: (r: CollectTarget['records'][number]) => readonly T[],
    render: (r: CollectTarget['records'][number], item: T) => string,
  ) =>
    t.records.flatMap((r) => pick(r).map((item) => render(r, item))).join('');
  const named = (r: { label: string }, label: string) =>
    `${r.label} · ${label}`;
  const quantity = [
    each(
      (r) => r.numbers,
      (r, n) => option(`field${SEP}${n.id}`, named(r, n.label)),
    ),
    each(
      (r) =>
        r.instants.flatMap((a) =>
          r.instants.filter((b) => b.id !== a.id).map((b) => [a, b] as const),
        ),
      (r, [a, b]) =>
        option(
          `hours${SEP}${a.id}${SEP}${b.id}`,
          named(r, `hours from ${a.label} to ${b.label}`),
        ),
    ),
  ].join('');
  const price = [
    each(
      (r) => [...r.numbers, ...r.amounts],
      (r, n) => option(`field${SEP}${n.id}`, named(r, n.label)),
    ),
    each(
      (r) => r.linkedPrices,
      (r, l) =>
        option(`via${SEP}${l.via}${SEP}${l.fieldId}`, named(r, l.label)),
    ),
    option('formula', 'A price formula (below)'),
  ].join('');
  const tableKeys = t.tables
    .flatMap((table) =>
      table.keys.map((key) =>
        option(
          `${table.entity}${SEP}${key.id}`,
          `${table.label} · ${key.label}`,
        ),
      ),
    )
    .join('');
  const recordKeys = each(
    (r) => r.keys,
    (r, key) => option(key.id, named(r, key.label)),
  );
  // RATED-SOURCES-1: up to two lookups in a rate table you keep as records;
  // the price formula reads each by its value's name.
  const lookups = Array.from({ length: COLLECT_LOOKUP_LIMIT }, (_, j) => {
    const q = `${p}lookup${String(j)} `;
    const matches = Array.from({ length: COLLECT_MATCH_LIMIT }, (_, m) =>
      [
        select(
          `${q}match${String(m)} table`,
          'Rate row value',
          tableKeys,
          'No match',
        ),
        select(
          `${q}match${String(m)} record`,
          'equals the record’s',
          recordKeys,
          'No match',
        ),
      ].join(''),
    ).join('');
    return `<fieldset><legend>Look up ${String(j + 1)}</legend>${[
      select(
        `${q}value`,
        'Look up',
        t.tables
          .flatMap((table) =>
            [...table.numbers, ...table.amounts].map((value) =>
              option(
                `${table.entity}${SEP}${value.id}`,
                `Rate table ${table.label}: ${value.label} (read as [${value.label} of ${table.label}])`,
              ),
            ),
          )
          .join(''),
        'Nothing',
      ),
      select(
        `${q}from`,
        'in the band that starts at',
        t.tables
          .flatMap((table) =>
            table.numbers.map((from) =>
              option(
                `${table.entity}${SEP}${from.id}`,
                `${table.label} · ${from.label}`,
              ),
            ),
          )
          .join(''),
        'No band: exactly one row matches',
      ),
      select(
        `${q}on`,
        'the band is chosen by',
        each(
          (r) => r.numbers,
          (r, n) => option(n.id, named(r, n.label)),
        ),
        'The quantity',
      ),
      matches,
    ].join('')}</fieldset>`;
  }).join('');
  const copies = Array.from({ length: COLLECT_COPY_LIMIT }, (_, j) =>
    [
      select(
        `${p}copy${String(j)} from`,
        'Copy',
        each(
          (r) => r.copyFrom,
          (r, c) => option(c.id, named(r, c.label)),
        ),
        'Nothing',
      ),
      select(
        `${p}copy${String(j)} to`,
        'into the line’s',
        t.lineFields.map((c) => option(c.id, c.label)).join(''),
        'Nothing',
      ),
    ].join(''),
  ).join('');
  const states = t.records
    .map(
      (r) =>
        `<fieldset><legend>${escapeHtml(r.label)} is billable when it is</legend>${r.states
          .map(
            (s) =>
              `<label><input type="checkbox" name="${escapeHtml(`${p}state ${s.id}`)}" value="${escapeHtml(s.id)}"> ${escapeHtml(s.label)}</label>`,
          )
          .join('')}</fieldset>`,
    )
    .join('');
  return `<fieldset class="panel"><legend>Record type ${String(k + 1)}</legend>${[
    select(
      `${p}entity`,
      'Collect',
      t.records.map((r) => option(r.entity, r.label)).join(''),
      k === 0 ? 'Choose a record type' : 'No other record type',
    ),
    select(
      `${p}customer`,
      'Its customer link',
      each(
        (r) => r.customers,
        (r, c) => option(c.id, named(r, c.label)),
      ),
      'Choose a link',
    ),
    select(
      `${p}currency`,
      'Its currency',
      each(
        (r) => r.currencies,
        (r, c) => option(c.id, named(r, c.label)),
      ),
      'A fixed currency (below)',
    ),
    `<label>or a fixed currency code <input name="${escapeHtml(`${p}code`)}" maxlength="3" pattern="[A-Z]{3}"></label>`,
    states,
    select(
      `${p}earned`,
      'Earned on',
      each(
        (r) => r.dates,
        (r, d) => option(d.id, named(r, d.label)),
      ),
      'Choose a date',
    ),
    select(
      `${p}quantity`,
      'Quantity (a stored or calculated number, or hours)',
      quantity,
      'Choose a quantity',
    ),
    select(`${p}price`, 'Price per unit', price, 'Choose a price'),
    `<label>Price formula <input name="${escapeHtml(`${p}formula`)}" maxlength="500" placeholder="[Per kg of Freight rate] * (1 - [Client].[Discount percent] * 0.01)"></label><p>A number of a record it links to is written [Link].[Field] and read when the button is pressed.</p>`,
    lookups,
    t.roles
      ? select(
          `${p}role`,
          'Posting role',
          t.roles.map((r) => option(r.id, r.label)).join(''),
          'Choose a role',
        )
      : '',
    t.taxed
      ? `<label>Tax code <input name="${escapeHtml(`${p}tax`)}" maxlength="64"></label>`
      : '',
    wordsControls(t, p),
    copies,
  ].join('')}</fieldset>`;
}

/**
 * INVOICE-WORDS-1: what the line of each collected record says. What fits is
 * filled in: the record's own name, written in the first free text field.
 */
function wordsControls(t: CollectTarget, p: string): string {
  const offers = t.records.flatMap((r) => (r.words ? [{ r, w: r.words }] : []));
  if (!offers.length) return '';
  const own = offers.flatMap(({ r, w }) =>
    w.own.map((c) =>
      option(`own${SEP}${c.id}`, `${r.label} · its own ${c.label}`),
    ),
  );
  const links = offers.flatMap(({ r, w }) =>
    w.links.map((l) =>
      option(
        `link${SEP}${l.relation}`,
        `${r.label} · the name of its ${l.label}`,
      ),
    ),
  );
  const into = new Map(
    offers.flatMap(({ w }) => w.into.map((c) => [c.id, c.label] as const)),
  );
  return [
    select(
      `${p}words`,
      'Words on the invoice line',
      [option(WORDS_NONE, 'None: only the amount'), ...own, ...links].join(''),
      'What fits: the record’s own name',
    ),
    select(
      `${p}words into`,
      'written in the line’s',
      [...into].map(([id, label]) => option(id, label)).join(''),
      'First free text field',
    ),
  ].join('');
}

/** The words of one record type as the form chose them. */
function wordsChosen(
  target: CollectTarget | undefined,
  entity: string,
  from: string,
  into: string,
): { words?: LineWords | null } {
  if (from === WORDS_NONE) return { words: null };
  const offer = target?.records.find((r) => r.entity === entity)?.words;
  if ((!from && !into) || !offer) return {};
  const [kind = '', id = ''] = from.split(SEP);
  const link = offer.links.find((l) => l.relation === id);
  if (kind === 'link' && !link)
    throw new Error('Choose words of the record type that is collected.');
  return {
    words: {
      ...offer.suggested,
      ...(from && { own: undefined, link: undefined }),
      into: into || offer.suggested.into,
      ...(kind === 'own' && { own: id }),
      ...(link && {
        link: {
          relation: link.relation,
          name: link.name,
          ...(link.code && { code: link.code }),
        },
      }),
    },
  };
}

export function collectForms(targets: readonly CollectTarget[]): string {
  return targets
    .map((t) => {
      const slots = Math.min(COLLECT_SOURCE_LIMIT, t.records.length);
      const dates = t.dates.map((d) => option(d.id, d.label)).join('');
      return `<form method="post"><fieldset class="panel"><legend>Collect billable records onto ${escapeHtml(t.invoiceLabel)}</legend><p>Add a button to a draft ${escapeHtml(t.invoiceLabel)}. After a person confirms, it adds one line for every open record of the chosen types for the invoice’s customer, currency and period: quantity × price, rounded once half to even to the cent. The quantity can be any number of the record, also a calculated one; the price can come from the record, from a record it links to, or from a formula over the record’s numbers and values looked up in a rate table you keep as records (a band, a zone, a customer rate). Each record is billed once; voiding the invoice frees it. A draft follows the rate table until it is issued; a later change to a rate never changes an issued invoice.</p><input type="hidden" name="action" value="draft"><input type="hidden" name="kind" value="declareDocumentGeneration"><input type="hidden" name="collectInvoice" value="${escapeHtml(t.invoice)}">${select('period from', 'Period from', dates, 'Choose a date')}${select('period to', 'Period to', dates, 'Choose a date')}${Array.from(
        { length: slots },
        (_, k) => sourceSlot(t, k),
      ).join(
        '',
      )}<label>Button name <input required name="label" maxlength="60" placeholder="Collect billable"></label><button type="submit">Preview change</button></fieldset></form>`;
    })
    .join('');
}

/**
 * The drafter's `collect` choice from one submitted collect form. A price
 * formula is parsed with the formula editor's own parser against the chosen
 * record type's numbers and the values its lookups read.
 */
export function collectSubmission(
  form: Form,
  targets: readonly CollectTarget[] = [],
): CollectChoiceInput {
  const value = (key: string) => String(form[key] ?? '').trim();
  const target = targets.find((t) => t.invoice === value('collectInvoice'));
  const sources: Record<string, unknown>[] = [];
  for (let k = 0; k < COLLECT_SOURCE_LIMIT; k += 1) {
    const p = `src${String(k)} `;
    const entity = value(`${p}entity`);
    if (!entity) continue;
    const [qKind = '', q1 = '', q2 = ''] = value(`${p}quantity`).split(SEP);
    const [pKind = '', p1 = '', p2 = ''] = value(`${p}price`).split(SEP);
    const copy = Array.from({ length: COLLECT_COPY_LIMIT }, (_, j) => ({
      from: value(`${p}copy${String(j)} from`),
      to: value(`${p}copy${String(j)} to`),
    })).filter((c) => c.from || c.to);
    const states = Object.keys(form)
      .filter((key) => key.startsWith(`${p}state `))
      .map((key) => value(key))
      .filter(Boolean);
    const currency = value(`${p}currency`);
    const role = value(`${p}role`);
    const tax = value(`${p}tax`);
    const lookups = Array.from({ length: COLLECT_LOOKUP_LIMIT }, (_, j) => {
      const q = `${p}lookup${String(j)} `;
      const [table = '', looked = ''] = value(`${q}value`).split(SEP);
      if (!table) return undefined;
      const from = value(`${q}from`).split(SEP)[1] ?? '';
      const on = value(`${q}on`);
      const match = Array.from({ length: COLLECT_MATCH_LIMIT }, (_, m) => ({
        table: value(`${q}match${String(m)} table`).split(SEP)[1] ?? '',
        record: value(`${q}match${String(m)} record`),
      })).filter((pair) => pair.table || pair.record);
      return {
        table,
        value: looked,
        ...(from && { from }),
        ...(on && { on }),
        ...(match.length && { match }),
      };
    }).filter((l) => l !== undefined);
    const formula = (): Record<string, unknown> => {
      const record = target?.records.find((r) => r.entity === entity);
      const text = value(`${p}formula`);
      if (!text) {
        // One lookup and no formula: the price is the looked-up value.
        if (lookups.length === 1)
          return {
            expression: { kind: 'field', fieldId: lookups[0]!.value },
            lookups,
          };
        throw new Error('Type the price formula.');
      }
      const fields = [
        ...[...(record?.numbers ?? []), ...(record?.amounts ?? [])].map(
          (n) => ({ fieldId: n.id, label: n.label }),
        ),
        // RATED-SOURCES-2: a number of a linked record, read at the press.
        ...(record?.linkedPrices ?? []).map((l) => ({
          fieldId: l.fieldId,
          label: l.fieldLabel,
          relationId: l.via,
          link: l.link,
        })),
        ...lookups.map((l) => {
          const table = target?.tables.find((x) => x.entity === l.table);
          const own = [
            ...(table?.numbers ?? []),
            ...(table?.amounts ?? []),
          ].find((n) => n.id === l.value);
          return {
            fieldId: l.value,
            label: `${own?.label ?? l.value} of ${table?.label ?? l.table}`,
          };
        }),
      ];
      const parsed = parseFormula(text, fields);
      if (parsed.status !== 'parsed') throw new Error(parsed.message);
      return {
        expression: parsed.term,
        ...(lookups.length && { lookups }),
      };
    };
    sources.push({
      entity,
      counterparty: value(`${p}customer`),
      currency: currency ? { fieldId: currency } : { code: value(`${p}code`) },
      states,
      earned: value(`${p}earned`),
      quantity: qKind === 'hours' ? { start: q1, end: q2 } : { fieldId: q1 },
      price:
        pKind === 'formula'
          ? formula()
          : pKind === 'via'
            ? { via: p1, fieldId: p2 }
            : { fieldId: p1 },
      ...(role && { roleId: role }),
      ...(tax && { taxCode: { code: tax } }),
      ...(copy.length && { copy }),
      ...wordsChosen(
        target,
        entity,
        value(`${p}words`),
        value(`${p}words into`),
      ),
    });
  }
  return {
    invoice: value('collectInvoice'),
    period: { from: value('period from'), to: value('period to') },
    sources,
  } as CollectChoiceInput;
}
