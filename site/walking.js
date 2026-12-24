// Walkable geometry is separate from the editorial stops and original reference tracks.
const Walking = (() => {
  const graph = new Map();
  const pair = (a,b) => a+'|'+b;
  function put(a,b,leg) { graph.set(pair(a,b),leg); }
  function get(a,b) {
    const direct = graph.get(pair(a,b));
    if (direct) return direct;
    const reverse = graph.get(pair(b,a));
    return reverse && {...reverse,path:reverse.path.slice().reverse()};
  }
  function load(data) {
    graph.clear();
    for (const [key,leg] of Object.entries(data.legs)) graph.set(key,leg);
  }
  function route(item) {
    const track = item.distanceLabel === '轨迹长度估算';
    const transfer = !item.dayPlan && /需交通接驳/.test(item.distance);
    const legs = item.stops.slice(1).map((to,i)=>track || transfer ? null : get(item.stops[i],to));
    const found = legs.filter(Boolean);
    const full = legs.length>0 && legs.length===found.length;
    const meters = found.reduce((sum,l)=>sum+l.m,0);
    const minutes = Math.max(1,Math.round(found.reduce((sum,l)=>sum+l.s,0)/60));
    const distance = meters < 1000 ? meters+' 米' : (meters/1000).toFixed(2)+' 公里';
    const paths = track ? [item.path] : found.map(l=>l.path);
    return {legs, paths, track, transfer, full, count:found.length, meters, minutes, distance};
  }
  // Normalize the actual paths into a small, north-up preview. Keep gaps between legs.
  function preview(paths) {
    const points = paths.flat();
    if (points.length < 2) return null;
    const [lng,lat] = points[0];
    const cos = Math.cos(lat*Math.PI/180);
    let x0=0, x1=0, y0=0, y1=0;
    for (const [x,y] of points) {
      x0=Math.min(x0,x-lng); x1=Math.max(x1,x-lng);
      y0=Math.min(y0,y-lat); y1=Math.max(y1,y-lat);
    }
    const scale = Math.min(66/((x1-x0)*cos),44/(y1-y0));
    if (!Number.isFinite(scale)) return null;
    const project = ([x,y]) => [
      Math.round(42+(x-lng-(x1+x0)/2)*cos*scale),
      Math.round(31-(y-lat-(y1+y0)/2)*scale)
    ];
    const d = paths.filter(part=>part.length>1).map(part=>{
      const pixels=part.map(point=>project(point).join(','));
      return 'M'+pixels.filter((p,i)=>!i || p!==pixels[i-1]).join(' ');
    }).join('');
    return {d,start:project(points[0]),end:project(points.at(-1))};
  }
  function summary(w) {
    if (w.full) return `高德步行约 ${w.distance} · ${w.minutes} 分钟`;
    if (w.track) return '公开轨迹参考 · 请按现场路标行走';
    if (w.count) return `已规划 ${w.count} / ${w.legs.length} 段 · 缺少可靠路径的路段留空`;
    if (w.transfer) return '站间需交通接驳 · 按编号查看游览顺序';
    return '仅标站点 · 暂无可靠的步行路径';
  }
  return {load,put,get,route,preview,summary};
})();
if (typeof module !== 'undefined') module.exports = Walking;
