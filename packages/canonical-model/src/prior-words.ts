/**
 * SMALL-CURES-1 (F): three steps of the books ask a person to write what
 * stands there now, so that a stale confirmation changes nothing. Where that is
 * empty or another value, nobody need have been faster: the refusal says which
 * box it is about, and what belongs in it where that may be told.
 */
export interface StandsNow {
  readonly closedThrough: string | null;
  readonly booksStart: string | null;
}
/** Whether the company has the account of that code; undefined: not told. */
export interface AccountStands {
  readonly account?: 'none' | 'there' | undefined;
}

/** The refusals of a value that does not stand there. */
export const PRIOR_REFUSED =
  /^ledger\.(?:closePriorChanged|priorChanged)(?:: .*)?$/su;

const written = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

function day(
  box: string,
  said: string,
  stands: string | null | undefined,
  what: { readonly is: string; readonly none: string },
): string {
  const start = said ? `“${box}” says ${said}` : `“${box}” was left empty`;
  if (stands === undefined)
    return `${start}, and that is not what stands in the books. Look at the company page, write what stands there, then do it again. Nothing was changed.`;
  return stands === null
    ? `${start}, but ${what.none}. Leave it empty, then do it again. Nothing was changed.`
    : `${start}, but ${what.is} ${stands}. Write ${stands} there, then do it again. Nothing was changed.`;
}

/**
 * What a person is told, by what the step was given; undefined for a step that
 * asks for no such value. `now`: what stands there, for who may read it.
 */
export function priorSentence(
  args: Readonly<Record<string, unknown>>,
  now?: (Partial<StandsNow> & AccountStands) | null,
): string | undefined {
  if ('expectedLabel' in args || 'expectedActive' in args) {
    const code = written(args.code);
    if (!written(args.expectedLabel) && !written(args.expectedActive))
      return `This company has an account ${code} already. Choose another code for a new one. To change that account, write its current name and whether it is active now. Nothing was changed.`;
    if (now?.account === 'none')
      return `This company has no account ${code}. Nothing was changed.`;
    return now?.account === 'there'
      ? `The current name, or whether it is active, is not what account ${code} has now. Open the list of accounts, write both as they stand there, then do it again. Nothing was changed.`
      : `No account ${code} with that current name and state was found in the books of this company. Check the code, the name and whether it is active. Nothing was changed.`;
  }
  if (!('expectedPrior' in args)) return undefined;
  const said = written(args.expectedPrior);
  return 'span' in args || 'reason' in args
    ? day('Books closed through now', said, now?.closedThrough, {
        is: 'the books are closed through',
        none: 'the books are not closed',
      })
    : day('Current books start', said, now?.booksStart, {
        is: 'these books start on',
        none: 'these books have no first day yet',
      });
}
