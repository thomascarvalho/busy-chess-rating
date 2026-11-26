// The settings described by appmeta/settings.json. Pure: reading them from the device is main.ts's job.

import { CONTROLS, type Control, type Site } from "./sources.ts";

/** Must match "version" in appmeta/settings.json. */
export const SETTINGS_VERSION = 2;

export interface Settings {
  site: Site;
  username: string;
  /** The time control the app opens on. */
  control: Control;
  /** The username on the front's top line. */
  showName: boolean;
  /** The site on the front's top line. */
  showSite: boolean;
  sound: boolean;
}

/** Mirrors the "default" of every field in appmeta/settings.json; used when the device has no settings to give. */
export const DEFAULTS: Settings = {
  site: "lichess",
  username: "DrNykterstein",
  control: "blitz",
  showName: true,
  showSite: false,
  sound: true,
};

/** Same bound as "max_length" in appmeta/settings.json. */
export const USERNAME_MAX = 30;

export const SITES: readonly Site[] = ["lichess", "chesscom"];

function readEnum<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
  return typeof value === "string" && (options as readonly string[]).includes(value) ? (value as T) : fallback;
}

function readBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

/** Spaces around a pasted name are dropped; an empty name falls back to the default. */
function readUsername(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const name = value.trim().slice(0, USERNAME_MAX);
  return name.length > 0 ? name : fallback;
}

/** Reads the stored values; anything missing or of the wrong type falls back to its default. */
export function readSettings(values: Record<string, unknown> | null | undefined): Settings {
  const stored = values ?? {};

  return {
    site: readEnum(stored["site"], SITES, DEFAULTS.site),
    username: readUsername(stored["username"], DEFAULTS.username),
    control: readEnum(stored["control"], CONTROLS, DEFAULTS.control),
    showName: readBoolean(stored["show_name"], DEFAULTS.showName),
    showSite: readBoolean(stored["show_site"], DEFAULTS.showSite),
    sound: readBoolean(stored["sound"], DEFAULTS.sound),
  };
}
