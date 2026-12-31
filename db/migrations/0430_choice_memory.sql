-- CHOICE-MEMORY-1: the newest changes of a record type, in the order they were stored.
--
-- What was chosen before in a field is counted over the stored records. Where very many of them are
-- the same, the newest changes of the type are walked back until one of them is found; this index
-- gives them in that order. Every accepted change writes one row more to it, whether or not a company
-- uses the memory. No table, function, role, right or grant.

CREATE INDEX trust_business_change_documents_newest_idx
  ON platform.trust_business_change_documents (tenant_id, environment_id, record_type, stored_order DESC);
