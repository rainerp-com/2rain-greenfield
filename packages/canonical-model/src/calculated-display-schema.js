import { z } from 'zod';
export function calculatedDisplayFieldSchema(canonicalId, label, decimal, currencyCode) {
    const decimalType = (precision, scale) => z
        .strictObject({
        precision: z.int().min(1).max(precision),
        scale: z.int().min(0).max(scale),
        currency: currencyCode.nullable(),
        unit: canonicalId.nullable(),
    })
        .refine((type) => type.scale <= type.precision && !(type.currency && type.unit));
    const operand = z.discriminatedUnion('kind', [
        z.strictObject({
            kind: z.literal('field'),
            schemaVersion: z.literal('v6'),
            fieldId: canonicalId,
        }),
        z.strictObject({
            kind: z.literal('decimalLiteral'),
            schemaVersion: z.literal('v6'),
            value: decimal,
            decimalType: decimalType(38, 18),
        }),
    ]);
    return z.strictObject({
        kind: z.literal('calculatedDisplayField'),
        schemaVersion: z.literal('v6'),
        fieldId: canonicalId,
        entityId: canonicalId,
        label,
        expression: z.strictObject({
            kind: z.literal('decimalArithmetic'),
            schemaVersion: z.literal('v6'),
            operator: z.enum(['add', 'subtract', 'multiply']),
            left: operand,
            right: operand,
        }),
        resultType: decimalType(76, 36),
        displaySinks: z
            .array(z.strictObject({
            kind: z.enum(['record', 'list']),
            surfaceId: canonicalId,
        }))
            .min(1)
            .max(16),
    });
}
