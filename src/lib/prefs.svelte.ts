// Compatibility edge for existing UI imports; the preference state and its
// storage live in state/prefs.svelte.ts (ARCHITECTURE.md §5.5).
export { prefs, setControls, type ControlStyle } from "../state/prefs.svelte.ts";
