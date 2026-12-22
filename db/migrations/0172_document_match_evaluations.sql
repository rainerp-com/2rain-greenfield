-- An explanation of a preview, never an approval, stock claim or posting.
-- The proposal can precede publication. release_id identifies the installed
-- source definitions used for the read, not a published charge operation.
CREATE TABLE platform.document_match_evaluations (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  evaluation_id uuid NOT NULL DEFAULT gen_random_uuid(),
  release_id uuid NOT NULL,
  entity_id text NOT NULL CHECK (entity_id <> ''),
  record_id uuid NOT NULL,
  record_revision bigint NOT NULL CHECK (record_revision > 0),
  match_id text NOT NULL CHECK (match_id <> ''),
  match_version integer NOT NULL CHECK (match_version > 0),
  setting_id text NOT NULL CHECK (setting_id <> ''),
  tolerance_revision bigint NOT NULL CHECK (tolerance_revision >= 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  minor_scale integer NOT NULL CHECK (minor_scale BETWEEN 0 AND 6),
  charged_minor bigint NOT NULL CHECK (charged_minor >= 0),
  expected_minor bigint NOT NULL CHECK (expected_minor >= 0),
  total_variance_minor bigint NOT NULL CHECK (total_variance_minor = charged_minor - expected_minor),
  outcome text NOT NULL CHECK (outcome IN ('within','held')),
  variance_digest text NOT NULL CHECK (variance_digest ~ '^[a-f0-9]{64}$'),
  lines jsonb NOT NULL CHECK (jsonb_typeof(lines)='array' AND jsonb_array_length(lines)>0),
  document_held jsonb NOT NULL CHECK (jsonb_typeof(document_held)='array'),
  principal_id uuid NOT NULL,
  evaluated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, company_id, evaluation_id),
  FOREIGN KEY (tenant_id, environment_id, company_id)
    REFERENCES platform.ledger_companies (tenant_id, environment_id, company_id),
  FOREIGN KEY (tenant_id, environment_id, release_id)
    REFERENCES platform.tenant_releases (tenant_id, environment_id, release_id)
);
CREATE INDEX document_match_evaluations_record
  ON platform.document_match_evaluations
    (tenant_id, environment_id, company_id, entity_id, record_id, record_revision);
ALTER TABLE platform.document_match_evaluations ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.document_match_evaluations FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.document_match_evaluations FROM PUBLIC, north_star_runtime;

CREATE FUNCTION north_star_internal.document_match_evaluation_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'DOCUMENT_MATCH_EVALUATION_IMMUTABLE' USING ERRCODE='55000'; END $$;
REVOKE ALL ON FUNCTION north_star_internal.document_match_evaluation_immutable() FROM PUBLIC;
CREATE TRIGGER document_match_evaluation_immutable BEFORE UPDATE OR DELETE OR TRUNCATE
  ON platform.document_match_evaluations FOR EACH STATEMENT
  EXECUTE FUNCTION north_star_internal.document_match_evaluation_immutable();
