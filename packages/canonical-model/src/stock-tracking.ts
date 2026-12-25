/** The longest tracking number, as typed and in its canonical form. */
export const STOCK_TRACKING_NUMBER_MAX_LENGTH = 80;

/**
 * LOT-SERIAL-1 (ADR-0016 v2, orchestrator ruling b). The ONE canonical form of
 * a tracking number, used for stock identity and uniqueness: Unicode NFKC,
 * zero-width, format and control characters removed, surrounding whitespace
 * trimmed, inner whitespace runs collapsed to one space, and compared without
 * case (upper case is the stored key). `S-001`, `s-001`, `S-0<U+200B>01` and
 * ` S-001 ` are one stock. The form as typed stays on the
 * document line for display only. An empty result is not a tracking number:
 * the caller refuses it. A character this Unicode version does not know is
 * refused the same way, never dropped: a later version could read it, and the
 * permanent key must not depend on which one wrote it.
 */
export function canonicalStockTrackingNumber(entered: string): string {
  if (/\p{Cn}/u.test(entered)) return '';
  return entered
    .normalize('NFKC')
    .replaceAll(
      /[\p{Cc}\p{Cf}\p{Co}\p{Variation_Selector}\u034F\u115F\u1160\u3164\uFFA0]/gu,
      '',
    )
    .replaceAll(/\s+/gu, ' ')
    .trim()
    .toUpperCase()
    .normalize('NFKC');
}

/**
 * LOT-SERIAL-1 (orchestrator ruling d). The company setting that opens the
 * one-way door. Until the owner turns it on for a company, no item can be set
 * to a tracking mode and no tracked movement posts there. The confirmation is
 * the exact sentence the owner confirms; the switch stores it with who and when.
 */
export const STOCK_TRACKING_SETTING = Object.freeze({
  label: 'Track lots and serial numbers',
  confirmation:
    'I understand: once the first movement with a lot or serial number posts, the tracking part of stock identity can never be removed from this database. This setting cannot be turned off.',
  screenText:
    "Turn this on to give items a lot (By batch) or serial (By unit) number on every stock movement. Only the owner can turn it on, and it stays on. A lot or serial can never go below zero, whatever the company's negative-stock setting says. An item that already has stock history stays Not tracked: only an item that has never moved can be given a lot or serial number. Items are shared by all your companies: once an item has lot or serial numbers, a company that has not turned this on cannot move it.",
} as const);
