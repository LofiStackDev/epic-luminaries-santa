"use client";

import dynamic from "next/dynamic";
import type { ComponentType } from "react";
import type { PersonaView } from "@/lib/appearance";

// A theme is a whole page for a persona: intro, call and text chat. The words,
// clips and voice still come from the persona, so many personas can share one.
// Personas pick a theme by name in persona.json. Without one they get the
// default look in app/chat/[slug]/ChatClient.tsx.
type Theme = { Page: ComponentType<{ persona: PersonaView }> };

const THEMES: Record<string, Theme> = {
  christmas: { Page: dynamic(() => import("./christmas/ChristmasPage")) },
};

export const getTheme = (name?: string): Theme | undefined =>
  name && Object.hasOwn(THEMES, name) ? THEMES[name] : undefined;
