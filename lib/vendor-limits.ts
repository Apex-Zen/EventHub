// Public Vendor limits only. Both browser code and API handlers import this module.
// Supabase range endpoints are inclusive, so the last index is offset + size - 1.
export const QUERY_PAGE_SIZE = 100;
export const PORTFOLIO_PAGE_SIZE = 24;

// Migration 020 counts Unicode code points and caps read receipts separately.
export const CHAT_PAGE_SIZE = 50;
export const MAX_CHAT_PAGE_SIZE = 100;
export const MAX_READ_IDS = 100;
export const MAX_MESSAGE_LENGTH = 2_000;

// Migration 021 checks the entire accuracy circle against the venue radius.
export const MAX_ACCURACY_METERS = 50;

// Migrations 015 and 017 also enforce these limits inside the write RPCs.
export const MAX_REASON_LENGTH = 500;
export const MAX_RULE_NAME_LENGTH = 200;
export const MAX_INCREASE_PERCENT = 999_999.99;
export const MAX_DECREASE_PERCENT = 100;

export const MIN_BUSINESS_NAME_LENGTH = 2;
export const MAX_PROFILE_NAME_LENGTH = 120;
export const MAX_DISTRICT_LENGTH = 80;
export const MAX_DESCRIPTION_LENGTH = 600;
export const MAX_SERVICE_NAME_LENGTH = 120;
export const MAX_DURATION_LENGTH = 80;
export const MAX_SERVICE_PRICE = 9_999_999_999.99;

export const MAX_INPUT_BYTES = 10 * 1024 * 1024;
export const MAX_OUTPUT_BYTES = 1_000_000;
export const MAX_DECODED_PIXELS = 16_000_000;
export const AVATAR_SIDE = 512;
export const PORTFOLIO_SIDE = 1_280;

// Refresh before the server's 15-minute signed URLs expire.
export const IMAGE_REFRESH_MS = 10 * 60_000;
export const TOAST_DURATION_MS = 3_000;
