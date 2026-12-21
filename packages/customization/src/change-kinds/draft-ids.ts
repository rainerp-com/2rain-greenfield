import { z } from 'zod';

/**
 * CHANGE-KIND-SCAFFOLD-1: the drafted ID and name shapes every change kind's
 * drafter input uses (moved verbatim from ai-draft-kinds.ts so a descriptor
 * can use them without importing the drafter registry).
 */
export const draftId = z.string().min(1).max(180).meta({ description: 'ID' });
export const draftName = z.string().trim().min(1).max(80);

/** Two labels the drafter treats as the same choice. */
export const sameLabel = (a: unknown, b: unknown): boolean =>
  typeof a === 'string' &&
  typeof b === 'string' &&
  a.trim().toLowerCase() === b.trim().toLowerCase();
