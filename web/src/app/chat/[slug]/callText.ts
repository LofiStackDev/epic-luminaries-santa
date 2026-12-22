// Words about calls. Kept apart from useCall.ts, which loads the voice library.

/** Why a call is over. */
export type CallEnd = "hung-up" | "time-up" | "cut-off" | "no-mic" | "no-answer" | "no-reconnect";

/** True when the visitor didn't get the call they asked for. */
export const callFailed = (why: CallEnd) => why !== "hung-up" && why !== "time-up";

/** What to tell the visitor in the text chat, or on the start screen. */
export function endNote(why: CallEnd, first: string): string {
  switch (why) {
    case "hung-up":
      return `Your call with ${first} has ended. You can keep chatting here.`;
    case "time-up":
      return `Your time with ${first} is up. You can keep chatting here.`;
    case "cut-off":
      return `The call with ${first} was cut off. You can keep typing here.`;
    case "no-mic":
      return `${first} can't hear you. Allow the microphone for this site and call again, or type instead.`;
    case "no-answer":
      return `${first}'s line is busy or not working right now. Try again in a minute, or type instead.`;
    case "no-reconnect":
      return `The call with ${first} didn't reconnect. You can keep typing here.`;
  }
}

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export const STATE_LABEL = { ringing: "Ringing", listening: "Listening", speaking: "Speaking", paused: "Paused" };
