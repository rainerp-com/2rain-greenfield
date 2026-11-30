import { z } from 'zod';

export const VIEWPORT_CONTRACT = 'map.viewport/v1' as const;
const id = z.string().min(5).max(180);
const field = z.strictObject({ fieldId: id, fieldType: z.string().min(1) });
const linkGroup = z.strictObject({
  fieldType: z.literal('relation'),
  fieldId: id,
  queryId: id,
  titleFieldId: id,
});
export type LinkGroup = z.infer<typeof linkGroup>;
export const MapBodySchema = z.strictObject({
  version: z.literal(1),
  viewport: z.literal(VIEWPORT_CONTRACT),
  entityId: id,
  listSurfaceId: id,
  listQueryId: id,
  recordSurfaceId: id,
  getQueryId: id,
  companyScope: z.enum(['none', 'exactlyOne', 'nonEmptySet']),
  label: field,
  addressFieldId: id,
  group: z
    .discriminatedUnion('fieldType', [
      z.strictObject({ fieldId: id, fieldType: z.literal('enumFieldType') }),
      linkGroup,
    ])
    .optional(),
  order: z.strictObject({
    kind: z.literal('byField'),
    field,
    direction: z.enum(['asc', 'desc']),
  }),
  defaultScope: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('collection') }),
    z.strictObject({
      kind: z.literal('day'),
      fieldId: id,
      timeZone: z.string().min(1).max(100),
    }),
  ]),
  savedViewId: id.optional(),
});
export const SurfaceMapSchema = z.strictObject({
  revisionId: z.uuid(),
  predecessor: z.uuid().nullable(),
  body: MapBodySchema,
  resultDigest: z.string().regex(/^[a-f0-9]{64}$/u),
});
export type MapBody = z.infer<typeof MapBodySchema>;
export type SurfaceMap = z.infer<typeof SurfaceMapSchema>;
