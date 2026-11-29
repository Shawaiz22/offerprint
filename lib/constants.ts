/** Minimum group size for transparency aggregates (k-anonymity). */
export const K_ANONYMITY_MIN = 3;

/** Maximum allowed upload size in bytes (2 MiB). */
export const MAX_UPLOAD_BYTES = 2_097_152;

/** Default batch undo window in minutes. */
export const UNDO_WINDOW_DEFAULT_MIN = 10;

/** Minimum configurable batch undo window in minutes. */
export const UNDO_WINDOW_MIN = 5;

/** Maximum configurable batch undo window in minutes. */
export const UNDO_WINDOW_MAX = 60;

/** Default consent grant duration in days. */
export const CONSENT_DEFAULT_DAYS = 7;

/** Maximum consent grant duration in days. */
export const CONSENT_MAX_DAYS = 30;

/** Days given to respond to a fraud case. */
export const RESPONSE_WINDOW_DAYS = 7;

/** Days allowed to file an appeal after a case decision. */
export const APPEAL_WINDOW_DAYS = 14;

/** Days before an unsubmitted organization claim expires. */
export const CLAIM_EXPIRY_DAYS = 14;

/** Grace period in days before scheduled account deletion executes. */
export const DELETION_GRACE_DAYS = 7;

/** Days before sending a verification reminder to an organization. */
export const REMINDER_AFTER_DAYS = 3;

/** Maximum verification reminders sent per request. */
export const MAX_REMINDERS = 3;

/** Maximum rows allowed in a single CSV bulk offer batch. */
export const MAX_CSV_ROWS = 200;

/** Email OTP validity window in minutes. */
export const OTP_TTL_MIN = 10;

/** Maximum failed OTP verification attempts before locking. */
export const OTP_MAX_ATTEMPTS = 5;

/** Minimum cooldown in seconds before resending an OTP. */
export const OTP_RESEND_SECONDS = 60;

/** Minimum verified offers for a role before CTC outlier checks run. */
export const CTC_OUTLIER_MIN_POINTS = 5;

/** Maximum tool-calling rounds for the AI case assistant. */
export const MAX_AI_TOOL_ROUNDS = 5;

/** Default page size for paginated lists. */
export const PAGE_SIZE = 20;
