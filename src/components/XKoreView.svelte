<script>
  import { onMount, onDestroy, tick } from 'svelte';
  import { layoutXKore, routeXKoreLinks, XKORE_PALETTE } from '../lib/xkore/layout.mjs';
  import { xkoreUI } from '../lib/xkore/ui.mjs';
  import { createXKoreSearch } from '../lib/xkore/search.mjs';
  import { xkoreCamera, panXKoreCamera, zoomXKoreCamera, fitXKoreCamera } from '../lib/xkore/camera.mjs';
  import { isEnglishFallback } from '../lib/c1-ui.mjs';
  import { createXKoreSession, transitionXKoreSession, sessionCoreIds, sessionSlots, projectionRequest, projectionIdentity, mayPreview, XKORE_MODES } from '../lib/xkore/session.mjs';

  export let locale = 'fr', context, authToken = '', kristal = '';
  export let entities = {}, labels = {}, pickerEntities = undefined, coverage = undefined;
  export let coreIds = [], activeCoreId = '';
  export let inspect = () => {}, onExit = () => {}, onSelect = () => {};
  // Only the shell may restore a session, after checking the exact scope.
  export let initialSession = null, onSession = () => {};

  const letters = ['A', 'B', 'C', 'D'];
  const known = id => Object.hasOwn(entities, id);
  const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  let session = createXKoreSession(coreIds, activeCoreId, initialSession, known);
  let bindingKey = JSON.stringify([coreIds, activeCoreId]);
  let sessionScope = JSON.stringify([context,kristal,authToken]);
  let mounted = false, pickerOpen = false, pickerAction = 'add', term = '', pickerInput, searchToggle;
  let rootPanel, canvas, graphWrap, controller, requestTimer, entry = null, requestedKey = '', error = null, busy = false, retry = 0;
  let focusBefore = null, graphMemo = null, layoutMemo = null, searchMemo = null;
  let matches=[], searching=false, searchRequest=0, searchGeneration=0, searchTimer, searchWorker=null;
  let viewport={width:900,height:480}, cameraCenter=null, drag=null;
  let previousSelect = session.present.selectedId;

  $: t = xkoreUI(locale);
  $: scopeKey = JSON.stringify([context,kristal,authToken]);
  $: syncInputs(scopeKey,coreIds,activeCoreId,entities);
  $: p = session.present;
  $: slotsKey = JSON.stringify(p.slots);
  $: slots = sessionSlots({slots:JSON.parse(slotsKey)});
  $: visibleView = p.view;
  $: ids = sessionCoreIds(p);
  $: identity = projectionIdentity(scopeKey,p);
  $: requestKey = mounted && context && ids.length ? JSON.stringify([identity, projectionRequest(p,context), retry]) : '';
  $: if (requestKey !== requestedKey) load(requestKey,identity,authToken,kristal);
  $: live = entry && entry.identity===identity && entry.key===requestKey && !busy && !error ? entry.data : null;
  $: model = live || ((busy || error || requestKey!==requestedKey) && mayPreview(entry,identity,error?.status || 0,error?.code || '') ? entry.data : null);
  $: stale = Boolean(model && !live);
  $: graph = buildGraph(model,visibleView,slots);
  $: layout = graph.layout;
  $: positions = layout ? new Map([...layout.cores,...layout.nodes].map(n => [n.id,n])) : new Map();
  $: camera = layout ? xkoreCamera(layout,viewport,{zoom:p.zoom,center:cameraCenter}) : null;
  $: selected = live ? (live.cores.find(c=>c.id===p.selectedId) || live.nodes.find(n=>n.id===p.selectedId)) : null;
  $: selectedCore = selected && ids.includes(selected.id);
  $: selectedEdges = selected && live ? live.edges.filter(edge=>edge.from===selected.id || edge.to===selected.id) : [];
  $: catalog = Object.values(pickerEntities === undefined ? entities : (pickerEntities || {})).filter(entity=>entity && typeof entity.id==='string' && typeof entity.label==='string');
  $: eligibleIds = new Set(catalog.map(entity=>entity.id));
  $: updateSearch(pickerOpen,catalog,labels,locale,term,pickerAction==='add'?ids:[]);
  $: relationOptions = live?.relations || model?.relations || [];
  $: omitted = coverage && coverage.omitted ? coverage.omitted : 0;
  $: isPartial = typeof omitted === 'number' ? omitted > 0 : Boolean(omitted && Object.values(omitted).some(n=>typeof n==='number' && n>0));

  function publish(next, notify = true) {
    if (!next) return;
    session = next;
    const present = next.present, nextIds = sessionCoreIds(present);
    bindingKey = JSON.stringify([nextIds,present.activeCoreId]);
    if (!same(coreIds,nextIds)) coreIds = nextIds;
    if (activeCoreId!==present.activeCoreId) activeCoreId = present.activeCoreId;
    if (notify) {
      onSession(next);
      if (present.selectedId !== previousSelect) {
        previousSelect = present.selectedId;
        onSelect(present.selectedId);
      }
    }
  }
  function syncInputs(nextScope,boundIds,boundActive,knownEntities) {
    const nextKey = JSON.stringify([boundIds,boundActive]);
    if (sessionScope!==nextScope) {
      // We never adopt another scope's in-memory history or cached graph.
      controller?.abort(); clearTimeout(requestTimer); entry=null; error=null; graphMemo=null; layoutMemo=null; clearSearch(); cameraCenter=null; drag=null; lastActive='';
      pickerOpen=false; term=''; sessionScope=nextScope; focusBefore=null;
      publish(createXKoreSession(boundIds,boundActive,null,id=>Object.hasOwn(knownEntities,id)),mounted);
    } else if (bindingKey!==nextKey) {
      const prior = session.present;
      if (same(boundIds,sessionCoreIds(prior)) && boundIds.includes(boundActive))
        publish(transitionXKoreSession(session,{type:'activate',id:boundActive}),mounted);
      else publish(createXKoreSession(boundIds,boundActive,null,id=>Object.hasOwn(knownEntities,id)),mounted);
    }
  }
  onMount(() => {
    if (!initialSession && typeof window !== 'undefined' && window.matchMedia('(max-width: 550px)').matches)
      session = {...session,present:{...session.present,view:'list'}};
    mounted = true;
    publish(session);
  });
  onDestroy(() => { controller?.abort(); clearTimeout(requestTimer); clearSearch(); });

  function dispatch(action) {
    const next = transitionXKoreSession(session,action);
    if (next!==session) publish(next);
  }
  function clearSearch() {
    clearTimeout(searchTimer); searchWorker?.terminate(); searchWorker=null; searchMemo=null;
    searchRequest++; searchGeneration++; matches=[]; searching=false;
  }
  function updateSearch(open,catalogue,displayLabels,language,value,excludeIds) {
    clearTimeout(searchTimer);
    if (searchMemo && (searchMemo.catalogue!==catalogue || searchMemo.labels!==displayLabels || searchMemo.locale!==language)) clearSearch();
    const requestId=++searchRequest;
    if (!open) {matches=[];searching=false;return;}
    const excluded=new Set(excludeIds);
    if (!searchMemo) {
      const memo={catalogue,labels:displayLabels,locale:language,index:null,generation:++searchGeneration,byId:new Map(catalogue.map(e=>[e.id,e]))};
      searchMemo=memo;
      if (catalogue.length>3000 && typeof Worker==='function') {
        try {
          const worker=new Worker(new URL('../lib/xkore/search-worker.mjs',import.meta.url),{type:'module'});
          searchWorker=worker;
          const fallback=()=>{
            if(searchMemo!==memo || searchWorker!==worker) return;
            worker.terminate(); searchWorker=null;
            updateSearch(pickerOpen,memo.catalogue,memo.labels,memo.locale,term,pickerAction==='add'?sessionCoreIds(session.present):[]);
          };
          worker.onmessage=event=>{
            const response=event.data;
            if(searchMemo!==memo || response.generation!==memo.generation) return;
            if(response.type==='error') {fallback();return;}
            if(response.type!=='result'||response.requestId!==searchRequest||!pickerOpen) return;
            const activeExcluded=new Set(pickerAction==='add'?sessionCoreIds(session.present):[]);
            matches=response.ids.map(id=>memo.byId.get(id)).filter(entity=>entity&&!activeExcluded.has(entity.id));
            searching=false;
          };
          worker.onerror=fallback;
          worker.postMessage({type:'init',generation:memo.generation,locale:language,
            catalog:catalogue.map(({id,label,aliases,description})=>({id,label,aliases,description})),
            labels:Object.fromEntries(catalogue.map(e=>[e.id,displayLabels[e.id]||e.label]))});
        } catch {searchWorker?.terminate();searchWorker=null;}
      }
    }
    const memo=searchMemo;
    if (!value.trim()) {
      const initial=[]; for(const entity of catalogue) {if(!excluded.has(entity.id)) initial.push(entity);if(initial.length===8) break;}
      matches=initial;searching=false;return;
    }
    if (searchWorker) {
      matches=[];searching=true;
      searchTimer=setTimeout(()=>{
        if(searchMemo===memo && requestId===searchRequest && searchWorker)
          searchWorker.postMessage({type:'search',generation:memo.generation,requestId,term:value,excludeIds});
      },50);
    } else {
      if(!memo.index) memo.index=createXKoreSearch(catalogue,displayLabels,language);
      matches=memo.index.search(value,{excludeIds});searching=false;
    }
  }
  function previousEdgeOffset() {
    const page=model.edgePage;
    // Returning through a byte-short page must reuse its actual start.
    const signature=state=>JSON.stringify([state.slots,state.mode,state.exactCoreIds,state.direction,state.relationId,state.limit,state.offset]);
    const current=signature(p);
    const prior=[...session.past].reverse().find(state=>state.edgeOffset<page.offset&&signature(state)===current);
    return prior?.edgeOffset??Math.max(0,page.offset-page.limit);
  }
  function display(id, fallback = id) { return labels[id] || entities[id]?.label || fallback; }
  function formatNumber(number) { return new Intl.NumberFormat(locale).format(number); }
  const mark = (id,slotMap) => letters[slotMap[id]] || '';
  const color = (id,slotMap) => XKORE_PALETTE[slotMap[id]] || '#718572';
  const exactKey = coreSet => JSON.stringify(coreSet || []);
  const modeHint = value => value==='shared' ? t.sharedHint : value==='intersection' ? t.intersectionHint : value==='exclusive' ? t.exclusiveHint : t.countHint;

  function validate(value,payload) {
    if (value?.schemaVersion!=='xkore/1' || !Array.isArray(value.cores) || !Array.isArray(value.nodes) ||
        !Array.isArray(value.edges) || !value.page || !value.edgePage || !value.counts || !Array.isArray(value.relations) || !Array.isArray(value.membership))
      throw Error(t.failure);
    const edgePage=value.edgePage;
    if (!['offset','limit','total','returned'].every(k=>Number.isSafeInteger(edgePage[k])&&edgePage[k]>=0) || edgePage.limit<1 || edgePage.returned!==value.edges.length || edgePage.returned>edgePage.limit || edgePage.offset+edgePage.returned>edgePage.total || (edgePage.offset<edgePage.total&&!edgePage.returned)) throw Error(t.failure);
    const idSet=new Set(payload.cores);
    if (!same(value.cores.map(c=>c.id),payload.cores) ||
        value.nodes.some(n=>typeof n.id!=='string' || typeof n.label!=='string' || idSet.has(n.id) || !Array.isArray(n.coreIds) || !n.coreIds.length || n.coreIds.some(id=>!idSet.has(id))) ||
        new Set(value.nodes.map(n=>n.id)).size!==value.nodes.length ||
        value.membership.length!==(2**idSet.size)-1 ||
        value.membership.some(m=>!Array.isArray(m.coreIds) || !m.coreIds.length || !same(m.coreIds,payload.cores.filter(id=>m.coreIds.includes(id))) || !Number.isSafeInteger(m.count) || m.count<0) ||
        new Set(value.membership.map(m=>exactKey(m.coreIds))).size!==value.membership.length)
      throw Error(t.failure);
  }
  function rememberFocus() {
    if (!canvas || typeof document==='undefined') return;
    const el=document.activeElement;
    if (el && canvas.contains(el) && el.dataset?.entityId) focusBefore=el.dataset.entityId;
  }
  async function restoreFocus() {
    if (!focusBefore) return;
    const prior=focusBefore; focusBefore=null;
    await tick();
    if (!canvas || !live || (document.activeElement!==document.body && !canvas.contains(document.activeElement))) return;
    focusEntity(prior) || focusEntity(session.present.selectedId);
  }
  function focusEntity(id) {
    const element=Array.from(canvas?.querySelectorAll('[data-entity-id]') || []).find(e=>e.dataset.entityId===id && !e.disabled);
    if (!element) return false;
    element.focus(); return true;
  }
  async function load(key,nextIdentity,token,reader) {
    rememberFocus();
    controller?.abort(); clearTimeout(requestTimer);
    requestedKey=key; error=null; busy=Boolean(key);
    if (!mayPreview(entry,nextIdentity)) entry=null;
    if (busy) onSelect(''); // close any independent dossier from the prior projection
    if (!key) { entry=null; busy=false; return; }
    const [,payload]=JSON.parse(key), local=new AbortController();
    controller=local;
    let timedOut=false;
    const timer=setTimeout(()=>{timedOut=true;local.abort();},20000);
    requestTimer=timer;
    try {
      const response=await fetch('/api/xkore/constellation',{
        method:'POST', headers:{'Content-Type':'application/json', ...(token ? {Authorization:`Bearer ${token}`} : {}), ...(reader ? {'X-Konstellation-Kristal':reader} : {})},
        body:JSON.stringify(payload),signal:local.signal,
      });
      let value;
      try { value=await response.json(); } catch (cause) {
        if (!response.ok) { const e=Error(t.failure); e.status=response.status; throw e; }
        throw cause;
      }
      if (!response.ok) { const e=Error(value?.error?.message || t.failure); e.status=response.status; e.code=value?.error?.code; throw e; }
      validate(value,payload);
      if (local!==controller || requestedKey!==key || identity!==nextIdentity || local.signal.aborted) return;
      entry={key,identity:nextIdentity,data:value};
      dispatch({type:'reconcile',ids:[...value.cores,...value.nodes].map(n=>n.id)});
    } catch (e) {
      if (local===controller && requestedKey===key && identity===nextIdentity && (e.name!=='AbortError' || timedOut)) {
        const status=e.status || 0, code=e.code || '';
        error={message:timedOut ? t.timeout : (e.message || t.failure),status,code};
        if (!mayPreview(entry,nextIdentity,status,code)) {entry=null;onSelect('');}
      }
    } finally {
      clearTimeout(timer);
      if (local===controller && requestedKey===key) {busy=false;restoreFocus();}
    }
  }
  function buildGraph(value,view,slotMap) {
    if (!value || view!=='graph') { graphMemo=null; return {layout:null,links:[],failed:false}; }
    const key=JSON.stringify(slotMap);
    if (graphMemo?.value===value && graphMemo.key===key) return graphMemo.graph;
    let graph;
    try {
      const layoutKey=JSON.stringify([slotMap,value.cores.map(c=>[c.id,c.label]),value.nodes.map(n=>[n.id,n.label,n.coreIds,n.assertionCount])]);
      const layout=layoutMemo?.key===layoutKey ? layoutMemo.layout : layoutXKore(value.cores,value.nodes,{slots:slotMap});
      layoutMemo={key:layoutKey,layout};
      graph={layout,links:routeXKoreLinks(layout,value.edges),failed:false};
    } catch { graph={layout:null,links:[],failed:true}; }
    graphMemo={value,key,graph}; return graph;
  }
  function selectNode(id) {
    if (live) dispatch({type:'select',id});
  }
  function relationStroke(color, highlighted) {
    const ink = `color-mix(in srgb, ${color} 78%, var(--facet-text))`;
    return `color-mix(in srgb, ${ink} ${highlighted ? 78 : 55}%, var(--facet-canvas))`;
  }
  function keyboard(event,id) {
    if (stale) return;
    if (event.key==='Enter' || event.key===' ') {event.preventDefault();selectNode(id);return;}
    const vector={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
    if (!vector) return;
    const from=positions.get(id);
    if (!from) return;
    const candidates=[...positions.values()].filter(node=>node.id!==id).map(node=>{
      const dx=node.x-from.x,dy=node.y-from.y,forward=dx*vector[0]+dy*vector[1],side=Math.abs(dx*vector[1]-dy*vector[0]);
      return {node,forward,score:Math.hypot(dx,dy)+side*2};
    }).filter(item=>item.forward>0).sort((a,b)=>a.score-b.score);
    if (candidates.length) {event.preventDefault();const node=candidates[0].node;selectNode(node.id);cameraCenter={x:node.x,y:node.y};focusEntity(node.id);}
  }
  async function coreAction(type,id) {
    if ((type==='add'||type==='replace') && !eligibleIds.has(id)) return;
    dispatch({type,id}); pickerOpen=false;term='';
    await tick();
    const chip=Array.from(rootPanel?.querySelectorAll('[data-core-choice]') || []).find(el=>el.dataset.coreChoice===session.present.activeCoreId);
    chip?.focus();
  }
  export function navigate(id) { if (eligibleIds?.has(id)) coreAction('replace',id); }
  async function togglePicker(action = 'add') {
    if (pickerOpen) {
      pickerOpen=false;term='';await tick();searchToggle?.focus();return;
    }
    pickerAction=ids.length>=4 ? 'replace' : action;
    pickerOpen=true;await tick();pickerInput?.focus();
  }
  function submitPicker() {if (!searching && matches.length) coreAction(pickerAction,matches[0].id);}
  function observeViewport(node) {
    const measure=()=>{if(node.clientWidth>0&&node.clientHeight>0) viewport={width:node.clientWidth,height:node.clientHeight};};
    measure();
    const observer=typeof ResizeObserver==='function' ? new ResizeObserver(measure) : null;
    observer?.observe(node);
    return {destroy(){observer?.disconnect();}};
  }
  function applyCamera(next) {
    if (!next) return;
    cameraCenter=next.center;
    dispatch({type:'zoom',value:next.scale});
  }
  function setZoom(step) {
    if (!layout||!camera||stale) return;
    const next=Math.max(1/16384,Math.min(4,camera.scale*(step>0?1.25:0.8)));
    applyCamera(zoomXKoreCamera(layout,viewport,camera,next));
  }
  function fitGraph() { if(layout&&!stale) applyCamera(fitXKoreCamera(layout,viewport)); }
  function actualSize() { if(layout&&camera&&!stale) applyCamera(zoomXKoreCamera(layout,viewport,camera,1)); }
  function centerCore() {
    const core=positions.get(p.activeCoreId);
    if(core&&layout&&!stale) applyCamera(xkoreCamera(layout,viewport,{zoom:Math.max(1,p.zoom),center:{x:core.x,y:core.y}}));
  }
  function moveCamera(dx,dy) {
    if(layout&&camera&&!stale) cameraCenter=panXKoreCamera(layout,viewport,camera,{dx,dy}).center;
  }
  function pointerStart(event) {
    if(stale||!camera||!layout||event.button!==0||event.target?.closest?.('[role="button"]')) return;
    drag={id:event.pointerId,x:event.clientX,y:event.clientY,camera};
    event.currentTarget.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  }
  function pointerMove(event) {
    if(!drag||drag.id!==event.pointerId||!layout||stale) return;
    cameraCenter=panXKoreCamera(layout,viewport,drag.camera,{dx:drag.x-event.clientX,dy:drag.y-event.clientY}).center;
  }
  function pointerEnd(event) {
    if(drag?.id===event.pointerId) {
      drag=null;
      if(event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }
  let lastActive='';
  $: followCore(layout,p.activeCoreId);
  function followCore(nextLayout,id) {
    if(!nextLayout||!id||lastActive===id) return;
    lastActive=id;
    const core=nextLayout.cores.find(node=>node.id===id);
    if(core) cameraCenter={x:core.x,y:core.y};
  }
</script>

<section bind:this={rootPanel} class="xkore-panel" data-testid="xkore-workspace" aria-label={t.title} aria-busy={busy}>
  <header class="xkore-header">
    <div><h2>{t.title}</h2><p>{t.directScope}</p></div>
    <div class="toolbar-actions">
      <button type="button" class="small-button" disabled={!session.past.length} title={t.undoNav} aria-label={t.undoNav} on:click={()=>dispatch({type:'undo'})}>↶</button>
      <button type="button" class="small-button" disabled={!session.future.length} title={t.redoNav} aria-label={t.redoNav} on:click={()=>dispatch({type:'redo'})}>↷</button>
      <button type="button" class="exit-button" data-testid="xkore-exit" on:click={onExit}>{t.advanced} ↗</button>
    </div>
  </header>
  {#if isPartial}<p class="coverage-notice" role="status">{t.partialCoverage}{#if typeof omitted==='number'&&Number.isSafeInteger(coverage?.declared_assertions)} ({t.omittedAssertions}: {formatNumber(omitted)} / {formatNumber(coverage.declared_assertions)}){/if}</p>{/if}
  <div class="core-section">
    <div class="section-label"><span>{t.cores}</span><strong>{ids.length} / 4</strong></div>
    <div class="core-strip" role="group" aria-label={t.cores}>
      {#each p.slots as id,i}
        {#if id}
          <div class="core-chip" class:current={id===p.activeCoreId} class:slot-a={i===0} class:slot-b={i===1} class:slot-c={i===2} class:slot-d={i===3} data-testid="xkore-core-chip">
            <button type="button" class="core-choice" aria-pressed={id===p.activeCoreId} on:click={()=>dispatch({type:'activate',id})} title={display(id)} data-core-choice={id}>
              <span class="core-badge" aria-hidden="true">{letters[i]}</span>
              <span class="core-copy"><small>{id===p.activeCoreId?t.active:t.pinned}</small><strong class:lexical-fallback={isEnglishFallback(display(id),locale)}>{display(id)}</strong></span>
            </button>
            {#if ids.length>1}<button type="button" class="remove-core" aria-label={t.remove+': '+display(id)} on:click={()=>coreAction('remove',id)}>×</button>{/if}
          </div>
        {:else}
          <div class="empty-slot" aria-hidden="true"><span>{letters[i]}</span></div>
        {/if}
      {/each}
    </div>
    <div class="search-actions">
      <button bind:this={searchToggle} type="button" class="search-toggle" data-testid={ids.length<4?'xkore-add-core':'xkore-search-core'} aria-expanded={pickerOpen} on:click={()=>togglePicker()}>{t.search}…</button>
      {#if ids.length<4}<span class="action-hint">{t.add} / {t.replace}</span>{:else}<span class="action-hint">{t.replace}</span>{/if}
    </div>
    {#if pickerOpen}
      <div class="picker" data-testid="xkore-picker">
        <div class="picker-actions" role="group" aria-label={t.searchAction}>
          {#if ids.length<4}<button type="button" class:chosen={pickerAction==='add'} aria-pressed={pickerAction==='add'} on:click={()=>pickerAction='add'}>＋ {t.add}</button>{/if}
          <button type="button" class:chosen={pickerAction==='replace'} aria-pressed={pickerAction==='replace'} on:click={()=>pickerAction='replace'}>{t.replace} ({mark(p.activeCoreId,slots)})</button>
        </div>
        <form class="picker-form" on:submit|preventDefault={submitPicker}>
          <input bind:this={pickerInput} bind:value={term} aria-label={t.search} placeholder={t.search+'…'} autocomplete="off" data-testid="xkore-core-search" on:keydown={e=>{if(e.key==='Escape'){e.preventDefault();togglePicker();}}}/>
          <button class="small-button" type="button" aria-label={t.closeSearch} on:click={()=>togglePicker()}>×</button>
        </form>
        <div class="picker-results" aria-busy={searching}>
          {#each matches as item (item.id)}
            <button type="button" on:click={()=>coreAction(pickerAction,item.id)} data-entity-id={item.id}>
              <span><strong class:lexical-fallback={isEnglishFallback(display(item.id,item.label),locale)}>{display(item.id,item.label)}</strong><small>{item.type || ''} · {item.id}</small></span>
              <span class="result-action">{pickerAction==='add'?'+': '↗'}</span>
            </button>
          {:else}<p role="status">{searching?t.search+'…':t.noMatch}</p>{/each}
        </div>
      </div>
    {/if}
  </div>
  <div class="xkore-filters">
    {#if ids.length>1}
      <div class="mode-controls" role="group" aria-label={t.neighbors}>
        {#each XKORE_MODES as value}
          <button type="button" class:chosen={p.mode===value&&!p.exactCoreIds} aria-pressed={p.mode===value&&!p.exactCoreIds} title={modeHint(value)} on:click={()=>dispatch({type:'mode',value})} data-mode={value}><span>{t[value]}</span><strong>{live?formatNumber(live.counts[value]):'—'}</strong></button>
        {/each}
      </div>
      {#if model}
        <details class="membership-filter">
          <summary>{t.exactGroups}{#if p.exactCoreIds} · {p.exactCoreIds.map(id=>mark(id,slots)).join(' + ')}{/if}</summary>
          <div class="membership-grid" role="group" aria-label={t.exactGroups}>
            {#each model.membership as group (exactKey(group.coreIds))}
              <button type="button" class:chosen={exactKey(p.exactCoreIds)===exactKey(group.coreIds)} aria-pressed={exactKey(p.exactCoreIds)===exactKey(group.coreIds)} on:click={()=>live&&dispatch({type:'exact',ids:exactKey(p.exactCoreIds)===exactKey(group.coreIds)?null:group.coreIds})} data-testid="xkore-membership" aria-disabled={!live} title={t.exactHint}>
                <span>{group.coreIds.map(id=>mark(id,slots)).join(' + ')}</span><strong>{live?formatNumber(group.count):'—'}</strong>
              </button>
            {/each}
          </div>
          <p class="action-hint">{t.exactHint}</p>
        </details>
      {/if}
    {:else}
      <div class="mono-count">{t.neighbors}: <strong>{live?formatNumber(live.counts.all):'—'}</strong></div>
    {/if}
    <div class="filter-controls">
      <label>{t.relation}<select data-testid="xkore-relation" value={p.relationId} on:change={e=>dispatch({type:'relation',value:e.currentTarget.value})}>
        <option value="">{t.allRelations}</option>
        {#if p.relationId && !relationOptions.some(r=>r.id===p.relationId)}<option value={p.relationId}>{p.relationId}</option>{/if}
        {#each relationOptions as relation (relation.id)}<option value={relation.id}>{relation.label}</option>{/each}
      </select></label>
      <label>{t.direction}<select data-testid="xkore-direction" value={p.direction} on:change={e=>dispatch({type:'direction',value:e.currentTarget.value})}><option value="all">{t.allDirections}</option><option value="incoming">{t.incoming}</option><option value="outgoing">{t.outgoing}</option></select></label>
      <label>{t.perPage}<select data-testid="xkore-page-size" value={p.limit} on:change={e=>dispatch({type:'limit',value:Number(e.currentTarget.value)})}>{#each [8,16,24,32] as n}<option value={n}>{n}</option>{/each}</select></label>
      <div class="display-switch" role="group" aria-label={t.graph+' / '+t.matrix}><button type="button" aria-pressed={p.view==='graph'} class:chosen={p.view==='graph'} on:click={()=>dispatch({type:'view',value:'graph'})}>{t.graph}</button><button type="button" aria-pressed={p.view==='list'} class:chosen={p.view==='list'} on:click={()=>dispatch({type:'view',value:'list'})}>{t.matrix}</button></div>
    </div>
    {#if live?.relationsTruncated}<p class="action-hint">{t.relationPartial}</p>{/if}
  </div>
  {#if error&&!busy}<div role="alert" class="xkore-state error"><p>{error.message}</p>{#if error.code==='BUDGET_EXCEEDED'}<p>{t.reducePage}</p>{/if}<button type="button" class="button" on:click={()=>retry++}>{t.retry}</button>{#if stale}<p>{t.previousPreview}</p>{/if}</div>
  {:else if busy}<div class="xkore-state" role="status"><span class="loading-pulse" aria-hidden="true"></span><span>{t.loading}{#if stale} · {t.previousPreview}{/if}</span></div>
  {:else if !model}<div class="xkore-state" role="status">{t.noCore}</div>{/if}
  {#if model}
    <div class="edge-pagination" data-testid="xkore-edge-page">
      <span>{t.edgeGroups} · {model.edgePage.returned ? formatNumber(model.edgePage.offset+1)+'–'+formatNumber(model.edgePage.offset+model.edgePage.returned) : '0'} / {formatNumber(model.edgePage.total)}</span>
      {#if model.edgePage.returned<model.edgePage.total}<small>{t.edgePartial}</small>{/if}
      {#if model.edgePage.total>model.edgePage.returned}
        <div><button type="button" data-testid="xkore-edge-prev" disabled={stale||!model.edgePage.offset} on:click={()=>dispatch({type:'edgePage',offset:previousEdgeOffset()})}>← {t.previous}</button>
        <button type="button" data-testid="xkore-edge-next" disabled={stale||model.edgePage.offset+model.edgePage.returned>=model.edgePage.total} on:click={()=>dispatch({type:'edgePage',offset:model.edgePage.offset+model.edgePage.returned})}>{t.next} →</button></div>
      {/if}
    </div>
    {#if graph.failed && p.view==='graph'}<p class="graph-failure" role="status">{t.layoutFailed}</p>{/if}
    <div class="results-stage" class:stale-preview={stale} class:has-selection={Boolean(selected)||stale}>
      <div class="workspace-canvas" bind:this={canvas} aria-hidden={stale} inert={stale?true:undefined}>
        {#if p.view==='graph' && layout}
          <div class="graph-tools">
            <span>{t.panHint}</span>
            <div role="group" aria-label={t.zoom}>
              <button type="button" aria-label={t.zoomOut} disabled={stale||p.zoom<=1/16384} on:click={()=>setZoom(-1)}>−</button>
              <button type="button" aria-label={t.actualSize} data-testid="xkore-actual-size" title={t.actualSize} disabled={stale} on:click={actualSize}>{Math.round(p.zoom*100)} %</button>
              <button type="button" aria-label={t.zoomIn} data-testid="xkore-zoom-in" disabled={stale||p.zoom>=4} on:click={()=>setZoom(1)}>＋</button>
              <button type="button" disabled={stale} on:click={fitGraph}>{t.fit}</button>
              <button type="button" disabled={stale} on:click={centerCore}>{t.focusCore}</button>
            </div>
            <div role="group" aria-label={t.panHint}>
              <button type="button" disabled={stale} aria-label={t.panLeft} on:click={()=>moveCamera(-120,0)}>←</button>
              <button type="button" disabled={stale} aria-label={t.panUp} on:click={()=>moveCamera(0,-120)}>↑</button>
              <button type="button" disabled={stale} aria-label={t.panDown} on:click={()=>moveCamera(0,120)}>↓</button>
              <button type="button" disabled={stale} aria-label={t.panRight} on:click={()=>moveCamera(120,0)}>→</button>
            </div>
          </div>
          {#if graph.links.some(link=>link.blocked||link.coincident)}
            <div class="route-legend">
              {#if graph.links.some(link=>link.blocked)}<span class="route-degraded">{t.degradedRoute}</span>{/if}
              {#if graph.links.some(link=>link.coincident)}<span>↔ {t.sharedRoute}</span>{/if}
            </div>
          {/if}
          <div class="graph-wrap camera-viewport" use:observeViewport>
            <svg class="xkore-graph camera-svg" class:dragging={Boolean(drag)} role="group" aria-label={t.title} viewBox={camera ? [camera.viewBox.x,camera.viewBox.y,camera.viewBox.width,camera.viewBox.height].join(' ') : '0 0 '+layout.width+' '+layout.height} data-testid="xkore-graph"
              on:pointerdown={pointerStart} on:pointermove={pointerMove} on:pointerup={pointerEnd} on:pointercancel={pointerEnd} on:lostpointercapture={pointerEnd}>
              <defs>
                <marker id="xkore-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
                  <path class="relation-arrow" d="M 1 1 L 7 4 L 1 7"/>
                </marker>
              </defs>
              {#each graph.links as link (link.key)}
                {#if !link.coincident || link.sharedPrimary}
                  {@const highlighted = !stale && (link.from === p.selectedId || link.to === p.selectedId)}
                  <path d={link.path} class="relation-link" class:blocked-route={link.blocked} class:shared-route={link.coincident} class:highlighted stroke={relationStroke(link.color, highlighted)} marker-start={link.coincident?'url(#xkore-arrow)':undefined} marker-end="url(#xkore-arrow)"><title>{display(link.from,positions.get(link.from)?.label)} → {display(link.to,positions.get(link.to)?.label)} · {link.label}{#if link.coincident} · {display(link.to,positions.get(link.to)?.label)} → {display(link.from,positions.get(link.from)?.label)} · {link.reverseLabel}{/if}{#if link.blocked} · {t.degradedRoute}{/if}</title></path>
                {/if}
              {/each}
              {#each layout.cores as core (core.id)}
                <g class="core-node" class:node-selected={!stale&&p.selectedId===core.id} role="button" tabindex={!stale&&p.selectedId===core.id?0:-1} aria-label={t.core+' '+mark(core.id,slots)+': '+core.label+(core.id===p.activeCoreId?', '+t.active:'')} aria-pressed={!stale&&p.selectedId===core.id} transform={'translate('+core.x+' '+core.y+')'} on:click={()=>selectNode(core.id)} on:keydown={event=>keyboard(event,core.id)} data-entity-id={core.id}>
                  <title>{core.label} · {core.id===p.activeCoreId?t.active:t.pinned}</title>
                  <circle r={core.r+4} fill="none" stroke={core.color} stroke-width={core.id===p.activeCoreId?2.5:1.25} stroke-dasharray={core.id===p.activeCoreId?'none':'3 4'}/>
                  <circle class="core-body" r={core.r} fill={core.color} fill-opacity=".13" stroke={core.color} stroke-width="1.7"/>
                  <text class="core-letter" y="7" text-anchor="middle">{mark(core.id,slots)}</text>
                  {#each core.labelLines as line,i}<text class="graph-label core-label" font-style={isEnglishFallback(core.label,locale)?'italic':'normal'} y={core.lineY+i*core.lineHeight} text-anchor="middle">{line}</text>{/each}
                </g>
              {/each}
              {#each layout.nodes as node (node.id)}
                <g class="satellite-node" class:shared-node={node.coreIds.length>1} class:node-selected={!stale&&p.selectedId===node.id} role="button" tabindex={!stale&&p.selectedId===node.id?0:-1} aria-label={t.satellite+': '+node.label+', '+t.cores+': '+node.coreIds.map(id=>mark(id,slots)).join(', ')} aria-pressed={!stale&&p.selectedId===node.id} transform={'translate('+node.x+' '+node.y+')'} on:click={()=>selectNode(node.id)} on:keydown={event=>keyboard(event,node.id)} data-entity-id={node.id} data-testid="xkore-satellite">
                  <title>{node.label} · {node.coreIds.map(id=>mark(id,slots)+' '+display(id,positions.get(id)?.label)).join(' · ')} · {node.assertionCount} {t.assertions}</title>
                  <circle class="satellite-body" r={node.r} stroke={node.coreIds.length===1?color(node.coreIds[0],slots):'var(--facet-muted)'} stroke-width={node.coreIds.length>1?1.9:1.4}/>
                  {#each node.coreIds as id,i}<text class="satellite-letter" x={(i-(node.coreIds.length-1)/2)*9} y="3" text-anchor="middle">{mark(id,slots)}</text>{/each}
                  {#each node.labelLines as line,i}<text class="graph-label" font-style={isEnglishFallback(node.label,locale)?'italic':'normal'} y={node.lineY+i*node.lineHeight} text-anchor="middle">{line}</text>{/each}
                </g>
              {/each}
            </svg>
          </div>
          {#if !model.nodes.length}<p class="graph-empty">{t.empty}</p>{/if}
        {:else}
          <div class="node-list" data-testid="xkore-node-list">
            <table aria-label={t.matrix}>
              <thead><tr><th scope="col">{t.satellite}</th>{#each ids as id}<th scope="col" title={display(id)}><span class="letter-mini" class:slot-a={mark(id,slots)==='A'} class:slot-b={mark(id,slots)==='B'} class:slot-c={mark(id,slots)==='C'} class:slot-d={mark(id,slots)==='D'} aria-label={mark(id,slots)+': '+display(id)}>{mark(id,slots)}</span></th>{/each}<th scope="col">{t.assertions}</th></tr></thead>
              <tbody>
                {#each model.nodes as node (node.id)}
                  <tr class:current={!stale&&p.selectedId===node.id}>
                    <th scope="row"><button type="button" class:lexical-fallback={isEnglishFallback(node.label,locale)} disabled={stale} on:click={()=>selectNode(node.id)} aria-pressed={!stale&&p.selectedId===node.id} data-entity-id={node.id}>{node.label}</button></th>
                    {#each ids as id}<td><span class:present={node.coreIds.includes(id)} aria-hidden="true">{node.coreIds.includes(id)?'●':'—'}</span><span class="sr-only">{node.coreIds.includes(id)?t.member:t.notMember}</span></td>{/each}
                    <td>{formatNumber(node.assertionCount)}</td>
                  </tr>
                {:else}<tr><td colspan={ids.length+2}>{t.empty}</td></tr>{/each}
              </tbody>
            </table>
          </div>
        {/if}
        {#if model}
          <div class="page-bar" aria-live="polite">
            <span title={t.countHint}>{t.neighbors} <strong>{model.page.total ? formatNumber(model.page.offset+1):'0'}–{formatNumber(Math.min(model.page.offset+model.nodes.length,model.page.total))} / {formatNumber(model.page.total)}</strong></span>
            <div><button type="button" class="page-button" data-testid="xkore-previous" disabled={model.page.offset<=0} aria-disabled={!live||model.page.offset<=0} on:click={()=>live&&dispatch({type:'page',offset:Math.max(0,live.page.offset-live.page.limit)})}>← {t.previous}</button><button type="button" class="page-button" data-testid="xkore-next" disabled={model.page.offset+model.page.limit>=model.page.total} aria-disabled={!live||model.page.offset+model.page.limit>=model.page.total} on:click={()=>live&&dispatch({type:'page',offset:live.page.offset+live.page.limit})}>{t.next} →</button></div>
          </div>
        {/if}
      </div>
      {#if selected}
        <aside class="selection-panel" data-testid="xkore-selection" aria-label={t.details}>
          <header>
            <div><div class="selection-type">{selectedCore?t.core:t.satellite} <span class="membership">{#each (selectedCore?[selected.id]:selected.coreIds) as id}<span class="letter-mini" class:slot-a={mark(id,slots)==='A'} class:slot-b={mark(id,slots)==='B'} class:slot-c={mark(id,slots)==='C'} class:slot-d={mark(id,slots)==='D'} title={display(id)}>{mark(id,slots)}</span>{/each}</span></div><h3 class:lexical-fallback={isEnglishFallback(selected.label,locale)}>{selected.label}</h3></div>
            <div class="selection-actions">
              {#if !selectedCore && eligibleIds.has(selected.id)}<button type="button" class="button active-action" data-testid="xkore-replace" on:click={()=>coreAction('replace',selected.id)}>{t.replace}</button><button type="button" class="button" data-testid="xkore-promote" disabled={ids.length===4} on:click={()=>coreAction('add',selected.id)}>＋ {t.addAs}</button>{/if}
              <button type="button" class="button" data-testid="xkore-inspect" on:click={()=>inspect(selected.id)}>{t.details} ↗</button>
            </div>
          </header>
          <details class="relationship-panel" open>
            <summary>{t.pageRelations} <strong>{selectedEdges.length}</strong></summary>
            {#each selectedEdges as edge (JSON.stringify([edge.from,edge.to,edge.relationId]))}
              <div class="edge-row">
                <div class="edge-detail"><span class="edge-entity">{display(edge.from,positions.get(edge.from)?.label)}</span><span aria-hidden="true" class="edge-arrow">→</span><strong>{edge.label}</strong><span aria-hidden="true" class="edge-arrow">→</span><span class="edge-entity">{display(edge.to,positions.get(edge.to)?.label)}</span></div>
                <details class="proof"><summary>{formatNumber(edge.assertionCount)} {t.assertions}</summary><div><strong>{t.proof}</strong>{#if edge.assertionRefs?.length}<p>{edge.assertionRefs.join(' · ')}</p>{/if}{#if edge.sourceRefs?.length}<strong>{t.sources}</strong><p>{edge.sourceRefs.join(' · ')}</p>{/if}{#if edge.evidenceTruncated}<p>{t.moreEvidence}</p>{/if}</div></details>
              </div>
            {:else}<p class="edge-empty">{t.noEdge}</p>{/each}
          </details>
        </aside>
      {:else if stale}<aside class="selection-panel" aria-hidden="true"></aside>{:else if live}<p class="selection-hint">{t.selectHint}</p>{/if}
    </div>
  {/if}
</section>
<style>
  .xkore-panel {
    --workspace-inset: 24px;
    overflow: hidden;
    border: 1px solid var(--facet-line);
    border-radius: var(--facet-radius);
    background: var(--facet-surface);
    box-shadow: var(--facet-shadow);
    color: var(--facet-text);
    font-family: var(--facet-font-ui);
  }

  .xkore-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    padding: 16px var(--workspace-inset);
    border-bottom: 1px solid var(--facet-line);
  }
  .xkore-header h2 {
    margin: 0;
    font-size: 1.375rem;
    font-weight: 600;
    line-height: 1.2;
    letter-spacing: -.02em;
  }
  .xkore-header p { margin: 4px 0 0; color: var(--facet-muted); font-size: .875rem; }
  .toolbar-actions, .picker-actions, .mode-controls, .selection-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .toolbar-actions { justify-content: flex-end; }
  .small-button, .exit-button, .search-toggle, .picker-actions button,
  .membership-grid button, .mode-controls button, .filter-controls select,
  .graph-tools button, .page-button, .edge-pagination button, .selection-actions button {
    min-height: 36px;
    border: 1px solid var(--facet-control-line);
    border-radius: var(--facet-control-radius);
    padding: 6px 12px;
    background: var(--facet-surface);
    color: var(--facet-text);
    font-size: .875rem;
    line-height: 1.3;
  }
  .small-button, .exit-button { min-height: 44px; }
  .small-button { min-width: 44px; font-size: 1.125rem; }
  .exit-button { white-space: nowrap; }
  .small-button:hover:not(:disabled), .exit-button:hover,
  .picker-actions button:hover, .membership-grid button:hover,
  .mode-controls button:hover, .display-switch button:hover,
  .graph-tools button:hover:not(:disabled), .page-button:hover:not(:disabled),
  .edge-pagination button:hover:not(:disabled), .selection-actions button:hover:not(:disabled) {
    background: var(--facet-selection);
  }
  .xkore-panel :is(button, select, input, summary):focus-visible {
    outline: 2px solid var(--facet-focus);
    outline-offset: 2px;
  }

  .core-section {
    padding: 16px var(--workspace-inset);
    border-bottom: 1px solid var(--facet-line);
  }
  .section-label {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 8px;
    color: var(--facet-muted);
    font-size: .875rem;
  }
  .section-label strong { color: var(--facet-text); font-variant-numeric: tabular-nums; }

  .slot-a { --core-color: #3673cb; }
  .slot-b { --core-color: #735bc0; }
  .slot-c { --core-color: #147b69; }
  .slot-d { --core-color: #b46116; }
  .core-strip { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
  .core-chip, .empty-slot {
    display: flex;
    min-width: 0;
    min-height: 52px;
    border: 1px solid var(--facet-line);
    border-radius: var(--facet-control-radius);
    background: var(--facet-surface);
  }
  .core-chip { align-items: stretch; border-top: 3px solid var(--core-color); }
  .core-chip.current { border-color: var(--core-color); background: var(--facet-selection); }
  .empty-slot {
    align-items: center;
    justify-content: center;
    border-style: dashed;
    color: var(--facet-muted);
    font-size: .875rem;
    font-weight: 600;
  }
  .core-choice {
    display: flex;
    flex: 1;
    align-items: center;
    gap: 8px;
    min-width: 0;
    padding: 6px 8px;
    text-align: left;
  }
  .core-badge, .letter-mini {
    display: inline-grid;
    place-items: center;
    flex: none;
    width: 23px;
    height: 23px;
    border-radius: 50%;
    background: var(--core-color);
    color: #fff;
    font-size: .75rem;
    font-weight: 700;
  }
  .core-copy { min-width: 0; display: grid; gap: 2px; }
  .core-copy strong {
    overflow: hidden;
    color: var(--facet-text);
    font-size: .875rem;
    font-weight: 600;
    line-height: 1.25;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .core-copy small { color: var(--facet-muted); font-size: .75rem; line-height: 1.2; }
  .remove-core {
    flex: none;
    min-width: 32px;
    padding: 4px;
    color: var(--facet-muted);
    font-size: 1.125rem;
  }
  .remove-core:hover { color: var(--facet-danger); }

  .search-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 12px; }
  .search-toggle {
    min-height: 44px;
    padding-inline: 16px;
    border-color: var(--facet-brand);
    background: var(--facet-brand);
    color: var(--facet-brand-on);
    font-weight: 600;
    text-align: left;
  }
  .search-toggle:hover { border-color: var(--facet-hover); background: var(--facet-hover); }
  .search-toggle:active { border-color: var(--facet-pressed); background: var(--facet-pressed); }
  .action-hint { margin: 4px 0; color: var(--facet-muted); font-size: .875rem; }

  .picker, .membership-filter, .edge-pagination {
    padding: 12px;
    border: 1px solid var(--facet-line);
    border-radius: var(--facet-control-radius);
    background: var(--facet-raised);
  }
  .picker { margin-top: 12px; }
  .picker-actions { margin-bottom: 8px; }
  .picker-form { display: flex; gap: 8px; }
  .picker-form input {
    flex: 1;
    min-width: 0;
    padding: 8px 12px;
    border: 1px solid var(--facet-control-line);
    border-radius: var(--facet-control-radius);
    background: var(--facet-surface);
    color: var(--facet-text);
  }
  .picker-results { max-height: 248px; overflow: auto; padding: 4px; }
  .picker-results button {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    align-items: center;
    width: 100%;
    padding: 8px;
    border-radius: var(--facet-control-radius);
    text-align: left;
  }
  .picker-results button:hover { background: var(--facet-selection); }
  .picker-results strong, .picker-results small { display: block; overflow-wrap: anywhere; }
  .picker-results small { margin-top: 2px; color: var(--facet-muted); font-size: .8125rem; }
  .picker-results p { margin: 8px; color: var(--facet-muted); font-size: .875rem; }
  .result-action { color: var(--facet-brand); font-size: 1.125rem; }

  .xkore-filters { padding: 12px var(--workspace-inset) 16px; }
  .mode-controls button {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    white-space: nowrap;
  }
  .mode-controls button strong {
    min-width: 17px;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .picker-actions button.chosen, .membership-grid button.chosen,
  .mode-controls button.chosen, .display-switch button.chosen, .selection-actions .active-action {
    border-color: var(--facet-brand);
    background: var(--facet-selection);
    color: var(--facet-brand);
    font-weight: 600;
  }
  .mono-count { color: var(--facet-muted); font-size: .875rem; }
  .mono-count strong { color: var(--facet-text); font-variant-numeric: tabular-nums; }
  .membership-filter { margin-top: 8px; }
  .membership-filter summary { font-size: .875rem; font-weight: 600; cursor: pointer; }
  .membership-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(75px, 1fr));
    gap: 8px;
    margin-top: 8px;
  }
  .membership-grid button {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 4px;
    padding-inline: 8px;
    white-space: nowrap;
  }
  .membership-grid button[aria-disabled="true"] { opacity: .6; cursor: default; }
  .filter-controls { display: flex; align-items: end; flex-wrap: wrap; gap: 8px; padding-top: 12px; }
  .filter-controls label { display: grid; gap: 4px; min-width: 80px; max-width: 240px; color: var(--facet-muted); font-size: .875rem; }
  .filter-controls label:first-child { flex: 1 1 124px; }
  .filter-controls select { min-width: 0; max-width: 100%; }
  .display-switch {
    display: flex;
    gap: 2px;
    margin-left: auto;
    padding: 2px;
    border: 1px solid var(--facet-line);
    border-radius: var(--facet-control-radius);
    background: var(--facet-raised);
  }
  .display-switch button {
    min-height: 34px;
    padding: 4px 8px;
    border: 1px solid transparent;
    border-radius: 6px;
    font-size: .875rem;
    white-space: nowrap;
  }

  .results-stage { min-width: 0; border-top: 1px solid var(--facet-line); }
  .workspace-canvas { min-width: 0; }
  .results-stage.has-selection { display: grid; grid-template-columns: minmax(0, 1fr) minmax(235px, 290px); }
  .results-stage.has-selection .selection-panel {
    max-height: 680px;
    overflow: auto;
    border-left: 1px solid var(--facet-line);
  }
  .stale-preview .workspace-canvas { opacity: .55; pointer-events: none; }

  .graph-tools {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
    padding: 8px 12px;
    background: var(--facet-raised);
    color: var(--facet-muted);
    font-size: .875rem;
  }
  .graph-tools > div { display: flex; flex-wrap: wrap; gap: 4px; }
  .graph-tools button { min-width: 36px; padding-inline: 8px; }
  .graph-wrap { position: relative; border-block: 1px solid var(--facet-line); background: var(--facet-canvas); }
  .camera-viewport { height: clamp(310px, 55vh, 560px); overflow: hidden; }
  .camera-svg { display: block; width: 100%; height: 100%; min-width: 0; touch-action: none; cursor: grab; }
  .camera-svg.dragging { cursor: grabbing; user-select: none; }
  .graph-empty { margin: 0; padding: 12px; text-align: center; color: var(--facet-muted); font-size: .875rem; }
  .relation-arrow, .relation-link { fill: none; stroke-linecap: round; stroke-linejoin: round; }
  .relation-arrow { stroke: var(--facet-muted); stroke: context-stroke; stroke-width: 1.5; }
  .relation-link { stroke-width: 1.2; }
  .relation-link.highlighted { stroke-width: 1.6; }
  .relation-link.blocked-route { stroke-dasharray: 4 4; }
  .core-node, .satellite-node { outline: none; cursor: pointer; }
  .core-node:focus-visible .core-body, .core-node:hover .core-body,
  .core-node.node-selected .core-body { stroke-width: 3; }
  .satellite-body { fill: var(--facet-surface); }
  .shared-node .satellite-body { fill: var(--facet-raised); }
  .satellite-node:hover .satellite-body, .satellite-node:focus-visible .satellite-body,
  .satellite-node.node-selected .satellite-body { stroke-width: 3.5; fill: var(--facet-selection); }
  .graph-label {
    fill: var(--facet-text);
    font-size: 12px;
    font-weight: 500;
    paint-order: stroke;
    stroke: var(--facet-canvas);
    stroke-width: 3.6px;
    stroke-linejoin: round;
    pointer-events: none;
  }
  .core-label { font-weight: 600; }
  .core-letter, .satellite-letter { fill: var(--facet-text); font-weight: 600; pointer-events: none; }
  .core-letter { font-size: 24px; }
  .satellite-letter { font-size: 9px; }
  .lexical-fallback { font-style: italic; }

  .route-legend, .edge-pagination {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 12px;
    color: var(--facet-muted);
    font-size: .875rem;
  }
  .route-legend { padding: 8px 12px; }
  .route-degraded { color: var(--facet-warning); }
  .edge-pagination { margin: 0 var(--workspace-inset) 8px; padding: 8px 12px; }
  .edge-pagination small { flex: 1 1 190px; color: inherit; }
  .edge-pagination div { display: flex; flex-wrap: wrap; gap: 8px; margin-left: auto; }

  .xkore-state {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: 8px;
    padding: 12px 16px;
    border-block: 1px solid var(--facet-line);
    background: var(--facet-raised);
    color: var(--facet-muted);
    font-size: .875rem;
    text-align: center;
  }
  .xkore-state.error { flex-direction: column; align-items: start; color: var(--facet-danger); text-align: left; }
  .xkore-state p { margin: 0; }
  .loading-pulse { width: 8px; height: 8px; border-radius: 50%; background: var(--facet-info); }
  .graph-failure, .coverage-notice {
    margin: 0;
    padding: 8px var(--workspace-inset);
    border-bottom: 1px solid var(--facet-line);
    background: var(--facet-raised);
    color: var(--facet-warning);
    font-size: .875rem;
  }

  .node-list { max-height: 600px; overflow: auto; background: var(--facet-surface); }
  .node-list table { width: 100%; border-collapse: collapse; font-size: .875rem; text-align: center; }
  .node-list th, .node-list td { padding: 8px; border-bottom: 1px solid var(--facet-line); }
  .node-list thead th { position: sticky; top: 0; z-index: 1; color: var(--facet-muted); background: var(--facet-raised); font-weight: 600; }
  .node-list th:first-child { min-width: 100px; padding-inline-start: 12px; overflow-wrap: anywhere; text-align: left; }
  .node-list th:last-child { overflow-wrap: anywhere; }
  .node-list tr.current { background: var(--facet-selection); }
  .node-list th button {
    display: block;
    width: 100%;
    min-width: 0;
    min-height: 28px;
    padding: 4px 0;
    color: var(--facet-text);
    font-size: .875rem;
    font-weight: 600;
    text-align: left;
    overflow-wrap: anywhere;
  }
  .node-list td { color: var(--facet-muted); }
  .node-list td .present { color: var(--facet-success); }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  .page-bar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    padding: 8px var(--workspace-inset);
    border-top: 1px solid var(--facet-line);
    color: var(--facet-muted);
    font-size: .875rem;
  }
  .page-bar strong { margin-inline-start: 4px; color: var(--facet-text); font-weight: 600; }
  .page-bar > div { display: flex; gap: 8px; }
  .page-button { white-space: nowrap; }

  .selection-panel { padding: 16px; background: var(--facet-surface); }
  .selection-panel header { display: flex; justify-content: space-between; align-items: start; gap: 12px; flex-wrap: wrap; }
  .selection-type { display: flex; align-items: center; gap: 8px; color: var(--facet-muted); font-size: .875rem; }
  .membership { display: inline-flex; align-items: center; gap: 4px; }
  .letter-mini { width: 20px; height: 20px; font-size: .75rem; }
  .selection-panel h3 { margin: 4px 0 0; font-size: 1.125rem; font-weight: 600; line-height: 1.3; overflow-wrap: anywhere; }
  .selection-actions button { white-space: normal; }
  .relationship-panel { margin-top: 16px; padding-top: 8px; border-top: 1px solid var(--facet-line); }
  .relationship-panel > summary { cursor: pointer; font-size: .875rem; font-weight: 600; }
  .relationship-panel > summary strong { margin-inline-start: 4px; color: var(--facet-muted); }
  .edge-row { display: grid; gap: 4px; margin-top: 8px; padding-block: 8px; border-bottom: 1px solid var(--facet-line); }
  .edge-detail { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 8px; color: var(--facet-text); font-size: .875rem; }
  .edge-detail strong { color: var(--facet-brand); font-weight: 600; }
  .edge-entity { overflow-wrap: anywhere; }
  .edge-arrow, .proof, .edge-empty, .selection-hint { color: var(--facet-muted); }
  .proof, .edge-empty, .selection-hint { font-size: .875rem; }
  .proof summary { cursor: pointer; }
  .proof > div { padding-block: 4px; overflow-wrap: anywhere; }
  .proof p { margin: 2px 0; font-family: var(--facet-font-mono); }
  .edge-empty { margin: 8px 0 0; }
  .selection-hint { margin: 0; padding: 8px var(--workspace-inset) 12px; }

  @media (max-width: 1100px) {
    .results-stage.has-selection { display: block; }
    .results-stage.has-selection .selection-panel {
      max-height: none;
      border-top: 1px solid var(--facet-line);
      border-left: 0;
    }
    .core-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .display-switch { margin-left: 0; }
  }
  @media (max-width: 550px) {
    .xkore-panel { --workspace-inset: 12px; }
    .xkore-header { flex-wrap: wrap; }
    .xkore-header h2 { font-size: 1.25rem; }
    .toolbar-actions { justify-content: flex-start; }
    .exit-button { white-space: normal; }
    .core-choice { gap: 4px; padding-inline: 4px; }
    .core-badge { width: 20px; height: 20px; }
    .core-copy strong { font-size: .8125rem; }
    .filter-controls label:first-child { flex-basis: 100%; max-width: none; }
    .search-toggle, .display-switch { width: 100%; }
    .display-switch button { flex: 1; }
    .node-list th, .node-list td { padding: 8px 4px; }
  }
</style>
