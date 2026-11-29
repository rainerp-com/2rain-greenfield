import { z } from 'zod';
export const stockId = z
  .string()
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );
const id = stockId;
const roles = {
  id,
  itemLink: id,
  locationLink: id,
  unitField: id,
  openQuantityField: id,
  neededBy: id.optional(),
  openStates: z
    .array(id)
    .min(1)
    .max(12)
    .refine((s) => new Set(s).size === s.length),
};
export const stockSources = z
  .array(
    z.union([
      z.strictObject({ ...roles, entity: id }),
      z.strictObject({ ...roles, lineRelation: id }),
    ]),
  )
  .min(1)
  .max(64)
  .optional();
export type Declaration = NonNullable<z.infer<typeof stockSources>>[number];
