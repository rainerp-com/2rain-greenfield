/** "1,025.00", "7": the digits as they were read, in groups of three. */
export const figureText = (value: string): string => {
  const [whole = '', fraction] = value.split('.');
  return `${whole.replace(/\B(?=(\d{3})+$)/gu, ',')}${fraction ? `.${fraction}` : ''}`;
};
