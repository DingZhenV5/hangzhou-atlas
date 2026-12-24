// Distance queries require known GCJ-02 coordinates. Some imported hikes lack a datum.
const Explore = (() => {
  const scenes = [
    ['south-lake', '南山夕照', 'pagoda'],
    ['west-tea', '湖西问茶', 'tea'],
    ['canal-north', '沿河慢走', 'bridge'],
    ['liangzhu-art', '良渚看展', 'museum'],
    ['tangqi-bridge', '塘栖古镇', 'village'],
    ['qianjiang-evening', '钱江夜色', 'skyline']
  ];
  const outdoorIcons = {山林徒步:'forest', 古村老街:'village', 江湖漫步:'lake'};
  const localArt = {'huang-gongwang-valley':'tea', 'meicheng-academy':'pagoda', 'tongjun-river':'pagoda', 'xinan-bridges':'bridge', 'qiandao-town':'bridge'};
  // Show up to six geographically spread shortcuts from the filtered list.
  function outdoorScenes(routes) {
    const picks = ['tonglu-four-villages','west-tianmu-trees','jinsha-beach','meicheng-academy','huang-gongwang-valley','qiandao-town'];
    const priority = new Map(picks.map((id,i)=>[id,i]));
    return [...routes].sort((a,b)=>(priority.get(a.id)??picks.length)-(priority.get(b.id)??picks.length))
      .slice(0,6).map(({id,outdoor})=>[id,outdoor.label,localArt[id] || outdoorIcons[outdoor.theme]]);
  }
  function meters([lng, lat], [x, y]) {
    const rad = Math.PI / 180;
    const a = Math.sin((lat-y)*rad/2)**2 + Math.cos(lat*rad)*Math.cos(y*rad)*Math.sin((lng-x)*rad/2)**2;
    return 12742000 * Math.asin(Math.sqrt(a));
  }
  function nearby(stops, candidates, radius) {
    const origins = stops.filter(p => p.coord && p.coordinateSystem === 'GCJ-02');
    if (!origins.length) return [];
    const results = [];
    for (const place of candidates) {
      if (place.category === '交通接驳' || !place.coord || place.coordinateSystem !== 'GCJ-02' || place.coordinatePrecision !== 'poi' || place.foodSubtype === '待核实' ||
          /暂停营业|可能不一致/.test(place.verificationNote || '')) continue;
      let distance = Infinity, origin;
      for (const stop of origins) {
        const d = meters(place.coord, stop.coord);
        if (d < distance) { distance = d; origin = stop; }
      }
      if (distance <= radius) results.push({place, origin, distance});
    }
    return results.sort((a,b) => a.distance - b.distance);
  }
  function hours(route) {
    if (/半天/.test(route.duration)) return 4;
    if (/天/.test(route.duration)) return 8;
    return Math.max(...route.duration.match(/\d+(?:\.\d+)?/g).map(Number));
  }
  // Keep numbered stops independent. Group only unselected pins of the same layer.
  function clusters(points, zoom) {
    const scale = 256 * 2**zoom / 360;
    const gap = zoom < 13 ? 41 : zoom < 15 ? 34 : zoom < 17 ? 24 : 0;
    const groups = [];
    for (const place of points) {
      const [x,y] = place.coord;
      const group = gap && groups.find(g => !!g.place.isFood === !!place.isFood &&
        Math.hypot(x-g.coord[0], (y-g.coord[1])/0.864) * scale < gap);
      if (!group) groups.push({place,coord:[x,y],points:[place]});
      else {
        const n = group.points.push(place);
        group.coord[0] += (x-group.coord[0])/n;
        group.coord[1] += (y-group.coord[1])/n;
      }
    }
    return groups;
  }
  function tripMeters(points) {
    return points.reduce((total, p, i) => i ? total + meters(points[i-1].coord, p.coord) : 0, 0);
  }
  // Keep the first stop. Try a nearest-neighbour order, then reverse segments
  // only if the two affected edges get shorter. This never claims road distances.
  function shorterTrip(points) {
    if (points.length < 3) return points.slice();
    const rest = points.slice(1), ordered = [points[0]];
    while (rest.length) {
      const from = ordered.at(-1).coord;
      let nearest = 0;
      for (let i = 1; i < rest.length; i++) {
        if (meters(from, rest[i].coord) < meters(from, rest[nearest].coord)) nearest = i;
      }
      ordered.push(rest.splice(nearest, 1)[0]);
    }
    const best = tripMeters(ordered) < tripMeters(points) ? ordered : points.slice();
    const edge = (i,j) => j >= best.length ? 0 : meters(best[i].coord, best[j].coord);
    for (let pass = 0; pass < 4; pass++) {
      let changed = false;
      for (let i = 1; i < best.length - 1; i++) {
        for (let j = i+1; j < best.length; j++) {
          if (edge(i-1,j) + edge(i,j+1) + 1 < edge(i-1,i) + edge(j,j+1)) {
            best.splice(i, j-i+1, ...best.slice(i, j+1).reverse());
            changed = true;
          }
        }
      }
      if (!changed) break;
    }
    return best;
  }
  return { scenes, outdoorScenes, meters, nearby, hours, clusters, tripMeters, shorterTrip };
})();
if (typeof module !== 'undefined') module.exports = Explore;
