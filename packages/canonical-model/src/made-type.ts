/**
 * NEXT-STEP-1: the record type a button that makes documents makes; null where
 * it makes none of its own (it takes back, moves lines, or adds to the record
 * it stands on). A kind of button that comes later answers here.
 */
import type { DocumentGenerationDeclaration } from './document-generation-schema.js';

export function madeTypeOf(
  target: DocumentGenerationDeclaration['target'],
): string | null {
  switch (target.kind) {
    case 'create':
      return target.entityId;
    case 'bill':
    case 'credit':
    case 'unusedTime':
    case 'correctedTime':
      return target.documentEntityId;
    case 'collect':
    case 'moveLines':
    case 'takeBack':
      return null;
  }
}
