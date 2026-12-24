<script lang="ts">
  import { flushSync } from "svelte";
  import Digits from "./Digits.svelte";

  // A number that becomes a field when tapped (UX.md §6: "tap the number to
  // type it"). Enter or leaving it applies; Esc leaves it as it was.
  let { text, unit = "", value, label, ontype, big = false }: {
    /** What is shown: "132", "30 m", "Piso 3". */
    text: string;
    /** A small unit after the number. */
    unit?: string;
    /** The number the field starts with, in the shown unit. */
    value: number;
    label: string;
    ontype: (value: number) => void;
    big?: boolean;
  } = $props();

  let typing = $state(false);
  let field: HTMLInputElement | undefined = $state();
  function open() {
    flushSync(() => (typing = true));
    field?.focus();
    field?.select();
  }
  function close(apply: boolean) {
    if (!typing) return;
    const n = field?.valueAsNumber;
    typing = false;
    if (apply && n !== undefined && Number.isFinite(n) && n !== value) ontype(n);
  }
</script>

{#if typing}
  <input bind:this={field} class:big type="number" inputmode="decimal" step="any" {value} aria-label={label}
    onblur={() => close(true)}
    onkeydown={(e) => { if (e.key === "Enter") close(true); else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(false); } }} />
{:else}
  <button type="button" class:big aria-label={`${label}: ${text}${unit ? ` ${unit}` : ""}. Escribir`} title="Tocar para escribir" onclick={open}><Digits {text} />{#if unit}<small>{unit}</small>{/if}</button>
{/if}

<style>
  button, input { min-height: 44px; min-width: 62px; padding: 0; border: 0; border-radius: 4px; background: none; font-size: 17px; font-weight: 700; text-align: center; white-space: nowrap; }
  .big { min-width: 74px; font-size: 26px; }
  small { margin-left: 4px; font-size: 14px; font-weight: 600; }
  input { width: 66px; border: 2.5px solid var(--street-ink); background: var(--street-sign); appearance: textfield; -moz-appearance: textfield; }
  input.big { width: 84px; }
  input::-webkit-outer-spin-button, input::-webkit-inner-spin-button { appearance: none; margin: 0; }
  @media (hover: hover) { button:hover { text-decoration: underline; text-underline-offset: 4px; } }
</style>
