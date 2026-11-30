// A release requiring a checked external total must refuse an older posting writer.
export const STATED_TOTAL_CAPABILITY =
  'northstar.settlement:capability.stated_total';
export const STATED_TOTAL_OPERATION_READER = 28;

export function declaresStatedTotal(definition: unknown): boolean {
  return (
    typeof definition === 'object' &&
    definition !== null &&
    'capabilityRequirements' in definition &&
    Array.isArray(definition.capabilityRequirements) &&
    definition.capabilityRequirements.some(
      (requirement: unknown) =>
        typeof requirement === 'object' &&
        requirement !== null &&
        'capabilityId' in requirement &&
        requirement.capabilityId === STATED_TOTAL_CAPABILITY,
    )
  );
}
