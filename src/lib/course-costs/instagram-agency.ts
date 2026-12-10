import type { InstagramAgencyCostDetails } from "./types";

export const INSTAGRAM_AGENCY_UNIT_PRICE = 82_500;
export const INSTAGRAM_AGENCY_DEFAULT_QUANTITY = 40;

export function instagramAgencyCost(quantity: number) {
  const calculationDetails: InstagramAgencyCostDetails = { kind: "INSTAGRAM_AGENCY", version: 1, quantity };
  return { calculationDetails, grossAmount: quantity * INSTAGRAM_AGENCY_UNIT_PRICE };
}
