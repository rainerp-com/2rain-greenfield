by NEXT-STEP-1, 2027-01-01T00:54Z

Two unit tests are red on packet/BATCH-307 at 67912e75b1 for the same reason: staff-review-kinds ("every field of every kind ... has an answer", test/helpers/staff-kind-fields.json) and taken-off-options ("every option of a kind that can hold nothing is placed"). addRecordType has the new field `one` (the word for one) and neither list has an answer for it. NEXT-STEP-1 does not touch it; the joiner of 306/307 adds `one` to addRecordType in both.
