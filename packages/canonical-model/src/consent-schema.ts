/**
 * The words a person says yes to, one shape for a signature slot and for an
 * action that asks to agree (`wordsAgreed`). Apart from `schemas.ts`, which the
 * conditions of an action stand below. The one digest of such words is
 * `consentDigest` (`signature-receipt.ts`).
 */
import { z } from 'zod';

// Note 12b: the length is counted in Unicode code points, as PostgreSQL's
// length() counts it when the consent is stored (consent_text_revisions).
export const ConsentTextSchema = z
  .string()
  .refine((text) => [...text].length >= 20 && [...text].length <= 4000, {
    message: 'Consent text is 20 to 4000 characters.',
  })
  .refine((text) => text === text.normalize('NFC'), {
    message: 'Consent text must be in Unicode normal form C.',
  })
  .refine((text) => !/[<>]/u.test(text), {
    message: 'Consent text is plain text without markup.',
  });
export const ConsentRevisionSchema = z.number().int().min(1).max(1_000_000);
export const ConsentLocaleSchema = z
  .string()
  .regex(/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/u);
export const ConsentTitleSchema = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .refine((title) => title === title.normalize('NFC') && !/[<>]/u.test(title), {
    message: 'The consent title is plain text without < or >.',
  });
