import { cp, mkdir, rm, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import Explore from '../site/explore.js';
import Rail from '../site/rail.js';
import {checkLeg} from './walking.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'dist');
const site = path.join(root, 'site');
const data = path.join(root, 'data');
const names = ['index.html', 'styles.css', 'explore.js', 'walking.js', 'amap-trip.js', 'outings.js', 'rail.js', 'rail.css', 'app.js', 'westlake.svg', 'scenery.svg', 'user-state.js', 'runtime-config.js', 'logo.png', 'vendor'];
names.push('weekend.js','weekend-ui.js','weekend.css');
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
for (const name of names) await cp(path.join(site, name), path.join(out, name), { recursive: true });
// The JS API key and proxy URL are public runtime configuration; never put the AMap security code in the static artifact.
const runtimeConfig = {
  amapJsKey: process.env.AMAP_JS_KEY || '',
  amapProxyUrl: process.env.AMAP_PROXY_URL || '',
  userApiUrl: process.env.USER_API_URL || ''
};
await writeFile(path.join(out, 'runtime-config.js'), `window.HZ_ATLAS_CONFIG = ${JSON.stringify(runtimeConfig)};\n`);
await cp(data, path.join(out, 'data'), { recursive: true });
// Raw third-party track files are kept for local review, never shipped as public assets.
await rm(path.join(out, 'data/source-tracks'), { recursive: true, force: true });
await rm(path.join(out, 'data/xhs-candidates.json'), { force: true });
const routes = JSON.parse(await readFile(path.join(data, 'routes.json'), 'utf8'));
const places = JSON.parse(await readFile(path.join(data, 'places.json'), 'utf8'));
const food = JSON.parse(await readFile(path.join(data, 'food.json'), 'utf8'));
const walking = JSON.parse(await readFile(path.join(data, 'walking.json'), 'utf8'));
const rail = JSON.parse(await readFile(path.join(data, 'rail.json'), 'utf8'));
const origins = new Set(rail.origins.map(p=>p.name.slice(0,-1)));
const sampleDate = rail.cities[0]?.go.date;
if (!sampleDate || rail.coordinateSystem !== 'GCJ-02') throw new Error('游玩圈缺少日期或坐标系异常');
const railPois = new Set();
for (const p of [...rail.origins, ...rail.cities.flatMap(c=>[c,...c.stops])]) {
  const [lng,lat]=p.coord;
  if (!p.amapId || railPois.has(p.amapId) || !Number.isFinite(lng) || !Number.isFinite(lat) ||
      Math.abs(lng)>180 || Math.abs(lat)>90) throw new Error('游玩圈地点重复或坐标无效 '+p.name);
  railPois.add(p.amapId);
}
const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
for (const c of rail.cities) {
  if(c.weekend){
    const {days,why,stay}=c.weekend;
    if(!stay?.area||!stay.tip||!Number.isInteger(days[0]?.toStayMin)||days[0].toStayMin<1||
      (stay.anchor!==null&&!days.some(d=>d.stops.includes(stay.anchor))))
      throw new Error('缺少住宿区域或接驳时间 '+c.name);
    if(!why||days.length!==2||days.some(d=>!d.text||d.hours<2||d.hours>4.5||!d.stops.length||
      d.stops.length>2||d.stops.some(j=>!Number.isInteger(j)||!c.stops[j])||
      !Number.isFinite(d.accessMin)||d.accessMin<=0||!Number.isFinite(d.betweenMin)||d.betweenMin<0||
      !(d.transferHours>=1))||new Set(days.flatMap(d=>d.stops)).size!==days.flatMap(d=>d.stops).length)
      throw new Error('两天慢游路线缺少站点或时间异常 '+c.name);
  }
  if (c.days.some(d=>![d.accessMin,d.betweenMin].every(n=>Number.isFinite(n)&&n>=0)) ||
      (c.minDays===1 && (c.days[0].visitMin?.length!==c.days[0].stops.length ||
      c.days[0].visitMin.reduce((a,b)=>a+b,0)!==c.days[0].hours*60)))
    throw new Error('接驳时间或一日游各站时长不完整 '+c.name);
  if ([c.culture,c.nature].some(t=>!t?.text || !Number.isInteger(t.index) || !c.stops[t.index]) ||
      c.culture.index===c.nature.index || c.sources.some(s=>!s.url.startsWith('https://')) ||
      (c.threeDayOrder && c.threeDayOrder.slice().sort().join()!=='0,1,2'))
    throw new Error('城市主题、资料来源或行程顺序异常 '+c.name);
  if (!c.reason || !c.meal || !c.foods || !c.transfer || !c.sources.length || ![1,2,3].includes(c.minDays) ||
      c.days.length!==3 || c.days.some(d=>!d.text || !(d.hours>0) || !(d.transferHours>=1) || !d.stops.length ||
      d.stops.some(i=>!Number.isInteger(i) || !c.stops[i]))) throw new Error('城市行程缺失或站点错误 '+c.name);
  for (const leg of [c.go,c.back]) {
    if (leg.date!==sampleDate || !leg.url || !leg.trips.length) throw new Error('铁路时刻样本缺失或日期不一致 '+c.name);
    for (const t of leg.trips) {
      const [origin,dest] = leg===c.go ? [t.fromStation,t.toStation] : [t.toStation,t.fromStation];
      if (!origins.has(origin) || dest!==c.station || !t.no || !clock.test(t.start) || !clock.test(t.end) ||
          t.min<=0 || Rail.minutes(t.end)-Rail.minutes(t.start)!==t.min) throw new Error('车次或时刻异常 '+c.name+' '+t.no);
    }
  }
}
const byId = new Map([...places,...food].map(p=>[p.id,p]));
for (const [pair,leg] of Object.entries(walking.legs)) {
  const [from,to] = pair.split('|');
  if (!checkLeg(byId.get(from),byId.get(to),leg)) throw new Error('步行路径数据或端点异常 '+pair);
}
if (routes.length < 10 || places.length < 50) throw new Error('地图数据量低于预期');
if (routes.filter((r) => r.type === '徒步').length < 5 || routes.filter((r) => r.type === '逛玩').length < 3) throw new Error('路线类型数量不足');
if (routes.some((r) => !['徒步', '逛玩'].includes(r.type))) throw new Error('存在未知路线类型');
const ids = [...routes, ...places, ...food, ...rail.cities].map((item) => item.id);
for (const c of rail.cities) {
  if(!/^[a-z0-9][a-z0-9-]{0,119}$/.test(Rail.cityMarkId(c.id)) || ids.includes(Rail.cityMarkId(c.id)))
    throw new Error('城市个人记录编号重复或无法同步 '+c.id);
}
if (new Set(ids).size !== ids.length) throw new Error('地点或路线 ID 重复');
const poiIds = [...places.map(p => p.amapId), ...food.map(p => p.poiId)].filter(Boolean);
if (new Set(poiIds).size !== poiIds.length) throw new Error('存在重复的高德 POI 编号，请合并同一地点的来源');
for (const [id] of Explore.scenes) {
  if (!routes.some(r => r.id === id)) throw new Error(`地图主题缺少路线: ${id}`);
}
function validCoord(coord) {
  return Array.isArray(coord) && coord.length === 2 && coord.every(Number.isFinite) &&
    coord[0] > 118 && coord[0] < 122 && coord[1] > 28 && coord[1] < 32;
}
const foodSubtypes = new Set(['杭帮与江浙菜', '家常与土菜', '异地与融合菜', '鱼鲜与海鲜', '火锅与锅煲', '烧烤与烤肉', '面食与米粉', '早点与小吃', '饭食与快餐', '素食', '烘焙与甜品', '待核实']);
for (const item of food) {
  if (!/^[A-Z0-9]{10}$/.test(item.poiId || '') || !Array.isArray(item.coord) || item.coord.length !== 2 || !item.coord.every(Number.isFinite) || item.coord[0] <= 118 || item.coord[0] >= 122 || item.coord[1] <= 28 || item.coord[1] >= 32 || item.coordinateSystem !== 'GCJ-02' || item.coordinatePrecision !== 'poi' || !/^\d{4}-\d{2}-\d{2}$/.test(item.coordinateCheckedAt || '')) throw new Error(`美食坐标异常: ${item.id}`);
  if (!item.id.startsWith('food-') || !item.name || !item.district || !['正餐', '小吃'].includes(item.category) || !item.description || !item.listLabel || !/^\d{4}-\d{2}-\d{2}$/.test(item.checkedAt) || (item.poiId && !/^[A-Z0-9]{10}$/.test(item.poiId)) || (item.recommendationKind && !['summary', 'quote'].includes(item.recommendationKind)) || !item.sources?.length || !item.sources.every((source) => source.label && /^https:\/\//.test(source.url))) throw new Error(`美食数据异常: ${item.id}`);
  if (!foodSubtypes.has(item.foodSubtype) || !/^\d{4}-\d{2}-\d{2}$/.test(item.foodSubtypeCheckedAt || '')) throw new Error(`美食品类异常: ${item.id}`);
}
for (const item of [...routes, ...places]) {
  if (!item.sources?.length || !item.sources.every((source) => /^https:\/\//.test(source.url))) throw new Error(`缺少来源: ${item.id}`);
  if (item.category === '景区' && item.recommendIndex == null) continue;
  if (!Number.isInteger(item.recommendIndex) || item.recommendIndex < 1 || item.recommendIndex > 5) throw new Error(`推荐指数异常: ${item.id}`);
}
for (const place of places) {
  if (!validCoord(place.coord) || !place.coordinateSystem || !place.coordinatePrecision) throw new Error(`游玩地点坐标异常: ${place.id}`);
  if (place.coordinatePrecision === 'poi' && (!/^[A-Z0-9]{10}$/.test(place.amapId) || place.coordinateSystem !== 'GCJ-02')) throw new Error(`游玩地点 POI 信息异常: ${place.id}`);
  if (!place.tags?.length || !place.district || !place.description || !place.why) throw new Error(`地点说明、区域或标签缺失: ${place.id}`);
  const score = place.amapRating?.score;
  if (score != null && (!Number.isFinite(score) || score <= 0 || score > 5 || place.amapRating.poiId !== place.amapId)) throw new Error(`高德评分异常: ${place.id}`);
}
const stopIds = new Set(places.map((p) => p.id));
for (const route of routes) if (!route.stops.every((id) => stopIds.has(id))) throw new Error(`站点未定义: ${route.id}`);
const placeById = new Map(places.map((place) => [place.id, place]));
function pointToLineMeters(point, path) {
  const latitude = point[1] * Math.PI / 180;
  const xy = (coord) => [(coord[0] - point[0]) * 111320 * Math.cos(latitude), (coord[1] - point[1]) * 111320];
  let nearest = Infinity;
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = xy(path[i - 1]);
    const [bx, by] = xy(path[i]);
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
    nearest = Math.min(nearest, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return nearest;
}
for (const route of routes) {
  if (route.path.length < 2 || !route.path.every(validCoord)) throw new Error(`路线缺少有效线形: ${route.id}`);
  if (route.distanceLabel === '站间直线合计') {
    const coords = route.stops.map(id => placeById.get(id).coord);
    const meters = coords.slice(1).reduce((sum, coord, i) => sum + Explore.meters(coords[i], coord), 0);
    if (route.distance !== `${(meters / 1000).toFixed(1)} 公里`) throw new Error(`站间距离未更新: ${route.id}`);
  }
  if (!route.experience || !route.reason) throw new Error(`路线说明缺失: ${route.id}`);
  const scoredStops = route.stops.map((id) => placeById.get(id).amapRating).filter((rating) => Number.isFinite(rating?.score));
  const expectedAverage = scoredStops.length ? Math.round(scoredStops.reduce((sum, rating) => sum + rating.score, 0) / scoredStops.length * 10) / 10 : null;
  if (route.amapRatingSummary?.count !== scoredStops.length || route.amapRatingSummary?.average !== expectedAverage) throw new Error(`路线沿途评分未更新: ${route.id}`);
  for (const id of route.stops) {
    const gap = pointToLineMeters(placeById.get(id).coord, route.path);
    if (gap > 20) throw new Error(`路线与地点偏离 ${Math.round(gap)} 米: ${route.id} / ${id}`);
  }
}
const secretNames = ['api.txt', 'js-key.txt', 'js-security-code.txt'];
async function checkNoSecrets(dir) {
  for (const entry of await readdir(dir)) {
    if (secretNames.includes(entry)) throw new Error(`构建目录包含凭据: ${entry}`);
    const full = path.join(dir, entry);
    if ((await stat(full)).isDirectory()) await checkNoSecrets(full);
  }
}
await checkNoSecrets(out);
console.log(`构建完成：${routes.length} 条路线，${places.length} 个地点，${food.length} 家美食，${rail.cities.length} 座周边城市 → ${out}`);
