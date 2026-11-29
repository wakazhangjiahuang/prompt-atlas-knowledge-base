(function () {
  'use strict';
  const DATA = window.KNOWLEDGE_DATA || {};
  const EX = window.AtlasExamples;
  const $ = id => document.getElementById(id);
  const arr = value => Array.isArray(value) ? value : [];
  const text = value => typeof value === 'string' ? value : typeof value === 'number' ? String(value) : Array.isArray(value) ? value.map(text).join('\n') : value && typeof value === 'object' ? String(value.text ?? value.content ?? value.description ?? value.label ?? value.name ?? '') : '';
  const esc = EX.escape;
  const count = value => new Intl.NumberFormat('zh-CN').format(Number(value) || 0);
  const unique = values => [...new Set(values.filter(value => value !== undefined && value !== null && value !== '').map(String))];
  const collection = value => Array.isArray(value) ? value : value && typeof value === 'object' ? Object.entries(value).map(([id, item]) => typeof item === 'object' ? {id, ...item} : {id, name: item}) : [];
  const listText = value => arr(value).length ? value.map(text).filter(Boolean) : text(value) ? [text(value)] : [];
  const own = (object, key) => Object.prototype.hasOwnProperty.call(object || {}, key);
  const sourceIds = item => unique([...arr(item.sourceIds), item.sourceId, ...arr(item.sourceLocations).map(location => location.sourceId)]);
  const items = collection(DATA.items).filter(item => item && item.id).map(item => ({...item, id: String(item.id)}));
  const itemMap = new Map(items.map(item => [item.id, item]));
  const categories = collection(DATA.categories);
  const categoryMap = new Map(categories.map(item => [String(item.id), item]));
  const families = collection(DATA.families);
  const familyMap = new Map(families.map(item => [String(item.id), item]));
  const sources = collection(DATA.sources);
  const sourceMap = new Map(sources.map(item => [String(item.id), item]));
  const records = collection(DATA.sourceRecords).map((record, index) => ({...record, _id: String(record.id || record.recordId || `source-record-${index}`)}));
  const recordMap = new Map(records.map(record => [record._id, record]));
  const categoryName = id => categoryMap.get(String(id))?.name || categoryMap.get(String(id))?.title || id || '未分类';
  const familyName = id => familyMap.get(String(id))?.name || id || '';
  const sourceName = id => sourceMap.get(String(id))?.title || sourceMap.get(String(id))?.name || id || '来源待补';
  const itemTitle = item => item.title || item.code || item.name || '未命名条目';
  const itemCode = item => item.code || item.name || '';
  const itemMeaning = item => text(item.meaning || item.summary || item.definition);
  const canonicalIds = record => unique([...arr(record.canonicalIds), ...arr(record.itemIds), record.canonicalId, record.itemId, record.canonicalItemId]).filter(id => itemMap.has(id));
  const recordCode = record => record.originalCode || record.rawCode || record.code || record.originalName || record.rawName || record.name || record.title || record._id;
  const recordMeaning = record => text(record.purposeZh || record.originalDefinition || record.rawDefinition || record.definition || record.meaning || record.description || record.summary || record.originalMeaning);
  const normalized = value => String(value || '').toLocaleLowerCase().normalize('NFKC').replace(/\s+/g, ' ').trim();
  const searchText = item => normalized([itemCode(item), itemTitle(item), itemMeaning(item), categoryName(item.category), familyName(item.family), ...arr(item.aliases), ...arr(item.searchTerms), ...arr(item.tags)].join(' '));
  const searchable = new Map(items.map(item => [item.id, searchText(item)]));
  const codeGroups = new Map();
  for (const item of items) {
    const key = normalized(itemCode(item));
    if (key) codeGroups.set(key, [...(codeGroups.get(key) || []), item]);
  }
  const sameNames = item => [...new Map([...(codeGroups.get(normalized(itemCode(item))) || []),...arr(item.relatedButDistinctIds).map(id=>itemMap.get(id)).filter(Boolean)].map(other=>[other.id,other])).values()].filter(other => other.id !== item.id);
  const galleryItems = items.filter(item => item.galleryVisibility!=='reference'&&EX.hasExample(item)).sort((a, b) => {
    const orderA = Number.isFinite(Number(a.featuredOrder)) && a.featuredOrder !== null ? Number(a.featuredOrder) : 100000;
    const orderB = Number.isFinite(Number(b.featuredOrder)) && b.featuredOrder !== null ? Number(b.featuredOrder) : 100000;
    return orderA - orderB || Number(Boolean(b.featured)) - Number(Boolean(a.featured));
  });
  const gallerySampleCount = typeof DATA.meta?.gallerySampleCount==='number'&&Number.isFinite(DATA.meta.gallerySampleCount)?DATA.meta.gallerySampleCount:galleryItems.length;
  const STORAGE = {favorites:'prompt-atlas:knowledge-favorites:v3', drafts:'prompt-atlas:knowledge-drafts:v3'};
  let storageAvailable = true;
  function readStorage(key, fallback) {
    try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; }
    catch { storageAvailable = false; return fallback; }
  }
  function saveStorage(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); storageAvailable = true; return true; }
    catch { storageAvailable = false; return false; }
  }
  const storedFavorites = readStorage(STORAGE.favorites, []);
  const favorites = new Set(arr(storedFavorites).filter(id => itemMap.has(String(id))).map(String));
  const storedDrafts = readStorage(STORAGE.drafts, {});
  const drafts = storedDrafts && typeof storedDrafts === 'object' && !Array.isArray(storedDrafts) ? storedDrafts : {};
  const state = {
    page:'gallery',
    gallery:{query:'', category:'all', source:'all', kind:'all', favorites:false, page:1},
    knowledge:{query:'', category:'all', source:'all', favorites:false, mode:'canonical', page:1},
    detail:null, detailTab:'example', lastFocus:null, imageInspector:{index:0,zoom:100,background:'light'},
    mcp:{endpoint:'', status:'unknown', checkedEndpoint:'', result:'', busy:false, version:'2026-07-28'}
  };
  const PAGE_SIZE = {gallery:18, knowledge:30};
  const icons = {
    search:'<circle cx="10.8" cy="10.8" r="6.4"/><path d="m16 16 4.5 4.5"/>',
    star:'<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9Z"/>',
    copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v10a1 1 0 0 0 1 1h4"/>',
    download:'<path d="M12 3v12m-4-4 4 4 4-4M4 16v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
    close:'<path d="m6 6 12 12M18 6 6 18"/>',
    external:'<path d="M14 3h7v7m0-7L10 14M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5"/>'
  };
  function icon(name, filled=false) { return `<svg viewBox="0 0 24 24" fill="${filled ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || ''}</svg>`; }
  function hydrateIcons(root=document) { root.querySelectorAll('[data-icon]').forEach(node => { node.outerHTML = icon(node.dataset.icon); }); }
  function safeURL(value) {
    if (typeof value !== 'string' || !value) return '';
    try { const url = new URL(value, location.href); return ['https:', 'http:'].includes(url.protocol) ? url.href : ''; }
    catch { return ''; }
  }
  function link(url, label, className='') {
    const safe = safeURL(url);
    return safe ? `<a href="${esc(safe)}" target="_blank" rel="noopener noreferrer"${className ? ` class="${esc(className)}"` : ''}>${esc(label)} ${icon('external')}</a>` : `<span>${esc(label)}</span>`;
  }
  function toast(message) {
    $('toast').textContent = message;
    $('toast').classList.add('visible');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => $('toast').classList.remove('visible'), 3200);
  }
  function quietStats(values) { return values.map(([value, label]) => `<div class="quiet-stat"><strong>${esc(typeof value === 'number' ? count(value) : value)}</strong>${esc(label)}</div>`).join(''); }
  function textBlocks(value) { return listText(value).map(line => `<p>${esc(line)}</p>`).join(''); }
  function bulletList(value) { const lines=listText(value); return lines.length ? `<ul>${lines.map(line => `<li>${esc(line)}</li>`).join('')}</ul>` : ''; }
  function typeLabel(item) {
    if (item.implementationType === 'extension-preset') return '第三方扩展预设';
    if (item.kind === 'official' || item.type === 'official') return '官方功能';
    if (item.kind === 'method' || item.type === 'method') return '提示方法';
    if (item.kind === 'custom') return '自定义指令';
    return '社区短标签';
  }
  function sourceGroups() {
    const groups = new Map();
    for (const source of sources) {
      const key = safeURL(source.url) || `id:${source.id}`;
      if (!groups.has(key)) groups.set(key, {...source, ids:[String(source.id)], duplicates:[]});
      else { groups.get(key).ids.push(String(source.id)); groups.get(key).duplicates.push(source); }
    }
    return [...groups.values()];
  }
  const groupedSources = sourceGroups();
  function setupOptions() {
    const options = (list, label) => `<option value="all">${label}</option>${list.map(item => `<option value="${esc(item.id)}">${esc(item.name || item.title || item.id)}</option>`).join('')}`;
    const sourceOptions = `<option value="all">全部来源</option>${groupedSources.map(source => `<option value="${esc(source.id)}">${esc(source.title || source.name || source.id)}</option>`).join('')}`;
    ['gallery-category','knowledge-category'].forEach(id => $(id).innerHTML = options(categories,'全部分类'));
    ['gallery-source','knowledge-source'].forEach(id => $(id).innerHTML = sourceOptions);
  }
  function matchingSource(item, id) {
    if (id === 'all') return true;
    const group = groupedSources.find(source => source.ids.includes(id));
    return sourceIds(item).some(sourceId => (group?.ids || [id]).includes(sourceId));
  }
  function matchesQuery(value, query) {
    const terms = normalized(query).split(' ').filter(Boolean);
    return !terms.length || terms.every(term => value.includes(term));
  }
  function filteredGallery() {
    const filter = state.gallery;
    return galleryItems.filter(item => matchesQuery(searchable.get(item.id), filter.query) && (filter.category==='all' || String(item.category)===filter.category) && matchingSource(item, filter.source) && (filter.kind==='all' || EX.kindOf(item)===filter.kind) && (!filter.favorites || favorites.has(item.id)));
  }
  function recordCategory(record) { return record.category || itemMap.get(canonicalIds(record)[0])?.category || ''; }
  function recordSearch(record) {
    return normalized([recordCode(record),recordMeaning(record),record.sourceLocator,record.locator,...arr(record.aliases),...canonicalIds(record).map(id=>searchable.get(id)),...sourceIds(record).map(sourceName)].join(' '));
  }
  function filteredKnowledge() {
    const filter = state.knowledge;
    if (filter.mode==='records') return records.filter(record => matchesQuery(recordSearch(record), filter.query) && (filter.category==='all' || String(recordCategory(record))===filter.category) && matchingSource(record, filter.source) && (!filter.favorites || canonicalIds(record).some(id=>favorites.has(id))));
    return items.filter(item => matchesQuery(searchable.get(item.id), filter.query) && (filter.category==='all' || String(item.category)===filter.category) && matchingSource(item, filter.source) && (!filter.favorites || favorites.has(item.id)));
  }
  function pagerMarkup(total, page, size, section) {
    const pages = Math.max(1,Math.ceil(total/size));
    if (!total) return '';
    return `<p class="pagination-info">第 ${count((page-1)*size+1)}–${count(Math.min(page*size,total))} 条，共 ${count(total)} 条</p><div class="pagination-buttons"><button data-action="page" data-section="${section}" data-value="${page-1}" ${page<=1?'disabled':''}>上一页</button><span class="pagination-current">${count(page)} / ${count(pages)}</span><button data-action="page" data-section="${section}" data-value="${page+1}" ${page>=pages?'disabled':''}>下一页</button></div>`;
  }
  function favoriteButton(item) {
    const saved=favorites.has(item.id);
    return `<button class="icon-button ${saved?'is-saved':''}" data-action="favorite" data-id="${esc(item.id)}" aria-label="${saved?'取消收藏':'收藏'} ${esc(itemTitle(item))}" aria-pressed="${saved}">${icon('star',saved)}</button>`;
  }
  function galleryCard(item) {
    return `<article class="app-card" data-card-id="${esc(item.id)}"><div class="card-preview" data-action="open-item" data-id="${esc(item.id)}" data-tab="example" role="button" tabindex="0" aria-label="展开 ${esc(itemTitle(item))} 的完整样例">${EX.render(item)}</div><div class="card-body"><div class="card-heading"><div><h2>${esc(itemTitle(item))}</h2><p class="card-code">${esc(itemCode(item))}${sameNames(item).length?' · 同名异义':''}</p></div>${favoriteButton(item)}</div><p class="card-meaning">${esc(itemMeaning(item))}</p><div class="card-actions"><div><button class="button primary" data-action="open-item" data-id="${esc(item.id)}" data-tab="editor">使用指令</button><button class="text-button" data-action="open-item" data-id="${esc(item.id)}" data-tab="source">来源</button></div><span class="card-tag">${esc(categoryName(item.category))}</span></div></div></article>`;
  }
  function renderGallery() {
    const results=filteredGallery(), filter=state.gallery;
    filter.page=Math.min(filter.page,Math.max(1,Math.ceil(results.length/PAGE_SIZE.gallery)));
    $('gallery-grid').innerHTML = results.length ? results.slice((filter.page-1)*PAGE_SIZE.gallery,filter.page*PAGE_SIZE.gallery).map(galleryCard).join('') : `<div class="empty-state"><h3>${filter.favorites?'当前筛选下没有收藏样例':'没有找到匹配的样例'}</h3><p>图库只展示输入与输出完备的示例。完整条目仍可在全部知识中检索。</p><div class="button-row" style="justify-content:center"><button class="button" data-action="reset-gallery">重置筛选</button><button class="button primary" data-action="search-all">在全部知识中搜索</button></div></div>`;
    $('gallery-result-count').textContent=`${filter.favorites?'已收藏 · ':''}${count(results.length)} 个可查看样例 · 示例用于理解用途，未代表效果实测`;
    $('gallery-pagination').innerHTML=pagerMarkup(results.length,filter.page,PAGE_SIZE.gallery,'gallery');
    $('gallery-favorites').classList.toggle('is-active',filter.favorites);
    $('gallery-favorites').setAttribute('aria-pressed',String(filter.favorites));
  }
  function knowledgeRow(item) {
    const hasExample=EX.hasExample(item), related=sameNames(item), src=sourceIds(item);
    return `<article class="knowledge-row"><div><div class="knowledge-name"><strong>${esc(itemTitle(item))}</strong><code>${esc(itemCode(item))}</code>${related.length?'<span class="small-label ambiguous">同名异义</span>':''}${item.instructionReviewStatus==='draft'?'<span class="small-label">规则草案</span>':''}</div><p class="knowledge-summary">${esc(itemMeaning(item))}</p></div><div class="knowledge-meta knowledge-category-column">${esc(categoryName(item.category))}</div><div class="knowledge-meta knowledge-example-column"><span class="small-label ${hasExample?'ready':''}">${hasExample?'有具体样例':'样例待补'}</span></div><div class="knowledge-meta knowledge-source-column">${esc(src.length===1?sourceName(src[0]):`${src.length} 个来源`)}</div><div class="knowledge-actions"><button class="text-button" data-action="open-item" data-id="${esc(item.id)}" data-tab="${hasExample?'example':'source'}">详情</button>${favoriteButton(item)}</div></article>`;
  }
  function recordRow(record) {
    const related=canonicalIds(record),src=sourceIds(record);
    return `<article class="knowledge-row"><div><div class="knowledge-name"><strong>${esc(recordCode(record))}</strong><span class="small-label">来源原名</span></div><p class="knowledge-summary">${esc(recordMeaning(record)||'来源中的释义尚未完整记录，请打开原文定位。')}</p></div><div class="knowledge-meta knowledge-category-column">${esc(categoryName(recordCategory(record)))}</div><div class="knowledge-meta knowledge-example-column">${related.length?`关联 ${related.length} 个条目`:'尚未关联规范条目'}</div><div class="knowledge-meta knowledge-source-column">${esc(src.map(sourceName).join('、')||'来源待补')}</div><div class="knowledge-actions"><button class="text-button" data-action="open-record" data-id="${esc(record._id)}">回查来源</button></div></article>`;
  }
  function renderKnowledge() {
    const results=filteredKnowledge(),filter=state.knowledge;
    filter.page=Math.min(filter.page,Math.max(1,Math.ceil(results.length/PAGE_SIZE.knowledge)));
    $('knowledge-list').innerHTML=results.length?results.slice((filter.page-1)*PAGE_SIZE.knowledge,filter.page*PAGE_SIZE.knowledge).map(filter.mode==='records'?recordRow:knowledgeRow).join(''):`<div class="empty-state"><h3>${filter.favorites?'没有匹配的收藏':'没有匹配的记录'}</h3><p>试试代码、中文用途、别名或另一组筛选条件。</p><button class="button" data-action="reset-knowledge">重置筛选</button></div>`;
    $('knowledge-result-count').textContent=`${filter.favorites?'仅收藏 · ':''}${count(results.length)} ${filter.mode==='records'?'条来源记录':'个规范条目'}${filter.mode==='records'?' · 保留来源原名及规范条目关联':''}`;
    $('knowledge-pagination').innerHTML=pagerMarkup(results.length,filter.page,PAGE_SIZE.knowledge,'knowledge');
    document.querySelectorAll('[data-action="knowledge-mode"]').forEach(button=>{const active=button.dataset.mode===filter.mode;button.classList.toggle('is-active',active);button.setAttribute('aria-pressed',String(active));});
  }
  function resetGallery() {
    Object.assign(state.gallery,{query:'',category:'all',source:'all',kind:'all',favorites:false,page:1});
    $('gallery-query').value='';$('gallery-category').value='all';$('gallery-source').value='all';$('gallery-example').value='all';
    renderGallery();syncFavoriteCount();
  }
  function resetKnowledge() {
    Object.assign(state.knowledge,{query:'',category:'all',source:'all',favorites:false,page:1});
    $('knowledge-query').value='';$('knowledge-category').value='all';$('knowledge-source').value='all';renderKnowledge();syncFavoriteCount();
  }
  function syncFavoriteCount() {
    $('header-favorite-count').textContent=count(favorites.size);
    const active=state.page==='knowledge'?state.knowledge.favorites:state.page==='gallery'&&state.gallery.favorites;
    $('header-favorites').classList.toggle('is-active',Boolean(active));
    $('header-favorites').setAttribute('aria-pressed',String(Boolean(active)));
  }
  function toggleFavorite(id) {
    if (!itemMap.has(id)) return;
    if (favorites.has(id)) favorites.delete(id);else favorites.add(id);
    const persisted=saveStorage(STORAGE.favorites,[...favorites]);
    renderGallery();renderKnowledge();syncFavoriteCount();
    if (!persisted) toast('收藏已在本次页面中更新；浏览器未允许保存到本地。');
  }
  function sourceCountMarkup(source) {
    const fields=[['作者标称',source.declaredCount??source.authorClaimedCount],['实读行数',source.observedRows??source.countedRows],['实读名称',source.observedUniqueNames??source.uniqueNames],['入选名称',source.selectedNameCount]];
    const rendered=fields.filter(([,value])=>value!==undefined&&value!==null&&value!=='').map(([label,value])=>`<span>${esc(label)} ${esc(typeof value==='number'?count(value):value)}</span>`).join('');
    return rendered?`<div class="source-counts">${rendered}</div>`:'';
  }
  function sourceRow(source,index) {
    const note=source.note||source.description||source.sourceRole||'',scope=source.observationScope,effect=source.effectEvidence;
    return `<article class="source-row" id="source-${esc(source.id)}"><div class="source-id">${String(index+1).padStart(2,'0')}</div><div><h2>${link(source.url,source.title||source.name||source.id)}</h2>${note?`<p class="source-note">${esc(text(note))}</p>`:''}${scope?`<p class="source-note">实读范围：${esc(text(scope))}</p>`:''}${effect?`<p class="source-note">效果证据：${esc(text(effect))}</p>`:''}${sourceCountMarkup(source)}<p class="source-date">${esc([source.author,source.kind||source.type,source.checkedAt?`核验 ${source.checkedAt}`:''].filter(Boolean).join(' · '))}</p></div><button class="text-button" data-action="filter-source" data-id="${esc(source.id)}">查看收录条目 →</button></article>`;
  }
  function readableCoverage(value) {
    if (!value || typeof value!=='object') return '';
    const labels={sourceRecordCount:'来源记录',mappedRecordCount:'已关联记录',definitionReadRecords:'读到定义的记录',nameOnlyRecords:'仅有名称的记录',totalItems:'规范条目',canonicalCommunityItems:'社区规范条目',curatedSupplementItems:'补充精选条目',readyItems:'名称与定义可查',instructionReviewedItems:'规则逐条审校',instructionDraftItems:'规则草案',sampleCompleteItems:'含样例规范项',galleryDistinctSamples:'独立用途样例',actualModelEffectTestedItems:'模型效果实测',needsReviewItems:'待审阅',fullSourceGroups:'完整核读来源组',curatedSupportSources:'精选支持来源',mergedRecordReduction:'归并减少记录',canonicalCount:'规范条目',canonicalItemCount:'规范条目',itemCount:'规范条目',sourceCount:'来源',categoryCount:'分类',familyCount:'任务家族',exampleCount:'完整样例',reviewedCount:'已审阅',pendingCount:'待审阅',rawCount:'原始记录',uniqueNameCount:'不同名称',duplicateCount:'合并重复'};
    return Object.entries(labels).filter(([key])=>own(value,key)&&['string','number'].includes(typeof value[key])).map(([key,label])=>`<li>${esc(label)}：${esc(typeof value[key]==='number'?count(value[key]):value[key])}</li>`).join('');
  }
  function projectLinksMarkup() {
    const meta=DATA.meta||{};
    return `<span>${safeURL(meta.githubUrl)?link(meta.githubUrl,'GitHub 源码'):'GitHub 仓库：待创建'}</span>${safeURL(meta.liveUrl)?`<span>${link(meta.liveUrl,'在线版本')}</span>`:''}${safeURL(meta.mcpUrl)?`<span>${link(meta.mcpUrl,'MCP 服务地址')}</span>`:''}`;
  }
  function renderSources() {
    const meta=DATA.meta||{},coverage=DATA.coverage||{};
    $('source-stats').innerHTML=quietStats([[groupedSources.length,'去重来源'],[records.length,'来源记录']]);
    const method=text(meta.method)||'按原始来源保留记录，再关联到规范条目；相同名称不同含义分别保留。图库仅展示已补齐具体输入与输出的样例。';
    const limitations=listText(meta.limitations);
    const testPlan=meta.testPlan||DATA.testPlan;
    $('source-method').innerHTML=`<section class="method-card"><h2>收录与计数</h2><p>${esc(method)}</p><p>${count(records.length)} 条来源记录关联到 ${count(items.length)} 个规范条目。图库展示 ${count(gallerySampleCount)} 个独立用途样例；共用样例的相关条目仍可在详情查看。该数量不等于全部有样例的规范条目数量，也不等于独立功能或通过效果测试的数量。</p>${readableCoverage(coverage)?`<details><summary>查看数据覆盖</summary><ul>${readableCoverage(coverage)}</ul></details>`:''}${coverage.note?textBlocks(coverage.note):''}</section><section class="method-card"><h2>证据与使用边界</h2>${limitations.length?bulletList(limitations):'<p>公开来源中的名称和释义可以核对；快捷词通常需要先定义。示例用于说明目标形式，未作为模型效果保证。</p>'}<p>本次未进行统一模型效果 A/B 测试。官方功能需从相应产品入口使用，第三方扩展预设依赖其运行环境。</p></section>${testPlan?`<section class="method-card"><h2>后续实测建议</h2>${typeof testPlan==='object'&&!Array.isArray(testPlan)?textBlocks(testPlan.description||testPlan.note)+bulletList(testPlan.steps||testPlan.criteria||testPlan.items):bulletList(testPlan)}</section>`:''}`;
    if(coverage.reviewScope||arr(coverage.pendingScopes).length||arr(coverage.unreadSources).length) $('source-method').insertAdjacentHTML('beforeend',`<section class="method-card"><h2>完整覆盖的范围</h2>${textBlocks(coverage.reviewScope)}${bulletList(coverage.pendingScopes)}${arr(coverage.unreadSources).length?`<details><summary>未计入完整覆盖的来源</summary><ul>${coverage.unreadSources.map(source=>`<li>${link(source.url,source.title||source.url)}<br>${esc(source.reason||'')}</li>`).join('')}</ul></details>`:''}</section>`);
    $('source-method').insertAdjacentHTML('beforeend',`<section class="method-card"><h2>项目与复用</h2><div class="project-links">${projectLinksMarkup()}</div><p>源码、页面和服务链接仅使用本次交付数据中记录的真实地址。</p></section>`);
    $('source-list').innerHTML=groupedSources.map(sourceRow).join('')||'<div class="empty-state"><h3>来源信息尚未加载</h3></div>';
  }
  function locationsOf(item) {
    const locations=arr(item.sourceLocations).map(location=>({...location,url:location.url||sourceMap.get(String(location.sourceId))?.url}));
    if (locations.length) return locations;
    return sourceIds(item).map((id,index)=>({sourceId:id,url:arr(item.sourceURLs)[index]||sourceMap.get(id)?.url,locator:item.sourceLocator||item.locator||''}));
  }
  function sourceLocationsMarkup(item) {
    const locations=locationsOf(item);
    return locations.length?locations.map(location=>`<div class="boundary-source">${link(location.url,sourceName(location.sourceId))}${location.originalCode?`<p>原名：${esc(location.originalCode)}</p>`:''}${location.locator?`<p>定位：${esc(text(location.locator))}</p>`:''}${location.note?`<p>${esc(text(location.note))}</p>`:''}</div>`).join(''):'<p>尚未补齐可点击的原文定位。</p>';
  }
  function boundaryMarkup(item) {
    const peers=sameNames(item),aliases=arr(item.aliases);
    const evidence=item.evidenceNote||item.evidenceExplanation||'';
    const evidenceStatus=item.evidenceStatus==='name-and-definition-found'?'已见名称与作者定义；功效未经过本库统一实测。':item.evidenceStatus==='official-documented'?'可在官方文档中核对功能说明。':'';
    return `<section class="boundary-section"><h3>用途与性质</h3><p>${esc(itemMeaning(item))}</p><p>${esc(typeLabel(item))}${item.status==='candidate'||item.reviewStatus==='candidate'?' · 候选条目':''}${item.family?` · ${esc(familyName(item.family))}`:''}</p></section>${item.acceptance?`<section class="boundary-section"><h3>验收标准</h3>${bulletList(item.acceptance)}</section>`:''}${item.limitation||item.limitations?`<section class="boundary-section"><h3>适用边界</h3>${bulletList(item.limitation||item.limitations)}</section>`:''}${aliases.length?`<section class="boundary-section"><h3>已记录别名</h3><p>${esc(aliases.join('、'))}</p></section>`:''}${peers.length?`<section class="boundary-section"><h3>同名不同义</h3><p>同一写法还关联到下列独立条目，请结合定义选择。</p><div class="button-row">${peers.map(peer=>`<button class="button" data-action="open-item" data-id="${esc(peer.id)}" data-tab="source">${esc(itemTitle(peer))}</button>`).join('')}</div></section>`:''}<section class="boundary-section"><h3>证据与原文</h3>${evidence?`<p>${esc(text(evidence))}</p>`:evidenceStatus?`<p>${esc(evidenceStatus)}</p>`:''}${sourceLocationsMarkup(item)}</section>`;
  }
  function freshDraft(item) {
    const draft=own(drafts,item.id)&&drafts[item.id]&&typeof drafts[item.id]==='object'?drafts[item.id]:{};
    return {templateId:typeof draft.templateId==='string'?draft.templateId:'',task:typeof draft.task==='string'?draft.task:'',material:typeof draft.material==='string'?draft.material:'',mode:draft.mode==='brief'?'brief':'standard',variables:draft.variables&&typeof draft.variables==='object'&&!Array.isArray(draft.variables)?{...draft.variables}:{}};
  }
  function instructionOf(item,draft) { const template=arr(item.curatedTemplates).find(template=>template.id===(draft||freshDraft(item)).templateId); return text(template?.prompt||item.instruction||item.prompt); }
  function variableNames(item,draft) {
    return unique([...instructionOf(item,draft).matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)].map(match=>match[1].trim()));
  }
  function binding(name) {
    const key=normalized(name);
    if (/^(任务|目标|问题|需求|task|goal|question|objective|request)$/.test(key)) return 'task';
    if (/^(材料|原始材料|原文|内容|方案|素材|文本|material|materials|content|text|input|source|plan)$/.test(key)) return 'material';
    return '';
  }
  function composePrompt(item,draft=freshDraft(item)) {
    const instruction=instructionOf(item,draft);
    if (!instruction) return {prompt:'',missing:[],ready:false};
    const values={...draft.variables},missing=[];
    const rendered=instruction.replace(/\{\{\s*([^{}]+?)\s*\}\}/g,(_whole,name)=>{
      const key=name.trim(),bind=binding(key),value=bind?draft[bind]:values[key];
      if (typeof value==='string'&&value.trim()) return value.trim();
      missing.push(key);return `{{${key}}}`;
    });
    const blocks=[];
    if (draft.task.trim()) blocks.push(`【任务】\n${draft.task.trim()}`);
    else if (!variableNames(item,draft).some(name=>binding(name)==='task')) { blocks.push('【任务】\n{{任务}}');missing.push('任务'); }
    blocks.push(`【执行要求】\n${rendered}`);
    if (draft.material.trim()) blocks.push(`【材料】\n${draft.material.trim()}`);
    blocks.push(`【输出要求】\n${draft.mode==='brief'?'给出简短、明确的结果，保留完成任务必需的信息。':'给出结构清晰、信息完整的结果；按任务需要使用小标题、列表或表格。'}`);
    if (item.acceptance) blocks.push(`【验收标准】\n${listText(item.acceptance).join('\n')}`);
    if (item.limitation||item.limitations) blocks.push(`【适用边界】\n${listText(item.limitation||item.limitations).join('\n')}`);
    return {prompt:blocks.join('\n\n'),missing:unique(missing),ready:true};
  }
  function draftHasInput(draft) { return Boolean(draft.templateId||draft.task.trim()||draft.material.trim()||draft.mode==='brief'||Object.values(draft.variables).some(value=>typeof value==='string'&&value.trim())); }
  function draftRuleNotice(item) { return item.instructionReviewStatus==='draft'?'<p class="notice editor-note"><strong>规则草案</strong> · 此规则仍是按功能家族整理的草案，尚未逐条校正；可查看与自行编辑。</p>':''; }
  function editorMarkup(item) {
    const draft=freshDraft(item),result=composePrompt(item,draft),extra=variableNames(item,draft).filter(name=>!binding(name)),templates=arr(item.curatedTemplates);
    if (!result.ready) return `${draftRuleNotice(item)}<div class="empty-state"><h3>指令内容待补</h3><p>本条保留了名称与来源，尚无完整的可编辑执行规则。请先回查出处。</p><button class="button" data-action="item-tab" data-item-tab="source">查看来源</button></div>`;
    return `${draftRuleNotice(item)}<p class="notice editor-note">本地指令编辑器：只组合你的输入与已有规则，不调用模型，不生成任务答案。${typeLabel(item)==='官方功能'?' 产品功能需在对应官方入口开启。':''}</p><div class="editor-layout"><div class="editor-form">${templates.length?`<div class="editor-field"><label for="editor-template">执行模板</label><select id="editor-template"><option value="">标准执行规则</option>${templates.map(template=>`<option value="${esc(template.id)}" ${draft.templateId===template.id?'selected':''}>${esc(template.title||template.id)} · 精修模板</option>`).join('')}</select></div>`:''}<div class="editor-field"><label for="editor-task">你的任务</label><textarea id="editor-task" data-draft-field="task" placeholder="例如：把这段产品说明改得更自然，适合发给客户。">${esc(draft.task)}</textarea></div><div class="editor-field"><label for="editor-material">材料（按需填写）</label><textarea id="editor-material" data-draft-field="material" placeholder="粘贴需要处理的原文、数据或背景信息。">${esc(draft.material)}</textarea></div><div class="editor-field editor-inline"><div><label for="editor-mode">输出篇幅</label><select id="editor-mode" data-draft-field="mode"><option value="standard" ${draft.mode==='standard'?'selected':''}>标准</option><option value="brief" ${draft.mode==='brief'?'selected':''}>简短</option></select></div>${EX.plain(item.exampleInput)?'<div class="editor-example-fill"><button class="text-button" data-action="fill-example">填入示例任务</button></div>':''}</div>${extra.length?`<div class="editor-variables"><h3>补充模板变量</h3>${extra.map((name,index)=>`<div class="editor-field"><label for="editor-var-${index}">${esc(name)}</label><input id="editor-var-${index}" data-draft-variable="${esc(name)}" value="${esc(draft.variables[name]||'')}" autocomplete="off" placeholder="填写 ${esc(name)}"></div>`).join('')}</div>`:''}<details class="rule-details"><summary>查看原始执行规则</summary><pre>${esc(instructionOf(item))}</pre></details><p class="editor-storage-note" id="editor-storage-note">${storageAvailable?'草稿仅保存在当前浏览器。':'当前浏览器未允许本地保存，草稿只保留到本次页面关闭。'}</p></div><div class="editor-output-panel"><div class="editor-output-head"><h3>当前完整指令</h3><span class="small-label">本地组合</span></div><textarea id="editor-output" readonly aria-label="当前完整指令">${esc(result.prompt)}</textarea><p class="editor-output-status ${result.missing.length?'':'ready'}" id="editor-status">${esc(result.missing.length?`尚未填写：${result.missing.join('、')}。复制后仍需补齐这些占位字段。`:'当前模板字段已填写；请按自己的任务检查内容后使用。')}</p><div class="editor-controls"><button class="text-button" data-action="clear-draft">清空本条草稿</button><button class="button primary" data-action="copy-prompt">${icon('copy')}复制当前指令</button></div></div></div>`;
  }
  function renderItemContent() {
    const item=itemMap.get(state.detail?.id);if(!item)return;
    const tab=state.detailTab;
    document.querySelectorAll('[data-action="item-tab"]').forEach(button=>{const active=button.dataset.itemTab===tab;button.classList.toggle('is-active',active);button.setAttribute('aria-selected',String(active));button.tabIndex=active?0:-1;});
    if(tab==='editor') $('item-content').innerHTML=editorMarkup(item);
    else if(tab==='source') $('item-content').innerHTML=boundaryMarkup(item);
    else $('item-content').innerHTML=`<div class="detail-example">${EX.render(item,{large:true})}</div><p class="example-provenance">${esc(item.exampleProvenance==='constructed'?'本次制作的用途示例，不代表已通过统一模型效果测试。':text(item.exampleProvenance)||'此处展示具体用途与输出形式，属于示例，不代表已通过统一模型效果测试。')}${item.exampleNote&&EX.kindOf(item)!=='image'?` ${esc(item.exampleNote)}`:''}</p><div class="detail-actions"><button class="button primary" data-action="item-tab" data-item-tab="editor">编辑我的指令</button><button class="text-button" data-action="item-tab" data-item-tab="source">查看来源与边界</button></div>`;
    $('item-content').scrollTop=0;
    if(tab==='example'&&EX.kindOf(item)==='image'&&$('image-inspector')) {
      state.imageInspector={index:0,zoom:100,background:'light'};
      requestAnimationFrame(layoutInspectorImage);
    }
  }
  function currentInspectorImage() {
    const item=itemMap.get(state.detail?.id);
    return item&&EX.kindOf(item)==='image'?EX.imageAssets(item)[state.imageInspector.index]:null;
  }
  function layoutInspectorImage() {
    const viewport=$('image-inspector-viewport'),stage=$('image-inspector-stage'),bitmap=$('image-inspector-bitmap'),image=currentInspectorImage();
    if(!viewport||!stage||!bitmap||!image||!viewport.clientWidth)return;
    const width=image.width||bitmap.naturalWidth,height=image.height||bitmap.naturalHeight;
    if(!width||!height)return;
    const fit=Math.min(Math.max(1,viewport.clientWidth-32),Math.max(1,viewport.clientHeight-32)*(width/height));
    const displayedWidth=fit*state.imageInspector.zoom/100,displayedHeight=displayedWidth*height/width;
    bitmap.style.width=`${displayedWidth}px`;bitmap.style.height=`${displayedHeight}px`;
    stage.style.width=`${Math.max(viewport.clientWidth,displayedWidth+32)}px`;
    stage.style.height=`${Math.max(viewport.clientHeight,displayedHeight+32)}px`;
    $('image-inspector-zoom-value').textContent=`${state.imageInspector.zoom}%`;
  }
  function setInspectorImage(index) {
    const item=itemMap.get(state.detail?.id),images=item?EX.imageAssets(item):[],image=images[index];
    if(!image||!$('image-inspector-stage'))return;
    state.imageInspector.index=index;state.imageInspector.zoom=100;
    $('image-inspector-stage').innerHTML=`<img id="image-inspector-bitmap" src="${esc(image.url)}" alt="${esc(image.alt||image.caption||itemTitle(item))}" decoding="async" data-example-image>`;
    $('image-inspector-zoom').value='100';
    $('image-inspector-size').textContent=`原始尺寸：${image.width&&image.height?`${count(image.width)} × ${count(image.height)} px`:'资料待补'}`;
    $('image-inspector-viewport').scrollTo({top:0,left:0,behavior:'auto'});
    requestAnimationFrame(layoutInspectorImage);
  }
  async function downloadInspectorImage(button) {
    const image=currentInspectorImage();if(!image)return;
    const safeName=(image.filename||`${image.assetId||'prompt-atlas-image'}.png`).replace(/[\\/:*?"<>|]+/g,'-');
    button.disabled=true;
    try {
      const url=new URL(image.url,location.href);let blob;
      if(url.protocol==='data:')blob=bitmapBlobFromDataURL(image.url);
      else {
        const response=await fetch(image.url,{credentials:url.origin===location.origin?'same-origin':'omit'});
        if(!response.ok)throw new Error(`HTTP ${response.status}`);
        blob=await response.blob();
      }
      triggerBlobDownload(blob,safeName);
      toast('已请求下载对应原始 PNG；未重绘或重新编码。');
    } catch(error) { toast(`未能下载原始图片：${error.message}`); }
    finally { button.disabled=false; }
  }
  function bitmapBlobFromDataURL(value) {
    const comma=value.indexOf(','),header=value.slice(0,comma),payload=value.slice(comma+1);
    if(comma<0||!/^data:image\/[^;,]+;base64$/i.test(header))throw new Error('图像 Data URI 格式无效。');
    const binary=atob(payload),bytes=new Uint8Array(binary.length);
    for(let index=0;index<binary.length;index++)bytes[index]=binary.charCodeAt(index);
    return new Blob([bytes],{type:header.slice(5,-7)});
  }
  function showItem(id,tab='example') {
    const item=itemMap.get(id);if(!item)return;
    if(!$('item-dialog').open) state.lastFocus=document.activeElement;
    state.detail={type:'item',id};state.detailTab=['example','editor','source'].includes(tab)?tab:'example';
    $('item-code').textContent=itemCode(item);$('item-title').textContent=itemTitle(item);
    $('item-share-link').hidden=false;
    $('item-dialog').querySelector('.dialog-tabs').hidden=false;
    renderItemContent();if(!$('item-dialog').open)$('item-dialog').showModal();
    if(state.detailTab==='example'&&EX.kindOf(item)==='image')requestAnimationFrame(layoutInspectorImage);
    writeRouteHash(state.page,id);
  }
  function showRecord(id) {
    const record=recordMap.get(id);if(!record)return;
    if(!$('item-dialog').open)state.lastFocus=document.activeElement;
    state.detail={type:'record',id};
    $('item-share-link').hidden=true;writeRouteHash(state.page);
    $('item-code').textContent=`来源记录 · ${sourceIds(record).map(sourceName).join('、')}`;
    $('item-title').textContent=recordCode(record);$('item-dialog').querySelector('.dialog-tabs').hidden=true;
    const ids=canonicalIds(record),recordURL=record.url||record.sourceURL||record.sourceUrl||sourceMap.get(sourceIds(record)[0])?.url;
    $('item-content').innerHTML=`<section class="boundary-section"><h3>用途摘要</h3><p>${esc(recordMeaning(record)||'当前记录未保存完整用途摘要，请在原文中核对。')}</p>${record.purposeZh?'<p>本库中文整理；原作者写法与定义请按下方定位核对。</p>':''}${record.definitionStatus==='name-only'?'<p>此来源只读到名称，未读到该页完整定义。</p>':''}</section><section class="boundary-section"><h3>来源定位</h3>${sourceLocationsMarkup({...record,sourceLocations:arr(record.sourceLocations).length?record.sourceLocations:sourceIds(record).map(sourceId=>({sourceId,url:recordURL||sourceMap.get(sourceId)?.url,locator:record.sourceLocator||record.locator||record.line||record.row||'',originalCode:recordCode(record)}))})}${record.observationNote||record.note?`<p>${esc(text(record.observationNote||record.note))}</p>`:''}</section><section class="boundary-section"><h3>关联的规范条目</h3>${ids.length?ids.map(itemId=>{const item=itemMap.get(itemId);return `<div class="boundary-source"><button class="text-button" data-action="open-item" data-id="${esc(itemId)}" data-tab="source">${esc(itemTitle(item))} →</button><p>${esc(itemMeaning(item))}</p></div>`;}).join(''):'<p>尚未建立明确的规范条目关联。</p>'}</section>`;
    if(!$('item-dialog').open)$('item-dialog').showModal();
  }
  function updateDraft() {
    if(state.detail?.type!=='item')return;
    const item=itemMap.get(state.detail.id),draft=freshDraft(item);
    if(!$('editor-task'))return;
    draft.task=$('editor-task').value;draft.material=$('editor-material').value;draft.mode=$('editor-mode').value;
    $('item-content').querySelectorAll('[data-draft-variable]').forEach(input=>{draft.variables[input.dataset.draftVariable]=input.value;});
    Object.defineProperty(drafts,item.id,{value:draft,writable:true,configurable:true,enumerable:true});
    if($('editor-template'))draft.templateId=$('editor-template').value;
    const saved=saveStorage(STORAGE.drafts,drafts),result=composePrompt(item,draft);
    $('editor-output').value=result.prompt;
    $('editor-status').textContent=result.missing.length?`尚未填写：${result.missing.join('、')}。复制后仍需补齐这些占位字段。`:'当前模板字段已填写；请按自己的任务检查内容后使用。';
    $('editor-status').classList.toggle('ready',!result.missing.length);
    $('editor-storage-note').textContent=saved?'草稿已保存在当前浏览器；刷新可恢复。':'浏览器未允许保存，草稿只保留到本次页面关闭。';
  }
  async function copy(value) {
    const content=String(value??'');if(!content){toast('当前没有可复制的内容。');return;}
    try{if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(content);toast('已复制');return;}}catch{}
    const area=document.createElement('textarea');area.value=content;area.style.cssText='position:fixed;left:0;top:0;width:1px;height:1px;opacity:0';
    const host=$('item-dialog').open?$('item-dialog'):document.body;host.append(area);area.select();
    let ok=false;try{ok=document.execCommand('copy');}catch{}area.remove();
    if(ok){toast('已复制');return;}
    $('manual-copy').value=content;if(!$('copy-dialog').open)$('copy-dialog').showModal();$('manual-copy').focus();$('manual-copy').select();
  }
  function download(content,name,type) {
    triggerBlobDownload(new Blob([content],{type}),name);
  }
  function triggerBlobDownload(blob,name) {
    const url=URL.createObjectURL(blob),anchor=document.createElement('a');
    anchor.href=url;anchor.download=name;anchor.style.cssText='position:fixed;width:1px;height:1px;opacity:0;pointer-events:none';
    const openDialogs=[...document.querySelectorAll('dialog[open]')];
    const host=openDialogs[openDialogs.length-1]||document.body;
    host.append(anchor);anchor.click();
    setTimeout(()=>anchor.remove(),0);
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  function datedFilename(prefix,extension) { return `${prefix}-${new Date().toISOString().slice(0,10)}.${extension}`; }
  function exportItem(item) {
    const draft=freshDraft(item);
    return draftHasInput(draft)?{...item,currentDraft:draft,currentPrompt:composePrompt(item,draft).prompt,currentPromptMode:'local-text-composition'}:item;
  }
  function exportJSON(values,label) { download(JSON.stringify({exportedAt:new Date().toISOString(),scope:label,note:'currentDraft 与 currentPrompt（如有）是浏览器本地草稿与组合文本，不是模型执行结果。',items:values.map(value=>itemMap.has(value.id)?exportItem(value):value)},null,2),datedFilename('prompt-atlas-filter','json'),'application/json;charset=utf-8'); }
  function csvCell(value) {
    let field=typeof value==='object'?JSON.stringify(value):String(value??'');if(/^[\s]*[=+\-@]/.test(field))field="'"+field;
    return `"${field.replace(/"/g,'""')}"`;
  }
  function exportKnowledgeCSV() {
    const values=filteredKnowledge(),isRecords=state.knowledge.mode==='records';
    const columns=isRecords?['recordId','originalCode','definition','sourceIds','canonicalIds','sourceLocator']:['id','code','title','category','family','meaning','instruction','acceptance','limitation','aliases','sourceIds','exampleKind'];
    const rows=values.map(value=>isRecords?{recordId:value._id,originalCode:recordCode(value),definition:recordMeaning(value),sourceIds:sourceIds(value),canonicalIds:canonicalIds(value),sourceLocator:value.sourceLocator||value.locator||''}:value);
    download('\ufeff'+[columns.map(csvCell).join(','),...rows.map(row=>columns.map(column=>csvCell(row[column])).join(','))].join('\r\n'),datedFilename('prompt-atlas-knowledge','csv'),'text/csv;charset=utf-8');
  }
  function navigate(page,updateHash=true) {
    if(!['gallery','knowledge','sources','mcp','build'].includes(page))page='gallery';
    state.page=page;
    ['gallery','knowledge','sources','mcp','build'].forEach(name=>{const active=name===page;$(`view-${name}`).hidden=!active;$(`tab-${name}`).classList.toggle('is-active',active);$(`tab-${name}`).setAttribute('aria-selected',String(active));$(`tab-${name}`).tabIndex=active?0:-1;});
    if(updateHash)writeRouteHash(page);
    if(page==='gallery')renderGallery();if(page==='knowledge')renderKnowledge();syncFavoriteCount();
  }
  function routeHash(page,itemId) {
    const params=new URLSearchParams();if(itemId)params.set('item',itemId);
    return `#${page}${params.size?`?${params.toString()}`:''}`;
  }
  function writeRouteHash(page,itemId) {
    const hash=routeHash(page,itemId);if(location.hash!==hash)history.replaceState(null,'',hash);
  }
  function applyHashRoute() {
    const raw=location.hash.slice(1),separator=raw.indexOf('?');
    const requestedPage=separator<0?raw:raw.slice(0,separator),params=new URLSearchParams(separator<0?'':raw.slice(separator+1));
    const aliases={library:'gallery',catalog:'knowledge',buildprompt:'build'};
    navigate(aliases[requestedPage]||requestedPage||'gallery',false);
    const id=params.get('item'),item=id?itemMap.get(id):null;
    if(item)showItem(id,state.detail?.id===id?state.detailTab:EX.hasExample(item)?'example':'source');
    else {if($('item-dialog').open)$('item-dialog').close();if(id){writeRouteHash(state.page);toast('链接中的条目未收录在当前版本。');}}
  }
  function itemShareURL(id) {
    const currentWebURL=/^https?:$/.test(location.protocol)?location.href:'';
    const url=new URL(currentWebURL||safeURL(DATA.meta?.liveUrl)||location.href);url.hash=routeHash(state.page,id);return url.href;
  }
  function showSourceFilter(id) {
    resetKnowledge();state.knowledge.source=id;state.knowledge.mode='canonical';$('knowledge-source').value=id;navigate('knowledge');window.scrollTo({top:0,behavior:'auto'});
  }
  const mcpMeta=()=>({'io.modelcontextprotocol/protocolVersion':state.mcp.version,'io.modelcontextprotocol/clientCapabilities':{},'io.modelcontextprotocol/clientInfo':{name:'atlas-web',version:'3.0.0'}});
  function endpointValue() {
    const value=$('mcp-endpoint').value.trim();if(!value)throw new Error('请先填写真实 MCP 服务地址。');
    let url;try{url=new URL(value,location.href);}catch{throw new Error('服务地址格式无效。');}
    if(!['http:','https:'].includes(url.protocol))throw new Error('MCP 地址须使用 http 或 https。');
    return url.href;
  }
  function setConnection(status,message) {
    state.mcp.status=status;
    $('connection-state').textContent={unknown:'尚未检查',checking:'正在检查',ready:'协议可用',error:'检查未通过'}[status]||'尚未检查';
    $('connection-state').className=`connection-state ${status==='ready'?'is-ready':status==='error'?'is-error':''}`;
    $('connection-message').textContent=message;
    document.querySelectorAll('[data-action="mcp-call"]').forEach(button=>button.disabled=status!=='ready'||state.mcp.busy);
    $('mcp-check-button').disabled=state.mcp.busy;
    $('mcp-endpoint').disabled=state.mcp.busy;
  }
  async function mcpRequest(method,params,name) {
    const endpoint=endpointValue(),controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
    try{
      const headers={'Content-Type':'application/json','Accept':'application/json, text/event-stream','MCP-Protocol-Version':state.mcp.version,'Mcp-Method':method};if(name)headers['Mcp-Name']=name;
      const response=await fetch(endpoint,{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',id:`atlas-${Date.now()}`,method,params:{...params,_meta:mcpMeta()}}),signal:controller.signal,credentials:'same-origin'});
      const raw=await response.text();let payload;
      try{payload=JSON.parse(raw);}catch{
        const events=raw.split(/\r?\n\r?\n/).map(event=>event.split(/\r?\n/).filter(line=>line.startsWith('data:')).map(line=>line.slice(5).trim()).join('\n')).filter(Boolean);
        for(const event of events){try{const parsed=JSON.parse(event);if(parsed.result||parsed.error)payload=parsed;}catch{}}
      }
      if(!response.ok)throw new Error(`HTTP ${response.status}${payload?.error?.message?`：${payload.error.message}`:''}`);
      if(!payload)throw new Error('服务未返回可识别的 JSON-RPC 结果。');
      if(payload.error)throw new Error(payload.error.message||JSON.stringify(payload.error));
      return payload;
    }catch(error){if(error.name==='AbortError')throw new Error('请求在 15 秒内未完成，请检查服务地址后重试。');throw error;}
    finally{clearTimeout(timer);}
  }
  function actualMcpResult(label,value) {
    state.mcp.result=typeof value==='string'?value:JSON.stringify(value,null,2);
    $('mcp-response-label').textContent=label;$('mcp-response-text').textContent=state.mcp.result;
  }
  async function checkMcp() {
    if(state.mcp.busy)return;
    state.mcp.busy=true;state.mcp.checkedEndpoint='';setConnection('checking','正在向填写的地址发送 server/discover 请求。');
    let received=false;
    try{
      const endpoint=endpointValue(),payload=await mcpRequest('server/discover',{}),result=payload.result;
      received=true;
      actualMcpResult(`实际连接检查 · ${new Date().toLocaleTimeString('zh-CN')}`,payload);
      if(result?.resultType!=='complete'||!arr(result.supportedVersions).includes(state.mcp.version)||!result.capabilities?.tools||typeof result.capabilities.tools!=='object')throw new Error('服务有响应，但尚未确认所需 MCP 协议版本和工具能力。');
      state.mcp.checkedEndpoint=endpoint;setConnection('ready','已通过实际 server/discover 检查。下方调用将向该服务发送真实请求。');
    }catch(error){setConnection('error',`未确认连通：${error.message}。跨域服务还需允许当前页面来源。`);if(!received)actualMcpResult('本次连接检查错误',{error:error.message});}
    finally{state.mcp.busy=false;setConnection(state.mcp.status,$('connection-message').textContent);}
  }
  async function callMcp(name) {
    if(state.mcp.busy||state.mcp.status!=='ready')return;
    let args;try{args=JSON.parse($(`mcp-args-${name}`).value);if(!args||typeof args!=='object'||Array.isArray(args))throw new Error('参数须为 JSON 对象。');if(endpointValue()!==state.mcp.checkedEndpoint)throw new Error('地址已改变，请重新检查连接。');}
    catch(error){toast(`无法调用：${error.message}`);return;}
    state.mcp.busy=true;setConnection('ready',`正在执行 ${name}，等待真实服务返回。`);
    let received=false;
    try{
      const payload=await mcpRequest('tools/call',{name,arguments:args},name),result=payload.result;
      received=true;
      actualMcpResult(`实际 ${name} 调用 · ${new Date().toLocaleTimeString('zh-CN')}`,payload);
      if(!result||result.resultType!=='complete')throw new Error('服务未返回完整的工具结果。');
      if(result.isError)throw new Error(result.structuredContent?.error?.message||result.structuredContent?.error||'服务返回工具错误，详情见下方实际结果。');
      setConnection('ready',`${name} 调用完成；实际结果显示在下方。`);
    }catch(error){$('connection-message').textContent=`${name} 调用未成功：${error.message}`;if(!received)actualMcpResult(`本次 ${name} 请求错误`,{error:error.message});}
    finally{state.mcp.busy=false;setConnection(state.mcp.status,$('connection-message').textContent);}
  }
  function setupMcp() {
    const exemplar=items.find(item=>item.reviewStatus==='ready'&&instructionOf(item))||items.find(item=>instructionOf(item))||items[0];
    const toolDefinitions=[
      {name:'search',title:'检索知识',note:'按名称或用途查询，返回真实匹配记录。',args:{query:'改写',limit:5}},
      {name:'list',title:'浏览列表',note:'按分类、来源等条件读取一页规范条目。',args:{limit:5}},
      {name:'get',title:'获取详情',note:'使用实际条目 ID，读取完整字段和来源。',args:{id:exemplar?.id||'填写真实条目 ID'}},
      {name:'render_prompt',title:'组合指令',note:'只组合审阅可用条目的文本；不调用生成模型。',args:{id:exemplar?.id||'填写真实条目 ID',task:'将材料改写为简洁自然的客户说明',material:'请填写你的原文。',mode:'brief'}}
    ];
    $('mcp-tools').innerHTML=toolDefinitions.map(tool=>`<section class="mcp-tool"><div class="mcp-tool-header"><h2>${tool.title}</h2><code>${tool.name}</code></div><p class="helper">${tool.note}</p><label for="mcp-args-${tool.name}">请求参数（JSON，可修改）</label><textarea id="mcp-args-${tool.name}" spellcheck="false">${esc(JSON.stringify(tool.args,null,2))}</textarea><div class="mcp-tool-footer"><button class="button" data-action="mcp-call" data-tool="${tool.name}" disabled>执行 ${tool.name}</button></div></section>`).join('');
    $('mcp-project-links').innerHTML=projectLinksMarkup();
    const specified=DATA.meta?.mcpUrl||DATA.mcp?.endpoint||DATA.meta?.mcpEndpoint||'';
    const isStatic=location.protocol==='file:'||/(^|\.)github\.io$/.test(location.hostname);
    const endpoint=specified?specified:isStatic?'':`${location.origin}/mcp`;
    $('mcp-endpoint').value=endpoint;state.mcp.endpoint=endpoint;
    $('mcp-endpoint-note').textContent=isStatic?'此页面是静态预览。请填写独立 MCP 服务地址；跨域访问需由服务端允许当前来源。':'默认尝试本站 /mcp；只有服务端实际提供协议接口时检查才会成功。也可以填写独立服务地址。';
    setConnection('unknown','尚未向服务发送请求。');
  }
  function setupBuild() {
    $('build-prompt').value=typeof DATA.buildPrompt==='string'?DATA.buildPrompt:'';
    $('build-note').textContent=text(DATA.buildPromptNote)||'构建规范可直接编辑与复用。预览应展示真实素材或明确标记的样例，连接状态与效果测试必须据实表述。';
    $('build-prompt-meta').textContent=$('build-prompt').value?`${count($('build-prompt').value.length)} 字符 · 编辑仅作用于当前页面，不会改写原始数据。`:'构建 Prompt 尚未随数据加载。';
  }
  function initialize() {
    hydrateIcons();setupOptions();
    $('gallery-intro').textContent='具体输入、可读输出和真实图像素材。示例帮助理解用途；编辑指令后，再用于自己的任务。';
    $('gallery-stats').innerHTML=quietStats([[gallerySampleCount,'独立用途样例'],[items.length,'全部知识']]);
    $('knowledge-stats').innerHTML=quietStats([[items.length,'规范条目'],[records.length,'来源记录']]);
    $('canonical-count').textContent=count(items.length);$('source-record-count').textContent=count(records.length);
    $('footer-version').textContent=(DATA.meta?.date||DATA.meta?.checkedAt)?`· ${DATA.meta.date||DATA.meta.checkedAt}`:DATA.meta?.version?`· ${DATA.meta.version}`:'';
    renderSources();setupMcp();setupBuild();renderGallery();renderKnowledge();syncFavoriteCount();
    applyHashRoute();
  }
  document.addEventListener('click',async event=>{
    const button=event.target.closest('[data-action]');if(!button||button.disabled)return;
    const action=button.dataset.action,id=button.dataset.id;
    if(action==='navigate'){navigate(button.dataset.page);window.scrollTo({top:0,behavior:'auto'});}
    else if(action==='favorite')toggleFavorite(id);
    else if(action==='gallery-favorites'){state.gallery.favorites=!state.gallery.favorites;state.gallery.page=1;renderGallery();syncFavoriteCount();}
    else if(action==='toggle-favorites'){if(state.page==='gallery'){state.gallery.favorites=!state.gallery.favorites;state.gallery.page=1;renderGallery();}else{state.knowledge.favorites=!state.knowledge.favorites;state.knowledge.page=1;navigate('knowledge');}syncFavoriteCount();}
    else if(action==='reset-gallery')resetGallery();
    else if(action==='reset-knowledge')resetKnowledge();
    else if(action==='search-all'){state.knowledge.query=state.gallery.query;state.knowledge.category=state.gallery.category;state.knowledge.source=state.gallery.source;state.knowledge.page=1;state.knowledge.mode='canonical';$('knowledge-query').value=state.knowledge.query;$('knowledge-category').value=state.knowledge.category;$('knowledge-source').value=state.knowledge.source;navigate('knowledge');}
    else if(action==='knowledge-mode'){state.knowledge.mode=button.dataset.mode;state.knowledge.page=1;renderKnowledge();}
    else if(action==='page'){const section=button.dataset.section;if(state[section]){state[section].page=Math.max(1,Number(button.dataset.value));section==='gallery'?renderGallery():renderKnowledge();$(`${section==='gallery'?'gallery-filterbar':'knowledge-result-count'}`).scrollIntoView({block:'start',behavior:'auto'});}}
    else if(action==='open-item')showItem(id,button.dataset.tab);
    else if(action==='open-record')showRecord(id);
    else if(action==='close-item')$('item-dialog').close();
    else if(action==='copy-item-link'&&state.detail?.type==='item')await copy(itemShareURL(state.detail.id));
    else if(action==='item-tab'){state.detailTab=button.dataset.itemTab;renderItemContent();}
    else if(action==='image-reset'){state.imageInspector.zoom=100;if($('image-inspector-zoom'))$('image-inspector-zoom').value='100';layoutInspectorImage();$('image-inspector-viewport')?.scrollTo({top:0,left:0,behavior:'auto'});}
    else if(action==='image-background'){const dark=button.dataset.background==='dark';state.imageInspector.background=dark?'dark':'light';$('image-inspector-viewport')?.classList.toggle('is-dark',dark);document.querySelectorAll('[data-action="image-background"]').forEach(control=>{const active=control.dataset.background===state.imageInspector.background;control.classList.toggle('is-active',active);control.setAttribute('aria-pressed',String(active));});}
    else if(action==='download-image')await downloadInspectorImage(button);
    else if(action==='copy-prompt')await copy($('editor-output')?.value||'');
    else if(action==='fill-example'){const item=itemMap.get(state.detail?.id);if(item&&$('editor-task')){$('editor-task').value=EX.plain(item.exampleInput);updateDraft();}}
    else if(action==='clear-draft'){if(state.detail?.id){delete drafts[state.detail.id];const saved=saveStorage(STORAGE.drafts,drafts);renderItemContent();toast(saved?'本条草稿已清空':'本次页面草稿已清空；浏览器未允许更新本地存储。');}}
    else if(action==='close-copy')$('copy-dialog').close();
    else if(action==='select-copy'){$('manual-copy').focus();$('manual-copy').select();}
    else if(action==='filter-source')showSourceFilter(id);
    else if(action==='export-current')exportJSON(filteredGallery(),'当前图库筛选');
    else if(action==='export-knowledge-json')exportJSON(filteredKnowledge(),state.knowledge.mode==='records'?'当前来源记录筛选':'当前规范条目筛选');
    else if(action==='export-knowledge-csv')exportKnowledgeCSV();
    else if(action==='export-all')download(JSON.stringify(DATA,null,2),datedFilename('prompt-atlas-complete','json'),'application/json;charset=utf-8');
    else if(action==='reset-build')setupBuild();
    else if(action==='copy-build')await copy($('build-prompt').value);
    else if(action==='download-build')download($('build-prompt').value,'asset-gallery-build-prompt.md','text/markdown;charset=utf-8');
    else if(action==='check-mcp')await checkMcp();
    else if(action==='mcp-call')await callMcp(button.dataset.tool);
    else if(action==='copy-mcp-result')await copy(state.mcp.result);
  });
  const searchTimers={};
  document.addEventListener('input',event=>{
    const target=event.target;
    if(target.id==='gallery-query'||target.id==='knowledge-query'){
      const section=target.id.startsWith('gallery')?'gallery':'knowledge';state[section].query=target.value;state[section].page=1;clearTimeout(searchTimers[section]);searchTimers[section]=setTimeout(()=>section==='gallery'?renderGallery():renderKnowledge(),130);
    }else if(target.matches('[data-draft-field],[data-draft-variable]'))updateDraft();
    else if(target.id==='image-inspector-zoom'){state.imageInspector.zoom=Math.max(50,Math.min(300,Number(target.value)||100));layoutInspectorImage();}
    else if(target.id==='build-prompt')$('build-prompt-meta').textContent=`${count(target.value.length)} 字符 · 编辑仅作用于当前页面，不会改写原始数据。`;
    else if(target.id==='mcp-endpoint'){state.mcp.checkedEndpoint='';setConnection('unknown','地址已修改，请重新检查连接。');}
  });
  document.addEventListener('change',event=>{
    const target=event.target,map={'gallery-category':['gallery','category'],'gallery-source':['gallery','source'],'gallery-example':['gallery','kind'],'knowledge-category':['knowledge','category'],'knowledge-source':['knowledge','source']};
    if(map[target.id]){const [section,key]=map[target.id];state[section][key]=target.value;state[section].page=1;section==='gallery'?renderGallery():renderKnowledge();}
    else if(target.id==='image-inspector-select')setInspectorImage(Number(target.value));
    else if(target.id==='editor-template'){updateDraft();renderItemContent();}
    else if(target.matches('[data-draft-field],[data-draft-variable]'))updateDraft();
  });
  document.addEventListener('keydown',event=>{
    const target=event.target;
    if(target.matches('.card-preview[role="button"]')&&(event.key==='Enter'||event.key===' ')){event.preventDefault();target.click();}
    if(target.matches('[role="tab"]')&&['ArrowRight','ArrowLeft','Home','End'].includes(event.key)){
      const list=target.closest('[role="tablist"]');if(!list)return;const tabs=[...list.querySelectorAll('[role="tab"]')],index=tabs.indexOf(target);let next=event.key==='Home'?0:event.key==='End'?tabs.length-1:(index+(event.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;event.preventDefault();tabs[next].click();tabs[next].focus();
    }
  });
  $('item-dialog').addEventListener('close',()=>{if(state.lastFocus?.isConnected)state.lastFocus.focus();state.detail=null;writeRouteHash(state.page);});
  ['item-dialog','copy-dialog'].forEach(id=>$(id).addEventListener('click',event=>{if(event.target!==$(id))return;const rect=$(id).getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)$(id).close();}));
  document.addEventListener('error',event=>{const target=event.target;if(target instanceof HTMLImageElement&&target.hasAttribute('data-example-image')){const parent=target.parentElement;parent.innerHTML='<div class="image-error">图像素材未能加载。<br>请检查文件路径或在在线版本查看。</div>'; }},true);
  document.addEventListener('load',event=>{if(event.target.id==='image-inspector-bitmap')layoutInspectorImage();},true);
  window.addEventListener('resize',()=>{if($('image-inspector'))layoutInspectorImage();});
  window.addEventListener('hashchange',applyHashRoute);
  initialize();
})();
