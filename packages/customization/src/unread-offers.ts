/**
 * APP-SIZE-1: how often a list of what Customize offers could not be read in
 * this process. A list that fails is left out, so that the rest of the page
 * still opens; whoever keeps the offers of a live design keeps none that were
 * read with such a gap (`readOffers`).
 */
let unread = 0;
export const noteUnreadOffer = (): void => {
  unread += 1;
};
export const unreadOffers = (): number => unread;
