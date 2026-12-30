/** As plain data. A ready list with buttons brings new names for them each time
 * the offers are read; they are told by their order here, the same on both. */
export const plainOffers = (value: unknown) => {
  const order = new Map<string, string>();
  const text = JSON.stringify(value).replace(
    /(:action\.custom_|"revisionId":")([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})/gu,
    (_, before: string, id: string) => {
      if (!order.has(id)) order.set(id, `new-${String(order.size + 1)}`);
      return before + order.get(id)!;
    },
  );
  return JSON.parse(text) as unknown;
};
