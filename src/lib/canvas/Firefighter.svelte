<script lang="ts">
  // A firefighter in metres, feet at (0, 0), y up negative (UX.md §5): on the nozzle, or at the pump.
  let { pump = false }: { pump?: boolean } = $props();
</script>

<g class="crew" class:pump>
  <path d="M-.3 0-.12 -.8H.12L.3 0" fill="none" stroke="#222A30" stroke-width=".25" stroke-linejoin="round" />
  <path d="M-.42 -.03h.24M.2 -.03h.26" stroke="#111" stroke-width=".12" />
  <path class="coat" d="M-.27 -.72-.24 -1.4Q-.22 -1.52-.08 -1.52H.1Q.22 -1.52.24 -1.4L.28 -.72Z" />
  <path d="M-.27 -.9H.27" stroke="#FFF9D6" stroke-width=".08" />
  <path class="arm" d={pump ? "M0 -1.34-.3 -1.05-.56 -1.2" : "M0 -1.34.36 -1.06.68 -1.14"} />
  <circle cx={pump ? -0.04 : 0.04} cy="-1.66" r=".14" fill="#B98760" />
  <path class="helmet" d="M-.22 -1.7Q-.2 -1.97 0 -1.97T.22 -1.7L.3 -1.66H-.3Z" />
</g>

<style>
  .crew { pointer-events: none; --coat: #d7a93c; }
  .crew.pump { --coat: var(--street-crew); }
  .coat { fill: var(--coat); }
  .arm { fill: none; stroke: var(--coat); stroke-width: 0.19; stroke-linecap: round; stroke-linejoin: round; }
  .helmet { fill: var(--hose); }
</style>
