/**
 * SALES-TAX-T1: each refusal of the tax catalog in a sentence a person can act
 * on. `detail` is what the database adds: the day of a bill (YYYY-MM-DD) or
 * the name a tax already has. A reason without words here says only that it did
 * not work, never the reason's internal name.
 */
const onBill = (detail: string) =>
  detail === '' ? 'An issued bill' : `A bill dated ${detail}`;

const WORDS: Readonly<Record<string, (detail: string) => string>> =
  Object.freeze({
    'tax.writeDenied': () =>
      "You may not change this tax setting. A tax number needs the right to set up that company's accounts. Rates, taxes and places are shared by all your companies, so they need that right for all of them at once. Ask the person who sets up your accounts.",
    'tax.readUnavailable': () =>
      'You may not see the tax settings of this company. Ask the person who sets up your accounts.',
    'tax.versionBeforeAssessed': (detail) =>
      `${onBill(detail)} already uses this tax code. Choose a later day.`,
    'tax.secondName': (detail) =>
      detail === ''
        ? 'This tax already has another name. Use that name, or correct it first.'
        : `This tax is already named "${detail}". Use that name, or correct it first.`,
    'tax.taxNameTaken': () =>
      'This place already has a tax with this name. Use that tax, or give this one another name.',
    'tax.taxTwice': () => 'The same tax is in this code twice. Take one out.',
    'tax.nameOnBill': (detail) =>
      `${onBill(detail)} carries this tax name, so it can no longer be corrected. Enter a new tax instead.`,
    'tax.numberOnBill': (detail) =>
      `${onBill(detail)} carries this tax number, so it can no longer be corrected. End it on a day, and enter the right number from that day.`,
    'tax.placeOnBill': (detail) =>
      `${onBill(detail)} carries this place, so its name can no longer be corrected. Enter a new place, and its taxes with it, instead.`,
    'tax.placeNameTaken': () =>
      'There is already a place with this name. Use that one.',
    'tax.placeUnknown': () => 'This place is not in the list. Enter it first.',
    'tax.componentJurisdiction': () =>
      'This tax already belongs to another place. Enter it as a new tax.',
    'tax.nothingToCorrect': () =>
      'Nothing was changed: it is no longer there, or it already reads so.',
    'tax.changedSinceReview': () =>
      'Somebody else changed this after you looked at it. Look at it again, then confirm.',
    'tax.reviewUnavailable': () =>
      'This was already confirmed, or it is not yours to confirm. Look at the settings again.',
    'tax.staleRelease': () =>
      'The application was updated in the meantime. Look at the change again, then confirm.',
    'tax.registrationOverlap': () =>
      'This company already has a tax number for this place on some of these days. End that one first.',
    'tax.registrationNotOpen': () =>
      'This tax number already has a last day, or it is no longer there.',
    'tax.registrationEndBeforeAssessed': () =>
      'A supplier bill dated on or after that day claims tax back under this number. Choose a later day.',
    'tax.companyUnavailable': () =>
      'This company is not an active company of yours.',
    'tax.versionRequired': () =>
      'A new tax code needs its taxes and the day they start.',
    'tax.invalidCode': () =>
      'Check the tax code: a short code in capital letters and digits, a name, and a start day.',
    'tax.invalidComponent': () =>
      'Check the taxes: each needs a name, a place, a rate and the share claimed back, both from 0 to 100.',
    'tax.invalidRule': () =>
      'Check the rule: the kind of line, a place, a first day, and a tax code or “no answer”.',
    'tax.ruleCodeUnknown': () =>
      'This tax code is not in the list, or it is no longer used. Choose another one.',
    'tax.proofOverlap': () =>
      'This customer already has a proof for this tax on some of these days. End that one first.',
    'tax.proofNotOpen': () =>
      'This proof already ends on that day or before it, or it is no longer there.',
    'tax.customerUnavailable': () =>
      'This customer is not in the list of this company any more.',
    'tax.taxUnknown': () => 'This tax is not in the list. Enter it first.',
    'tax.invalidProof': () =>
      'Check the proof: a customer, a tax, the number or paper in one line of 200 signs at most, a first day, and a last day that is not before it if there is one.',
    'tax.invalidPlace': () => 'Enter a name for the place.',
    'tax.invalidRegistration': () =>
      'Check the tax number: a number, a place and a first day, and a last day after it if there is one.',
  });

export function taxRefusalSentence(reason: string, detail = ''): string {
  return WORDS[reason]?.(detail) ?? 'The tax settings were not changed.';
}
