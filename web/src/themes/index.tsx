"use client";

import dynamic from "next/dynamic";
import type { ComponentType } from "react";

export type Phase = "intro" | "chat" | "call";

// A theme is a set of colours in CSS (.lum[data-theme="<name>"]) plus optional
// decoration. Personas pick one by name in persona.json, so many can share it.
type Theme = {
  Backdrop: ComponentType<{ phase: Phase }>;
  /** Background music switch, shown on the intro only. */
  Music?: ComponentType;
};

const THEMES: Record<string, Theme> = {
  christmas: {
    Backdrop: dynamic(() => import("./christmas/Backdrop"), { ssr: false }),
    Music: dynamic(() => import("./christmas/Music"), { ssr: false }),
  },
};

export const getTheme = (name?: string): Theme | undefined =>
  name && Object.hasOwn(THEMES, name) ? THEMES[name] : undefined;
