import type { CustomizationTargets } from '../targets.js';
import type {
  AnyChangeKindDescriptor,
  ChangeKindBuilderField,
} from './descriptor.js';

/** How many places a field has that is asked so many times. */
export const placesOf = (
  { places, asMany, options }: ChangeKindBuilderField,
  offer: unknown,
): number =>
  typeof places !== 'number'
    ? 0
    : asMany
      ? Math.min(places, options?.(offer).length ?? 0)
      : places;

/**
 * CHANGE-KIND-SCAFFOLD-1: what the visual builder and the AI drafter share.
 * Both hand a kind the same drafter input; `changeKindMembers` validates it
 * with the kind's drafter schema and converts it with the kind's own
 * `toMembers`, exactly as the drafter's convertMember does, so the builder
 * can only propose what the AI could and the reverse.
 *
 * The declarative Customize form (`customize-screen.ts`) passes
 * `definitionAfter` to a kind that says `fromDesign` (BOOKING-SET-FORM-1), so
 * that one whose `toMembers` drafts against the catalog can have such a form
 * too. Any other kind gets its offers alone.
 */
export function changeKindMembers(
  descriptor: AnyChangeKindDescriptor,
  input: unknown,
  base: CustomizationTargets,
  definitionAfter?: (
    prior: readonly unknown[],
  ) => Readonly<Record<string, unknown>> | null,
): unknown[] {
  const parsed = descriptor.drafter.input.parse(input);
  const toMembers = descriptor.drafter.toMembers;
  return toMembers
    ? toMembers({
        input: parsed,
        req: (parsed ?? {}) as Record<string, unknown>,
        base,
        local: () => base,
        definitionAfter,
        prior: [],
      })
    : [parsed];
}

/** The listed offers a descriptor's builder form can be opened on. */
export function changeKindOffers(
  descriptor: AnyChangeKindDescriptor,
  targets: CustomizationTargets,
): readonly unknown[] {
  const key = descriptor.targets?.key;
  const offers = key ? targets[key] : undefined;
  return Array.isArray(offers) ? offers : [];
}

/**
 * The drafter input a declarative builder form submits: the kind, the
 * offer's identifying input, then each declared field (checkboxes as the
 * list of checked values, an empty optional text left out).
 */
export function changeKindFormInput(
  descriptor: AnyChangeKindDescriptor,
  offer: unknown,
  form: Readonly<Record<string, string>>,
): Record<string, unknown> {
  const fields = descriptor.builder.fields ?? [];
  const values: Record<string, unknown> = {};
  for (const field of fields) {
    if (field.when && form[field.when.field] !== field.when.value) continue;
    // What this offer does not ask is no answer that is empty.
    if (field.shown?.(offer) === false) continue;
    if (field.control === 'checkboxes') {
      if (field.shown?.(offer) === false) continue;
      values[field.name] = (field.options?.(offer) ?? [])
        .filter((o) => form[`${field.name}:${o.value}`] === 'yes')
        .map((o) => o.value);
      continue;
    }
    if (field.control === 'places') {
      if (form[`${field.name}:back`] === 'yes') values.asItComes = true;
      else
        Object.assign(
          values,
          JSON.parse(form[field.name] ?? '{}') as Record<string, unknown>,
        );
      continue;
    }
    if (field.control === 'ordered') {
      // An empty place is left out; the others keep their order.
      values[field.name] = Array.from(
        { length: placesOf(field, offer) },
        (_, at) => form[`${field.name}:${String(at + 1)}`] ?? '',
      ).filter((value) => value !== '');
      continue;
    }
    if (field.control === 'texts') {
      if (field.shown?.(offer) === false) continue;
      const texts = Array.from({ length: placesOf(field, offer) }, (_, at) =>
        (form[`${field.name}:${String(at + 1)}`] ?? '')
          .replaceAll('\r\n', '\n')
          .trim(),
      );
      // The places after the last text say nothing.
      while (texts.at(-1) === '') texts.pop();
      values[field.name] = texts;
      continue;
    }
    if (field.control === 'groups') {
      const [first, ...rest] = field.of ?? [];
      // One that is empty keeps its place, so that the others keep their number.
      const groups = Array.from({ length: placesOf(field, offer) }, (_, at) => {
        const said = (name: string) =>
          (form[`${field.name}:${String(at + 1)}:${name}`] ?? '').trim();
        if (!first || !said(first.name)) return null;
        return Object.fromEntries(
          [first, ...rest].flatMap(({ name, control }) => {
            const value = said(name);
            return value
              ? [[name, control === 'number' ? Number(value) : value]]
              : [];
          }),
        );
      });
      while (groups.at(-1) === null) groups.pop();
      // None there and none given says nothing: a list that is empty takes off
      // what there was.
      if (groups.length || field.groups?.(offer).length)
        values[field.name] = groups;
      continue;
    }
    // A browser sends the line breaks of a text box as CRLF.
    const value =
      field.control === 'textarea'
        ? form[field.name]?.replaceAll('\r\n', '\n')
        : form[field.name];
    if (value !== undefined && (value !== '' || field.required))
      values[field.name] = value;
  }
  return {
    kind: descriptor.kind,
    ...(descriptor.builder.offerInput?.(offer) ?? {}),
    ...values,
  };
}
