// All times are local to the railway timetable. No inventory or booking requests.
const Rail = (() => {
  // Preserve the place ID format understood by existing exports and the sync API.
  const cityMarkId=id=>'rail-city-'+id;
  // The same train can call at more than one Hangzhou station.
  const pairKey=({a,b})=>({go:a.no,back:b.no,from:a.fromStation,to:b.toStation});
  const matchesPair=({a,b},k)=>a.no===k.go&&b.no===k.back&&(!k.from||k.from===a.fromStation)&&(!k.to||k.to===b.toStation);
  const minutes = time => Number(time.slice(0,2))*60 + Number(time.slice(3));
  const duration = n => n < 60 ? n+' 分' : Math.floor(n/60)+' 时'+(n%60?' '+n%60+' 分':'');
  const formatTime = n => [Math.floor(n/60),n%60].map(v=>String(v).padStart(2,'0')).join(':');
  const itinerary = (c,days,slow=false) => slow && days===2 && c.weekend ? c.weekend.days :
    days===3 && c.threeDayOrder ? c.threeDayOrder.map(i=>c.days[i]) : c.days.slice(0,days);
  const uniqueStops = (city,days,slow=false) => [...new Set(itinerary(city,days,slow).flatMap(d=>d.stops))];
  // Planning estimates in minutes. A visit is time at the sights, excluding meals and connections.
  function budget(plan,a,b,home=30,backHome=home,slow=false){
    const daytrip=plan.length===1;
    const depart=minutes(a.start)-home-30, arrive=minutes(b.end)+backHome;
    const train=a.min+b.min;
    if(arrive>1365 || depart<360)return null;
    if(daytrip && (Math.max(a.min,b.min)>60 || depart<420 || arrive>1290 || arrive-depart>780 ||
        plan[0].hours<5 || plan[0].stops.length<2))return null;
    const daily=[];
    for(const [i,p] of plan.entries()){
      const first=i===0,last=i===plan.length-1;
      const access=p.accessMin??45, between=p.betweenMin??0, play=p.hours*60;
      const end=last?minutes(b.start):1290;
      const exit=last?(p.transferHours||1)*60:(p.toStayMin??30);
      const latestStart=end-access-between-play-exit-60-30;
      const start=first?minutes(a.end):Math.min(slow?540:access>=90?420:480,Math.floor(latestStart/15)*15);
      if(!first && start<420)return null;
      const meals=daytrip?90:!last && start<750?90:60;
      const local=access+between+exit;
      const spare=end-start-play-local-meals;
      if(spare<30)return null;
      const transit=local+(first?home+30+a.min:0)+(last?b.min+backHome:0);
      daily.push({play,local,meals,spare,transit,access,between,exit,start,end});
    }
    const play=daily.reduce((n,d)=>n+d.play,0);
    const transit=daily.reduce((n,d)=>n+d.transit,0);
    if(daytrip ? transit>330 : train>play)return null;
    // Prefer a comfortable departure and a near-full day over a few minutes saved on the train.
    const score=daytrip ? transit+Math.abs(depart-450)*.5+Math.abs(daily[0].spare-60)*.6 :
      train+Math.max(0,420-depart)+Math.max(0,arrive-1290)*1.5;
    return {daily,depart,arrive,home,backHome,play,transit,train,score};
  }
  // A feasible connection alone does not make the destination a good weekend choice.
  function pace(c,{a,b,cost}){
    const days=cost.daily.length, ride=Math.max(a.min,b.min);
    const first=cost.daily[0],last=cost.daily.at(-1);
    const transfer=cost.daily.reduce((sum,d)=>sum+d.local,0);
    const early=cost.depart<480||last.start<510, late=cost.arrive>1200;
    const extra=c.days[2],included=new Set(c.weekend?.days.flatMap(d=>d.stops));
    const extraIndex=c.weekend?c.days.flatMap(d=>d.stops).find(j=>!included.has(j)):extra?.stops[0];
    const extraStop=c.stops[extraIndex]?.name;
    // Use the destination's typical short connection and content, not one selected train.
    const nearRide=Math.max(...[c.go,c.back].map(dir=>Math.min(...dir.trips.map(t=>t.min))));
    const spread=c.days.slice(0,2).some(d=>d.accessMin+d.betweenMin>=100||d.hours>=5.5);
    const needsDay=c.minDays===3||nearRide>150||(!c.weekend&&(spread||nearRide>120||nearRide>=90&&extra?.hours>=3));
    const tight=cost.transit>cost.play+60||early||late||last.spare<45;
    const ideal=days===2&&c.weekend&&ride<=75&&!tight&&transfer<=300&&!needsDay;
    const long=nearRide>240;
    let label,why;
    if(days===1){
      label='可当天回 · 更宜住一晚';
      why='当天在外约 '+duration(cost.arrive-cost.depart)+'。'+(c.weekend?.why||'住一晚能把两天的游览分开，减少当天赶路。');
    }else if(days===2){
      if(long||needsDay){
        label=long?'留给长假':'更适合三天';
        why=(nearRide>120?'单程超过两小时，往返会占掉两个半天。':spread?'前两天有跨区接驳或长时间参观。':'前两天已安排 '+(c.days[0].hours+c.days[1].hours)+' 小时游玩。')+
          '多一天可以单独逛'+extraStop+'。';
      }else{
        label=ideal?'周末住一晚':tight?'两天稍赶':'适合两天';
        why=c.weekend?.why||('第二天留给'+c.stops[c.days[1].stops[0]].name+'，分两天走更从容。');
      }
    }else{
      label=long?'留给长假':needsDay?'适合三天':'两天也够';
      why=long?'单程超过四小时，建议再多留一天，避免首尾两天都在赶路。':
        needsDay?'把完整一天留给'+c.stops[itinerary(c,3)[1].stops[0]].name+'，首尾两天留出往返时间。':
        '两天已能逛到主要看点。想专程去'+extraStop+'，再加一天。';
    }
    const penalties=[cost.depart<480?'首日要早起':'',days>1&&last.start<510?'返程日要早起':'',late?'晚八点后到家':'',
      cost.transit>cost.play+60?'赶路时间较长':'',last.spare<45?'返程余量偏少':''].filter(Boolean);
    const tier=days===1?0:long?4:days===2?needsDay?3:ideal?0:tight?2:1:needsDay?(tight?1:0):2;
    const rank=tier*1000+cost.transit+Math.max(0,ride-60)*1.5+Math.max(0,480-cost.depart)*2+
      Math.max(0,cost.arrive-1170)+Math.max(0,540-last.start)+Math.max(0,60-last.spare);
    return {label,why,rank,tier,ride,ideal:!!ideal,penalties};
  }
  function easyPair(a,b,cost){
    const last=cost.daily[1];
    return cost.daily.length===2&&Math.max(a.min,b.min)<=60&&cost.depart>=510&&cost.arrive<=1170&&
      last.start>=540&&last.spare>=45&&cost.transit<=cost.play+60&&cost.daily[0].end-cost.daily[0].spare+30<=1170;
  }
  function overnight(c){
    if(!c?.slow||c.plan.length!==2||!c.weekend?.stay)return null;
    const {area,anchor,tip}=c.weekend.stay;
    const [sat,sun]=c.cost.daily;
    return {area,tip,point:anchor==null?null:c.stops[anchor],
      checkIn:formatTime(sat.end-sat.spare+30),start:formatTime(sun.start),leave:formatTime(sun.end-sun.exit)};
  }
  function options(cities, {days,limit,station,after,before,query,home=30,stationTimes,earliest=0,latest=1440,chosen=null,slow=false,easy=false}) {
    const found=[];
    for(const c of cities) {
      if(days<c.minDays) continue;
      if(easy&&(!c.weekend||days!==2||!slow))continue;
      const plan=itinerary(c,days,slow);
      const points=uniqueStops(c,days,slow).map(i=>c.stops[i]);
      const themes=[c.culture,c.nature].filter(Boolean).flatMap(t=>[c.stops[t.index].name,t.text]);
      if(![c.name,c.station,c.area,c.reason,c.foods,...themes,...plan.map(d=>d.text),...points.map(p=>p.name)].join(' ').includes(query.trim())) continue;
      const valid=t=>limit===0 || t.min<=limit;
      const go=c.go.trips.filter(t=>valid(t)&&t.start>=after&&(!station||t.fromStation===station));
      const back=c.back.trips.filter(t=>valid(t)&&t.end<=before);
      const reserve=plan.at(-1).transferHours||1;
      const pairs=[];
      for(const a of go) for(const b of back) {
        const cost=budget(plan,a,b,stationTimes?.[a.fromStation]??home,stationTimes?.[b.toStation]??home,slow);
        if(!cost || cost.depart<earliest || cost.arrive>latest)continue;
        if(easy&&!easyPair(a,b,cost))continue;
        // Leaving a museum until mid-afternoon makes timed entry and the rest of the day fragile.
        const reach=cost.daily[0].start+cost.daily[0].access;
        if(/博物|美术馆|科技馆/.test(points[0]?.name))cost.score+=Math.max(0,reach-780);
        if(days>1)cost.score+=Math.max(0,reach-720)*0.25+cost.home+cost.backHome;
        if(slow&&days>1){
          const last=cost.daily.at(-1),first=cost.daily[0];
          cost.score+=Math.max(0,510-cost.depart)*2+Math.abs(cost.depart-540)*.35+
            Math.max(0,cost.arrive-1170)*2+Math.abs(cost.arrive-1080)*.35+
            Math.max(0,540-last.start)*2+Math.max(0,60-last.spare)+Math.max(0,last.spare-150)*.45+
            Math.max(0,first.end-first.spare-1140)*.8+(a.fromStation!==b.toStation?20:0);
        }
        pairs.push({a,b,cost});
      }
      pairs.sort((x,y)=>x.cost.score-y.cost.score);
      if(chosen?.id===c.id){
        const index=pairs.findIndex(p=>matchesPair(p,chosen));
        if(index>0)pairs.unshift(...pairs.splice(index,1));
      }
      // The long-distance bucket excludes cities with a viable round trip within four hours each way.
      if(!pairs.length || (limit===0 && pairs.some(({a,b})=>Math.max(a.min,b.min)<=240)))continue;
      const leaveBy=formatTime(minutes(pairs[0].b.start)-reserve*60);
      const returnTip='返程当天建议 '+leaveBy+' 前动身去'+c.station+'站，预留约 '+reserve+' 小时接驳和进站，按实际路况提前。';
      found.push({...c,plan,points,pairs,...pairs[0],returnTip,stationTimes,slow,pace:pace(c,pairs[0])});
    }
    return found.sort((x,y)=>(slow?x.pace.rank-y.pace.rank:0)||x.a.min-y.a.min||x.b.min-y.b.min);
  }
  function reach(origin,cities,meters){
    if(!cities.length)return null;
    const far=cities.map(c=>({name:c.name,radius:meters(origin,c.coord)})).sort((a,b)=>b.radius-a.radius)[0];
    const [x,y]=origin, dy=far.radius/111195, dx=dy/Math.cos(y*Math.PI/180);
    return {...far,origin,bounds:[[x-dx,y-dy],[x+dx,y+dy]]};
  }
  function clusters(points,scale){
    if(points.length<3 || points.some(p=>p.num))return points;
    const groups=[];
    for(const p of points){
      if(p.home)continue;
      const [x,y]=p.coord;
      const g=groups.find(t=>Math.abs(t.coord[0]-x)*scale<25 && Math.abs(t.coord[1]-y)*scale<16);
      if(!g){groups.push({coord:p.coord,group:[p]});continue;}
      g.group.push(p);
      g.coord=g.coord.map((v,i)=>v+(p.coord[i]-v)/g.group.length);
    }
    return [...points.filter(p=>p.home),...groups.map(t=>t.group.length===1?t.group[0]:
      {...t,name:t.group.map(p=>p.name).join('、')})];
  }
  return {budget,pace,easyPair,overnight,formatTime,cityMarkId,pairKey,matchesPair,minutes,duration,options,uniqueStops,reach,clusters};
})();
if(typeof module!=='undefined') module.exports=Rail;

const Circle = (() => {
  let data={cities:[],origins:[]}, results=[], days=2, limit=120, focused;
  const active=()=>state.view==='rail'&&!state.myMode;
  let catalog=[];
  const personal=()=>catalog;
  const find=id=>(!state.myMode && results.find(c=>c.id===id)) || catalog.find(c=>c.id===id);
  const stationKeys=['杭州东','杭州西','杭州南','杭州'];
  let estimates;
  function useTimes(values){
    if(!values||!stationKeys.every(k=>Number.isInteger(values[k])&&values[k]>=5&&values[k]<=600))return;
    estimates=values;
    const control=$('#rail-home');
    if(!control.querySelector('[value="0"]'))control.add(new Option('按各站估算','0'));
    control.value='0';
  }
  const settings=()=>({days,limit,slow:$('#rail-slow').checked,home:+$('#rail-home').value||30,stationTimes:$('#rail-home').value==='0'?estimates:undefined,
    station:$('#rail-station').value,after:$('#rail-after').value,before:$('#rail-before').value,query:$('#rail-query').value});
  const duration=Rail.duration;
  let chosen=null;
  function openPlan(c){
    days=c.plan.length;limit=999;
    $('#rail-slow').checked=!!c.slow;
    $('#rail-query').value='';
    $('#rail-controls').querySelectorAll('select').forEach(s=>s.selectedIndex=0);
    if(c.stationTimes)useTimes(c.stationTimes);
    else $('#rail-home').value=String(c.cost.home);
    $('#rail-extra').hidden=true;
    $('#rail-more').setAttribute('aria-expanded','false');
    chosen={id:c.id,...Rail.pairKey(c)};
    setView('rail');
    select('city',c.id,{scene:true});
  }
  function params(){
    if(state.myMode)return new URLSearchParams({days:3,limit:999});
    const {station,after,before,home,stationTimes}=settings();
    const pair=chosen?.id===state.selected?.id && chosen ? Rail.pairKey(find(chosen.id)) : {};
    const params=new URLSearchParams({days,limit,station,after,before,home,slow:settings().slow?'1':'0',...pair});
    if(stationTimes)params.set('times',stationKeys.map(k=>stationTimes[k]).join(','));
    return params;
  }
  function bind(rail) {
    if(rail) data=rail;
    // Saved destinations must remain accessible even under tighter time or station filters.
    catalog=Rail.options(data.cities,{days:3,limit:999,after:'00:00',before:'23:59',query:''})
      .map(c=>({...c,isCity:true}));
    if(location.hash.startsWith('#city/')){
      const saved=new URLSearchParams(location.hash.split('?')[1]);
      $('#rail-slow').checked=saved.get('slow')==='1';
      if(saved.has('go')&&saved.has('back'))chosen={id:location.hash.slice(6).split('?')[0],go:saved.get('go'),back:saved.get('back'),from:saved.get('from'),to:saved.get('to')};
      if([1,2,3].includes(+saved.get('days')))days=+saved.get('days');
      if(saved.has('limit') && [0,60,120,180,240,999].includes(+saved.get('limit')))limit=+saved.get('limit');
      for(const key of ['station','after','before','home']){
        const control=$('#rail-'+key);
        if(Array.from(control.options).some(o=>o.value===saved.get(key)))control.value=saved.get(key);
      }
      if(saved.has('times')){
        const values=saved.get('times').split(',').map(Number);
        useTimes(Object.fromEntries(stationKeys.map((k,i)=>[k,values[i]])));
      }
    }
    $('#view-rail').disabled=false;
    $('#view-rail').onclick=()=>setView('rail');
    const controls=$('#rail-controls');
    const refresh=()=>{
      chosen=null;
      if(state.selected)closeDetail();
      $('#item-list').scrollTop=0;
      renderList();refreshMap();
    };
    controls.onclick=e=>{
      const b=e.target.closest('button');
      if(!b)return;
      if(b.id==='rail-more'){
        const extra=$('#rail-extra');
        extra.hidden=!extra.hidden;
        b.setAttribute('aria-expanded',String(!extra.hidden));
        return;
      }
      $('#rail-extra').hidden=true;
      $('#rail-more').setAttribute('aria-expanded','false');
      if(b.dataset.days) days=+b.dataset.days;
      if(b.dataset.limit) limit=+b.dataset.limit;
      refresh();
    };
    controls.onchange=e=>{if(e.target.matches('select,#rail-slow'))refresh()};
    $('#rail-query').oninput=refresh;
    $('#detail').addEventListener('click',e=>{
      const b=e.target.closest('button');
      if(!b || state.selected?.kind!=='city')return;
      const c=find(state.selected.id);
      if(b.id==='circle-copy'){
        const lines=[c.name+' · '+c.plan.length+'天  /  杭州出发',budgetText(c),tripText(c.a),...c.plan.map((d,i)=>'第'+(i+1)+'天 · 纯玩'+d.hours+'小时，交通及候车'+duration(c.cost.daily[i].transit)+' '+d.text),...[c.culture,c.nature].map(t=>c.stops[t.index].name+' · '+t.text),'吃 '+c.foods,c.transfer,c.returnTip,tripText(c.b),'参考班次 '+c.go.date+'，请按实际出行日期在铁路12306复核'];
        const stay=Rail.overnight(c);
        if(stay)lines.splice(4,0,'建议住'+stay.area+'，预计 '+stay.checkIn+' 到住处，次日 '+stay.start+' 出发。'+stay.tip);
        void copyText(lines.join('\n'),'已复制城市行程','.rail-actions');
      }
      if(b.dataset.spot!=null){
        const p=b.dataset.spot==='station'?c:c.stops[+b.dataset.spot];
        if(p!==c && !c.points.includes(p))state.map?.rail([{...p,home:true}],false,true);
        else draw(c);
        focus(p===c?{...c,name:c.station+'站'}:p);
        if(isSheetViewport())setMobileSheetHeight(mobileViewportHeight()*.39);
      }
      if(b.id==='rail-all') draw(c);
    });
  }
  function reset(){
    chosen=null;
    days=2;limit=120;
    $('#rail-slow').checked=true;
    $('#rail-extra').hidden=true;
    $('#rail-more').setAttribute('aria-expanded','false');
    $('#rail-query').value='';
    $('#rail-controls').querySelectorAll('select').forEach(s=>s.selectedIndex=0);
    renderList();refreshMap();
  }
  function budgetText(c){
    const b=c.cost;
    return '纯玩 '+duration(b.play)+'　·　交通及候车 '+duration(b.transit);
  }
  function card(c){
    const highlightName=(c,t)=>c.stops[t.index].name+(c.points.includes(c.stops[t.index])?'':' · 备选');
    const highlights=c.slow&&c.plan.length>1?c.plan.map((d,i)=>'<span>第 '+(i+1)+' 天　'+d.stops.map(j=>c.stops[j].name).join(' → ')+'</span>').join(''):c.plan.length===1
      ? '<span>当天　'+c.points.map(p=>p.name).join(' → ')+'</span>'
      : '<span>人文　'+highlightName(c,c.culture)+'</span><span>自然　'+highlightName(c,c.nature)+'</span>';
    return `<div class="item-row city-row"><button class="rail-card" data-kind="city" data-id="${c.id}">
      <span class="rail-main"><svg viewBox="0 0 84 42" aria-hidden="true"><use href="./scenery.svg#${c.scene}"/></svg>
        <span><strong>${c.name}</strong> <small>${c.area}</small><em>${c.a.fromStation} → ${c.station}</em></span>
        <b>${c.slow?c.pace.label:duration(c.a.min)}<small>${c.slow?'去程 '+duration(c.a.min):'去程 · '+c.a.no}</small></b>
      </span>
      <span class="rail-reason">${c.slow?c.pace.why:c.reason}</span>
      <span class="rail-themes">${highlights}<span>风味　${c.foods.split('、').slice(0,2).join(' / ')}</span></span>
      <span class="rail-time">${budgetText(c)}</span>
      <span class="rail-sample">约 ${Rail.formatTime(c.cost.depart)} 出门　${Rail.formatTime(c.cost.arrive)} 到家${c.plan.length>1?'（第 '+c.plan.length+' 天）':''}</span>
    </button>${renderMarkActions('city',c.id)}</div>`;
  }
  function render(){
    const filters=settings();
    filters.chosen=chosen;
    $('.rail-limits').hidden=days===1;
    if(days===1)$('#rail-extra').hidden=true;
    $('#rail-policy-title').textContent=(days===1?'当天往返 · 单程≤1h · 纯玩≥5h':'时间怎么算')+
      (filters.stationTimes?'　按各站估算':'　到站 '+filters.home+' 分');
    $('#rail-estimates').textContent=filters.stationTimes?stationKeys.map(k=>k+'站 '+filters.stationTimes[k]+' 分').join(' · '):'';
    const matches=Rail.options(data.cities,days===1?{...filters,limit:60}:filters);
    results=matches.filter(c=>browseVisible('place',Rail.cityMarkId(c.id)));
    renderScenes([]);
    $('#rail-controls').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.days===days||+b.dataset.limit===limit)));
    $('#rail-more').textContent=limit===0?'4h+⌄':limit===999?'不限⌄':'更多⌄';
    $('#rail-more').setAttribute('aria-pressed',String(limit===0||limit===999));
    $('#list-title').textContent=days===1?'当天往返':days+' 天 '+(days-1)+' 晚';
    $('#result-count').textContent=results.length+' 座城市';
    $('#clear-filters').hidden=false;
    const emptyMessage=matches.length?'符合条件的城市都已去过。取消「隐藏去过」即可查看。':
      data.cities.length?'没有匹配的往返样本。试试增加天数、放宽车程或更换出发站。':'铁路数据暂时无法加载，请刷新页面。';
    $('#item-list').innerHTML=results.map(card).join('')||`<div class="empty-state">${emptyMessage}</div>`;
    if(!matches.length && days<3){
      for(let n=days+1;n<=3;n++){
        const next=Rail.options(data.cities,{...filters,days:n}).filter(c=>browseVisible('place',cityMarkId(c.id)));
        if(!next.length)continue;
        const note=next.length===1 && next[0].paceNote ? next[0].paceNote : '当前天数不够从容，增加天数后有 '+next.length+' 座城市可选。';
        $('#item-list').innerHTML='<div class="empty-state">'+html(note)+'<br><button class="rail-longer" type="button">看 '+n+' 天行程</button></div>';
        $('.rail-longer').onclick=()=>$('#rail-controls [data-days="'+n+'"]').click();
        break;
      }
    }
    $('.sidebar-footer').textContent=filters.slow?'休闲优先 · 综合接驳、游玩内容和早晚作息':'直达班次样本 · 按去程用时排序 · 非实时余票';
  }
  function map(keep){
    $('#map-context').textContent='杭州游玩圈 · '+days+'天';
    const departure=settings().station;
    const origin=data.origins.find(p=>p.name===departure+'站')||data.origins[0];
    const reach=origin && Rail.reach(origin.coord,results,Explore.meters);
    $('#rail-range').textContent=reach?'最远到'+reach.name+' · 圆圈按直线距离示意，圈内未必直达':'';
    if(reach)$('#map-context').textContent=(departure||'杭州')+(isSheetViewport()?' · 约 ':'出发 · 半径约 ')+Math.round(reach.radius/1000)+' km';
    state.map?.rail(origin?[{...origin,name:departure||'杭州',home:true},...results]:[],keep,false,reach);
  }
  function draw(c){
    focused=null;
    $('#map-context').textContent=c.name+' · '+c.plan.length+'天';
    state.map?.rail([{...c,home:true,name:c.station+'站'},...c.points.map((p,i)=>({...p,num:i+1}))],false,true);
  }
  function focus(p){
    focused=p;
    state.map?.focusPlaces([p]);
    $('#map-context').textContent=p.name;
  }
  function resize(){
    if(!state.selected)map(false);
    else if(focused)focus(focused);
    else draw(selectedItem());
  }
  // Offset only the label, never the geographic anchor. Small maps need room for the delta cities.
  function labels(points,zoom){
    const scale=256*2**zoom/360, compact=isSheetViewport();
    const taken=[];
    const visible=compact ? Rail.clusters(points,scale) : points;
    if(compact && visible[0]?.home && visible.length>1 && !visible[1].num){
      const [x,y]=visible[0].coord;
      const distance=p=>Math.hypot(p.coord[0]-x,p.coord[1]-y);
      // Keep the outermost station at its true anchor, away from the map header.
      visible.splice(1,visible.length-1,...visible.slice(1).sort((a,b)=>distance(b)-distance(a)));
    }
    return visible.map(p=>{
      const tag=p.group?p.group.length+'城':p.home?p.name:p.num||p.name+(compact?'':' '+p.a.min+'′');
      const width=p.num?32:compact?(tag.length>2?49:41):p.home?62:78;
      const x=p.coord[0]*scale,y=-p.coord[1]*scale/.864;
      let dx=0,dy=0;
      for(let n=0;n<100;n++){
        const r=8*Math.sqrt(n),angle=n*2.4;
        dx=Math.round(r*Math.cos(angle));dy=Math.round(r*Math.sin(angle));
        if(!taken.some(t=>Math.abs(t.x-x-dx)<(width+t.width)/2 && Math.abs(t.y-y-dy)<(compact?27:33)))break;
      }
      taken.push({x:x+dx,y:y+dy,width});
      const stem=dx||dy?'<i class="rail-stem" style="width:'+Math.hypot(dx,dy)+'px;transform:rotate('+Math.atan2(dy,dx)+'rad)"></i>':'';
      const content=stem+'<div style="margin:'+dy+'px 0 0 '+dx+'px" class="rail-pin '+(p.group?'group':p.home?'home':p.num?'spot':'')+'">'+html(tag)+'</div>';
      return {p,content};
    });
  }
  const tripText=t=>t.no+' '+t.fromStation+' '+t.start+' → '+t.toStation+' '+t.end+'（'+duration(t.min)+'）';
  const ticket=(t,label)=>`<div class="rail-ticket"><span>${label}<small>${t.no}</small></span><b>${t.start}<small>${t.fromStation}</small></b><span>${duration(t.min)}<small>────→</small></span><b>${t.end}<small>${t.toStation}</small></b></div>`;
  function dayBudget(b,i,n){
    const rows=[i===0?'到站后接驳 '+b.access+' 分':Rail.formatTime(b.start)+' 出发，接驳 '+b.access+' 分',
      b.between?'景点间 '+b.between+' 分':'',i===n-1?'返站及候车 '+b.exit+' 分':'回住处 '+b.exit+' 分',
      '用餐休息 '+b.meals+' 分',n===1?'另余 '+b.spare+' 分':''];
    return '<p class="rail-hint">交通及候车约 '+duration(b.transit)+'<br>'+rows.filter(Boolean).join(' · ')+'</p>';
  }
  function detail(c){
    const days=c.plan.length;
    const stay=Rail.overnight(c);
    function highlight(t,label){
      const i=c.plan.findIndex(day=>day.stops.includes(t.index));
      return `<div><button data-spot="${t.index}"><b>${label}</b> ${c.stops[t.index].name} ↗</button><small>${i<0?'备选 · 未排入':'第 '+(i+1)+' 天'}</small><p>${t.text}</p></div>`;
    }
    const times=[c.a,c.b], date=c.go.date;
    const sources=[{label:'铁路 12306 · 实际日期查询',url:'https://www.12306.cn/index/'},
      ...[c.go,c.back].map((x,i)=>({url:x.url,label:'携程时刻表 · '+(i?'返杭':'去程'),checked_at:data.checkedAt})),...c.sources,
      {label:'到达站定位 · '+c.station+'站',url:'https://www.amap.com/place/'+c.amapId,checked_at:data.checkedAt}];
    const more=times.map((t,i)=>{
      const alternatives=new Map();
      for(const pair of c.pairs){
        if((i?pair.a:pair.b)!==times[1-i])continue;
        const trip=i?pair.b:pair.a;
        if(trip!==t)alternatives.set(trip.no,trip);
      }
      return [...alternatives.values()].slice(0,3).map(a=>'<p>'+tripText(a)+'</p>').join('');
    }).join('');
    $('#detail-content').innerHTML=`<div class="detail-inner rail-detail">
      <div class="detail-overline">杭州游玩圈　/　${days===1?'当天往返':days+' 天 '+(days-1)+' 晚'}</div>
      <h2>${c.name} · ${c.area}</h2>${renderMarkActions('city',c.id,true)}
      <p class="detail-description">${c.slow?'<strong>'+c.pace.label+'</strong>　'+c.pace.why:c.reason}</p>
      ${stay?`<section class="rail-day"><h3>建议住${html(stay.area)}</h3><p>约 ${stay.checkIn} 到住处，次日 ${stay.start} 出发，${stay.leave} 前动身去车站。</p><p>${html(stay.tip)}</p>
        ${stay.point?'<div class="rail-spots"><button data-spot="'+c.weekend.stay.anchor+'">定位参考地标 · '+html(stay.point.name)+' ↗</button></div>':''}</section>`:''}
      ${c.slow?'<p class="rail-hint">'+c.pace.penalties.join(' · ')+'</p>':c.paceNote?'<p class="rail-hint">'+html(c.paceNote)+'</p>':''}
      <div class="rail-budget">
        <strong>${budgetText(c)}</strong>
        <p>预计 ${Rail.formatTime(c.cost.depart)} 出门 · ${days===1?'当天':'第 '+days+' 天'} ${Rail.formatTime(c.cost.arrive)} 到家</p>
        <span>家到车站 ${c.cost.home} 分、杭州进站 30 分、回家 ${c.cost.backHome} 分</span>
      </div>
      ${c.slow?'<details><summary>往返车次参考 · '+c.a.no+' / '+c.b.no+'</summary>':''}
      <div class="rail-tickets">${ticket(c.a,'去程')}${ticket(c.b,'返程')}</div>
      <p class="rail-hint">往返车上共 ${duration(c.a.min+c.b.min)}${days===1?' · 在外共 '+duration(c.cost.arrive-c.cost.depart):''}<br>两程均参考 ${date} 班表。按实际日期核对车次、到发站和余票。</p>
      ${more?'<details><summary>其他符合条件的班次参考</summary>'+more+'</details>':''}
      ${c.slow?'</details>':''}
      <div class="rail-actions"><button id="circle-copy">复制行程</button><a href="https://www.12306.cn/index/" target="_blank" rel="noopener noreferrer">12306 查票 ↗</a></div>
      <div class="rail-spots"><button id="rail-all">全程</button><button data-spot="station">${c.station}站</button></div>
      <div class="rail-highlights">
        ${highlight(c.culture,'人文')}${highlight(c.nature,'自然')}
        <div><strong>风味　${c.foods}</strong><p>${c.meal}</p></div>
      </div>
      ${c.plan.map((d,i)=>`<section class="rail-day"><h3>第 ${i+1} 天 <small>纯玩约 ${d.hours} 小时</small></h3>
       ${dayBudget(c.cost.daily[i],i,days)}
       <div class="rail-spots">${d.stops.map(index=>`<button data-spot="${index}">${c.points.indexOf(c.stops[index])+1} · ${c.stops[index].name}${d.visitMin?' · '+d.visitMin[d.stops.indexOf(index)]+'分':''}</button>`).join('')}</div><p>${d.text}</p>
       ${AmapTrip.controls(Weekend.waypoints({city:c},i),'car')}</section>`).join('')}
      <section class="rail-day"><h3>接驳与返程</h3><p>${c.transfer}</p><p>${c.returnTip}</p></section>
      <section class="rail-day"><h3>资料来源</h3>${sourceMarkup(sources)}</section></div>`;
  }
  return {openPlan,card,personal,bind,params,active,find,reset,render,map,detail,draw,resize,focus,labels};
})();
