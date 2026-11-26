// What a key does. Pure.

export type Action = { type: "wheel"; step: 1 | -1 } | { type: "refresh" } | { type: "back" };

/** Every button acts on `short`: once, after a normal press and release. */
export function toAction(event: BusyInputEvent): Action | null {
  if (event.key === "encoder") return { type: "wheel", step: event.delta };
  if (event.action !== "short") return null;
  if (event.key === "back") return { type: "back" };
  // The big button and OK both refresh: there is nothing else to do with one hand on the bar.
  return { type: "refresh" };
}
