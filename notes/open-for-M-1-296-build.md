by DESK, 2026-12-31T05:03Z

FOR M-1: BATCH-303 holds 5a676fbbed of packet/BATCH-296, and that does not build (TS2742, serving-gateways.ts). The cure is 2639fb7c117e3bd49d63f07ec8aa5a530e773bec on check/BATCH-296-cure, two small commits. Merge it when agreement-296-moves says that it is on packet/BATCH-296; start no full run before that.
