/**
 * CLOCK-FIX-1: what the author and the approver read of "Correct time": the
 * right by its name, who will hold it, what it allows and what it does not.
 */
type Row = Record<string, unknown>;
interface Design {
  readonly operations?: readonly object[] | undefined;
  readonly permissions?: readonly object[] | undefined;
  readonly entities?: readonly object[] | undefined;
  readonly staffRoles?: readonly object[] | undefined;
}
interface Correcting {
  readonly operationId: string;
  readonly permissionId: string;
  readonly entityId: string;
  /** Of a person's whole day, not of a job. */
  readonly day: boolean;
}

/** The Correct time operations of a design, with the right each needs. */
export const correctingOperations = (design: Design): readonly Correcting[] =>
  ((design.operations ?? []) as readonly Row[]).flatMap((operation) => {
    const clock = operation.timeClock as Row | undefined;
    return operation.lifecycle !== 'retired' && clock?.operation === 'correct'
      ? [
          {
            operationId: String(operation.operationId),
            permissionId: String((operation.permission as Row).targetId),
            entityId: String(clock.entityId),
            day: clock.day === true,
          },
        ]
      : [];
  });

export function timeCorrectionSentences(from: Design, to: Design): string[] {
  const known = new Set(
    correctingOperations(from).map((one) => one.operationId),
  );
  const labelOf = (
    rows: readonly object[] | undefined,
    key: string,
    id: string,
  ) =>
    String(
      ((rows ?? []) as readonly Row[]).find((row) => row[key] === id)?.label ??
        id,
    );
  return correctingOperations(to)
    .filter((one) => !known.has(one.operationId))
    .flatMap(({ permissionId, entityId, day }) => {
      const type = labelOf(to.entities, 'entityId', entityId);
      const right = labelOf(to.permissions, 'permissionId', permissionId);
      const roles = ((to.staffRoles ?? []) as readonly Row[]).filter(
        (role) =>
          Array.isArray(role.applicationPermissions) &&
          role.applicationPermissions.includes(permissionId),
      );
      return [
        `New permission, given by name only: “${right}”. ${
          roles.length
            ? `Whoever has the role ${roles.map((role) => `“${String(role.label)}”`).join(' or ')} holds it, because that role names it. No other role gives it`
            : 'Nobody holds it when this goes live. No role gives it by itself'
        }, not a role with all permissions, and the owner does not hold it either: a person holds it once somebody else gives them a role that names it. Only while a person is the only one who can give rights in a company may they give themselves a role that holds this right and nothing else; the history shows it. Taken away, it stops at once.`,
        `Whoever holds it can correct, add and remove time entries of ${type}, in the companies they hold it in, each time with a reason. Every earlier version of an entry stays readable. It gives no pay rates, costs, invoices or approvals, and nothing on another record type.`,
        day
          ? 'A correction changes the length of a day at once, also in My time. It changes no hours, cost or bill of a job.'
          : `A correction changes the hours and the labour cost of a ${type} at once. A draft invoice that billed the time cannot be issued until its billing button is pressed again. An issued invoice never changes: time that was added goes on the next bill, and time billed too much is credited. Time in a closed month is refused.`,
      ];
    });
}

export const CORRECTED_TIME_SENTENCE =
  'It looks at the time that was invoiced and corrected to less, or removed, since, and drafts one credit note per invoice concerned, one line for each invoice line, at the rate and rounding the time was billed at. What was credited on those lines already counts, so nothing is given back twice. A person reads the draft and issues it, dated on the day of the press or later; if the time changes again before that, it can no longer be issued. Nothing is issued, refunded or used by itself.';
