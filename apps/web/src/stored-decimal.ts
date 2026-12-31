/**
 * A stored exact decimal in the one spelling the write path admits -- no
 * leading or trailing zeros, no `-0`. PostgreSQL states a numeric at its
 * column's scale (`12.500000000000000000`); this is the same exact value as
 * `12.5`, found by text work alone. Anything that is not a plain decimal is
 * returned as it is, and refused by name if it is ever submitted.
 */
export function canonicalStoredDecimal(value: string): string {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(value);
  if (!match) return value;
  const integer = match[2]!.replace(/^0+(?=\d)/u, '');
  const fraction = (match[3] ?? '').replace(/0+$/u, '');
  const negative = match[1] === '-' && (integer !== '0' || fraction !== '');
  return `${negative ? '-' : ''}${integer}${fraction ? `.${fraction}` : ''}`;
}
