/**
 * The PostgreSQL container of a test file, and its word that programs of a
 * company run in its own process. A browser suite takes `postgres-container.js`
 * instead: Playwright cannot load a package from here, and needs none of this,
 * for the local demo it starts says it itself.
 */
import './use-books-design.js';
import './company-code-here.js';

export {
  classifyEphemeralPostgresContainerState,
  inspectEphemeralPostgresContainer,
  isEphemeralPostgresReadyInsideContainer,
  LINEAGE_INSTALL_VOLUME,
  postgresTestImage,
  removeEphemeralPostgresContainer,
  startTestPostgres,
  waitUntilReady,
  withEphemeralPostgres,
  type EphemeralPostgres,
  type EphemeralPostgresOptions,
  type EphemeralPostgresReadinessOptions,
} from './postgres-container.js';
