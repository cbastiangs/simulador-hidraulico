<script lang="ts">
  import { onDestroy } from "svelte";
  import Icon, { type IconName } from "./Icon.svelte";

  // A round button that changes something. Holding it repeats, so a long way
  // is not many taps; a tap and the keyboard run it once.
  let { icon, label, onpress, disabled = false, hold = false }: {
    icon: IconName;
    label: string;
    onpress: () => void;
    disabled?: boolean;
    hold?: boolean;
  } = $props();

  let timer: ReturnType<typeof setTimeout> | undefined;
  let repeated = false;
  function repeat() {
    if (disabled) return;
    repeated = true;
    onpress();
    timer = setTimeout(repeat, 90);
  }
  function down(e: PointerEvent) {
    repeated = false;
    if (hold && e.button === 0) timer = setTimeout(repeat, 450);
  }
  const stop = () => clearTimeout(timer);
  onDestroy(stop);
</script>

<button
  type="button"
  class="st-round"
  aria-label={label}
  title={label}
  {disabled}
  onpointerdown={down}
  onpointerup={stop}
  onpointerleave={stop}
  onpointercancel={stop}
  oncontextmenu={(e) => hold && e.preventDefault()}
  onclick={() => (repeated ? (repeated = false) : onpress())}
>
  <Icon name={icon} />
</button>
