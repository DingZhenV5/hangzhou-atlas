// Keep the full stop order. The standard web navigation URL cannot carry
// multiple via points, so use the official mobile route-planning schemes.
const AmapTrip = (() => {
  function platform(device) {
    const ua = device.userAgent || '';
    if (/iPhone|iPad|iPod/i.test(ua) || (device.platform === 'MacIntel' && device.maxTouchPoints > 1)) return 'ios';
    return /Android|HarmonyOS|OpenHarmony|HMOS/i.test(ua) ? 'android' : null;
  }

  function valid(p) {
    return p?.coordinateSystem === 'GCJ-02' && Array.isArray(p.coord) && p.coord.length === 2 &&
      p.coord.every(Number.isFinite) && Math.abs(p.coord[0]) <= 180 && Math.abs(p.coord[1]) <= 90 && !!p.name;
  }
  const clean = p => p.name.replaceAll('|','｜');
  // https://lbs.amap.com/api/amap-mobile/guide/android/route
  // https://lbs.amap.com/api/amap-mobile/guide/ios/route
  function routeUrl(points, os, mode='walk') {
    const type = {walk:2, car:0, ride:3}[mode];
    if (!['ios','android'].includes(os) || !Number.isInteger(type) || points.length < 2 || !points.every(valid)) return null;
    const base = os === 'ios' ? 'iosamap://path' : 'amapuri://route/plan/';
    const params = new URLSearchParams({sourceApplication:'hangzhou-atlas', dev:'0', t:String(type), m:'0'});
    for (const [prefix,p] of [['s',points[0]], ['d',points.at(-1)]]) {
      const id = p.amapId || p.poiId;
      if (p.coordinatePrecision === 'poi' && /^[A-Z0-9]{10}$/.test(id)) params.set(prefix+'id',id);
      params.set(prefix+'lon',p.coord[0]);
      params.set(prefix+'lat',p.coord[1]);
      params.set(prefix+'name',clean(p));
    }
    const via = points.slice(1,-1);
    if (via.length) {
      params.set('vian',via.length);
      params.set('vialons',via.map(p=>p.coord[0]).join('|'));
      params.set('vialats',via.map(p=>p.coord[1]).join('|'));
      params.set('vianames',via.map(clean).join('|'));
    }
    return base + '?' + params.toString().replaceAll('+','%20');
  }

  // The marker URI accepts up to ten points, independently of routing mode.
  function markerLinks(points) {
    if (!points.every(valid)) return [];
    const links=[];
    for (let i=0; i<points.length; i+=10) {
      const group = points.slice(i,i+10);
      const markers = group.map((p,j)=>p.coord.join(',')+','+(i+j+1)+'. '+clean(p).replaceAll(',','，')).join('|');
      const params = new URLSearchParams({markers, src:'hangzhou-atlas',callnative:'1'});
      links.push({url:'https://uri.amap.com/marker?'+params, label:points.length<=10 ? '查看全部站点' : `查看第 ${i+1}–${i+group.length} 站`});
    }
    return links;
  }

  function controls(points,mode='walk') {
    const os=platform(navigator);
    if (!os || points.length<2) return '';
    const url=routeUrl(points,os,mode);
    if (!url) return '<p class="amap-note">部分站点的坐标系尚未确认，暂不支持整条发送到高德。</p>';
    const modes = [['walk','步行'],['car','驾车'],['ride','骑行']];
    const stops = points.length-2;
    const extra = points.some(p=>p.coordinatePrecision!=='poi') ? '含沿线代表点，请核对入口。' : '';
    const hint = /MicroMessenger|\bQQ\//i.test(navigator.userAgent) ? '若无法唤起高德，请在系统浏览器打开本页。' : '';
    return `<section class="amap-trip" aria-label="在高德地图打开整条路线">
      <div class="amap-launch">
        <select aria-label="高德出行方式" data-amap-mode>${modes.map(([value,label])=>
          `<option value="${value}" ${value===mode?'selected':''} data-url="${html(routeUrl(points,os,value))}">${label}</option>`).join('')}</select>
        <a data-amap-route href="${html(url)}">高德打开整条路线 ↗</a>
      </div>
      <p>从第 1 站出发${stops ? '，途经 '+stops+' 站' : ''}，由高德重新规划。${extra}${hint}</p>
      ${stops ? `<div class="amap-backup">若高德遗漏途经点，可按编号${markerLinks(points).map(link=>
        `<a href="${html(link.url)}" target="_blank" rel="noopener noreferrer">${link.label} ↗</a>`).join(' ')}</div>` : ''}
    </section>`;
  }

  function bind(container) {
    container.addEventListener('change',event=>{
      const select = event.target;
      if (!select.matches('[data-amap-mode]')) return;
      select.closest('.amap-launch').querySelector('[data-amap-route]').href = select.selectedOptions[0].dataset.url;
    });
  }
  return {platform,routeUrl,markerLinks,controls,bind};
})();
if (typeof module !== 'undefined') module.exports = AmapTrip;
