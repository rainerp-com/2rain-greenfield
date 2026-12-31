/**
 * TIME-PRICE-1: studios let by the hour, a block of 4 hours or the day, and
 * lockers lent for 5.00 a week until the key is back, as
 * record types of `rate-hires.ts`. No code knows these words.
 */
import {
  draftPriceRule,
  type CustomizationPatch,
  type PriceRuleChoice,
} from '../../packages/customization/src/index.js';
import type { ServiceEndKind } from '../../packages/customization/src/service-ends.js';
import type { HireRule } from './rate-hires.js';

type Row = Record<string, unknown>;

export const STUDIOS: HireRule = {
  local: 'custom_studio_lets',
  label: 'Studio lets',
  tools: 'Studios',
  schedule: 'end',
  rule: 'Studio time',
  units: ['hour', 'hourBlock', 'day'],
  prices: ['30', '80', '140'],
  agreed: true,
  drafted: (authored, rule) =>
    draftPriceRule(authored, { ...rule, blockHours: 4 }),
};
/** 5.00 for each started week, by the agreed dates unless `ends` says more. */
export const weekly =
  (kind?: Exclude<ServiceEndKind, 'onDay'>, day?: string) =>
  (authored: Row, rule: PriceRuleChoice): CustomizationPatch => {
    const drafted = draftPriceRule(authored, {
      ...rule,
      unit: 'each28Days',
      also: [],
      schedule: 'days28',
      ...(kind && { serviceEnds: { kind } }),
      ...(day && {
        serviceEnds: { kind: 'onDay' as const, fieldId: day as never },
      }),
    });
    // The form has no week for an amount that repeats; a rate plan has.
    return JSON.parse(
      JSON.stringify(drafted).replaceAll('"days":28', '"days":7'),
    ) as CustomizationPatch;
  };
const lockers = (
  local: string,
  label: string,
  tools: string,
  kind?: Exclude<ServiceEndKind, 'onDay'>,
): HireRule => ({
  local,
  label,
  tools,
  schedule: 'days7',
  rule: `${tools} weekly`,
  units: ['week'],
  prices: ['5'],
  agreed: true,
  drafted: weekly(kind),
});
export const UNTIL_ALL = lockers(
  'custom_locker_loans',
  'Locker loans',
  'Lockers',
  'allBack',
);
export const AS_AGREED = lockers('custom_bike_loans', 'Bike loans', 'Bikes');
