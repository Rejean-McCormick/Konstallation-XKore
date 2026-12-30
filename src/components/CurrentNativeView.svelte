<script>
  import {currentUI} from '../lib/current-ui.mjs';
  export let data;
  export let locale;
  export let load;
  let search='', page=null, selected=null, previous=[], busy=false, error='';
  $: copy=currentUI(locale);
  $: items=(data?.items||[]).filter(a=>[a.path,a.contract_id,a.kind].join(' ').toLocaleLowerCase(locale).includes(search.toLocaleLowerCase(locale)));
  async function open(item,offset=0,back=false){
    if(busy)return;
    if(selected!==item.index){page=null;previous=[];selected=item.index;}
    busy=true;error='';
    try{
      const next=await load(item.index,offset);
      if(page&&!back&&next.offset!==page.offset)previous=[...previous,page.offset];
      if(back)previous=previous.slice(0,-1);
      page=next;
    }catch(e){error=e.message;}finally{busy=false;}
  }
</script>
<section class="native-panel" aria-label={copy.native}>
  <h2>{copy.artifacts} · {data.items.length}</h2>
  <p class="subtle">{copy.original}</p>
  {#if !data.items.length}<p>{copy.unavailable}</p>{:else}
    <input type="search" bind:value={search} placeholder={copy.search} aria-label={copy.search}/>
    <ul>
      {#each items as item (item.index)}
        <li>
          <button class="button" disabled={busy} aria-pressed={selected===item.index} on:click={()=>open(item)}>{item.path}</button>
          <small>{item.path} · {item.contract_id || item.kind}{#if item.kind==='unrecognized'} · {copy.unknown}{/if}</small>
        </li>
      {/each}
    </ul>
  {/if}
  {#if busy}<p role="status">{copy.loading}</p>{/if}
  {#if error}<p role="alert">{copy.error}: {error}</p>{/if}
  {#if page}
    <h3>{page.path}</h3>
    <small>{page.revision} · {page.sha256}</small>
    <pre tabindex="0">{page.text}</pre>
    <div class="native-paging">
      <button class="button" disabled={busy||!previous.length} on:click={()=>open(data.items[selected],previous.at(-1),true)}>{copy.previous}</button>
      <span>{page.offset+1} / {page.total}</span>
      <button class="button" disabled={busy||page.next===null} on:click={()=>open(data.items[selected],page.next)}>{copy.next}</button>
    </div>
  {/if}
  {#if data.observedAssertions?.length}
    <details><summary>{copy.original} · {data.observedAssertions.length} / {data.assertions_total}</summary>
      {#each data.observedAssertions as row}
        <article><small>{row.id}</small><p>{row.subject} → {row.predicate}</p><pre>{JSON.stringify(row.object,null,2)}</pre></article>
      {/each}
    </details>
  {/if}
  {#if data.documents?.length}
    <details><summary>{copy.documents} · {data.documents.length}</summary>
      <p class="subtle">{copy.original}</p>
      {#each data.documents as doc}
        <article><h3>{doc.title||doc.path}</h3><small>{doc.path}</small>{#if doc.excerpt}<p>{doc.excerpt}</p>{/if}</article>
      {/each}
    </details>
  {/if}
</section>
<style>
  .native-panel {
    min-width: 0;
    margin-block: 1rem;
    padding: clamp(1rem, 2.5vw, 1.5rem);
    border: 1px solid var(--facet-line);
    border-radius: var(--facet-radius);
    background: var(--facet-surface);
    box-shadow: var(--facet-shadow);
    color: var(--facet-text);
    overflow-wrap: anywhere;
  }

  .native-panel h2 {
    margin-block-end: .375rem;
    font: 600 1.375rem/1.25 var(--facet-font-ui);
    letter-spacing: -.02em;
  }

  .native-panel h3 {
    margin-block-end: .25rem;
    font-size: 1rem;
    font-weight: 600;
  }

  .native-panel small,
  .native-panel .subtle {
    color: var(--facet-muted);
    font-size: .875rem;
  }

  .native-panel input,
  .native-panel .button {
    min-height: 44px;
    padding: .5rem .75rem;
    border: 1px solid var(--facet-control-line);
    border-radius: var(--facet-control-radius);
    background: var(--facet-surface);
    color: var(--facet-text);
  }

  .native-panel input {
    width: min(100%, 42rem);
  }

  .native-panel input::placeholder {
    color: var(--facet-muted);
    opacity: 1;
  }

  .native-panel .button:hover:not(:disabled) {
    background: var(--facet-raised);
  }

  .native-panel .button[aria-pressed='true'] {
    border-color: var(--facet-brand);
    background: var(--facet-selection);
    color: var(--facet-brand);
    font-weight: 600;
  }

  .native-panel :is(input, button, pre, summary):focus-visible {
    outline: 2px solid var(--facet-focus);
    outline-offset: 2px;
  }

  .native-panel ul {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 23rem), 1fr));
    gap: .75rem;
    margin-block: .75rem 1.5rem;
    padding: 0;
    list-style: none;
  }

  .native-panel li {
    display: grid;
    align-content: start;
    gap: .25rem;
    min-width: 0;
  }

  .native-panel li button {
    text-align: start;
    white-space: normal;
    overflow-wrap: anywhere;
  }

  .native-panel li small {
    padding-inline: .125rem;
  }

  .native-panel pre {
    max-height: 36rem;
    overflow: auto;
    padding: 1rem;
    border: 1px solid var(--facet-line);
    border-radius: var(--facet-control-radius);
    background: var(--facet-canvas);
    font: .875rem/1.6 var(--facet-font-mono);
    white-space: pre-wrap;
  }

  .native-paging {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: .75rem;
    font-variant-numeric: tabular-nums;
  }

  .native-panel details {
    margin-block-start: 1rem;
    border-block-start: 1px solid var(--facet-line);
  }

  .native-panel summary {
    align-content: center;
    min-height: 44px;
    color: var(--facet-brand);
    font-weight: 600;
    cursor: pointer;
  }

  .native-panel article {
    padding-block: .75rem;
    border-block-end: 1px solid var(--facet-line);
  }

  .native-panel [role='alert'] {
    color: var(--facet-danger);
  }
</style>
