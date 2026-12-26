/** The key goes to a field someone is writing in, and is not a shortcut. A slider has nothing to write. */
export const isTyping = (event: Event) => (event.target as Element).closest?.("input:not([type=range]), textarea, select, [contenteditable]") != null;
