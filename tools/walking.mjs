import {readFile} from 'node:fs/promises';
import Explore from '../site/explore.js';

export function checkLeg(a,b,leg) {
  if (!a || !b || a.coordinateSystem !== 'GCJ-02' || b.coordinateSystem !== 'GCJ-02') return false;
  if (!(leg?.m>0 && leg.s>0 && Number.isFinite(leg.m) && Number.isFinite(leg.s))) return false;
  const path = leg.path;
  if (!Array.isArray(path) || path.length<2 || !path.every(c=>Array.isArray(c) && c.length===2 && c.every(Number.isFinite))) return false;
  // Entrances may differ from a building's centre. Reject distant snaps and broken paths.
  return Explore.meters(path[0],a.coord) <= 100 && Explore.meters(path.at(-1),b.coord) <= 100 &&
    path.every((c,i)=>i===0 || Explore.meters(c,path[i-1]) <= 350);
}

export async function requestLeg(a,b,key) {
  const query = new URLSearchParams({origin:a.coord.join(','),destination:b.coord.join(','),key,show_fields:'polyline,cost'});
  const response = await fetch('https://restapi.amap.com/v5/direction/walking?'+query,{signal:AbortSignal.timeout(8500)});
  if (!response.ok) return null;
  const result = await response.json();
  const first = result.route?.paths?.[0];
  if (result.status !== '1' || !first?.steps?.length) return null;
  const path = [];
  for (const step of first.steps) {
    for (const point of (step.polyline || '').split(';')) {
      const [x,y] = point.split(',').map(Number);
      const last = path.at(-1);
      if (!last || last[0]!==x || last[1]!==y) path.push([x,y]);
    }
  }
  const leg = {m:Number(first.distance),s:Number(first.cost?.duration),path};
  return checkLeg(a,b,leg) ? leg : null;
}

// Local preview accepts only two known public POIs. No private location or API key in requests from the page.
export async function localWalk(key,siteDir) {
  if (!key) return null;
  const cache = new Map();
  let pending = false;
  return async function plan(from,to) {
    const sets = await Promise.all(['places','food'].map(async name=>JSON.parse(await readFile(siteDir+'/data/'+name+'.json','utf8'))));
    const places = new Map(sets.flat().map(p=>[p.id,p]));
    const a=places.get(from), b=places.get(to);
    if (!a || !b || a===b || [a,b].some(p=>p.coordinateSystem!=='GCJ-02') ||
        Explore.meters(a.coord,b.coord)>5000) return null;
    const id = a.coord+'|'+b.coord;
    if (cache.has(id)) return cache.get(id);
    if (pending) return null;
    pending = true;
    try {
      const leg = await requestLeg(a,b,key);
      if (leg) cache.set(id,leg);
      return leg;
    } finally { pending=false; }
  };
}
