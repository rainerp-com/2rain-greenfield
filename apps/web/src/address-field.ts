import { addressEditor, selectedPlace } from './address-context.js';
import {
  AddressInputSchema,
  canonicalize,
  AddressWriteSchema,
  SavedAddressSchema,
  addressJson,
} from '@north-star/canonical-model';

export function addressFromForm(
  name: string,
  submission: Readonly<Record<string, string | undefined>>,
  choiceScope?: string,
  prior?: unknown,
) {
  const text = submission[name] ?? '';
  const components = Object.fromEntries(
    ['city', 'region', 'postalCode', 'country'].flatMap((key) => {
      const value = submission[name + '.' + key]?.trim();
      return value ? [[key, value]] : [];
    }),
  );
  const lines = submission[name + '.lines']
    ?.split(/\r?\n/u)
    .map((s) => s.trim())
    .filter(Boolean);
  const latitude = submission[name + '.latitude']?.trim(),
    longitude = submission[name + '.longitude']?.trim();
  const ctx = addressEditor.getStore();
  const account = ctx?.accounts.find(
    (a) => a.installationId === submission[name + '.installation'],
  );
  const binding = ctx?.projection.bindings.find((b) =>
    name.endsWith(b.fieldId),
  );
  const place =
    account &&
    binding &&
    selectedPlace(
      submission[name + '.choice'] ?? '',
      submission[name + '.session'] ?? '',
      binding.fieldId,
      account.installationId,
      choiceScope,
    );
  const saved =
    SavedAddressSchema.safeParse(prior).data ??
    AddressWriteSchema.safeParse(prior).data;
  const keptPlace =
    saved &&
    saved.text === text &&
    JSON.stringify(saved.lines ?? []) === JSON.stringify(lines ?? []) &&
    Object.entries({
      city: saved.city,
      region: saved.region,
      postalCode: saved.postalCode,
      country: saved.country,
    }).every(([k, v]) => v === components[k])
      ? saved.place
      : undefined;
  return addressJson(
    AddressWriteSchema.parse({
      ...((place || keptPlace) && { place: place || keptPlace }),
      ...(account?.enrichment && {
        locateFor: {
          installationId: account.installationId,
          companyId: account.companyId,
        },
      }),
      schemaVersion: 'northstar.address-value/v1',
      text,
      ...components,
      ...(lines?.length && { lines }),
      ...((latitude || longitude) && {
        pin: { kind: 'user', latitude, longitude },
      }),
    }),
  );
}

const businessValue = AddressInputSchema.strip();

/** The host assigns revisions and consumes the enrichment request. Neither is
 * part of what the user typed. Compare only the business value when saving a draft. */
export function unchangedAddress(stored: unknown, submitted: unknown): boolean {
  const prior = SavedAddressSchema.safeParse(stored);
  if (!prior.success) return false;
  if (stored === submitted) return true;
  const next = AddressWriteSchema.safeParse(submitted);
  if (!next.success) return false;
  return (
    canonicalize(businessValue.parse(prior.data)) ===
    canonicalize(businessValue.parse(next.data))
  );
}
