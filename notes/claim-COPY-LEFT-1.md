by COPY-LEFT-1, 2027-01-01T00:07Z

Branch packet/COPY-LEFT-1, from packet/BATCH-307 (67912e75b1). Three things: a make-record button that copies only what is left where "have" is a worked-out total; stage + make-record button in one change set (CANON_STATE_FIELD_COLLISION); a worked-out value on a type that has records.
Files I expect to change: customization/src/apply (document generation, computed values, lifecycle), canonical-model/src/normalize.ts near the state field check, the generation part of postgres-provider, customization-service.ts and release-activation-service.ts at CUSTOMIZE_COMPUTED_VALUE_ON_RECORDS. NEXT-STEP-1 has apply/lifecycle.ts (next) and surface-runtime.ts: I keep out of those lines.
