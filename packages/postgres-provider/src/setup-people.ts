/**
 * PEOPLE-1. A seat in a company. A reader supplies no person, account key,
 * contact or record, only the owner's seat and the exact version held there.
 * Even two people with identical rights have two seats.
 */
import type {
  Company,
  Person,
} from '../../canonical-model/src/config-contract.js';
import {
  checkedSetUp,
  toldChange,
  toldDesign,
  type CheckedSetUp,
  type ToldSetUp,
} from '../../canonical-model/src/config-told.js';
import { rows, target } from '../../canonical-model/src/record-fact.js';

export interface HeldRole {
  readonly key: string;
  readonly grants: readonly (readonly [string, string])[];
}
export interface Seat {
  readonly owner: boolean;
  readonly role: HeldRole | null;
}
export interface PeopleJob {
  readonly design: Uint8Array;
  readonly companies: readonly {
    readonly company: Company;
    readonly before: readonly Seat[];
    /** Omitted for a fresh check of the present staff. */
    readonly after?: readonly Seat[];
  }[];
}

export function checkedPeople(job: PeopleJob): readonly ToldSetUp[] {
  const design: unknown = JSON.parse(Buffer.from(job.design).toString('utf8'));
  const resources = new Map(
    rows(design, 'permissions').map((one) => [
      String(one.permissionId),
      target(one.resource),
    ]),
  );
  const person = ({ owner, role }: Seat, at: number): Person => ({
    name: String(at),
    ...(owner && { seat: 'owner' }),
    roles: role
      ? [
          {
            roleKey: role.key,
            companies: 'all', // This call checks exactly one company.
            permissionIds: role.grants.flatMap(([id, resource]) =>
              resources.has(id) && resources.get(id) !== resource ? [] : [id],
            ),
          },
        ]
      : [],
  });
  return job.companies.map(({ company, before, after }) => {
    const check = (seats: readonly Seat[]): CheckedSetUp => {
      const result = checkedSetUp(design, seats.map(person), [company]);
      return {
        ...result,
        findings: result.findings.filter(({ question }) => question === 'who'),
        hints: [],
      };
    };
    const present = check(before);
    return after ? toldChange(present, check(after)) : toldDesign(present);
  });
}
