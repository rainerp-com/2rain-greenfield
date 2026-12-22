/**
 * MENU-VISIBILITY-1: the private staff web types of the Menu panel in the
 * signed-in Builder. The provider rebuilds the change from the active release
 * on every request; the web host carries only the ticked lists, the display
 * it returns and its save token.
 */

/** The lists a staff member ticks. Never a change, grant or actor. */
export interface StaffMenuChoice {
  readonly hide: readonly string[];
  readonly show: readonly string[];
}

/** A list in the menu or hidden from it, with the queues that open it. */
export interface StaffMenuList {
  readonly surfaceId: string;
  readonly label: string;
  readonly group?: string;
  readonly queues: readonly string[];
}

export interface StaffMenuLists {
  readonly shown: readonly StaffMenuList[];
  readonly hidden: readonly StaffMenuList[];
}

export interface StaffMenuTerms {
  readonly hide: readonly StaffMenuList[];
  readonly show: readonly StaffMenuList[];
}

/** The provider's answer for one signed-in Builder request. */
export type StaffMenuResult =
  | {
      readonly status: 'ready';
      readonly menu: StaffMenuLists;
      /** A saved choice (Builder or AI drafter) the form reopens with. */
      readonly saved?: StaffMenuChoice;
    }
  | {
      readonly status: 'invalid';
      readonly menu: StaffMenuLists;
      readonly message: string;
    }
  | {
      readonly status: 'preview';
      readonly menu: StaffMenuLists;
      readonly terms: StaffMenuTerms;
      readonly draft?: {
        readonly token: string;
        save(token: string): Promise<
          | 'saved'
          | 'reused'
          | 'stale'
          | 'refused'
          | {
              readonly status: 'saved' | 'reused';
              readonly reviewToken: string;
            }
          | { readonly status: 'saved' | 'reused'; readonly withheld: string }
          | { readonly status: 'notSent'; readonly message: string }
        >;
        submit?(
          token: string,
        ): Promise<
          | 'submitted'
          | 'stale'
          | 'refused'
          | { readonly status: 'notSent'; readonly message: string }
        >;
      };
    };

/** What the Builder renders: the lists, and for a request its preview. */
export interface StaffMenuScreen {
  readonly menu: StaffMenuLists;
  readonly request?: StaffMenuChoice;
  readonly saved?: StaffMenuChoice;
  readonly terms?: StaffMenuTerms;
  /** Why a choice was refused, in the change's own words. */
  readonly refusal?: string;
  /**
   * How many records each previewed list holds in the company being viewed;
   * null when that could not be read.
   */
  readonly counts?: ReadonlyMap<string, number | null>;
  readonly offer?: string;
}
