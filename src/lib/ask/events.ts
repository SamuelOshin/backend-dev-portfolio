// Window events that let any part of the page talk to the docked Ask console.

export const OPEN_ASK_EVENT = "ask:open";
export const ASK_STATE_EVENT = "ask:state";
// Opens a game in the arcade; detail is the game id.
export const OPEN_ARCADE_EVENT = "arcade:open";

export type AskState = "idle" | "thinking" | "answering";

/** Expand the dock. With a prefill, the console runs that question straight away. */
export function openAsk(prefill?: string): void {
  window.dispatchEvent(new CustomEvent<string | undefined>(OPEN_ASK_EVENT, { detail: prefill }));
}

/** Broadcast what the guide is doing, for the background and anything else that reacts to it. */
export function emitAskState(s: AskState): void {
  window.dispatchEvent(new CustomEvent<AskState>(ASK_STATE_EVENT, { detail: s }));
}
