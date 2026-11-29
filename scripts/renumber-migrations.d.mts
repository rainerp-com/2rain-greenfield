export declare const MIGRATION_DIRECTORY: 'db/migrations';
export declare const SNAPSHOTS: readonly string[];
export interface MigrationRename {
  readonly from: string;
  readonly to: string;
}
export declare function planMigrationRenumber(options: {
  root: string;
  base: string;
}): { fresh: string[]; renames: MigrationRename[] };
export declare function renumberMigrations(options: {
  root: string;
  base: string;
  check?: boolean;
}): {
  lines: string[];
  owed: boolean;
  plan: { fresh: string[]; renames: MigrationRename[] };
};
