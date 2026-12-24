import {
  VersionedNormalizedApplicationPackageSchema,
  normalizeApplicationPackage,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';
import { oncePerRelease } from './release-authored.js';

/** A design as the compiler reads it, once per release. On its own, so that
 * a change kind can read it without loading every drafter. */
export function catalogDefinition(
  source: unknown,
): VersionedNormalizedApplicationPackage {
  return oncePerRelease(source, 'catalogDefinition', () => {
    const parsed =
      VersionedNormalizedApplicationPackageSchema.safeParse(source);
    if (parsed.success) return parsed.data;
    return normalizeApplicationPackage(
      source,
    ) as VersionedNormalizedApplicationPackage;
  });
}
