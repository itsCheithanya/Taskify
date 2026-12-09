import type { Preferences } from "./types";

export type PrefsInput = Omit<Preferences, "push" | "urgent" | "muted_projects"> & {
  push: boolean;
  urgent: boolean;
  muted_projects: string[];
};
export function prefsInput(prefs: Preferences): PrefsInput {
  return {
    ...prefs,
    push: !!prefs.push,
    urgent: !!prefs.urgent,
    muted_projects: JSON.parse(prefs.muted_projects) as string[],
  };
}
