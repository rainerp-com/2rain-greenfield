/**
 * STARTER-INSTALL-1: the Starter app panel on Customize. It lists a
 * starter's steps with where each one is, and offers the next step's form:
 * its names and number prefix only. Saving, sending and approving are the
 * Builder's own; the server makes every other choice from the starter. The
 * panel is drawn by the component registry, Today's link by the launcher.
 */
import type { StarterNames } from '@north-star/customization';

export interface StarterScreen {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly steps: readonly {
    readonly id: string;
    readonly about: string;
    readonly state:
      | 'closed'
      | 'open'
      | 'saved'
      | 'waiting'
      | 'decision'
      | 'refused'
      | 'passed'
      | 'live';
    readonly names: StarterNames;
    readonly secondLabel?: string;
    readonly reason?: string;
  }[];
  /** STARTER-2: steps that are not open in the signed-in Builder. */
  readonly closed?: readonly {
    readonly name: string;
    readonly about: string;
  }[];
}

/** The step a request asks for, with the names the person gave it. */
export type StarterRequest = { readonly step: string } & StarterNames;

/** The way from Today to the starter app of an app nothing is entered in. */
export interface StarterInvitation {
  readonly label: string;
  readonly live: number;
  readonly total: number;
  readonly href: string;
  /** No record of the type it is installed from exists yet; `href` adds one. */
  readonly first?: string;
}
