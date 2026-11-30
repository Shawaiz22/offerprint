"use server";

import { candidateOfferFlagAction, candidateOfferStatusAction } from "@/server/actions/offers-candidate";
import { companyOfferStatusAction } from "@/server/actions/offers-company";

/** Form-compatible wrapper: the page's forms need an action that returns nothing. */
export async function submitCandidateStatus(formData: FormData): Promise<void> {
  await candidateOfferStatusAction(formData);
}

/** Form-compatible wrapper for the candidate's "not me" and "details wrong" flags. */
export async function submitCandidateFlag(formData: FormData): Promise<void> {
  await candidateOfferFlagAction(formData);
}

/** Form-compatible wrapper for the company's joined and withdrawn updates. */
export async function submitCompanyStatus(formData: FormData): Promise<void> {
  await companyOfferStatusAction(formData);
}
