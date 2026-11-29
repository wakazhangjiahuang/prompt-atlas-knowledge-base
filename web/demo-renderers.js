(function () {
  'use strict';
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const array = value => Array.isArray(value) ? value : [];
  const plain = value => typeof value === 'string' ? value : typeof value === 'number' ? String(value) : Array.isArray(value) ? value.map(plain).join('\n') : value && typeof value === 'object' ? String(value.text ?? value.content ?? value.code ?? value.label ?? '') : '';
  const kindAliases = {text_transform:'text',rewrite:'text',text_before_after:'text',before_after:'text',structured:'table',compare:'comparison',steps:'checklist',list:'checklist',json:'code',image_pair:'image',images:'image'};
  const kindOf = item => kindAliases[item.exampleKind] || item.exampleKind || (item.exampleMedia ? 'image' : 'text');
  function mediaURL(value) {
    if (!value || typeof value !== 'string') return '';
    if (/\.svg(?:[?#]|$)/i.test(value)) return '';
    try {
      const url = new URL(value, location.href);
      if (url.protocol === 'data:') return /^data:image\/(?:png|jpeg|webp|avif);base64,/i.test(value) ? value : '';
      return ['https:','http:','file:'].includes(url.protocol) ? url.href : '';
    } catch { return ''; }
  }
  const mediaObject = value => typeof value === 'string' ? {src:value} : value || {};
  function imageManifest(image) { const assets=window.KNOWLEDGE_DATA?.assets||{}; return assets[image.assetId]||assets[image.src]||{}; }
  function imageSource(image) { const asset=imageManifest(image); return typeof asset==='string'?asset:asset?.src||asset?.url||asset?.path||image.src||''; }
  function imagesOf(item) {
    const media = item.exampleMedia || {};
    const result = [];
    if (media.before) result.push({...mediaObject(media.before),position:'before'});
    if (media.after) result.push({...mediaObject(media.after),position:'after'});
    for (const image of array(media.images)) result.push({...mediaObject(image),position:'sample'});
    if (!result.length && (media.src || media.assetId)) result.push({...media,position:'sample'});
    return result.filter(image => mediaURL(imageSource(image)));
  }
  function imageAssets(item) {
    return imagesOf(item).map(image=>{
      const manifest=imageManifest(image),width=Number(manifest.width),height=Number(manifest.height);
      return {...image,url:mediaURL(imageSource(image)),width:Number.isFinite(width)&&width>0?width:null,height:Number.isFinite(height)&&height>0?height:null,mediaType:manifest.mediaType||manifest.mimeType||'',filename:manifest.filename||manifest.fileName||''};
    });
  }
  function outputExists(output) {
    if (typeof output === 'string') return output.trim().length > 0;
    if (Array.isArray(output)) return output.length > 0;
    if (!output || typeof output !== 'object') return false;
    return Boolean(plain(output).trim() || array(output.rows).length || array(output.items).length || array(output.options).length || output.before || output.after || output.left || output.right);
  }
  function hasExample(item) {
    if (item.exampleKind === 'none' || item.exampleStatus === 'missing') return false;
    if (kindOf(item) === 'image') return imagesOf(item).length > 0;
    return Boolean(plain(item.exampleInput).trim() && outputExists(item.exampleOutput));
  }
  function label(item) { return item.exampleLabel || '示例'; }
  function header(item, kindLabel) { return `<div class="example-header"><span>${escape(label(item))}</span><span>${escape(kindLabel)}</span></div>`; }
  function inputMarkup(item) { return `<div class="example-input"><span class="example-caption">输入</span><div>${escape(plain(item.exampleInput))}</div></div>`; }
  function textExample(item) {
    return `${header(item,'输入 → 输出')}${inputMarkup(item)}<div class="example-result text-result"><span class="example-caption">输出示例</span><div class="example-text">${escape(plain(item.exampleOutput))}</div></div>`;
  }
  function parseTable(output) {
    if (output && typeof output === 'object' && Array.isArray(output.columns) && Array.isArray(output.rows)) return output;
    if (typeof output !== 'string') return null;
    const lines = output.trim().split('\n').filter(line => line.includes('|'));
    if (lines.length < 2) return null;
    const split = line => line.trim().replace(/^\||\|$/g,'').split('|').map(cell => cell.trim());
    const columns = split(lines[0]);
    const body = lines.slice(1).filter(line => !split(line).every(cell => /^:?-+:?$/.test(cell.replace(/\s/g,''))));
    return {columns,rows:body.map(split)};
  }
  function tableExample(item, large) {
    const table = parseTable(item.exampleOutput);
    if (!table) return textExample(item);
    const rows = table.rows.slice(0, large ? 100 : 5);
    return `${header(item,'结构化结果')}${inputMarkup(item)}<div class="example-result table-result"><table><thead><tr>${table.columns.map(value=>`<th>${escape(plain(value))}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${array(row).map(value=>`<td>${escape(plain(value))}</td>`).join('')}</tr>`).join('')}</tbody></table>${table.rows.length>rows.length?`<div class="example-more">另有 ${table.rows.length-rows.length} 行，可展开查看。</div>`:''}</div>`;
  }
  function checklistExample(item, large) {
    const output = item.exampleOutput;
    const items = Array.isArray(output) ? output : Array.isArray(output?.items) ? output.items : typeof output === 'string' ? output.split('\n').filter(line=>line.trim()) : [];
    if (!items.length) return textExample(item);
    return `${header(item,'步骤与清单')}${inputMarkup(item)}<div class="example-result checklist-result"><ol>${items.slice(0,large?60:5).map((value,index)=>`<li><span>${index+1}</span><div>${escape(plain(value).replace(/^\s*(?:[-*]|\d+[.)、])\s*/,''))}</div></li>`).join('')}</ol>${items.length>(large?60:5)?'<div class="example-more">展开查看完整清单。</div>':''}</div>`;
  }
  function comparisonExample(item, large) {
    const output=item.exampleOutput;
    if (parseTable(output)) return tableExample(item, large);
    const options=array(output?.options).length?output.options:output&&typeof output==='object'?[output.left||output.before,output.right||output.after].filter(Boolean):[];
    if (!options.length) return textExample(item);
    return `${header(item,'方案对照')}${inputMarkup(item)}<div class="example-result comparison-result">${options.slice(0,3).map((option,index)=>`<div class="comparison-option"><strong>${escape(option.title||option.label||`方案 ${index+1}`)}</strong><p>${escape(plain(option))}</p></div>`).join('')}</div>`;
  }
  function codeExample(item) { return `${header(item,'代码 / 格式示例')}${inputMarkup(item)}<div class="example-result code-result"><pre>${escape(typeof item.exampleOutput==='object'&&!plain(item.exampleOutput)?JSON.stringify(item.exampleOutput,null,2):plain(item.exampleOutput))}</pre></div>`; }
  function imageExample(item, large) {
    const images=imagesOf(item),hasPair=images.some(image=>image.position==='before')&&images.some(image=>image.position==='after');
    if(large) return imageInspector(item);
    return `${header(item,hasPair?'素材 → 结果':'图像示例')}${large&&plain(item.exampleInput)?inputMarkup(item):''}<div class="example-images ${hasPair?'is-pair':images.length>1?'is-series':'is-single'}">${images.slice(0,large?12:hasPair?2:4).map(image=>`<figure><img src="${escape(mediaURL(imageSource(image)))}" alt="${escape(image.alt||image.caption||item.title||item.code)}" loading="lazy" decoding="async" data-example-image><figcaption>${escape(image.caption||(image.position==='before'?'输入素材':image.position==='after'?'输出示例':''))}</figcaption></figure>`).join('')}</div>${item.exampleNote?`<div class="example-image-note">${escape(item.exampleNote)}</div>`:''}`;
  }
  function imageInspector(item) {
    const images=imageAssets(item),image=images[0];
    if(!image)return missing(item);
    const dimensions=image.width&&image.height?`${image.width.toLocaleString()} × ${image.height.toLocaleString()} px`:'资料待补';
    return `${header(item,'生成式用途样例')}${plain(item.exampleInput)?inputMarkup(item):''}<div class="image-inspector" id="image-inspector"><div class="image-inspector-toolbar"><div class="image-zoom-control"><label for="image-inspector-zoom">缩放</label><input id="image-inspector-zoom" type="range" min="50" max="300" step="25" value="100" aria-label="位图缩放比例"><output id="image-inspector-zoom-value" for="image-inspector-zoom">100%</output><button class="text-button" data-action="image-reset">重置</button></div><div class="image-background-control" role="group" aria-label="预览背景"><span>背景</span><button class="is-active" data-action="image-background" data-background="light" aria-pressed="true">浅</button><button data-action="image-background" data-background="dark" aria-pressed="false">深</button></div>${images.length>1?`<div class="image-select-control"><label for="image-inspector-select">图片</label><select id="image-inspector-select">${images.map((entry,index)=>`<option value="${index}">${escape(entry.caption||entry.alt||`图片 ${index+1}`)}</option>`).join('')}</select></div>`:''}</div><div class="image-inspector-viewport" id="image-inspector-viewport" tabindex="0" aria-label="位图预览，放大后可滚动查看"><div class="image-inspector-stage" id="image-inspector-stage"><img id="image-inspector-bitmap" src="${escape(image.url)}" alt="${escape(image.alt||image.caption||item.title||item.code)}" decoding="async" data-example-image></div></div><div class="image-inspector-footer"><div><p id="image-inspector-size">原始尺寸：${escape(dimensions)}</p><p class="image-inspector-scale-note">100% 为适合视窗；放大后可滚动查看。</p></div><button class="button" data-action="download-image" id="image-inspector-download">下载原始 PNG</button></div></div><p class="example-image-note">生成式用途样例，非短标签效果验证。${item.exampleNote?` ${escape(item.exampleNote)}`:''}</p>`;
  }
  function missing(item) { return `<div class="example-missing"><span class="missing-mark" aria-hidden="true">—</span><strong>样例待补</strong><p>${escape(item.exampleMissingReason||'已有条目与来源，尚缺完整可核对的输入和输出样例。')}</p><span>可先查看定义与出处</span></div>`; }
  function render(item, options={}) {
    if (!hasExample(item)) return missing(item);
    const renderers={text:textExample,table:tableExample,comparison:comparisonExample,checklist:checklistExample,code:codeExample,image:imageExample};
    return (renderers[kindOf(item)]||textExample)(item,Boolean(options.large));
  }
  window.AtlasExamples={escape,plain,kindOf,hasExample,render,mediaURL,imageAssets};
})();
