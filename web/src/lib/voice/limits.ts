// Call limits, shared by the page, the token route and the agent setup script.
// ElevenLabs enforces CALL_SECONDS on every conversation, whatever the page does.
export const CALL_SECONDS = 120;
/** From here on answers are short and say that the time is nearly up. */
export const WARN_SECONDS = 40;
/** From here on there is only time for a few words of goodbye. */
export const BYE_SECONDS = 20;
/** Sent by the page, not said by the caller: tell a quiet caller about the time. */
export const TIME_CUE = "[time check]";
/** Hang up after this many seconds without the caller saying anything. */
export const SILENCE_SECONDS = 30;
/** What ElevenLabs charges for a call, for cost estimates. */
export const USD_PER_MINUTE = 0.08;

/** How much of the page's earlier conversation a call takes along. */
export const HISTORY_MAX = 60; // messages
export const HISTORY_CHARS = 1000; // per message

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
