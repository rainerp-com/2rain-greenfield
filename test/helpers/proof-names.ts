/**
 * PROOF-1: the names and the zone of the company the scenarios run in, apart
 * from its database (`proof-world`), so a unit test can use them.
 */
export type Json = Record<string, unknown>;
export const N = 'northstar.app:';
export const ZONE = 'America/Edmonton';
export const entity = (local: string) => `${N}entity.${local}`;
export const field = (local: string) => `${N}field.${local}`;
export const relation = (local: string) => `${N}relation.${local}`;
