/**
 * COVERAGE-RECURSION-1: a small language with the shapes the coverage walk
 * must treat exactly. `Term` and `Condition` are mutually recursive (a
 * calculation language); `Shape` is NOT recursive although one member's slot
 * holds a sibling member of the same union; `mode` is a plain closed choice.
 * test/unit/language-coverage-recursion.test.ts pins every obligation this
 * language owes in decided-obligations.json.
 */
export type Comparison = 'equal' | 'lessThan';

export type Condition =
  | {
      readonly kind: 'compare';
      readonly operator: Comparison;
      readonly left: Term;
      readonly right: Term;
    }
  | {
      readonly kind: 'all' | 'any';
      readonly terms: readonly Condition[];
    };

export type Term =
  | { readonly kind: 'literal'; readonly value: string }
  | { readonly kind: 'add'; readonly left: Term; readonly right: Term }
  | {
      readonly kind: 'round';
      readonly operand: Term;
      readonly rounding: 'halfEven' | 'floor';
    }
  | {
      readonly kind: 'conditional';
      readonly when: Condition;
      readonly then: Term;
      readonly else: Term;
      readonly fallback?: Term;
    };

export type Reference = {
  readonly kind: 'reference';
  readonly target: 'entity' | 'field';
};

export type Shape =
  | {
      readonly kind: 'box';
      readonly inner: Reference;
      readonly size?: 'small' | 'large';
    }
  | Reference;

export type VersionedAuthoredApplicationPackage = {
  readonly calculations: readonly {
    readonly expression: Term;
  }[];
  readonly shapes: readonly Shape[];
  readonly mode: 'draft' | 'final';
};
