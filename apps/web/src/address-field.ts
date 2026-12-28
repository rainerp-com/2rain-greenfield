import { addressEditor, selectedPlace } from './address-context.js';
import { AddressWriteSchema, addressJson } from '@north-star/canonical-model';

const PARTS = [
  'lines',
  'city',
  'region',
  'postalCode',
  'country',
  'latitude',
  'longitude',
];
/** Whether a part of the address beside its one line is still filled in. */
export const addressHasParts = (
  name: string,
  submission: Readonly<Record<string, string | undefined>>,
): boolean => PARTS.some((part) => submission[`${name}.${part}`]?.trim());

export function addressFromForm(
  name: string,
  submission: Readonly<Record<string, string | undefined>>,
) {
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
  // Its one line is made of its parts when only they are left.
  const text =
    submission[name]?.trim() ||
    [
      ...(lines ?? []),
      components.city,
      [components.region, components.postalCode].filter(Boolean).join(' '),
      components.country,
    ]
      .filter(Boolean)
      .join(', ') ||
    [submission[name + '.latitude'], submission[name + '.longitude']]
      .map((s) => s?.trim())
      .filter(Boolean)
      .join(', ');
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
    );
  return addressJson(
    AddressWriteSchema.parse({
      ...(place && { place }),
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
