const $ = (selector) => document.querySelector(selector);
const html = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const UserState = window.HZAtlasUserState;
const cityMarkId = Rail.cityMarkId;
const hideVisitedKey='hz-atlas.hideVisited.v1';
let hideVisited=false;
try { hideVisited=localStorage.getItem(hideVisitedKey)==='1'; } catch {}
function browseVisible(kind,id){
  return state.myMode || !hideVisited || !UserState.getMark(kind,id).visited;
}
function bindVisitPreference(){
  const inputs=document.querySelectorAll('[data-hide-visited]');
  for(const input of inputs){
    input.checked=hideVisited;
    input.onchange=()=>{
      hideVisited=input.checked;
      inputs.forEach(el=>el.checked=hideVisited);
      try {localStorage.setItem(hideVisitedKey,hideVisited?'1':'0');}
      catch {showToast('当前浏览器无法保存设置，本次浏览仍生效。');}
      if(!state.myMode){ renderList();refreshMap(); }
    };
  }
}
const state = { inView:false, outskirts:location.hash === '#outskirts', outdoorFilter:'全部', hours: 0, places: [], food: [], foodFilter: '全部', foodSubtype: '全部', foodList: '全部', dpTag: '', dpArea: '', view: 'play', routes: [], tab: 'routes', routeType: '全部', placeTags: new Set(), district: '全部', difficultyMin: 1, difficultyMax: 5, query: '', selected: null, map: null, provider: '', myMode: false, myFilter: 'visited' };
const allPlaces = () => [...state.places, ...state.food];
const placeIndex = new Map();
const placeById = () => placeIndex;
const isSheetViewport = () => matchMedia('(max-width: 900px)').matches;
const mobileViewportHeight = () => window.visualViewport?.height || window.innerHeight;
const difficultyLabels = ['', '轻松', '入门', '中等', '进阶', '较难'];
function routeDifficultyLevel(route) {
  const difficulty = String(route.difficulty || '').replace(/\s+/g, '');
  if (/偏难|较难|挑战|困难|高强度/.test(difficulty)) return 5;
  if (/进阶/.test(difficulty)) return 4;
  if (/中等/.test(difficulty)) return 3;
  if (/入门|上坡/.test(difficulty)) return 2;
  if (/轻松|步行|参观|休闲/.test(difficulty)) return 1;
  return 3;
}
function setMobileSheetHeight(height) {
  if (!isSheetViewport()) return;
  const viewport = mobileViewportHeight();
  const minimum = Math.round(viewport * 0.25);
  const maximum = Math.round(viewport * 0.86);
  document.documentElement.style.setProperty('--mobile-sheet-max-height', `${maximum}px`);
  const nextHeight = Math.max(minimum, Math.min(maximum, Math.round(height)));
  document.documentElement.style.setProperty('--mobile-sheet-height', `${nextHeight}px`);
  const collapsed = nextHeight < viewport * 0.45;
  $('.sidebar').classList.toggle('sheet-collapsed', collapsed);
  $('.app-shell').classList.toggle('sheet-tall', nextHeight>viewport*.59);
  $('#mobile-sheet-label').textContent = collapsed ? '展开面板' : '收起面板';
  $('#mobile-sheet-handle').setAttribute('aria-expanded', String(!collapsed));
}
function toggleMobileSheet() {
  if (!isSheetViewport()) return;
  const current = $('.sidebar').getBoundingClientRect().height;
  const viewport = mobileViewportHeight();
  setMobileSheetHeight(current < viewport * 0.45 ? viewport * 0.68 : viewport * 0.25);
}
const routeColor = (route,active) => route.type === '徒步' ? (active?'#227754':'#478562') : (active?'#cc6429':'#d48b52');
const markerGroup = (place) => {
  if (place.isFood) return 'food';
  if (place.tags?.includes('博物馆') || place.tags?.includes('科技馆')) return 'museum';
  if (place.tags?.includes('商场') || place.tags?.includes('商业街')) return 'shopping';
  if (place.tags?.includes('游玩')) return 'fun';
  if (place.tags?.some((tag) => ['古迹', '历史街区', '遗址公园'].includes(tag))) return 'heritage';
  return 'nature';
};
const inMap = place => !state.inView || !state.map || state.map.contains(place.coord);
const selectedPlaces = (withTags = true) => state.places.filter((place) =>
  browseVisible('place',place.id) && inMap(place) && (!withTags || !state.placeTags.size || [...state.placeTags].some((tag) => place.tags?.includes(tag)))
  && (state.district === '全部' || place.district === state.district)
  && (!state.query.trim() || matchQuery(place, state.query.trim().toLocaleLowerCase())));
const selectedPlaceIds = () => new Set(selectedPlaces().map((place) => place.id));
function routeSearchPlaces() {
  if (state.outskirts || state.tab !== 'routes' || !state.query.trim() || state.hours || state.routeType !== '全部' ||
      state.difficultyMin > 1 || state.difficultyMax < 5) return [];
  const query = state.query.trim().toLocaleLowerCase();
  return selectedPlaces(false).filter(place => place.name.toLocaleLowerCase().includes(query));
}
function matchesOutdoor(route) {
  if (!state.outskirts) return true;
  if (!route.outdoor) return false;
  if (state.outdoorFilter === '地铁出发') return route.outdoor.metro;
  return state.outdoorFilter === '全部' || state.outdoorFilter === route.outdoor.theme;
}
const selectedRoutes = () => {
  if (state.tab === 'routes') {
    const districtPlaceIds = state.district === '全部' && !state.inView ? null :
      new Set(state.places.filter(p=>inMap(p) && (state.district==='全部' || p.district===state.district)).map(p=>p.id));
    return state.routes.filter((route) => browseVisible('route',route.id) && matchesOutdoor(route) && (!state.hours || Explore.hours(route)<=state.hours)
      && matchQuery(route,state.query.trim().toLocaleLowerCase()) && (state.routeType === '全部' || route.type === state.routeType) && routeDifficultyLevel(route) >= state.difficultyMin && routeDifficultyLevel(route) <= state.difficultyMax && (!districtPlaceIds || route.stops.some((id) => districtPlaceIds.has(id))));
  }
  const ids = selectedPlaceIds();
  return state.routes.filter((route) => browseVisible('route',route.id) && route.stops.some((id) => ids.has(id)));
};
function refreshMap(keepCamera = false) {
  if (state.selected) { drawSelection(); return; }
  $('.app-shell').classList.toggle('eating',state.view==='food');
  if (Circle.active()) return Circle.map(keepCamera);
  const context = state.myMode ? '我的杭州' : state.view === 'food' ? '美食地图' : state.outskirts ? '周末郊游' : state.tab==='places' ? '游玩地点' : '探索地图';
  $('#map-context').textContent = (state.district==='全部' || state.myMode ? '杭州' : state.district) + ' · ' + context;
  $('#visible-only').hidden=state.myMode;
  $('#visible-only').setAttribute('aria-pressed',String(state.inView));
  $('#visible-only').textContent=state.inView?'图内筛选中 ×':'只看图内';
  if (state.myMode) {
    const ids = new Set(UserState.getAllMarks().filter((mark) => mark[state.myFilter]).map((mark) => `${mark.entityType}:${mark.entityId}`));
    const routes = state.routes.filter((route) => ids.has(`route:${route.id}`));
    const places = allPlaces().filter((place) => place.coord && ids.has(`place:${place.id}`));
    const cities=Circle.personal().filter(c=>ids.has('place:'+cityMarkId(c.id)));
    state.map?.setVisible(new Set(places.map((place) => place.id)), new Set(routes.map((route) => route.id)),cities);
    if (keepCamera) return;
    const pins=[...places,...cities,...routes.flatMap(r=>r.stops.map(id=>placeById().get(id))).filter(Boolean)];
    if (pins.length) state.map?.focusPlaces(pins);
    else state.map?.reset();
    return;
  }
  if (state.view === 'food') {
    const places = selectedFood().filter((place) => place.coord);
    state.map?.setVisible(new Set(places.map((place) => place.id)), new Set());
    if (keepCamera || state.inView) return;
    if (places.length && places.length<state.food.length) state.map?.focusPlaces(places); else state.map?.reset();
    return;
  }
  const routes = selectedRoutes();
  const routeStopIds = new Set([...routes.flatMap(route=>route.stops), ...routeSearchPlaces().map(p=>p.id)]);
  // Independent destinations belong on the overview even without a route stop.
  const routeFilter = state.tab === 'routes' && (state.outskirts || state.hours || state.query.trim() || state.routeType !== '全部' || state.difficultyMin > 1 || state.difficultyMax < 5);
  const places = state.tab === 'routes' ? state.places.filter((place) =>
    browseVisible('place',place.id) && inMap(place) && (!routeFilter || routeStopIds.has(place.id)) &&
    (state.district === '全部' || place.district === state.district)) : selectedPlaces();
  state.map?.setVisible(new Set(places.map((place) => place.id)), new Set(routes.map((route) => route.id)));
  if (keepCamera || state.inView) return;
  if (places.length && ((state.tab === 'routes' && routeFilter) || state.district !== '全部' || (state.tab === 'places' && (state.placeTags.size || state.query.trim())))) state.map?.focusPlaces(places);
  else state.map?.reset();
}

function sourceMarkup(sources) {
  const labelFor = ({url, label}) => {
    if (/xiaohongshu/.test(url)) return '线索';
    if (/amap\.com\/place/.test(url)) return '定位';
    if (/榜/.test(label)) return '榜单';
    if (/gov\.cn|teamuseum\.cn|zjam\.org\.cn/.test(url)) return '官方';
    if (/hangzhou\.com\.cn/.test(url)) return '图文';
    return '参考';
  };
  return `<ul class="source-list">${sources.map(s=>`<li><a href="${html(s.url)}" target="_blank" rel="noopener noreferrer"><b>${labelFor(s)}</b> ${html(s.label)} ↗</a>${s.checked_at?`<small>核对于 ${html(s.checked_at)}</small>`:''}</li>`).join('')}</ul>`;
}

function syncBrowseLink() {
  const hash = Circle.active() ? '#rail' : state.view === 'play' && state.outskirts ? '#outskirts' : '';
  history.replaceState(null, '', location.pathname + location.search + hash);
}
function setTab(tab) {
  if (state.selected) closeDetail();
  setFilterPanel(false);
  expandForBrowsing();
  state.outskirts = tab === 'outskirts';
  state.tab = state.outskirts ? 'routes' : tab;
  state.outdoorFilter = '全部';
  if (state.outskirts && state.district !== '全部' && !outdoorDistricts().has(state.district)) state.district = '全部';
  syncBrowseLink();
  renderFilters();
  renderList();
  refreshMap();
}

function outdoorDistricts() {
  return new Set(state.routes.filter(r => r.outdoor).flatMap(r => r.stops.map(id => placeIndex.get(id).district)));
}

function renderFilters() {
  const food = state.view === 'food';
  const dp = food && state.foodList === '大众点评必吃榜';
  $('#dp-options').hidden = !dp;
  if (dp) {
    const areas = state.food.filter(p => p.dianping && (state.district === '全部' || p.district === state.district)).flatMap(p => p.foodAreas);
    $('#dp-area').replaceChildren(new Option('全部商圈 / 片区', ''), ...[...new Set(areas)].sort((a,b) => a.localeCompare(b,'zh-CN')).map(x => new Option(x,x)));
    $('#dp-area').value = state.dpArea;
    $('#dp-tag').value = state.dpTag;
  }
  $('#play-tabs').hidden = food;
  $('#search').setAttribute('aria-label', food ? '搜索店名、区域或美食' : '搜索路线、地点或区域');
  const current = state.outskirts ? 'outskirts' : state.tab;
  for (const tab of ['routes','outskirts','places']) {
    const button = $('#tab-' + tab);
    button.classList.toggle('active', tab === current);
    button.setAttribute('aria-selected', String(tab === current));
  }
  $('#outdoor-filters').hidden = food || !state.outskirts;
  for (const button of document.querySelectorAll('[data-outdoor]')) {
    const active = button.dataset.outdoor === state.outdoorFilter;
    button.classList.toggle('active',active);
    button.setAttribute('aria-pressed',String(active));
  }
  $('#time-filter').hidden = food || state.tab!=='routes';
  $('#food-filters').hidden = !food;
  $('#food-subtype-filter').hidden = !food;
  $('#food-list-filters').hidden = !food;
  $('#search').placeholder = food ? '搜索店名、区域、美食' : '搜索路线、地点、区域';
  if (food) {
    $('#filters').hidden = true; $('#route-types').hidden = true; $('#route-difficulty').hidden = true;
    const districts = [...new Set(state.food.map((item) => item.district))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
    $('#district-filter').innerHTML = `<option value="全部">全部区域</option>${districts.map((district) => `<option value="${html(district)}" ${district === state.district ? 'selected' : ''}>${html(district)}</option>`).join('')}`;
    $('#food-subtype-filter').value = state.foodSubtype;
    $('#food-filters').querySelectorAll('[data-food-filter]').forEach((button) => { const active = button.dataset.foodFilter === state.foodFilter; button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active)); });
    $('#food-list-filters').querySelectorAll('[data-food-list]').forEach((button) => { const active = button.dataset.foodList === state.foodList; button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active)); });
    return;
  }
  const featuredTags = ['徒步', '古街古镇', '古村落', '独立景区', '西湖十景', '博物馆', '旅游休闲街区', '老字号', '商场', '游玩', '自然风景', '历史街区', '古迹', '文创空间', '遗址公园'];
  const filters = featuredTags.filter((tag) => state.places.some((place) => place.tags?.includes(tag)));
  $('#filters').innerHTML = `<button class="filter ${state.placeTags.size ? '' : 'active'}" type="button" data-filter="全部" aria-pressed="${!state.placeTags.size}">全部</button>${filters.map((filter) => `<button class="filter ${state.placeTags.has(filter) ? 'active' : ''}" type="button" data-filter="${html(filter)}" aria-pressed="${state.placeTags.has(filter)}">${html(filter)}</button>`).join('')}`;
  $('#route-types').innerHTML = ['全部', '徒步', '逛玩'].map((type) => `<button class="filter ${type === state.routeType ? 'active' : ''}" type="button" data-route-type="${html(type)}" aria-pressed="${type === state.routeType}">${html(type === '全部' ? '全部路线' : type)}</button>`).join('');
  $('#filters').hidden = state.tab !== 'places';
  $('#route-types').hidden = state.tab !== 'routes';
  $('#route-difficulty').hidden = state.tab !== 'routes';
  updateDifficultyFilter();
  const districts = [...(state.outskirts ? outdoorDistricts() : new Set(state.places.map((place) => place.district).filter(Boolean)))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
  $('#district-filter').innerHTML = `<option value="全部">全部区域</option>${districts.map((district) => `<option value="${html(district)}" ${district === state.district ? 'selected' : ''}>${html(district)}</option>`).join('')}`;
}

function updateDifficultyFilter() {
  const low = $('#difficulty-min'), high = $('#difficulty-max');
  low.value = state.difficultyMin;
  high.value = state.difficultyMax;
  low.setAttribute('aria-valuetext', difficultyLabels[state.difficultyMin]);
  high.setAttribute('aria-valuetext', difficultyLabels[state.difficultyMax]);
  $('#difficulty-value').textContent = state.difficultyMin === state.difficultyMax ? difficultyLabels[state.difficultyMin] : `${difficultyLabels[state.difficultyMin]} — ${difficultyLabels[state.difficultyMax]}`;
  $('#difficulty-sliders').style.setProperty('--range-start', `${(state.difficultyMin - 1) * 25}%`);
  document.getElementById('difficulty-sliders').classList.toggle('equal-range', state.difficultyMin === state.difficultyMax);
  $('#difficulty-sliders').style.setProperty('--range-end', `${(state.difficultyMax - 1) * 25}%`);
  low.style.zIndex = state.difficultyMin === state.difficultyMax ? '3' : '2';
  high.style.zIndex = state.difficultyMin === state.difficultyMax ? '2' : '3';
}

function placeDetailInMobileSheet() {
  const detail = $('#detail');
  const sidebar = $('.sidebar');
  const alreadyInSheet = detail.parentElement === sidebar;
  if (!alreadyInSheet) sidebar.insertBefore(detail, $('.sidebar-footer'));
  sidebar.classList.add('detail-open');
  if (!alreadyInSheet || sidebar.offsetHeight < mobileViewportHeight() * .32) setMobileSheetHeight(mobileViewportHeight() * 0.49);
}

function restoreDetailToShell() {
  const detail = $('#detail');
  const shell = $('.app-shell');
  if (detail.parentElement !== shell) shell.append(detail);
  $('.sidebar').classList.remove('detail-open');
}

const foodLists = (item) => [item.listLabel, ...(item.additionalLists || [])].filter(Boolean);
const foodListName = (name) => ({ '必吃榜': '高德状元榜', '烟火小店': '高德烟火小店' }[name] || name);

function sourceContext(item) {
  const lines = [
    item.dianping && '大众点评 · ' + item.dianping.name + ' · ' + item.dianping.entry,
    item.dianping && '推荐菜 · ' + item.dianping.dish + ' ｜ ' + item.foodAreas.join('、'),
    item.officialStreet && '国家级旅游休闲街区 · ' + item.officialStreet + '（地图标注街区内的代表地点）',
    item.heritage, item.sourceMatchNote,
    item.overture && 'Overture Maps · ' + item.overture.name + '（' + item.overture.release + '）',
    item.sourcesUpdatedAt && '补充资料核对日期：' + item.sourcesUpdatedAt
  ].filter(Boolean);
  return lines.map((line) => `<p class="source-context">${html(line)}</p>`).join('');
}

function matchQuery(item, query) {
  if (!query) return true;
  const stops = item.stops?.map((id) => placeById().get(id)?.name).join(' ') || '';
  return [item.name, item.address, item.dianping?.name, item.dianping?.dish, ...(item.foodAreas || []), item.sourceAlias, item.heritage, item.officialStreet, item.overture && "Overture Maps " + item.overture.name, ...foodLists(item).map(foodListName), ...(item.sources || []).map((s) => s.label), item.region, item.outdoor?.theme, item.outdoor?.access, item.outdoor?.metro && '地铁出发', item.district, item.type, item.category, item.foodSubtype, item.difficulty, ...(item.tags || []), item.summary, item.experience, item.why, item.see, item.description, stops].filter(Boolean).join(' ').toLocaleLowerCase().includes(query);
}

const selectedFood = () => state.food.filter((item) =>
  browseVisible('place',item.id) && inMap(item) && (state.foodFilter === '全部' || item.category === state.foodFilter)
  && (!state.dpArea || item.foodAreas?.includes(state.dpArea))
  && (!state.dpTag || item.dianping?.filters.includes(state.dpTag))
  && (state.foodSubtype === '全部' || item.foodSubtype === state.foodSubtype)
  && (state.foodList === '全部' || foodLists(item).includes(state.foodList))
  && (state.district === '全部' || item.district === state.district)
  && matchQuery(item, state.query.trim().toLocaleLowerCase()));

function foodType(item) {
  return item.foodSubtype === '待核实' ? '信息有出入' : item.foodSubtype || item.category;
}

function foodIntroduction(item) {
  if (item.importBatch !== 'district-20261217') return item.description;
  // Older district imports only have a category and street address. Avoid
  // repeating the address or presenting editorial pairings as a review.
  const match = item.nearestSight;
  if (match) return `${item.category} · 距${match.place.name}直线约 ${distanceText(match.distance)}，可搭配游览。`;
  return '';
}

function foodCard(item) {
  const selected = state.selected?.kind === 'place' && state.selected.id === item.id;
  const intro = foodIntroduction(item);
  return `<div class="item-row"><button class="item-card ${selected ? 'selected' : ''}" type="button" data-kind="place" data-id="${html(item.id)}">
    <div class="card-kicker"><span class="pill food-pill">${html(foodType(item))} · ${html(foodLists(item).map(foodListName).join(' / '))}</span><span>${html(item.district)}</span></div>
    <div class="card-title">${html(item.name)}</div>
    ${intro ? `<p class="card-summary">${html(intro)}</p>` : ''}
    <div class="card-meta"><span>${html(item.address)}</span>${item.dianping ? `<span>${html(item.dianping.entry)}</span>` : ''}</div>
    </button>${renderMarkActions('place', item.id)}</div>`;
}

function renderFoodDetail(item) {
  const title = item.recommendationKind ? '推荐理由' : item.listLabel === '沿途补充' ? '沿途用餐建议' : '';
  const intro = foodIntroduction(item);
  const reason = title ? `<section class="detail-section"><h3>${title}</h3><p>${html(intro)}</p></section>` :
    intro ? `<p class="detail-description">${html(intro)}</p>` : '';
  const warning = item.verificationNote && /暂停营业|可能不一致/.test(item.verificationNote);
  $('#detail-content').innerHTML = `<div class="detail-inner">
    <div class="detail-overline">美食 · ${html(item.district)} · ${html(foodType(item))}</div>
    <h2>${html(item.name)}</h2>${renderMarkActions('place', item.id, true)}
    <div class="tag-row">${foodLists(item).map(name=>`<span class="detail-tag">${html(foodListName(name))}</span>`).join('')}</div>
    ${warning ? `<p class="accuracy-note">${html(item.verificationNote)}</p>` : ''}
    ${reason}
    <div class="place-address">${html(item.address)}</div>
    ${destinationActions(item)}
    <section id="nearby"></section>
    <section class="detail-section"><h3>出发前留意</h3>
    ${item.verificationNote && !warning ? `<p class="accuracy-note">${html(item.verificationNote)}</p>` : ''}
    <p>出发前请再核对门店状态、营业时间和菜单。推荐依据公开资料整理。</p></section>
    <section class="detail-section"><h3>资料来源</h3>${sourceContext(item)}${sourceMarkup(item.sources)}
    <p>资料查看于 ${html(item.checkedAt)}，位置核对于 ${html(item.coordinateCheckedAt)}，品类核对于 ${html(item.foodSubtypeCheckedAt)}。</p></section>
  </div>`;
}

function setView(view) {
  if (state.selected) closeDetail();
  if (state.myMode) toggleMyMode();
  if (state.view !== view) expandForBrowsing();
  if (view==='rail' || state.view==='rail') state.inView=false;
  state.view = view;
  $('.app-shell').classList.toggle('rail-view',view==='rail');
  const label=view==='rail'?'查看全部城市':'回到杭州城区';
  $('#reset-map').title=label;
  $('#reset-map').setAttribute('aria-label',label);
  syncBrowseLink();
  $('.sidebar-scroll').scrollTop=0;
  state.district = '全部'; state.query = ''; state.foodFilter = '全部'; state.foodSubtype = '全部'; state.foodList = '全部'; state.dpArea = state.dpTag = '';
  $('#search').value = '';
  const food = view === 'food';
  for (const [id, active] of [['#view-play', view==='play'], ['#view-rail',view==='rail'], ['#view-food', food]]) { $(id).classList.toggle('active', active); $(id).setAttribute('aria-pressed', String(active)); }
  $('.sidebar').classList.toggle('food-view', food);
  setFilterPanel(false);
  $('.sidebar-footer').textContent = food ? '门店信息可能变化 · 出发前请核对' : '地点更新至 2026.12 · 路线线形仅供浏览';

  $('#mobile-list-toggle').firstChild.textContent = view==='rail' ? '查看城市 ' : food ? '查看美食 ' : '查看路线与地点 ';
  renderFilters(); renderList(); refreshMap();
}

function expandForBrowsing() {
  if (isSheetViewport() && $('.sidebar').offsetHeight < mobileViewportHeight() * 0.5) {
    setMobileSheetHeight(mobileViewportHeight() * 0.7);
  }
}

function setFilterPanel(open) {
  $('#filter-panel').hidden = !open;
  $('#filter-toggle').setAttribute('aria-expanded', String(open));
  if (open) expandForBrowsing();
  $('#chosen-filters').hidden = open || !$('#chosen-filters').childElementCount;
}

// Keep applied options visible and individually removable when the panel is closed.
function secondaryFilters() {
  const filters = [];
  const add = (label,reset) => filters.push({label,reset});
  if (state.district !== '全部') add(state.district,()=>{ state.district='全部'; state.dpArea=''; });
  if (state.view === 'food') {
    if (state.foodSubtype !== '全部') add(state.foodSubtype,()=>state.foodSubtype='全部');
    if (state.foodList !== '全部') add(foodListName(state.foodList),()=>{ state.foodList='全部'; state.dpTag=state.dpArea=''; });
    if (state.dpArea) add(state.dpArea,()=>state.dpArea='');
    if (state.dpTag) add(state.dpTag,()=>state.dpTag='');
  } else if (state.tab === 'places') {
    for (const tag of state.placeTags) add(tag,()=>state.placeTags.delete(tag));
  } else {
    if (state.hours) add(state.hours === 8 ? '一天内' : state.hours === 4 ? '半天内' : '3 小时内',()=>{ state.hours=0; $('#time-filter').value='0'; });
    if (state.routeType !== '全部') add(state.routeType,()=>state.routeType='全部');
    if (state.difficultyMin>1 || state.difficultyMax<5) add($('#difficulty-value').textContent,()=>{state.difficultyMin=1;state.difficultyMax=5;});
  }
  return filters;
}
function renderFilterStatus(count) {
  const applied = secondaryFilters();
  const badge = $('#filter-toggle b');
  badge.hidden = !applied.length;
  badge.textContent = applied.length;
  const chips = $('#chosen-filters');
  chips.hidden = !$('#filter-panel').hidden || !applied.length;
  chips.innerHTML = applied.map(({label},i)=>`<button type="button" data-clear-filter="${i}" aria-label="移除${html(label)}">${html(label)} ×</button>`).join('');
  $('#show-results').textContent = '查看 ' + count + ' 个结果';
  const quick = state.view==='food' ? state.foodFilter!=='全部' : state.outskirts && state.outdoorFilter!=='全部';
  $('#clear-filters').hidden = !(quick || applied.length || state.query.trim() || state.inView);
}
function renderList() {
  if(Circle.active())return Circle.render();
  const query = state.query.trim().toLocaleLowerCase();
  const rank = item => {
    const name = item.name.toLocaleLowerCase();
    return name === query ? 0 : name.startsWith(query) ? 1 : name.includes(query) ? 2 : 3;
  };
  const ranked = items => query ? items.sort((a,b)=>rank(a)-rank(b)) : items;
  if (state.myMode || state.view === 'food') renderScenes([]);
  if (state.myMode) {
    const filter = state.myFilter;
    const items = [
      ...state.routes.map((item) => ({ kind: 'route', item })),
      ...allPlaces().map((item) => ({ kind: 'place', item }))
    ].filter(({ kind, item }) => UserState.getMark(kind, item.id)[filter]);
    items.unshift(...Circle.personal().filter(c=>UserState.getMark('place',cityMarkId(c.id))[filter]).map(item=>({kind:'city',item})));
    $('#list-title').textContent = ({ visited: '去过', wantToGo: '想去', favorite: '收藏' })[filter];
    $('#result-count').textContent = `${items.length} 条记录`;
    $('#item-list').innerHTML = items.length ? items.map(({ kind, item }) => myItemRow(kind, item)).join('') : '<div class="empty-state">这里还没有记录。浏览城市、路线或地点时，可以点按“收藏”“想去”或“去过”。</div>';
    return;
  }
  if (state.view === 'food') {
    const items = ranked(selectedFood());
    renderFilterStatus(items.length);
    $('#list-title').textContent = '精选美食';
    $('#result-count').textContent = `${items.length} 家`;
    $('#item-list').innerHTML = items.length ? items.map(foodCard).join('') : '<div class="empty-state">没有找到匹配的门店，试试其他筛选条件。</div>';
    return;
  }
  const routes = state.tab === 'routes';
  const matches = routeSearchPlaces();
  const items = ranked(routes ? [...selectedRoutes(), ...matches] : selectedPlaces());
  renderFilterStatus(items.length);
  renderScenes((state.outskirts ? Explore.outdoorScenes(items) : Explore.scenes).filter(([id])=>browseVisible('route',id)));
  $('#list-title').textContent = state.outskirts ? '郊游路线' : matches.length ? '路线与同名地点' : routes ? '精选路线' : '游玩地点';
  $('#result-count').textContent = `${items.length} 个结果`;
  $('#item-list').innerHTML = items.length ? items.map(item => item.stops ? routeCard(item) : placeCard(item)).join('') : '<div class="empty-state">没有找到匹配内容。试试其他关键词或筛选条件。</div>';
}

const iconPaths = {
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2',
  distance:'M7 5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0ZM22 19a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM8 5h8a3.5 3.5 0 0 1 0 7H8a3.5 3.5 0 1 0 0 7h8',
  level:'M4 19v-4m5 4v-8m5 8V7m5 12V3',
  favorite:'M20.5 5.8a5.2 5.2 0 0 0-7.5 0l-1 1-1-1a5.3 5.3 0 0 0-7.5 7.5L12 21l8.5-7.7a5.4 5.4 0 0 0 0-7.5Z',
  wantToGo:'M6 3h12v18l-6-4-6 4z',
  visited:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM8 12l3 3 5-6',
  star:'M12 2l3.1 6.4 7 1-5.1 5 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5.1-5 7-1z'
};
const icon = name => `<svg aria-hidden="true" class="ui-icon" viewBox="0 0 24 24"><path d="${iconPaths[name]}"/></svg>`;
const previews = new WeakMap();
function routePreview(route,walk) {
  if (!walk.full && !walk.track) return '';
  if (previews.has(route)) return previews.get(route);
  const p = Walking.preview(walk.paths);
  if (!p) return '';
  const print = `<svg aria-hidden="true" class="route-preview" viewBox="0 0 84 62">
    <path d="${p.d}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" ${walk.track?'stroke-dasharray="3 3"':''}/>
    <circle cx="${p.start[0]}" cy="${p.start[1]}" r="3.6" fill="white" stroke="currentColor" stroke-width="2"/>
    <circle cx="${p.end[0]}" cy="${p.end[1]}" r="3.8" fill="#d96935" stroke="white" stroke-width="1.5"/></svg>`;
  previews.set(route,print);
  return print;
}
function routeCard(route) {
  const selected = state.selected?.kind === 'route' && state.selected.id === route.id;
  const walk = Walking.route(route);
  const distance = walk.full ? (route.outdoor ? '站间 ' : '') + walk.distance : route.distance;
  const typeClass = route.type === '徒步' ? 'hike' : 'walk';
  return `<div class="item-row route-row"><button class="item-card ${selected ? 'selected' : ''}" type="button" data-kind="route" data-id="${html(route.id)}">
    <div class="card-kicker"><span class="pill ${typeClass}">${html(route.type)}</span><span>${html(route.region)}</span>${route.outdoor?.metro ? '<span class="metro-label">地铁出发</span>' : ''}
      <span class="editor-score" title="编辑推荐指数">${icon('star')}推荐 ${html(route.recommendIndex)}/5</span>
    </div>
    <div class="card-title">${html(route.name)}</div>
    <div class="route-overview">${routePreview(route,walk)}<p class="card-summary">${html(route.summary)}</p></div>
    <div class="card-meta"><span>${icon('clock')}${html(route.duration)}</span>
      <span title="${html(walk.full?'站间步行距离':route.distanceLabel)}">${icon('distance')}${html(distance)}</span>
      <span>${icon('level')}${html(route.difficulty)}</span></div>
    </button>${renderMarkActions('route', route.id)}</div>`;
}

function placeCard(place) {
  const selected = state.selected?.kind === 'place' && state.selected.id === place.id;
  return `<div class="item-row"><button class="item-card ${selected ? 'selected' : ''}" type="button" data-kind="place" data-id="${html(place.id)}"><div class="card-kicker"><span class="pill place-${markerGroup(place)}">${html(place.category)}</span><span>${html(place.district)} ${place.amapRating ? '· 高德 '+html(place.amapRating.score)+'/5' : ''}</span></div><div class="card-title">${html(place.name)}</div><p class="card-summary">${html(place.description || place.see)}</p><div class="card-meta"><span>停留 ${html(place.stay)} 分钟</span>${place.recommendIndex ? `<span class="editor-score">推荐 ${html(place.recommendIndex)}/5</span>` : '<span>独立景区</span>'}</div></button>${renderMarkActions('place', place.id)}</div>`;
}

function renderMarkActions(kind, id, detail = false) {
  const city=kind==='city';
  if(city){kind='place';id=cityMarkId(id);}
  const mark = UserState.getMark(kind, id);
  const controls = ['favorite','wantToGo','visited'];
  return `<div class="${detail ? 'detail-mark-actions' : 'mark-actions'}" aria-label="个人状态">${controls.map(key => `<button type="button" class="mark-action" data-mark-action="${key}" data-mark-type="${kind}" data-mark-id="${html(id)}" aria-pressed="${mark[key]}">${markContent(key, mark[key])}</button>`).join('')}${city ? '' : Outings.action(kind,id)}</div>`;
}
function markContent(key, active) {
  const label = {favorite: active ? '已收藏' : '收藏',wantToGo:'想去',visited:'去过'};
  return icon(key) + label[key];
}

function myItemRow(kind, item) {
  if(kind==='city')return '<div class="my-item"><div class="my-item-label"><span>城市</span><b>杭州游玩圈 · 三日参考</b></div>'+Circle.card(item)+'</div>';
  const card = kind === 'route' ? routeCard(item) : item.isFood ? foodCard(item) : placeCard(item);
  const label = kind === 'route' ? '路线' : item.isFood ? '美食' : '地点';
  return `<div class="my-item"><div class="my-item-label"><span>${label}</span><b>${html(item.region || item.district || '')}</b></div>${card}</div>`;
}

function renderMyToolbar() {
  $('#my-toolbar').hidden = !state.myMode;
  const counts = UserState.getCounts();
  $('#my-visited-count').textContent = counts.visited;
  $('#my-want-count').textContent = counts.wantToGo;
  $('#my-favorite-count').textContent = counts.favorite;
  $('#my-toolbar').querySelectorAll('[data-my-filter]').forEach((button) => {
    button.classList.toggle('active', button.dataset.myFilter === state.myFilter);
  });
  const session = UserState.getSession();
  const syncStatus = UserState.getSyncStatus();
  const descriptions = {
    local: '记录目前保存在此设备', checking: '正在检查同步状态…', syncing: '正在同步记录…',
    synced: `已同步 · ${session?.user?.username || '同步账号'}`, pending: '有记录等待同步', error: '本机已保存，云同步稍后重试'
  };
  $('#sync-state').textContent = descriptions[syncStatus] || descriptions.local;
  $('#sync-login').hidden = Boolean(session);
  $('#sync-register').hidden = Boolean(session);
  $('#sync-logout').hidden = !session;
}

function toggleMyMode() {
  if (state.selected) closeDetail();
  if (!state.myMode) {
    const counts = UserState.getCounts();
    if (!counts[state.myFilter]) state.myFilter = counts.visited ? 'visited' : counts.wantToGo ? 'wantToGo' : counts.favorite ? 'favorite' : 'visited';
  }
  state.inView=false;
  state.myMode = !state.myMode;
  $('.app-shell').classList.toggle('rail-view',Circle.active());
  syncBrowseLink();
  $('.sidebar').classList.toggle('my-mode', state.myMode);
  $('#my-hangzhou-button span').textContent = state.myMode ? '返回地图' : '我的杭州';
  for (const [id,active] of [['my-hangzhou-button', state.myMode], ['view-play', !state.myMode && state.view === 'play'], ['view-rail', Circle.active()], ['view-food', !state.myMode && state.view === 'food']]) {
    $('#'+id).classList.toggle('active',active);
    $('#'+id).setAttribute('aria-pressed',String(active));
  }
  $('.sidebar-scroll').scrollTop = 0;
  if (state.myMode) expandForBrowsing();
  setFilterPanel(false);
  renderMyToolbar();
  renderList();
  refreshMap();
}

function amapDestinationUrl(place, mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), webOnly = false) {
  if (!Array.isArray(place.coord) || place.coord.length !== 2 || !place.coord.every(Number.isFinite)) return null;
  const [lon, lat] = place.coord;
  if (Math.abs(lon) > 180 || Math.abs(lat) > 90 || !['GCJ-02', 'WGS-84', 'WGS84'].includes(place.coordinateSystem)) return null;
  const navigate = mobile && !webOnly && place.coordinateSystem === 'GCJ-02';
  const url = new URL(navigate ? 'https://uri.amap.com/navigation' : 'https://uri.amap.com/marker');
  if (navigate) {
    url.searchParams.set('from', '');
    url.searchParams.set('to', `${lon},${lat},${place.name}`);
    url.searchParams.set('mode', 'walk');
    url.searchParams.set('callnative', '1');
  } else {
    url.searchParams.set('position', `${lon},${lat}`);
    url.searchParams.set('name', place.name);
    url.searchParams.set('coordinate', place.coordinateSystem === 'GCJ-02' ? 'gaode' : 'wgs84');
    url.searchParams.set('callnative', '0');
  }
  url.searchParams.set('src', 'hangzhou-atlas');
  return url.href;
}
function destinationActions(place, compact = false) {
  const url = amapDestinationUrl(place);
  if (!url) return '<small class="destination-note">坐标系或位置待核对，暂不提供导航。</small>';
  const representative = place.coordinatePrecision !== 'poi';
  return `<div class="destination-actions ${compact ? 'compact-destination' : ''}"><a class="destination-link" href="${html(url)}" target="_blank" rel="noopener noreferrer" aria-label="导航到${html(place.name)}">导航到这里 ↗</a>${compact ? '' : `<a class="destination-fallback" href="${html(amapDestinationUrl(place, false, true))}" target="_blank" rel="noopener noreferrer">高德网页打开 ↗</a>`}</div>${representative ? '<small class="destination-note">目的地为沿线代表点，请先核对可到达的入口。</small>' : ''}${compact ? '' : '<p class="destination-note">手机尝试打开高德 App；电脑打开地点后可选择路线和起点。无法打开 App 时可用高德网页。</p>'}`;
}

function walkScope(route) {
  if (!route.outdoor) return '仅计站间步行，不含停留';
  return '单程估算，未计游览、接驳和返程。' + (route.type === '徒步' ? '请按建议用时安排体力。' : '');
}
function planSummary(route, walk) {
  return walk.full && route.outdoor && route.type === '徒步'
    ? '站间步行约 ' + walk.distance + ' · 高德规划'
    : Walking.summary(walk);
}
function renderRouteDetail(route) {
  const walk = Walking.route(route);
  const walkNote = walk.count
    ? '高德按相邻站点规划步行，入口可能偏离地点中心。步行时间不含停留，实际通行以道路、开放时间和现场标识为准。'
    : walk.track ? route.lineLabel : walk.transfer ? '各站之间请另行安排交通，地图只标游览顺序。' : '没有可靠步行路径的区域仅标站点，请核对现场路况。';
  const places = placeById();
  const itinerary = route.stops.map((id,i)=>`<button type="button" data-stop="${html(id)}"><i>${i+1}</i>${html(places.get(id).name)}</button>`).join('');
  const stops = route.stops.map((id, index) => {
    const place = places.get(id);
    const leg = walk.legs[index];
    const time = leg && !(route.outdoor && route.type === '徒步') ? ` / ${Math.max(1,Math.round(leg.s/60))} 分钟` : '';
    const onward = leg ? `<small class="onward">到下一站 · 步行约 ${distanceText(leg.m)}${time}</small>` : '';
    return place ? `<li><span class="stop-number">${index + 1}</span><button type="button" data-stop="${html(id)}">${html(place.name)}</button><small>${html(place.see)}</small>${destinationActions(place, true)}${onward}</li>` : '';
  }).join('');
  const ratingText = route.amapRatingSummary?.count > 0 ? `${html(route.amapRatingSummary.average)}/5 · ${route.amapRatingSummary.count} 个地点` : '暂无可用评分';
  $('#detail-content').innerHTML = `<div class="detail-inner">
    <div class="detail-overline">${html(route.type)} · ${html(route.region)} · NO. ${String(route.order).padStart(2, '0')}</div>
    <h2>${html(route.name)}</h2>
    ${AmapTrip.controls(route.stops.map(id=>places.get(id)))}
    <p class="detail-description">${html(route.summary)}</p>${renderMarkActions('route', route.id, true)}
    <div class="plan-heading"><b>${html(route.duration)} · ${route.stops.length} 站</b><button type="button" id="copy-plan">复制行程</button></div>
    <nav class="itinerary" aria-label="按顺序查看各站">${itinerary}</nav>
    <div class="walk-summary"><b>${html(planSummary(route,walk))}</b>
      ${walk.full ? '<small>'+walkScope(route)+'</small>' : ''}</div>
    ${route.outdoor ? `<dl class="trip-access">
      <dt>出发</dt><dd>${html(route.outdoor.access)}</dd>
      <dt>返程</dt><dd>${html(route.outdoor.back)}</dd>
    </dl>` : ''}
    <section id="nearby"></section>
    <div class="detail-facts">
      <div><small>建议用时</small><b>${html(route.duration)}</b></div>
      ${route.outdoor && walk.full ? `<div><small>站间步行</small><b>${html(walk.distance)}</b></div>` :
        `<div><small>${html(route.distanceLabel || '资料参考里程')}</small><b>${html(route.distance)}</b></div>`}
      <div><small>推荐指数</small><b class="editor-score">★ ${html(route.recommendIndex)}/5</b></div>
      ${route.amapRatingSummary?.count?`<div><small>沿途高德评分均值</small><b>${ratingText}</b></div>`:''}
      <div><small>难度</small><b>${html(route.difficulty)}</b></div>
      <div><small>适合季节</small><b>${html(route.season)}</b></div>
    </div>
    <p class="rating-note">推荐指数为本站编辑判断。${route.amapRatingSummary?.count?'均分只计有高德评分的站点，核对于 '+html(route.amapRatingSummary.checkedAt)+'。':''}</p>
    <section class="detail-section"><h3>这条路线能看到什么</h3><p>${html(route.experience || route.summary)}</p></section>
    <section class="detail-section"><h3>为什么推荐</h3><p>${html(route.reason)}</p></section>
    ${route.difficultyNote ? `<section class="detail-section"><h3>难度说明</h3><p>${html(route.difficultyNote)}</p></section>` : ''}
    <section class="detail-section"><h3>沿途地点 · 点击查看详情</h3><ol class="stop-list">${stops}</ol></section>
    <section class="detail-section"><h3>出发前留意</h3><p>${html(route.tip)}</p></section>
    <section class="detail-section"><h3>线路说明</h3><p class="accuracy-note">${html(walkNote)}</p></section>
    <section class="detail-section"><h3>资料来源</h3>${sourceMarkup(walk.count?[...route.sources,{label:'高德地图｜步行路径规划',url:state.walking.source,checked_at:state.walking.checkedAt}]:route.sources)}<p style="margin-top:8px">核对日期：${html(route.checkedAt)}</p></section>
  </div>`;
}

function renderPlaceDetail(place) {
  const routes = state.routes.filter((route) => browseVisible('route',route.id) && route.stops.includes(place.id));
  const routeLinks = routes.length ? routes.map((route) => `<button type="button" data-route-link="${html(route.id)}">${html(route.name)} ↗</button>`).join('') : '暂无关联路线';
  const ratingText = place.amapRating ? `${html(place.amapRating.score)}/5` : '暂无评分';
  $('#detail-content').innerHTML = `<div class="detail-inner">
    <div class="detail-overline">地点 · ${html(place.district)} · ${html(place.category)}</div><h2>${html(place.name)}</h2>${renderMarkActions('place', place.id, true)}
    <div class="tag-row">${(place.tags || [place.category]).map((tag) => `<span class="detail-tag">${html(tag)}</span>`).join('')}</div>
    <p class="detail-description">${html(place.description || place.see)}</p>
    ${place.address?`<div class="place-address">${html(place.address)}</div>`:''}
    ${destinationActions(place)}
    <section id="nearby"></section>
    <div class="detail-facts">
      <div><small>建议停留</small><b>${html(place.stay)} 分钟</b></div>
      ${place.amapRating?`<div><small>高德评分</small><b>${ratingText}</b></div>`:''}
      ${place.recommendIndex ? `<div><small>推荐指数</small><b class="editor-score">★ ${html(place.recommendIndex)}/5</b></div>` : `<div><small>位置</small><b>${html(place.address || place.district)}</b></div>`}
      <div><small>位置类型</small><b>${place.coordinatePrecision === 'poi' ? '高德地点' : '沿线代表点'}</b></div>
    </div>
    <p class="rating-note">${place.amapRating?'高德评分核对于 '+html(place.amapRating.checkedAt)+'。':''}${place.recommendIndex?'推荐指数为本站编辑判断。':''}</p>
    <section class="detail-section"><h3>这里有什么</h3><p>${html(place.see)}</p></section>
    <section class="detail-section"><h3>为什么推荐</h3><p>${html(place.why)}</p></section>
    ${place.coordinateNote ? `<section class="detail-section"><h3>坐标说明</h3><p class="accuracy-note">${html(place.coordinateNote)}</p></section>` : ''}
    <section class="detail-section"><h3>经过这里的路线</h3><div class="related-routes">${routeLinks}</div></section>
    <section class="detail-section"><h3>资料来源</h3>${sourceContext(place)}${sourceMarkup(place.sources)}<p style="margin-top:8px">核对日期：${html(place.checkedAt)}</p></section>
  </div>`;
}

const trail = [];
let previousView;
let radius = 1000;
let meal = '全部';
function surroundings(item) {
  const origins = item.stops ? item.stops.map(id => placeById().get(id)) : [item];
  const targets = item.isFood ? state.places : state.food.filter(p => meal === '全部' || p.category === meal);
  return Explore.nearby(origins, targets.filter(p=>browseVisible('place',p.id)), radius);
}
function distanceText(d) {
  return d < 1000 ? Math.round(d) + ' 米' : (d/1000).toFixed(2) + ' 公里';
}
function nearbyMarkup(item, results) {
  if (item.coordinateSystem !== 'GCJ-02') {
    return '<small class="near-hint">原始轨迹未标明坐标系，此处仅展示路线参考位置，不计算附近距离。</small>';
  }
  const label = item.isFood ? '饭后去哪儿' : item.stops ? '沿途吃什么' : '附近吃什么';
  const choices = (key, values, current) => values.map(([v,t]) =>
    `<button type="button" data-${key}="${v}" aria-pressed="${v===current}">${t}</button>`).join('');
  const rows = results.map(({place:p,origin,distance}) =>
    `<div class="around-row"><button type="button" class="near-row" data-stop="${html(p.id)}">
      <span class="atlas-symbol ${p.isFood?'dish':''}"></span>
      <span><b>${html(p.name)}</b><small>${html([item.stops && origin.name, p.foodSubtype || p.category, p.dianping?.dish].filter(Boolean).join(' · '))}</small></span>
      <strong>${distanceText(distance)} ›</strong></button>${Outings.action('place',p.id,origin.id)}</div>`);
  return `<div class="near-title"><h3>${label} <em>${results.length}</em></h3>
    <div class="near-options" aria-label="直线范围">${choices('radius',[[500,'500 m'],[1000,'1 km'],[2000,'2 km']],radius)}</div></div>
    ${item.isFood?'':`<div class="near-options meals">${choices('meal',['全部','正餐','小吃'].map(x=>[x,x]),meal)}</div>`}
    <small class="near-hint">${item.stops?'按最近一站的直线距离排序'+(item.stops.some(id=>placeById().get(id).coordinatePrecision!=='poi')?'，含沿线代表点':''):'按地图标记间的直线距离排序'}，实际步行可能绕行。</small>
    ${rows.slice(0,3).join('') || '<p class="near-empty">范围内暂无收录，可扩大范围或切换筛选。</p>'}
    ${rows.length>3?`<details><summary>其余 ${rows.length-3} 处</summary>${rows.slice(3).join('')}</details>`:''}`;
}
function updateNearby(item) {
  const results = surroundings(item);
  $('#nearby').innerHTML = nearbyMarkup(item,results);
  state.map?.select(item, results.map(row=>row.place), radius);
}
function drawSelection() {
  if(state.selected.kind==='city')return Circle.draw(selectedItem());
  if (Outings.panel(state.selected.kind)) Outings.drawMap(state.selected.kind);
  else updateNearby(selectedItem());
}
function selectedItem() {
  if(state.selected?.kind==='city')return Circle.find(state.selected.id);
  if (Outings.panel(state.selected?.kind)) return Outings.item(state.selected.kind);
  return state.selected?.kind === 'route' ? state.routes.find(r=>r.id===state.selected.id) : placeById().get(state.selected?.id);
}
function select(kind, id, options = {}) {
  const item = kind==='city'?Circle.find(id):Outings.panel(kind) ? Outings.item(kind) : kind === 'route' ? state.routes.find(r => r.id === id) : placeById().get(id);
  if (!item) return;
  if (options.scene) trail.length = 0;
  else if (state.selected && state.selected.id !== id && !options.back) {
    trail.push({...state.selected, name:selectedItem().name, scroll:$('#detail').scrollTop, radius, meal});
    if (trail.length>20) trail.shift();
  }
  if (!state.selected && item.isFood && state.view !== 'food' && !state.myMode) setView('food');
  if (!state.selected) previousView={camera:state.map?.camera(), height:$('.sidebar').getBoundingClientRect().height, scroll:$('.sidebar-scroll').scrollTop};
  if (!state.selected || options.scene) { meal='全部'; radius=1000; }
  state.selected = {kind,id};
  if(kind==='city') Circle.detail(item);
  else if (Outings.panel(kind)) Outings.render(kind);
  else if (kind === 'route') renderRouteDetail(item); else if (item.isFood) renderFoodDetail(item); else renderPlaceDetail(item);
  const previous = trail.at(-1);
  if (previous) $('.detail-inner').insertAdjacentHTML('afterbegin',`<button type="button" class="back-to">‹ 返回${html(previous.name)}</button>`);
  $('#detail').hidden = false;
  if (isSheetViewport()) placeDetailInMobileSheet();
  else restoreDetailToShell();
  $('#map-context').textContent = item.name;
  $('.app-shell').classList.add('inspecting');
  document.querySelectorAll('[data-scene]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.scene===id)));
  Outings.syncButtons();
  drawSelection();
  $('#detail').scrollTop = options.scroll || 0;
  if (options.updateHash !== false) {
    const hash = Outings.panel(kind) ? (kind==='trip'?'#trip':location.pathname + location.search) : `#${kind}/${encodeURIComponent(id)}`;
    history.replaceState(null,'',kind==='city' ? hash+'?'+Circle.params() : hash);
  }
}
function goBack() {
  if (!trail.length) { closeDetail(); return; }
  const prev=trail.pop();
  radius=prev.radius; meal=prev.meal;
  select(prev.kind,prev.id,{back:true,scroll:prev.scroll});
}
function closeDetail() {
  trail.length = 0;
  state.selected = null;
  Outings.syncButtons();
  $('.app-shell').classList.remove('inspecting');
  document.querySelectorAll('[data-scene]').forEach(b=>b.setAttribute('aria-pressed','false'));
  $('#detail').hidden = true;
  restoreDetailToShell();
  if (isSheetViewport()) setMobileSheetHeight(previousView?.height || mobileViewportHeight() * 0.38);
  $('.sidebar-scroll').scrollTop=previousView?.scroll || 0;

  state.map?.clearSelection();
  if (previousView?.camera) state.map?.restore(previousView.camera);
  refreshMap(true);
  syncBrowseLink();
}
async function copyPlan() {
  const route = selectedItem();
  const meals = surroundings(route).slice(0,3);
  const text = [
    '杭州去哪儿 · ' + route.name,
    planSummary(route,Walking.route(route)),
    ...(route.outdoor ? [walkScope(route), route.duration + ' · ' + route.difficulty, '出发 · ' + route.outdoor.access] :
      [[route.duration, route.difficulty, (route.distanceLabel || '参考里程') + ' ' + route.distance].join(' · ')]),
    ...route.stops.map((id,i)=>{
      const p = placeById().get(id);
      return [`${i+1}. ${p.name}`, p.address].filter(Boolean).join(' ｜ ');
    }),
    ...(route.outdoor ? ['返程 · ' + route.outdoor.back] : []),
    ...meals.map(({place,origin,distance})=>`备选用餐 · ${place.name}（距${origin.name}直线约 ${distanceText(distance)}）`),
    route.tip, '站点顺序仅供参考，实际道路请分段导航。'
  ].join('\n');
  await copyText(text,'已复制行程' + (meals.length ? '和备选餐馆' : ''),'.plan-heading');
}
async function copyText(text, message, anchor) {
  const selected = state.selected;
  try {
    await navigator.clipboard.writeText(text);
    showToast(message);
  } catch {
    if (state.selected !== selected) return;
    const box = document.createElement('textarea');
    box.readOnly = true;
    box.rows = 6;
    box.value = text;
    box.setAttribute('aria-label','行程文本');
    $(anchor).after(box);
    box.select();
    showToast('浏览器未允许自动复制，请手动复制所选行程');
    box.onblur = () => box.remove();
  }
}

function renderScenes(scenes) {
  const dock = $('#scenes');
  const key = scenes.map(([id])=>id).join('|');
  if (dock.dataset.routes === key) return;
  dock.dataset.routes = key;
  dock.innerHTML = scenes.map(([id,label,art]) =>
    `<button type="button" data-scene="${html(id)}" aria-pressed="${state.selected?.id===id}"><svg aria-hidden="true" viewBox="0 0 84 42"><use href="./scenery.svg#${art}"/></svg><span>${html(label)}</span></button>`).join('');
}
function setupExplore() {
  $('#visible-only').addEventListener('click',()=>{
    state.inView=!state.inView;
    renderList(); refreshMap(true);
    if (state.inView) showToast('已限定在当前地图内，拖动地图可更新结果');
  });
  $('#scenes').addEventListener('click',e=>{
    const b=e.target.closest('[data-scene]');
    if (b) select('route', b.dataset.scene, {scene:true});
  });
  $('#detail').addEventListener('click',e=>{
    const b=e.target.closest('button');
    if (!b) return;
    if (b.id==='copy-plan') { void copyPlan(); return; }
    if (b.matches('.back-to')) goBack();
    if (b.dataset.radius || b.dataset.meal) {
      if (b.dataset.radius) radius=Number(b.dataset.radius);
      if (b.dataset.meal) meal=b.dataset.meal;
      updateNearby(selectedItem());
      $('#nearby').querySelector(b.dataset.radius?'[data-radius][aria-pressed=true]':'[data-meal][aria-pressed=true]').focus({preventScroll:true});
    }
  });
  $('#time-filter').addEventListener('change',e=>{
    state.hours=Number(e.target.value);
    renderList(); refreshMap();
  });
  $('#clear-filters').addEventListener('click',()=>{
    if(Circle.active())return Circle.reset();
    state.outdoorFilter='全部'; state.inView=false; state.hours=0; $('#time-filter').value='0'; state.routeType='全部';
    state.difficultyMin=1; state.difficultyMax=5; state.placeTags.clear();
    setView(state.view);
  });
  for (const button of document.querySelectorAll('[data-zoom]')) {
    button.onclick=()=>state.map?.zoom(Number(button.dataset.zoom));
  }
}


function setupEvents() {
  AmapTrip.bind($('#detail'));
  setupExplore();
  $('#view-play').addEventListener('click', () => setView('play'));
  $('#view-food').addEventListener('click', () => setView('food'));
  $('#food-filters').addEventListener('click', (event) => { const button = event.target.closest('[data-food-filter]'); if (!button) return; expandForBrowsing(); if (state.selected) closeDetail(); state.foodFilter = button.dataset.foodFilter; renderFilters(); renderList(); refreshMap(); });
  $('#food-subtype-filter').addEventListener('change', (event) => { if (state.selected) closeDetail(); state.foodSubtype = event.target.value; renderList(); refreshMap(); });
  $('#dp-options').addEventListener('change', () => {
    if (state.selected) closeDetail();
    state.dpArea = $('#dp-area').value;
    state.dpTag = $('#dp-tag').value;
    renderList(); refreshMap();
  });
  $('#food-list-filters').addEventListener('click', (event) => { const button = event.target.closest('[data-food-list]'); if (!button) return; if (state.selected) closeDetail(); state.dpArea = state.dpTag = ''; state.foodList = button.dataset.foodList; renderFilters(); renderList(); refreshMap(); });
  $('#filter-toggle').addEventListener('click', () => setFilterPanel($('#filter-panel').hidden));
  $('#show-results').addEventListener('click', () => {
    setFilterPanel(false);
    $('.sidebar-scroll').scrollTop = 0;
    $('#filter-toggle').focus({preventScroll:true});
  });
  $('#filter-reset').addEventListener('click', () => {
    $('#clear-filters').click();
    setFilterPanel(true);
  });
  $('#chosen-filters').addEventListener('click', event => {
    const chip = event.target.closest('[data-clear-filter]');
    if (!chip) return;
    secondaryFilters()[Number(chip.dataset.clearFilter)]?.reset();
    renderFilters(); renderList(); refreshMap();
  });
  document.addEventListener('keydown', event => {
    if ($('#week').open) return;
    if (event.key === 'Escape' && !state.selected && !state.myMode && !$('#filter-panel').hidden) {
      setFilterPanel(false);
      $('#filter-toggle').focus({preventScroll:true});
    }
  });
  $('#tab-routes').addEventListener('click', () => setTab('routes'));
  $('#tab-outskirts').addEventListener('click', () => setTab('outskirts'));
  $('#outdoor-filters').addEventListener('click', event => {
    const button = event.target.closest('[data-outdoor]');
    if (!button) return;
    if (state.selected) closeDetail();
    expandForBrowsing();
    state.outdoorFilter = button.dataset.outdoor;
    renderFilters(); renderList(); refreshMap();
  });
  $('#tab-places').addEventListener('click', () => setTab('places'));
  $('#search').addEventListener('focus',()=>{
    if (isSheetViewport() && $('.sidebar').offsetHeight < mobileViewportHeight() * 0.5) {
      setMobileSheetHeight(mobileViewportHeight() * 0.69);
    }
  });
  $('#search').addEventListener('input', (event) => {
    state.query = event.target.value;
    renderList();
    refreshMap();
  });
  $('#filters').addEventListener('click', (event) => {
    const button = event.target.closest('[data-filter]');
    if (!button) return;
    if (state.selected) closeDetail();
    const tag = button.dataset.filter;
    if (tag === '全部') state.placeTags.clear();
    else if (state.placeTags.has(tag)) state.placeTags.delete(tag);
    else state.placeTags.add(tag);
    renderFilters(); renderList(); refreshMap();
  });
  $('#route-types').addEventListener('click', (event) => { const button = event.target.closest('[data-route-type]'); if (!button) return; if (state.selected) closeDetail(); state.routeType = button.dataset.routeType; renderFilters(); renderList(); refreshMap(); });
  const onDifficultyInput = (event) => {
    const value = Number(event.target.value);
    if (event.target.id === 'difficulty-min') state.difficultyMin = Math.min(value, state.difficultyMax);
    else state.difficultyMax = Math.max(value, state.difficultyMin);
    if (state.selected) closeDetail();
    updateDifficultyFilter(); renderList(); refreshMap();
  };
  $('#difficulty-min').addEventListener('input', onDifficultyInput);
  $('#difficulty-max').addEventListener('input', onDifficultyInput);
  $('#district-filter').addEventListener('change', (event) => { if (state.selected) closeDetail(); state.district = event.target.value; state.dpArea = ''; renderFilters(); renderList(); refreshMap(); });
  // Preview a route without moving the map or modifying the user's selection.
  const previewTarget = node => {
    if (isSheetViewport() || state.selected) return;
    state.map?.preview(node?.closest?.('.route-row')?.querySelector('[data-kind=route]')?.dataset.id);
  };
  $('#item-list').addEventListener('pointerover',event=>{
    if (event.pointerType==='mouse') previewTarget(event.target);
  });
  $('#item-list').addEventListener('pointerleave',()=>previewTarget(null));
  $('#item-list').addEventListener('focusin',event=>previewTarget(event.target));
  $('#item-list').addEventListener('focusout',event=>previewTarget(event.relatedTarget));
  $('#item-list').addEventListener('click', (event) => {
    const mark = event.target.closest('[data-mark-action]');
    if (mark) { updateMarkFromControl(mark); return; }
    const button = event.target.closest('[data-kind]');
    if (button) select(button.dataset.kind, button.dataset.id);
  });
  $('#detail').addEventListener('click', (event) => {
    const mark = event.target.closest('[data-mark-action]');
    const stop = event.target.closest('[data-stop]');
    const route = event.target.closest('[data-route-link]');
    if (mark) { updateMarkFromControl(mark); return; }
    if (stop) select('place', stop.dataset.stop);
    if (route) select('route', route.dataset.routeLink);
  });
  $('#close-detail').addEventListener('click', closeDetail);
  const syncDetailPlacement = () => {
    if (!state.selected) { restoreDetailToShell(); return; }
    if (isSheetViewport()) placeDetailInMobileSheet();
    else restoreDetailToShell();
  };
  window.addEventListener('resize', syncDetailPlacement);
  window.visualViewport?.addEventListener('resize', syncDetailPlacement);
  $('#reset-map').addEventListener('click', () => { if (state.selected) closeDetail(); if(Circle.active()||state.myMode)refreshMap();else state.map?.reset(); });
  $('#my-hangzhou-button').addEventListener('click', (event) => { event.stopPropagation(); toggleMyMode(); });
  $('#my-toolbar').addEventListener('click', (event) => {
    const filter = event.target.closest('[data-my-filter]');
    if (filter) { state.myFilter = filter.dataset.myFilter; renderMyToolbar(); renderList(); refreshMap(); }
  });
  $('#sync-login').addEventListener('click', () => openSyncDialog(false));
  $('#sync-register').addEventListener('click', () => openSyncDialog(true));
  $('#sync-logout').addEventListener('click', async () => {
    await UserState.logout();
    renderMyToolbar(); renderList();
    showToast('已退出同步；本机记录仍保留。');
  });
  $('#sync-dialog-close').addEventListener('click', () => $('#sync-dialog').close());
  $('#auth-mode-toggle').addEventListener('click', () => setAuthMode(!authMode.create));
  $('#sync-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const username = $('#sync-username').value;
    const password = $('#sync-password').value;
    const message = $('#auth-message');
    message.textContent = '';
    if (!UserState.isConfigured()) { message.textContent = '云同步 Worker 尚未配置，请先完成部署设置。'; return; }
    if (authMode.create && password !== $('#sync-password-confirm').value) { message.textContent = '两次输入的密码不一致。'; return; }
    const submit = $('#auth-submit');
    submit.disabled = true;
    submit.textContent = authMode.create ? '正在创建…' : '正在登录…';
    const mergeForeign = async () => {
      const ownerId = UserState.getOwnerUserId();
      const currentId = UserState.getSession()?.user?.id;
      if (!ownerId || ownerId === currentId) return true;
      return window.confirm('此设备保留着另一个同步账号的本地记录。选择“确定”会将这些记录合并到当前账号；选择“取消”只加载当前账号的云端记录。');
    };
    try {
      if (authMode.create) await UserState.register(username, password, mergeForeign);
      else await UserState.login(username, password, mergeForeign);
      $('#sync-dialog').close();
      renderMyToolbar(); renderList(); refreshMap();
      showToast(UserState.getSyncStatus() === 'error' ? '已登录，本机记录保留；云同步稍后重试。' : '同步账号已连接。');
    } catch (error) { message.textContent = error.message || '操作失败，请稍后重试。'; }
    finally { submit.disabled = false; submit.textContent = authMode.create ? '创建并同步' : '登录并同步'; }
  });
  $('#export-marks').addEventListener('click', () => {
    const blob = new Blob([UserState.exportData()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = `hangzhou-atlas-marks-${new Date().toISOString().slice(0, 10)}.json`;
    link.click(); URL.revokeObjectURL(url);
    showToast('记录备份已导出。');
  });
  $('#import-marks').addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await UserState.importData(JSON.parse(text));
      renderMyToolbar(); renderList(); refreshMap();
      showToast('备份记录已合并。');
    } catch (error) { showToast(error.message || '无法导入这份备份。'); }
    event.target.value = '';
  });
  if (isSheetViewport()) setMobileSheetHeight(mobileViewportHeight() * 0.37);
  $('#mobile-list-toggle').addEventListener('click', () => setMobileSheetHeight(mobileViewportHeight() * 0.72));
  const sheetHandle = $('#mobile-sheet-handle');
  let sheetDrag = null;
  let ignoreSheetClick = false;
  sheetHandle.addEventListener('pointerdown', (event) => {
    if (!isSheetViewport()) return;
    sheetDrag = { pointerId: event.pointerId, startY: event.clientY, startHeight: $('.sidebar').getBoundingClientRect().height, moved: false };
    $('.sidebar').classList.add('resizing');
    sheetHandle.setPointerCapture(event.pointerId);
  });
  sheetHandle.addEventListener('pointermove', (event) => {
    if (!sheetDrag || event.pointerId !== sheetDrag.pointerId) return;
    const delta = sheetDrag.startY - event.clientY;
    if (Math.abs(delta) > 5) sheetDrag.moved = true;
    if (sheetDrag.moved) setMobileSheetHeight(sheetDrag.startHeight + delta);
  });
  const endSheetDrag = (event) => {
    if (!sheetDrag || event.pointerId !== sheetDrag.pointerId) return;
    const moved = sheetDrag.moved;
    sheetDrag = null;
    $('.sidebar').classList.remove('resizing');
    if (sheetHandle.hasPointerCapture(event.pointerId)) sheetHandle.releasePointerCapture(event.pointerId);
    if (moved) { ignoreSheetClick = true; setTimeout(() => { ignoreSheetClick = false; }, 0); }
  };
  sheetHandle.addEventListener('pointerup', endSheetDrag);
  sheetHandle.addEventListener('pointercancel', endSheetDrag);
  sheetHandle.addEventListener('click', () => { if (ignoreSheetClick) return; toggleMobileSheet(); });
  $('.brand').addEventListener('click', () => { if (isSheetViewport()) toggleMobileSheet(); });
  document.addEventListener('keydown', (event) => {
    if ($('#week').open) return;
    if (event.key === '/' && !state.selected && !state.myMode && document.activeElement?.tagName !== 'INPUT') {
      event.preventDefault();
      $(Circle.active()?'#rail-query':'#search').focus();
      if (isSheetViewport()) setMobileSheetHeight(mobileViewportHeight() * 0.72);
    }
    if (event.key === 'Escape' && state.selected && !$('#sync-dialog').open) goBack();
  });
}

const authMode = { create: false };
function setAuthMode(create) {
  authMode.create = create;
  $('#sync-dialog-title').textContent = create ? '创建同步账号' : '同步我的记录';
  $('#auth-submit').textContent = create ? '创建并同步' : '登录并同步';
  $('#auth-mode-toggle').textContent = create ? '已有同步账号？返回登录' : '没有同步账号？创建一个';
  $('#confirm-password-wrap').hidden = !create;
  $('#sync-password-note').hidden = !create;
  $('#sync-password').autocomplete = create ? 'new-password' : 'current-password';
  $('#sync-password-confirm').required = create;
  $('#auth-message').textContent = '';
}

function openSyncDialog(create = false) {
  setAuthMode(create);
  $('#sync-username').value = '';
  $('#sync-password').value = '';
  $('#sync-password-confirm').value = '';
  $('#auth-submit').disabled = !UserState.isConfigured();
  if (!UserState.isConfigured()) $('#auth-message').textContent = '尚未配置云同步 Worker 地址。可先使用本机记录；部署步骤见项目 docs/USER-SYNC.md。';
  $('#sync-dialog').showModal();
}

function updateMarkFromControl(button) {
  const status = button.dataset.markAction;
  const enabled = button.getAttribute('aria-pressed') !== 'true';
  if (state.myMode && enabled) state.myFilter = status;
  UserState.setStatus(button.dataset.markType, button.dataset.markId, status, enabled);
  if(!state.myMode && hideVisited && enabled && status==='visited'){
    if(state.selected)closeDetail();
    showToast('已隐藏，可在「我的杭州 → 去过」中查看。');
  }
}

let toastTimer;
function showToast(message) {
  const toast = $('#app-toast');
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 2800);
}

function refreshPersonalUI() {
  renderMyToolbar();
  renderList();
  document.querySelectorAll('[data-mark-action]').forEach((button) => {
    const active = UserState.getMark(button.dataset.markType, button.dataset.markId)[button.dataset.markAction];
    button.setAttribute('aria-pressed', String(active));
    button.innerHTML = markContent(button.dataset.markAction,active);
  });
  if ((state.myMode || hideVisited) && !state.selected) refreshMap(!state.myMode && !Circle.active());
}



function gcjToWgs(coord) {
  const [lon, lat] = coord;
  const x = lon - 105, y = lat - 35;
  const transformLat = (x, y) => { let v = -100 + 2*x + 3*y + .2*y*y + .1*x*y + .2*Math.sqrt(Math.abs(x)); v += (20*Math.sin(6*x*Math.PI)+20*Math.sin(2*x*Math.PI))*2/3; v += (20*Math.sin(y*Math.PI)+40*Math.sin(y/3*Math.PI))*2/3; v += (160*Math.sin(y/12*Math.PI)+320*Math.sin(y*Math.PI/30))*2/3; return v; };
  const transformLon = (x, y) => { let v = 300 + x + 2*y + .1*x*x + .1*x*y + .1*Math.sqrt(Math.abs(x)); v += (20*Math.sin(6*x*Math.PI)+20*Math.sin(2*x*Math.PI))*2/3; v += (20*Math.sin(x*Math.PI)+40*Math.sin(x/3*Math.PI))*2/3; v += (150*Math.sin(x/12*Math.PI)+300*Math.sin(x/30*Math.PI))*2/3; return v; };
  const radLat = lat / 180 * Math.PI, magic = 1 - .006693421622965943 * Math.sin(radLat) ** 2;
  const dLat = transformLat(x, y) * 180 / ((6335552.717000426 / (magic * Math.sqrt(magic))) * Math.PI);
  const dLon = transformLon(x, y) * 180 / ((6378245 / Math.sqrt(magic)) * Math.cos(radLat) * Math.PI);
  return [lon - dLon, lat - dLat];
}

// Invert the existing display transform for browser GPS and Leaflet coordinates.
function wgsToGcj(coord) {
  const guess = coord.slice();
  for (let i=0; i<3; i++) {
    const wgs = gcjToWgs(guess);
    guess[0]+=coord[0]-wgs[0];
    guess[1]+=coord[1]-wgs[1];
  }
  return guess;
}

// Share pin layout, extent, focus and clustering across both base maps.
function mapLayers(adapter) {
  // Draw each leg separately. Joining across two entrances can cut through a building.
  function routeLines(route,active) {
    const walk = Walking.route(route);
    return walk.paths.map(path=>adapter.line({...route,path,track:walk.track},active));
  }
  const lines = new Map(state.routes.map(r => [r.id, routeLines(r,false)]));
  let railPoints = null, rangeLayer = null;
  function clearRange(){
    if(rangeLayer)adapter.remove(rangeLayer);
    rangeLayer=null;
  }
  let pins = [], selectedOverlays = [], visible = [], focus = [], selected = null;
  const updatePins = () => {
    pins.forEach(adapter.remove);
    pins = [];
    if (railPoints) {
      for (const {p,content} of Circle.labels(railPoints,adapter.zoomLevel())) {
        const click=()=> {
          if(p.group)return adapter.center(p.coord,Math.min(12,adapter.zoomLevel()+2));
          if(p.home && !p.num && !state.selected) return Circle.map(false);
          if(p.num || p.home) {
            Circle.focus(p);
            showToast(p.name);
          } else select('city',p.id,{scene:true});
        };
        pins.push(adapter.pin(p.coord,content,click,p.home?285:260,p.name));
      }
      return;
    }
    const zoom = adapter.zoomLevel();
    const scale = 256 * 2**zoom / 360;
    const anchors = focus.map((p,i)=>({place:p,coord:p.coord,number:selected.stops?i+1:'',active:true}));
    const others = Explore.clusters(visible,zoom);
    const groups = [...anchors,...others];
    const labels=[];
    // A zoomed-out cluster can represent a whole trip. Name it only if its points agree.
    const regionByStop = new Map();
    if (!selected && state.outskirts && zoom < 12 && state.view==='play' && !state.myMode) {
      for (const route of state.routes.filter(r=>r.outdoor)) {
        for (const id of route.stops) regionByStop.set(id,route.region);
      }
    }
    for (const g of groups) {
      const {place,coord,active,number} = g;
      const count = g.points?.length || 1;
      const title = place.isOrigin ? place.centerName : count > 1 ? `${count} 处 · ${g.points.slice(0,4).map(p=>p.name).join('、')}` : place.name;
      const gap = h => [Math.abs(coord[0]-h.coord[0])*scale, (coord[1]-h.coord[1])*scale/0.864];
      const region = regionByStop.get(place.id);
      const area = count > 1 && region && (g.points.every(p=>regionByStop.get(p.id)===region)
        ? region : g.points.every(p=>p.district===place.district) && place.district);
      const name = area || (place.centerName || place.name).replace(/[(（].*$/,'').replace('历史文化街区','').slice(0,10);
      const width = name.length*12+14;
      const label = (area || (count===1 && (active || place.isCity || zoom>=15))) &&
        !labels.some(h=>{const [x,y]=gap(h);return x<(width+h.width)/2+4 && Math.abs(y)<25;}) &&
        !groups.some(h=>{const [x,y]=gap(h);return h!==g && x<width/2+14 && y>4 && y<49;});
      if (label) labels.push({coord,width});
      const content = `<div title="${html(title)}" class="pin-wrap ${place.isOrigin?'origin-pin':''} ${place.isFood?'dish':''} ${active?'focus':''} ${count>1?'cluster':''}">
        <span class="pin-body"><b>${count>1?count:active?number:''}</b></span>
        ${label?`<span class="pin-name">${html(name)}</span>`:''}</div>`;
      const click = () => place.isOrigin ? Outings.aim() : count>1 ? adapter.center(coord,Math.min(18,Math.floor(zoom)+2))
        : select(place.isCity?'city':'place',place.id);
      pins.push(adapter.pin(coord,content,click,active?300:count>1?150:100,title));
    }
  };
  let moved;
  function syncViewport() {
    if (!state.inView || state.selected) return;
    clearTimeout(moved);
    moved=setTimeout(()=>{
      if (state.inView && !state.selected) { renderList(); refreshMap(true); }
    },100);
  }
  adapter.onMove(syncViewport);
  // Provider drag events vary by device. Also detect a real pointer drag, never a programmatic fit.
  let dragStart;
  const mapNode = $('#map');
  mapNode.addEventListener('pointerdown',e=>{dragStart=[e.clientX,e.clientY];},true);
  mapNode.addEventListener('pointermove',e=>{
    if (dragStart && Math.hypot(e.clientX-dragStart[0],e.clientY-dragStart[1])>8) {
      dragStart=null;
      Outings.aim();
    }
  },true);
  for (const event of ['pointerup','pointercancel','pointerleave']) mapNode.addEventListener(event,()=>{dragStart=null;},true);
  adapter.onDrag(Outings.aim);
  // AMap doesn't emit moveend for a zoom with an unchanged center.
  adapter.onZoom(()=>{
    if (state.inView && !state.selected) syncViewport();
    else updatePins();
  });
  let hoverId, highlight=[];
  function preview(id) {
    if (id===hoverId) return;
    highlight.forEach(adapter.remove);
    hoverId=id;
    const route=id && state.routes.find(r=>r.id===id);
    highlight=route && !selected ? routeLines(route,true) : [];
  }
  const removeSelected = () => {
    preview();
    selectedOverlays.forEach(adapter.remove);
    selectedOverlays = []; focus = []; selected = null;
  };
  return {
    centerCoord:adapter.centerCoord, contains:adapter.contains, camera:adapter.camera, restore:adapter.restore,
    preview,
    rail(points, keep=false, detail=false, reach=null) {
      removeSelected();
      clearRange();
      if(reach)rangeLayer=adapter.circle(reach.origin,reach.radius,true);
      for(const parts of lines.values())parts.forEach(line=>adapter.show(line,false));
      visible=[];
      railPoints=points;
      updatePins();
      if(!keep && points.length)adapter.fit(reach?.bounds||points.map(p=>p.coord),detail?15:10);
    },
    setVisible(placeIds,routeIds,cities=[]) {
      clearRange();
      railPoints=null;
      preview();
      for (const [id,parts] of lines) parts.forEach(line=>adapter.show(line,routeIds.has(id)));
      visible = allPlaces().filter(p=>placeIds.has(p.id)).concat(cities);
      updatePins();
    },
    focusPlaces(places) { adapter.fit(places.map(p=>p.coord),places.length===1?16:15); },
    select(item,results,radius) {
      removeSelected();
      selected=item;
      focus=item.stops?item.stops.map(id=>placeById().get(id)):[item];
      for (const parts of lines.values()) parts.forEach(line=>adapter.show(line,false));
      visible=results;
      let coords;
      if (item.stops) {
        selectedOverlays.push(...routeLines(item,true));
        coords=[...Walking.route(item).paths.flat(), ...focus.map(p=>p.coord), ...results.map(p=>p.coord)];
      } else {
        const [x,y]=item.coord;
        const dy=radius/111200, dx=dy/Math.cos(y*Math.PI/180);
        coords=[[x-dx,y-dy],[x+dx,y+dy]];
        if (item.coordinateSystem === 'GCJ-02') selectedOverlays.push(adapter.circle(item.coord,radius));
      }
      updatePins();
      if (coords.length) adapter.fit(coords,16);
    },
    clearSelection: removeSelected,
    zoom: adapter.zoom,
    reset() { adapter.center([120.148,30.257], isSheetViewport()?11:12); },
    resize: adapter.resize
  };
}
function fitPadding() {
  if(Circle.active())return {x:isSheetViewport()?44:70,top:65,bottom:42};
  // Leave room for the title, zoom buttons, labels, scene dock and attribution.
  return isSheetViewport() ? {x:65,top:68,bottom:61} : {x:82,top:79,bottom:195};
}
function createLeafletMap() {
  if (!window.L) throw new Error('Leaflet unavailable');
  const convert = c=>gcjToWgs(c).reverse();
  const map = L.map('map', { zoomControl:false, zoomSnap:0.25, zoomAnimation:false }).setView(convert([120.148,30.257]),12);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom:19, attribution:'&copy; OpenStreetMap contributors'}).addTo(map);
  return mapLayers({
    centerCoord:()=>wgsToGcj([map.getCenter().lng,map.getCenter().lat]),
    onDrag:fn=>map.on('dragstart',fn),
    contains:c=>map.getBounds().contains(convert(c)), onMove:fn=>map.on('moveend',fn),
    camera:()=>[map.getCenter(),map.getZoom()],restore:([c,z])=>map.setView(c,z,{animate:false}),
    zoomLevel:()=>map.getZoom(), onZoom:fn=>map.on('zoomend',fn), zoom:d=>map.setZoom(map.getZoom()+d),
    center:(c,z)=>map.setView(convert(c),z,{animate:false}),
    fit:(coords,maxZoom)=>{
      const {x,top,bottom}=fitPadding();
      map.fitBounds(L.latLngBounds(coords.map(convert)),{
        paddingTopLeft:[x,top],paddingBottomRight:[x,bottom],maxZoom,animate:false});
    },
    resize:()=>map.invalidateSize({pan:true,animate:false}),
    show:(layer,visible)=>visible?layer.addTo(map):map.removeLayer(layer),
    remove:layer=>map.removeLayer(layer),
    circle:(c,radius,rail)=>L.circle(convert(c),{radius,color:rail?'#08776e':'#236391',weight:rail?2:1.6,dashArray:'6 5',fillOpacity:rail ? .12 : .055,interactive:false}).addTo(map),
    line:(r,active)=>{
      const path=r.path.map(convert);
      const style={lineJoin:'round',lineCap:'round',dashArray:r.track?'6 4':null};
      const line=L.polyline(path,{...style,color:routeColor(r,active),weight:active?5:2.5,
        opacity:active ? .95 : .6,interactive:!active});
      if (!active) return line.on('click',()=>select('route',r.id)).addTo(map);
      const outline=L.polyline(path,{...style,color:'#fff',opacity:.9,weight:8,interactive:false});
      return L.layerGroup([outline,line]).addTo(map);
    },
    pin:(c,content,click,z,title)=>L.marker(convert(c),{title,zIndexOffset:z*10,
      icon:L.divIcon({className:'map-marker',html:content,iconSize:[30,30],iconAnchor:[15,15]})})
      .on('click',click).addTo(map)
  });
}
async function createAmapMap(config) {
  window._AMapSecurityConfig = { serviceHost: config.amapProxyUrl };
  await new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const timeout = setTimeout(() => reject(new Error('AMap timeout')), 12000);
    script.src = `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(config.amapJsKey)}`;
    script.onload = () => { clearTimeout(timeout); window.AMap ? resolve() : reject(new Error('AMap unavailable')); };
    script.onerror = () => { clearTimeout(timeout); reject(new Error('AMap script failed')); };
    document.head.appendChild(script);
  });

  const map = new AMap.Map('map',{center:[120.148,30.257],zoom:12,viewMode:'2D',animateEnable:false,features:['bg','road','point']});
  return mapLayers({
    centerCoord:()=>[map.getCenter().getLng(),map.getCenter().getLat()],
    onDrag:fn=>map.on('dragstart',fn),
    contains:c=>map.getBounds().contains(new AMap.LngLat(...c)), onMove:fn=>map.on('moveend',fn),
    camera:()=>[map.getCenter(),map.getZoom()],restore:([c,z])=>map.setZoomAndCenter(z,c,true),
    zoomLevel:()=>map.getZoom(),onZoom:fn=>map.on('zoomend',fn),zoom:d=>map.setZoom(map.getZoom()+d,true),
    center:(c,z)=>map.setZoomAndCenter(z,c,true),
    fit:(coords,maxZoom)=>{
      const xs=coords.map(c=>c[0]),ys=coords.map(c=>c[1]);
      const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
      const {x,top,bottom}=fitPadding();
      const w=Math.max(100,$('#map').clientWidth-2*x),h=Math.max(90,$('#map').clientHeight-top-bottom);
      const z=Math.min(maxZoom, Math.log2(360/256*Math.min(w/(x1-x0),h*.864/(y1-y0))));
      const offset=(top-bottom)/2*360*.864/(256*2**z);
      map.setZoomAndCenter(z,[(x0+x1)/2,(y0+y1)/2+offset],true);
    },
    resize:()=>map.resize(),show:(layer,visible)=>layer.setMap(visible?map:null),
    remove:layer=>map.remove(layer),
    circle:(center,radius,rail)=>{
      const color=rail?'#08776e':'#236391';
      const circle=new AMap.Circle({center,radius,strokeColor:color,strokeWeight:2,strokeOpacity:.8,strokeStyle:'dashed',fillColor:color,fillOpacity:rail ? .13 : .09,bubble:true});
      map.add(circle);
      return circle;
    },
    line:(r,active)=>{
      const line=new AMap.Polyline({path:r.path,strokeColor:routeColor(r,active),strokeWeight:active?5:3,
        isOutline:active,outlineColor:'#ffffff',borderWeight:1.5,
        strokeStyle:r.track?'dashed':'solid',lineJoin:'round',lineCap:'round',strokeOpacity:active ? .95 : .6,map});
      if (!active) line.on('click',()=>select('route',r.id));
      return line;
    },
    pin:(position,content,click,zIndex,title)=>{
      const marker=new AMap.Marker({position,content,zIndex,title,offset:new AMap.Pixel(-15,-15),map});
      marker.on('click',click);
      return marker;
    }
  });
}


async function initMap() {
  const config = window.HZ_ATLAS_CONFIG || {};
  if (config.amapJsKey && config.amapProxyUrl) {
    try {
      state.map = await createAmapMap(config);
      state.provider = '高德地图';
      $('#map-provider').textContent = '底图：高德地图';
      return;
    } catch (error) { console.warn('高德地图载入失败，切换备用底图', error); $('#map').replaceChildren(); }
  }
  try {
    state.map = createLeafletMap();
    state.provider = 'OpenStreetMap';
    $('#map-provider').textContent = '备用底图：OpenStreetMap';
  } catch (error) { console.error(error); $('#map-error').hidden = false; $('#map-provider').textContent = '地图不可用'; }
}

async function main() {
  setupEvents();
  bindVisitPreference();
  UserState.subscribe(refreshPersonalUI);
  renderMyToolbar();
  window.addEventListener('online', () => { if (UserState.getSession()) void UserState.sync(); });
  window.addEventListener('atlas-sync-error', () => showToast('已保存在本机，云同步稍后重试。'));
  try {
    const [placesResponse, routesResponse, foodResponse, walking, rail] = await Promise.all([
      fetch('./data/places.json'), fetch('./data/routes.json'), fetch('./data/food.json'),
      fetch('./data/walking.json').then(r=>r.json()).catch(()=>({legs:{}})),
      fetch('./data/rail.json').then(r=>r.json()).catch(()=>null)
    ]);
    state.walking = walking;
    Walking.load(walking);
    if (!placesResponse.ok || !routesResponse.ok || !foodResponse.ok) throw new Error('data unavailable');
    [state.places, state.routes, state.food] = await Promise.all([placesResponse.json(), routesResponse.json(), foodResponse.json()]);
    state.food.forEach(item => {
      item.isFood = true;
      if (item.importBatch === 'district-20261217') item.nearestSight = Explore.nearby([item], state.places, 2000)[0];
    });
    allPlaces().forEach(p=>placeIndex.set(p.id,p));
    Outings.init();
    Circle.bind(rail);
    WeekendUI.init(rail);
    $('#rail-date').textContent=rail?.cities[0]?.go.date || '';
    $('#food-count').textContent=state.food.length;
    state.routes.sort((a,b)=>Number(!Explore.scenes.some(s=>s[0]===a.id))-Number(!Explore.scenes.some(s=>s[0]===b.id)));
    const foodSubtypes = [...new Set(state.food.map((item) => item.foodSubtype).filter(t=>t && t!=='待核实'))];
    foodSubtypes.sort((a,b)=>a.localeCompare(b,'zh-CN'));
    $('#food-subtype-filter').append(...foodSubtypes.map((subtype) => new Option(subtype, subtype)));
    $('#route-count').textContent = state.routes.length;
    $('#place-count').textContent = state.places.length;
    $('#route-tab-count').textContent = state.routes.length;
    $('#outskirts-count').textContent = state.routes.filter(route=>route.outdoor).length;
    $('#place-tab-count').textContent = state.places.length;
    const initialCity=location.hash.match(/^#city\/([a-z0-9-]+)(?:\?|$)/)?.[1];
    if(location.hash==='#rail'||initialCity)setView('rail');
    else { renderFilters();renderList(); }
    if(location.hash==='#weekend'||location.hash.startsWith('#weekend?'))WeekendUI.open();
    await initMap();
    requestAnimationFrame(() => state.map?.resize());
    setTimeout(() => state.map?.resize(), 250);
    refreshMap();
    if(initialCity && Circle.active())select('city',initialCity);
    if (!state.selected && location.hash === '#trip') select('trip','trip');
    const match = !state.selected && location.hash.match(/^#(route|place)\/(.+)$/);
    if (match) {
      const id = decodeURIComponent(match[2]);
      if (match[1] === 'place' && state.places.some(p => p.id === id)) setTab('places');
      select(match[1], id, { updateHash: false });
    }
    void UserState.initialize();
    let resizeTimer;
    new ResizeObserver(() => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        state.map?.resize();
        if (Circle.active() || state.selected?.kind==='city') {
          Circle.resize();
        } else if (Outings.panel(state.selected?.kind)) Outings.drawMap(state.selected.kind);
        else if (state.selected) state.map?.select(selectedItem(), surroundings(selectedItem()).map(row=>row.place), radius);
        else if (state.inView) {renderList();refreshMap(true);}
      },120);
    }).observe($('#map'));
    window.visualViewport?.addEventListener('resize', () => { setMobileSheetHeight($('.sidebar').getBoundingClientRect().height); state.map?.resize(); });
    window.addEventListener('orientationchange', () => setTimeout(() => { setMobileSheetHeight(mobileViewportHeight() * 0.3); state.map?.resize(); }, 180));
  } catch (error) {
    console.error(error);
    $('#item-list').innerHTML = '<div class="empty-state">数据载入失败。请通过本地预览服务器打开页面。</div>';
    $('#map-error').hidden = false;
  }
}
main();
