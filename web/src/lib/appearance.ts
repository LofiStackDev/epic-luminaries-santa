// How a persona's page looks. This is data (persona.json "appearance", stored in
// personas.appearance), and every field is optional: a persona without it gets
// the default look and copy built from its name.
export type Appearance = {
  /** A theme from src/themes. Unknown or missing means the default look. */
  theme?: string;
  /** Short label beside the logo. */
  tag?: string;
  /** Line with the live dot above the headline. */
  status?: string;
  /** Headline in two parts; the second is set in the accent style. */
  headline?: [string, string];
  lede?: string;
  role?: string;
  epithet?: string;
  quote?: string;
  /** Small print under the call form. */
  note?: string;
  /** The greeting for a visitor who gave a first name; {name} is filled in. */
  hello?: string;
  /** Spoken when a call goes on after the caller left an email address. */
  resume?: string;
  /** After a call, on the way to the wishlist; the second part is set in the accent style. */
  farewell?: [string, string];
  /** File names in content/<slug>/media, or full URLs. */
  media?: { poster?: string; wave?: string; idle?: string; talk?: string };
};

export type PersonaView = {
  slug: string;
  name: string;
  era: string | null;
  greeting: string;
  suggestedQuestions: string[];
  hasVoice: boolean;
  multilingual: boolean;
  appearance: Appearance;
};

export const firstName = (name: string) => name.split(" ")[0];

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
