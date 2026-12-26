/**
 * LINK-SET-LATER S3: the Customize change the tests make. Apart from the world
 * they run in, so a unit test that reads it starts no database.
 */
import { NS } from './part-pairs-company.js';

type Json = Record<string, unknown>;
/** "May be changed later", as the Customize form saves it. */
export const mayChange = (
  type: string,
  links: readonly string[],
  more: Json = {},
) => ({
  kind: 'declareLinkLater',
  entity: `${NS}:entity.${type}`,
  links: links.map((link) => `${NS}:relation.${type}_${link}`),
  change: 'yes',
  ...more,
});
