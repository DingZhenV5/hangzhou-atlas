// Day plans contain local POI identifiers only. The search origin lives in memory.
const Outings = (() => {
  const key = 'hz-atlas-day-plan-v1';
  const panels = { around:'找附近', trip:'我的行程' };
  const undo = [];
  let ids = [], done = new Set(), saved = true;
  let planning = false, walkingMessage = '';
  let center = null, range = 1000, filter = '全部', notice = '', locating = false, request = 0;
  const panel = kind => Object.hasOwn(panels, kind);
  const points = () => ids.map(id => placeIndex.get(id));
  const valid = id => placeIndex.get(id)?.coordinateSystem === 'GCJ-02';
  const snapshot = () => ({ids:ids.slice(), done:[...done]});

  function init() {
    try {
      const data = JSON.parse(localStorage.getItem(key) || '{}');
      if (Array.isArray(data?.ids)) ids = [...new Set(data.ids.filter(valid))];
      if (Array.isArray(data?.done)) done = new Set(data.done.filter(id=>ids.includes(id)));
    } catch { saved = false; }
    $('#open-trip').disabled = false;
    $('#find-around').disabled = false;
    $('#open-trip').onclick = () => open('trip');
    $('#find-around').onclick = () => open('around');
    $('#search-center').onclick = useCenter;
    $('.app-shell').addEventListener('click', handleClick);
    syncButtons();
  }

  function open(kind) {
    if (state.selected?.kind === kind) { goBack(); return; }
    if (kind === 'around') {
      const active = selectedItem();
      const start = active?.coord && active.coordinateSystem === 'GCJ-02' ? active : null;
      center = start ? {coord:start.coord, name:start.name} : mapCenter();
      filter = '全部';
      range = 1000;
      notice = '';
    }
    select(kind,kind);
  }

  function mapCenter() {
    return {coord:state.map?.centerCoord() || [120.148,30.257], name:'地图中心'};
  }

  function item(kind) {
    if (kind === 'around') return {...center, name:panels.around, centerName:center.name,
      coordinateSystem:'GCJ-02', isOrigin:true};
    return {name:panels.trip, stops:ids.slice(), path:points().map(p=>p.coord),
      lineAccuracy:'overview_only', type:'逛玩', dayPlan:true};
  }

  function syncButtons() {
    const active = state.selected?.kind;
    $('#trip-count').hidden = !ids.length;
    $('#trip-count').textContent = ids.length;
    $('#open-trip').setAttribute('aria-pressed', String(active === 'trip'));
    $('#find-around').setAttribute('aria-pressed', String(active === 'around'));
    $('.app-shell').classList.toggle('outing-open',panel(active));
    if (active !== 'around') {
      hideAim();
      locating = false;
      request++;
    }
    document.querySelectorAll('[data-add-stop]').forEach(b => {
      const included = ids.includes(b.dataset.addStop);
      b.textContent = included ? '已加入' : '＋ 行程';
      b.setAttribute('aria-pressed', String(included));
      b.title = included ? '查看我的行程' : '加入我的行程';
    });
    document.querySelectorAll('[data-add-route]').forEach(b => {
      const route = state.routes.find(r=>r.id === b.dataset.addRoute);
      const included = route.stops.every(id=>ids.includes(id));
      b.textContent = included ? '查看行程' : '＋ 整条加入';
      b.setAttribute('aria-pressed', String(included));
    });
  }

  function action(kind,id,after='') {
    if (kind === 'route') {
      const route = state.routes.find(r=>r.id===id);
      if (!route || !route.stops.every(valid)) return '';
      const has = route.stops.every(i=>ids.includes(i));
      return `<button type="button" class="add-trip" data-add-route="${html(id)}" aria-pressed="${has}">${has?'查看行程':'＋ 整条加入'}</button>`;
    }
    if (!valid(id)) return '';
    const has = ids.includes(id);
    return `<button type="button" class="add-trip" data-add-stop="${html(id)}" data-after="${html(after)}" aria-pressed="${has}" title="${has?'查看我的行程':'加入我的行程'}">${has?'已加入':'＋ 行程'}</button>`;
  }

  function change(next, completed = done, remember = true) {
    if (remember) {
      undo.push(snapshot());
      if (undo.length > 30) undo.shift();
    }
    walkingMessage = '';
    ids = [...new Set(next.filter(valid))];
    done = new Set([...completed].filter(id=>ids.includes(id)));
    try {
      localStorage.setItem(key, JSON.stringify(snapshot()));
      saved = true;
    } catch { saved = false; }
    syncButtons();
    if (state.selected?.kind === 'trip') redraw();
    if (!saved) showToast('浏览器未能保存，行程仅在当前页面有效');
  }

  function append(additions,after) {
    const fresh = additions.filter(id=>valid(id) && !ids.includes(id));
    if (!fresh.length) { open('trip'); return; }
    const next = ids.slice();
    const at = next.indexOf(after);
    next.splice(at===-1?next.length:at+1,0,...fresh);
    change(next);
    if (saved) showToast(`已加入 ${fresh.length} 站 · 我的行程共 ${ids.length} 站`);
  }

  function tripView() {
    const list = points();
    const walk = Walking.route(item('trip'));
    const canPlan = window.HZ_ATLAS_CONFIG?.localWalking && list.some((p,i)=>i && !walk.legs[i-1] && Explore.meters(p.coord,list[i-1].coord)<=5000);
    const next = list.find(p=>!done.has(p.id));
    const index = list.indexOf(next);
    const rows = list.map((p,i)=>{
      const finished = done.has(p.id);
      const leg = walk.legs[i];
      const hint = p.coordinatePrecision !== 'poi' ? '沿线代表点' :
        /暂停营业|可能不一致/.test(p.verificationNote || '') ? '请核实门店状态' : (p.foodSubtype || p.category);
      return `<li class="trip-row ${finished?'arrived':''} ${p===next?'up-next':''}">
        <div class="trip-pin ${p.isFood?'dish':''}"><b>${i+1}</b></div>
        <div class="trip-info">
          <button class="trip-name" type="button" data-stop="${html(p.id)}">${html(p.name)} ›</button>
          <small>${html(hint)} · ${html(p.address || p.district)}</small>
          <div class="trip-controls">
            <button type="button" data-trip-op="done" data-index="${i}" aria-pressed="${finished}">${finished?'✓ 已到':'标记到达'}</button>
            <button type="button" data-trip-op="up" data-index="${i}" aria-label="上移第${i+1}站" ${i===0?'disabled':''}>↑</button>
            <button type="button" data-trip-op="down" data-index="${i}" aria-label="下移第${i+1}站" ${i===list.length-1?'disabled':''}>↓</button>
            <button type="button" data-trip-op="remove" data-index="${i}">移除</button>
          </div>
        </div>
        ${i+1<list.length?`<small class="leg">${leg?'步行约 '+distanceText(leg.m)+' · '+ Math.max(1,Math.round(leg.s/60))+' 分钟':'至下一站直线约 '+distanceText(Explore.meters(p.coord,list[i+1].coord))}</small>`:''}
      </li>`;
    }).join('');
    const summary = list.length ? `${list.length} 站 · 已到 ${done.size} 站${walk.full?' · 步行约 '+walk.distance+' / '+walk.minutes+' 分钟':list.length>1?' · 直线合计 '+distanceText(Explore.tripMeters(list)):''}` : '选择景点和美食，排成自己的路线';
    const nav = next ? `<div class="next-stop">
      <div><small>下一站 · ${index+1} / ${list.length}${next.coordinatePrecision!=='poi'?' · 沿线代表点':''}</small><strong>${html(next.name)}</strong></div>
      <a class="destination-link" href="${html(amapDestinationUrl(next))}" target="_blank" rel="noopener noreferrer">导航 ↗</a>
      <button type="button" data-trip-op="done" data-index="${index}">已到达</button></div>`
      : list.length ? '<div class="next-stop">全部到达 <button type="button" data-trip-op="restart">重新出发</button></div>' : '';
    const start = !ids.length ? `<div class="trip-start">
      <p>在路线详情点「整条加入」，或在景点、门店旁点「＋ 行程」。加入后可调整顺序，按站导航。</p>
      <button type="button" data-trip-op="around">从附近选</button>
      <button type="button" data-trip-op="browse">回地图挑选</button>
      <h3>也可以从一条路线开始</h3>
      ${Explore.scenes.slice(0,3).map(([id])=>`<button class="starter" type="button" data-route-link="${id}">${html(state.routes.find(r=>r.id===id).name)} ›</button>`).join('')}</div>` : '';
    return `<div class="detail-inner outings">
      <h2>我的行程</h2><p class="outing-sub">${summary}</p>
      ${AmapTrip.controls(list, $('#detail .outings [data-amap-mode]')?.value)}
      ${nav}
      <div class="trip-tools">
        ${list.length>=3?`<button type="button" data-trip-op="sort" title="固定首站，尝试缩短直线总距离">按距离排</button>`:''}
        ${list.length>=2?'<button type="button" data-trip-op="reverse">反向</button>':''}
        ${list.length?'<button type="button" data-trip-op="copy">复制清单</button>':''}
        ${undo.length?'<button type="button" data-trip-op="undo">撤销</button>':''}
      </div>
      ${canPlan?`<button type="button" class="walk-more" data-trip-op="walk" ${planning?'disabled':''}>${planning?'正在规划…':'补齐步行线'}</button>`:''}
      ${list.length>1?`<small class="near-hint">${html(walkingMessage || (walk.full?'实线为高德步行参考。':Walking.summary(walk)+'。'))}${canPlan?'点按后联网规划 5 公里内的缺失路段。':''}${list.length>=3?'按距离排固定首站，比较直线距离。':''}</small>`:''}
      ${start}<ol class="trip-list">${rows}</ol>
      <div class="trip-tools">${list.length?'<button type="button" data-trip-op="browse">＋ 继续选点</button><button type="button" data-trip-op="clear">清空行程</button>':''}</div>
      <p class="near-hint">${saved?'行程和到达进度仅保存在本机，不影响收藏和去过记录。':'当前浏览器无法保存，刷新后行程可能丢失。'}</p>
      </div>`;
  }

  function results() {
    const rows = Explore.nearby([{coord:center.coord,coordinateSystem:'GCJ-02'}],allPlaces().filter(p=>browseVisible('place',p.id)),range);
    return rows.filter(({place:p})=>filter==='全部' || (filter==='游玩' ? !p.isFood : p.isFood && p.category===filter));
  }

  function aroundView() {
    const rows = results();
    const options = (values, value, key) => values.map(([k,label])=>
      `<button type="button" data-${key}="${k}" aria-pressed="${k===value}">${label}</button>`).join('');
    return `<div class="detail-inner outings">
      <h2>找附近</h2>
      <div class="origin-tools"><strong>${html(center.name)}</strong>
        <button type="button" data-around="locate" ${locating?'disabled':''}>${locating?'定位中…':'用我的位置'}</button>
        <button type="button" data-around="pick">地图选点</button></div>
      <p class="origin-note" role="status">${html(notice || '可拖动地图改位置。定位仅在点按后读取一次。')}</p>
      <div class="near-options">${options([[500,'500 米'],[1000,'1 公里'],[2000,'2 公里'],[5000,'5 公里']],range,'range')}</div>
      <div class="near-options meals">${options(['全部','游玩','正餐','小吃'].map(s=>[s,s]),filter,'around-filter')}</div>
      <p class="near-hint">共 ${rows.length} 处 · 按直线距离由近到远</p>
      ${rows.map(({place:p,distance})=>`<div class="around-row">
        <button class="near-row" type="button" data-stop="${html(p.id)}">
          <span class="atlas-symbol ${p.isFood?'dish':''}"></span><span><b>${html(p.name)}</b>
          <small>${distanceText(distance)} · ${html(p.foodSubtype || p.category)}${p.dianping?.dish?' · '+html(p.dianping.dish):''}</small></span></button>
        ${action('place',p.id)}</div>`).join('') ||
        `<p class="near-empty">这里暂时没有匹配地点。${range<5000?'<button type="button" data-range="5000">扩大到 5 公里</button>':'试试拖动地图换个位置。'}</p>`}
      </div>`;
  }
  function render(kind) {
    $('#detail-content').innerHTML = kind==='trip' ? tripView() : aroundView();
  }
  function drawMap(kind) {
    if (!state.map) return;
    if (kind === 'around') state.map.select(item(kind),results().map(r=>r.place),range);
    else state.map.select(item(kind),[],0);
  }
  function redraw(scroll = $('#detail').scrollTop) {
    const kind = state.selected?.kind;
    if (panel(kind)) select(kind,kind,{back:true,scroll});
  }
  function aim() {
    if (state.selected?.kind !== 'around') return;
    $('#search-center').hidden = false;
    $('.map-area').classList.add('aiming');
  }
  function hideAim() {
    $('#search-center').hidden = true;
    $('.map-area').classList.remove('aiming');
  }
  function useCenter() {
    request++;
    locating = false;
    center = mapCenter();
    notice = '';
    hideAim();
    redraw(0);
  }
  function locate() {
    const token = ++request;
    const finish = (message,coord) => {
      if (request !== token || state.selected?.kind !== 'around') return;
      locating = false;
      notice = message;
      if (coord) center = {name:'我的位置',coord};
      redraw(0);
    };
    if (!navigator.geolocation) { finish('当前浏览器不支持定位，可以在地图上选点。'); return; }
    locating = true;
    hideAim();
    redraw(0);
    navigator.geolocation.getCurrentPosition(({coords})=>{
      const {longitude:x,latitude:y,accuracy} = coords;
      if (!(x>118 && x<122 && y>28 && y<32)) {
        finish('定位结果不在杭州地图范围，已保留原位置。'); return;
      }
      finish(`设备报告的定位精度约 ${Math.round(accuracy)} 米，可在地图上调整。`,wgsToGcj([x,y]));
    },e=>finish(e.code===1?'定位未授权，可以在地图上选点。':'暂时无法定位，可以在地图上选点。'),
    {timeout:10000,maximumAge:30000,enableHighAccuracy:true});
  }

  async function fillWalking() {
    if (planning) return;
    const snapshot = ids.join('|');
    const walk = Walking.route(item('trip'));
    const list = points();
    planning = true;
    walkingMessage = '';
    redraw();
    let failed = 0;
    try {
      for (let i=1;i<list.length;i++) {
        if (state.selected?.kind!=='trip' || ids.join('|')!==snapshot) break;
        const a=list[i-1], b=list[i];
        if (walk.legs[i-1] || Explore.meters(a.coord,b.coord)>5000) continue;
        try {
          const query=new URLSearchParams({from:a.id,to:b.id});
          const response=await fetch('./_walk?'+query,{headers:{'X-Atlas-Walk':'1'}});
          if (!response.ok) { failed++; continue; }
          const leg=await response.json();
          if (leg?.path?.length>1) Walking.put(a.id,b.id,leg);
          else failed++;
        } catch { failed++; }
      }
    } finally {
      planning=false;
      if (failed && ids.join('|')===snapshot) walkingMessage='部分路段未获取可靠步行线，已留空。';
      if (state.selected?.kind==='trip') redraw();
    }
  }
  async function copyTrip() {
    const list = points();
    const text = ['杭州去哪儿 · 我的行程',
      ...list.map((p,i)=>[`${i+1}. ${p.name}`,p.address,p.coordinatePrecision!=='poi'?'沿线代表点':'',amapDestinationUrl(p,false,true)].filter(Boolean).join('\n'))
    ].join('\n\n');
    await copyText(text, '行程和高德地点链接已复制', '.trip-tools');
  }
  function operate(op,i) {
    const next = ids.slice();
    switch (op) {
      case 'walk': void fillWalking(); return;
      case 'browse': closeDetail(); return;
      case 'around': open('around'); return;
      case 'copy': void copyTrip(); return;
      case 'undo': {
        const before = undo.pop();
        if (before) change(before.ids,before.done,false);
        return;
      }
      case 'clear':
        if (!window.confirm('清空这份行程和到达进度？收藏和去过记录会保留。')) return;
        change([]); return;
      case 'restart': change(ids,[]); return;
      case 'done': {
        const completed = new Set(done);
        if (done.has(ids[i])) completed.delete(ids[i]); else completed.add(ids[i]);
        change(ids,completed); return;
      }
      case 'reverse': next.reverse(); break;
      case 'sort': {
        const current = points();
        const sorted = Explore.shorterTrip(current);
        const diff = Explore.tripMeters(current)-Explore.tripMeters(sorted);
        if (diff < 1) { showToast('固定首站后，未找到更短的直线顺序'); return; }
        change(sorted.map(p=>p.id));
        showToast('直线合计减少约 '+distanceText(diff)); return;
      }
      case 'remove': next.splice(i,1); break;
      case 'up': case 'down': next.splice(i+(op==='up'?-1:1),0,next.splice(i,1)[0]); break;
      default: return;
    }
    change(next);
  }
  function handleClick(e) {
    const button = e.target.closest('button');
    if (!button) return;
    const b = button.dataset;
    if (b.addStop) append([b.addStop],b.after);
    if (b.addRoute) append(state.routes.find(r=>r.id===b.addRoute).stops);
    if (b.tripOp) operate(b.tripOp, Number(b.index));
    if (b.around === 'locate') locate();
    if (b.around === 'pick') {
      if (isSheetViewport() && $('.sidebar').offsetHeight>mobileViewportHeight()*.5) setMobileSheetHeight(mobileViewportHeight()*.4);
      aim();
    }
    if (b.range || b.aroundFilter) {
      if (b.range) range = Number(b.range);
      if (b.aroundFilter) filter = b.aroundFilter;
      hideAim();
      redraw(0);
    }
  }
  return {init,panel,item,render,drawMap,action,syncButtons,aim,hideAim};
})();
