/**
 * LOT-SERIAL-2: the same design as one made before its stock lines could name
 * a lot or serial number, for a test that measures a lower reader rung.
 */
export function withoutLineNumbers<T>(authored: T): T {
  const copy = structuredClone(authored) as {
    operations?: { documentPosting?: { roles?: Record<string, unknown> } }[];
  };
  for (const operation of copy.operations ?? [])
    delete operation.documentPosting?.roles?.trackingNumber;
  return copy as T;
}

/** The same pages with their number inputs as plain text ones. */
export function withoutNumberInputs<T>(authored: T): T {
  const copy = structuredClone(authored) as {
    surfaces?: {
      composition?: {
        actions?: { inputs?: { presentation?: { kind?: string } }[] }[];
      };
    }[];
  };
  for (const surface of copy.surfaces ?? [])
    for (const action of surface.composition?.actions ?? [])
      for (const input of action.inputs ?? [])
        if (input.presentation?.kind === 'stockNumbers')
          delete input.presentation;
  return copy as T;
}
