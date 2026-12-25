<script lang="ts">
  import { onMount } from "svelte";
  import { asset } from "$app/paths";
  import { releaseDate, releases, type Release } from "$lib/novedades.ts";
  import Icon from "./drawer/Icon.svelte";

  // `Novedades` (UX.md §8.6), a page of the ☰ menu. The newest version is
  // open: first its highlights (an item with a title, and maybe a picture),
  // then the rest, folded. Older versions are closed rows.
  let { unread, onRead }: {
    /** Published since the last visit. */
    unread: readonly Release[];
    onRead: () => void;
  } = $props();

  // Kept as it was on opening: reading clears the list the caller holds.
  const fresh = new Set((() => unread.map((r) => r.id))());
  onMount(() => onRead());

  let opened = $state<string | null>(null);
  const [newest, ...older] = releases;
  const highlights = (r: Release) => r.items.filter((i) => i.title);
  const rest = (r: Release) => r.items.filter((i) => !i.title);
  const toggle = (id: string) => (opened = opened === id ? null : id);
</script>

{#snippet tag(kind: "new" | "fix")}<span class="tag" class:new={kind === "new"}>{kind === "new" ? "Nuevo" : "Corregido"}</span>{/snippet}
{#snippet list(r: Release)}
  <ul>
    {#each rest(r) as item, i (i)}
      <li>{@render tag(item.kind)} {item.text}{#if item.href} <a href={item.href}>Ver</a>{/if}</li>
    {/each}
  </ul>
{/snippet}
{#snippet shown(r: Release)}
  {#each highlights(r) as item (item.title)}
    <article>
      {#if item.image}<img src={asset(`/novedades/${item.image}`)} alt="" width="724" height="264" />{/if}
      <div class="kind" class:over={item.image}>{@render tag(item.kind)}</div>
      <h4>{item.title}</h4>
      <p>{item.text}{#if item.href} <a href={item.href}>Ver</a>{/if}</p>
    </article>
  {/each}
{/snippet}

{#if newest}
  <h3>{releaseDate(newest)}<small>versión {newest.id}</small></h3>
  {@render shown(newest)}
  {#if !highlights(newest).length}{@render list(newest)}
  {:else if rest(newest).length}
    <button type="button" class="fold" aria-expanded={opened === newest.id} onclick={() => toggle(newest.id)}>Más cambios <Icon name={opened === newest.id ? "up" : "down"} size={20} /></button>
    {#if opened === newest.id}{@render list(newest)}{/if}
  {/if}
  {#each older as r (r.id)}
    <button type="button" class="fold" aria-expanded={opened === r.id} onclick={() => toggle(r.id)}>
      <span>{releaseDate(r)}<small>versión {r.id}{fresh.has(r.id) ? ", sin leer" : ""}</small></span>
      <Icon name={opened === r.id ? "up" : "down"} size={20} />
    </button>
    {#if opened === r.id}{@render shown(r)}{@render list(r)}{/if}
  {/each}
{:else}
  <p>Aún no hay novedades publicadas.</p>
{/if}

<style>
  h3 { margin: 2px 0 10px; font-size: 18px; font-weight: 600; }
  small { display: block; font-size: 14px; font-weight: 500; }
  article { margin: 0 0 20px; }
  img { display: block; box-sizing: border-box; width: 100%; height: auto; border: 3px solid var(--street-ink); border-radius: 4px; }
  .kind.over { position: relative; margin: -13px 0 0 10px; }
  .tag { display: inline-block; padding: 2px 9px; border: 2.5px solid var(--street-ink); border-radius: 4px; background: var(--street-sign); font-size: 14px; line-height: 1.2; font-weight: 700; }
  .tag.new { background: var(--street-water); color: var(--street-sign); }
  h4 { margin: 7px 0 1px; font-size: 20px; line-height: 1.2; font-weight: 700; }
  p { margin: 0; font-size: 17px; line-height: 1.32; font-weight: 500; }
  ul { display: grid; gap: 14px; margin: 0; padding: 2px 0 18px; list-style: none; font-size: 17px; line-height: 1.38; font-weight: 500; }
  li .tag { margin-right: 4px; }
  a { color: inherit; font-weight: 700; text-underline-offset: 3px; }
  .fold { display: flex; align-items: center; justify-content: space-between; gap: 10px; width: 100%; min-height: 54px; padding: 0; border: 0; border-top: 2.5px solid var(--street-ink); background: none; font-size: 18px; font-weight: 600; text-align: left; }
</style>
