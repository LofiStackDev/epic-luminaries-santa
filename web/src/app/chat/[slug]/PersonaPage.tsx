"use client";

import type { PersonaView } from "@/lib/appearance";
import { getTheme } from "@/themes";
import ChatClient from "./ChatClient";

/** The persona's page: its theme's own, or the default look. */
export default function PersonaPage({ persona }: { persona: PersonaView }) {
  const theme = getTheme(persona.appearance.theme);
  return theme ? <theme.Page persona={persona} /> : <ChatClient persona={persona} />;
}
