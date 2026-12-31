/** An approval that is not recorded, and why. */
export class ReleaseApprovalError extends Error {
  override readonly name = 'ReleaseApprovalError';

  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
