import {
  MAX_OUTSIDE_FORMS,
  outsideFormProblem,
  outsideFormsOf,
  outsideFormTypes,
  type OutsideForm,
} from '../../../canonical-model/src/outside-form.js';
import type { SingleCustomizationPatch } from '../patch.js';
import {
  type Json,
  type Outcome,
  free,
  refusal,
  slug,
  version,
} from './shared.js';

const FORM_DAYS = 180;
export const FORM_AFTER = 'We received it. This is not a booking yet.';

/**
 * OUTSIDE-1-C6: a form for people outside, whole: a new one, all of one that
 * stands (`form`), or that one taken off. No surface, permission, link or record
 * is written, nothing opens, and it stands on no page until one shows it.
 */
export function applyOutsideForm(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareOutsideForm' }>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_OUTSIDE_FORM_INVALID', sentence);
  const forms = outsideFormsOf(authored);
  const before = patch.form
    ? forms.find(
        (one) => one.formId === patch.form && one.entityId === patch.entity,
      )
    : undefined;
  if (patch.form && !before)
    return refuse(`Choose a listed form of this record type (${patch.form}).`);
  const others = forms.filter((one) => one !== before);
  const { from = [], lines: lineFields = [], must = [] } = patch;
  if (patch.fields.length + lineFields.length + from.length === 0) {
    if (!before) return refuse('Choose what people fill in.');
    // Nobody who still says something of it means to take it off.
    if (
      must.length ||
      patch.many ||
      patch.dateFrom ||
      patch.dateUntil ||
      patch.saidIn ||
      patch.saidAt ||
      (patch.title && patch.title !== before.title) ||
      (patch.intro && patch.intro !== before.intro) ||
      (patch.step && patch.step !== before.step) ||
      (patch.days && patch.days !== String(before.keepDays)) ||
      (patch.after && patch.after !== before.after)
    )
      return refuse(
        `State everything “${before.title}” should ask, also what stays. Without that the form would be taken off.`,
      );
    if (others.length) authored.outsideForms = others;
    else delete authored.outsideForms;
    return null;
  }
  const type = outsideFormTypes(authored).find(
    ({ entityId }) => entityId === patch.entity,
  );
  if (!type) return refuse(`Choose a listed record type (${patch.entity}).`);
  for (const all of [patch.fields, lineFields, from, must])
    if (new Set(all).size !== all.length)
      return refuse('Choose each thing once.');
  // One kind of lines, told by any of the things that are chosen of it.
  const chosenOf = (table: (typeof type.lines)[number]) => [
    ...lineFields.filter((id) => table.fields.some((one) => one.id === id)),
    ...from.filter((id) => table.chosen.some((one) => one.id === id)),
    ...(patch.many && table.many.some(({ id }) => id === patch.many)
      ? [patch.many]
      : []),
  ];
  const tables = type.lines.filter((table) => chosenOf(table).length > 0);
  if (tables.length > 1)
    return refuse(
      `A form asks for one kind of lines: “${tables[0]!.label}”, or “${tables[1]!.label}”. For the other make a second form.`,
    );
  const [table] = tables;
  const wanted = [...lineFields, ...from, ...(patch.many ? [patch.many] : [])];
  const known = table ? chosenOf(table) : [];
  const unknown = wanted.find((id) => !known.includes(id));
  if (unknown !== undefined)
    return refuse(
      `“${type.label}” offers no such thing on its lines (${unknown}): a line field, a number or a view that is listed.`,
    );
  const links = [...new Set(from.map((one) => one.split('>')[0]!))];
  if (links.length > 1)
    return refuse('A line names what was chosen by one link. Choose one.');
  const strange = must.find(
    (id) =>
      !patch.fields.includes(id) &&
      !lineFields.includes(id) &&
      id !== table?.relationId,
  );
  if (strange !== undefined)
    return refuse(
      `What must be there has to stand on the form (${strange}). Choose it first.`,
    );
  if (!patch.dateFrom !== !patch.dateUntil)
    return refuse('Choose the day it begins and the day it ends, or neither.');
  if (!patch.saidIn !== !patch.saidAt)
    return refuse(
      'Choose where the price they were told is kept and where its moment is, or neither.',
    );
  const title = patch.title ?? before?.title ?? type.label;
  if (!before && forms.some((one) => one.title === title))
    return refuse(
      `There is a form “${title}” already. Change that one, or give this one another name.`,
    );
  if (!before && forms.length >= MAX_OUTSIDE_FORMS)
    return refuse(
      `At most ${String(MAX_OUTSIDE_FORMS)} forms. Take one off first.`,
    );
  const [space, local] = patch.entity.split(':entity.') as [string, string];
  const filled = (ids: readonly string[]) =>
    ids.map((fieldId) => ({
      fieldId,
      ...(must.includes(fieldId) && { must: true as const }),
    }));
  const next: OutsideForm = {
    schemaVersion: version,
    formId:
      before?.formId ??
      free(
        `${space}:outside_form.custom_${local.replace(/^custom_/u, '')}_${slug(title)}`,
        '_',
        (id) => forms.some((one) => one.formId === id),
      ),
    entityId: patch.entity,
    title,
    ...(patch.intro && { intro: patch.intro }),
    fields: filled(patch.fields),
    ...(table && {
      lines: {
        relationId: table.relationId,
        fields: filled(lineFields),
        ...(links[0] && {
          chosen: {
            relationId: links[0],
            viewIds: from.map((one) => one.split('>')[1]!),
          },
        }),
        ...(patch.many && { manyField: patch.many }),
        ...(must.includes(table.relationId) && { must: true as const }),
      },
    }),
    ...(patch.step && { step: patch.step }),
    ...(patch.dateFrom &&
      patch.dateUntil && {
        dates: { from: patch.dateFrom, until: patch.dateUntil },
      }),
    ...(patch.saidIn &&
      patch.saidAt && {
        said: { amountField: patch.saidIn, atField: patch.saidAt },
      }),
    keepDays: patch.days ? Number(patch.days) : FORM_DAYS,
    after: patch.after ?? FORM_AFTER,
  };
  const said = (one: OutsideForm) =>
    JSON.stringify([
      one.title,
      one.intro ?? null,
      one.fields.map(({ fieldId, must }) => [fieldId, must ?? false]),
      one.lines
        ? [
            one.lines.relationId,
            one.lines.fields.map(({ fieldId, must }) => [
              fieldId,
              must ?? false,
            ]),
            one.lines.chosen?.relationId ?? null,
            one.lines.chosen?.viewIds ?? [],
            one.lines.manyField ?? null,
            one.lines.must ?? false,
          ]
        : null,
      one.step ?? null,
      one.dates ? [one.dates.from, one.dates.until] : null,
      one.said ? [one.said.amountField, one.said.atField] : null,
      one.keepDays,
      one.after,
    ]);
  if (before && said(before) === said(next))
    return refuse(`“${title}” is exactly this already.`);
  // The same question the compiler asks.
  const problem = outsideFormProblem({
    ...authored,
    outsideForms: [...others, next],
  });
  if (problem) return refuse(problem.rule);
  authored.outsideForms = [...others, next];
  return null;
}
