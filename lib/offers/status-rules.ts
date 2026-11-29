export type OfferStatus = "Offered" | "Accepted" | "Declined" | "Withdrawn" | "Joined";
export type VerificationStatus = "Verified" | "Pending Verification" | "Rejected" | "Expired";

/** Checks whether a candidate can transition an offer to the target status. */
export function canCandidateChangeOfferStatus(params: {
  currentStatus: OfferStatus;
  verificationStatus: VerificationStatus;
  targetStatus: "Accepted" | "Declined";
  expiresOn: string | null;
  now?: Date;
}): { allowed: true } | { allowed: false; reason: string } {
  if (params.currentStatus !== "Offered") {
    return {
      allowed: false,
      reason: `Offer is already ${params.currentStatus} and cannot be changed.`,
    };
  }
  if (params.verificationStatus === "Expired") {
    return { allowed: false, reason: "This offer has expired." };
  }
  if (params.expiresOn) {
    const now = params.now ?? new Date();
    const todayIso = now.toISOString().slice(0, 10);
    if (params.expiresOn < todayIso) {
      return { allowed: false, reason: "This offer has passed its expiry date." };
    }
  }
  return { allowed: true };
}

/** Checks whether an issuer company can transition an offer to Withdrawn or Joined. */
export function canCompanyChangeOfferStatus(params: {
  currentStatus: OfferStatus;
  targetStatus: "Withdrawn" | "Joined";
  reason?: string;
}): { allowed: true } | { allowed: false; reason: string } {
  if (params.targetStatus === "Withdrawn") {
    if (params.currentStatus === "Withdrawn") {
      return { allowed: false, reason: "Offer is already withdrawn." };
    }
    if (!params.reason || params.reason.trim().length < 3) {
      return { allowed: false, reason: "A reason is required to withdraw an offer." };
    }
    return { allowed: true };
  }

  if (params.currentStatus !== "Accepted") {
    return {
      allowed: false,
      reason: "Only an Accepted offer can be marked Joined.",
    };
  }
  return { allowed: true };
}
