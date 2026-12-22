// Call limits, shared by the page, the token route and the agent setup script.
// ElevenLabs enforces CALL_SECONDS on every conversation, whatever the page does.
export const CALL_SECONDS = 120;
/** Hang up after this many seconds without the caller saying anything. */
export const SILENCE_SECONDS = 30;
/** What ElevenLabs charges for a call, for cost estimates. */
export const USD_PER_MINUTE = 0.08;

/** How much of the page's earlier conversation a call takes along. */
export const HISTORY_MAX = 60; // messages
export const HISTORY_CHARS = 1000; // per message

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
