import { resolve } from 'node:path';

import {
  narrowAcknowledgementToDeclared,
  readUnboundPermissionAcknowledgementFor,
} from '../../apps/web/scripts/unbound-permission-acknowledgement.js';

/**
 * The acknowledgement of a first-party base, narrowed to the permissions it
 * declares, as the release build narrows it. A base recorded while the
 * built-in orders stood declares permissions the shipped app no longer has;
 * the design frozen with them still acknowledges those.
 */
export function acknowledgementFor(
  permissionIds: Iterable<string>,
  packageId = 'northstar.app:package.application',
) {
  const declared = new Set(permissionIds);
  const read = (release: string) =>
    readUnboundPermissionAcknowledgementFor(
      resolve(release, 'app.authored.json'),
      packageId,
    );
  // What the shipped app knows, and beside it what only the frozen design does.
  const shipped = read('apps/web/release');
  const frozen = read('test/fixtures/orders-design');
  const known = new Set(shipped.entries.map((entry) => entry.permissionId));
  const bound = new Set(
    shipped.evaluatorBindings?.map(({ permissionId }) => permissionId),
  );
  return narrowAcknowledgementToDeclared(
    [...declared].every((id) => known.has(id))
      ? shipped
      : {
          ...shipped,
          entries: [
            ...shipped.entries,
            ...frozen.entries.filter(
              ({ permissionId }) => !known.has(permissionId),
            ),
          ],
          evaluatorBindings: [
            ...(shipped.evaluatorBindings ?? []),
            ...(frozen.evaluatorBindings ?? []).filter(
              ({ permissionId }) => !bound.has(permissionId),
            ),
          ],
        },
    declared,
  );
}
