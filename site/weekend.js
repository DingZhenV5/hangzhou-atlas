// Pure planning logic. Times are local wall-clock minutes, dates are Shanghai calendar dates.
const Weekend = ((rail,explore)=>{
  const bases=[
    ['武林广场',120.163325,30.271001],['龙翔桥',120.164052,30.254642],['黄龙体育中心',120.129899,30.26819],
    ['滨和路',120.217552,30.19955],['钱江世纪城',120.244477,30.240379],['萧山人民广场',120.266803,30.181086],
    ['海创园',120.020641,30.280071],['下沙西',120.312534,30.309918],['临平',120.304068,30.406793],
    ['杭州东站',120.212605,30.290846],['杭州西站',119.986781,30.297932],
    ['杭州站',120.18286,30.243482],['杭州南站',120.295589,30.17264],
    ['瓶窑老街',119.967977,30.394652],['临浦老街',120.251572,30.036474],
    ['临安博物馆',119.730415,30.22562],['富阳富春山馆',119.93799,30.021281],
    ['桐庐博物馆',119.699605,29.795813],['建德江滨公园',119.278117,29.469837],
    ['千岛湖广场',119.052235,29.602227]
  ];
  const sets=[
    ['运河两岸与南宋旧城','qiaoxi-museum-day','song-museums-oldtown','beishan-baidi'],
    ['先逛茶山，再看茶器','jiuxi-longjing','hz-b023b13pft','hz-b023b09jn4'],
    ['良渚玉器与运河手艺','liangzhu-art','qiaoxi-museum-day','pingyao-kiln'],
    ['江南老街慢行','xixing-canal','tangqi-bridge','xiaohe-qiaoxi'],
    ['亲子看展与湖畔放风','science-square','baima-animation','jinsha-beach'],
    ['看山也看湖','banshan-ridge','jinsha-beach','beishan-baidi'],
    ['西湖两岸慢慢走','south-lake','beishan-baidi','west-tea'],
    ['富春江畔访古','fuchun-yu-dafu','huang-gongwang-valley','longmen-oldtown'],
    ['从宝石山起步练脚力','huanglong-baoshi','linping-hill','xiaoxianong-wushan'],
    ['下雨也能逛的展馆','science-square','qiaoxi-museum-day','song-museums-oldtown'],
    ['从运河到钱塘江','canal-north','qianjiang-evening','xixing-canal'],
    ['临安看湖与访古','linan-wuyue','qingshan-west','east-tianmu'],
    ['从史前独木舟到良渚玉器','kuahuqiao-museum','liangzhu-museum','hz-b0iro7wycw'],
    ['衣上的丝，手中的扇','silk-museum','fan-museum','umbrella-museum'],
    ['南宋的宫殿与瓷器','deshou-museum','guan-kiln-museum','hangzhou-museum'],
    ['带娃认动物、逛植物园','hangzhou-zoo','hangzhou-botanical','science-square'],
    ['小小科学家周末','zhejiang-science','low-carbon-museum','zhejiang-nature'],
    ['动漫、科技与动手体验','animation-museum','science-square','qiaoxi-museum-day'],
    ['湿地观鸟与湖滨散步','scenic-b023b06p06','beishan-baidi','south-lake'],
    ['江南老街里的烟火气','qinghefang-oldtown','xiaohe-qiaoxi','xixing-canal'],
    ['从浙江美术馆到天目里','hz-b023b0bmj6','tianmuli','silk-museum'],
    ['西湖边的诗词与石刻','sudongpo-westlake','baoshi-carvings','zhejiang-museum-gushan'],
    ['慢走九溪与云栖竹径','jiuxi-longjing','yunqi-faxi','hangzhou-botanical'],
    ['城东看江与金沙湖散步','qianjiang-evening','jinsha-beach','dongsha-lake'],
    ['桥西看手艺，老城看遗址','qiaoxi-museum-day','deshou-museum','guan-kiln-museum'],
    ['旧城半日，湖畔半日','qinghefang-oldtown','beishan-baidi','xixing-canal'],
    ['山路进阶，连续登高','fahua-beigaofeng','jiuxi-yangmeiling-shili','banshan-ridge'],
    ['湖西赏茶与湿地漫游','west-tea','scenic-b023b06p06','xixi-hongyuan']
  ];
  // Standalone stops worth a dedicated trip. Avoid turning every waypoint into a trip.
  const single=new Set(('liangzhu-park tianmuli hangzhou-botanical hangzhou-zoo children-park hangzhou-paradise songcheng '+
    'guanshan-park huang-gongwang dongziguan longmen-town yangpi-lake xinsha-island fuyang-wildlife xianghu polar-ocean '+
    'heshang-town jingshan-temple jingshan-trail qingshan-forest daming-mountain yaolin-cave shenao-village yan-ziling '+
    'qiandao-center longchuan-bay jinsha-lake xixi-hongyuan chaoshan scenic-b023b06p06 scenic-b023b08sr8 scenic-b023b07shr '+
    'scenic-b0ffiaod45 scenic-b0ffkvaa0u scenic-b023b05mje scenic-b023b09duu scenic-b023b02842 hz-b023b0bmj6 '+
    'hz-b0fff342im hz-b023b02681 hz-b023b05rk7 hz-b023b07i4c').split(' '));
  const add=(day,n)=>new Date(Date.parse(day+'T00:00:00Z')+86400000*n).toISOString().slice(0,10);
  const dow=day=>new Date(day+'T00:00:00Z').getUTCDay();
  const today=()=>new Date(Date.now()+28800000).toISOString().slice(0,10);
  function soon(now=Date.now()){
    const clock=new Date(now+28800000);
    return Math.min(1439,nearest5(clock.getUTCHours()*60+clock.getUTCMinutes()+15));
  }
  function nextDate(day=today(),hour=new Date(Date.now()+28800000).getUTCHours()){
    const d=dow(day);
    if((d===6||d===0)&&hour<7)return day;
    return add(day,d===6?1:(6-d+7)%7);
  }
  const weekendDate=(span,day=nextDate())=>span>1&&dow(day)===0?add(day,6):day;
  const validDate=d=>typeof d==='string'&&/^20\d\d-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&add(d,0)===d;
  const defaults=()=>({date:weekendDate(2),autoDate:true,span:2,slow:true,start:'07:00',end:'21:00',origin:0,scope:'全部',mode:'transit',
    home:0,station:'',localMax:150,limit:180,mood:'随意',sort:'fit',wanted:false});
  const duration=n=>n<60?n+' 分':Math.floor(n/60)+' 小时'+(n%60?' '+n%60+' 分':'');
  const cap=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  const nearest5=n=>Math.ceil(n/5)*5;
  // A conservative planning allowance, never a navigation estimate.
  function commute(from,to,mode){
    const km=explore.meters(from,to)/1000;
    if(km<1)return nearest5(5+km*14);
    const beyond=Math.max(0,km-40);
    return nearest5(mode==='drive'?15+Math.min(40,km)*2.5+beyond*1.55:22+Math.min(40,km)*3.2+beyond*2.35);
  }
  const indoors=new Set(['qiaoxi-museum-day','science-square','hubin-shopping']);
  const evening=new Set(['qianjiang-evening','qinghefang-oldtown','hubin-shopping','tianmuli','xiaohe-qiaoxi','xixing-canal','beishan-baidi','jinsha-beach']);
  const supperWalks=[
    ['xiaohe-street','小河直街','沿河看看老房子，晚饭在附近解决。'],
    ['hefang','河坊街','逛完老街，在巷口找一桌杭帮菜。'],
    ['nansong','南宋御街','从御街的老建筑走到河坊街一带吃饭。'],
    ['beishan','北山街','傍晚只走靠湖的一小段，晚饭往武林路方向找。'],
    ['hubin-pedestrian','湖滨步行街','沿湖吹风，吃饭就在湖滨商圈解决。'],
    ['xixing-street','西兴老街','沿老街慢走，看看运河边的民居。'],
    ['hz-b023b0bdgd','大兜路','沿运河散散步，给晚饭多留点时间。'],
    ['hz-b023b1fb36','城市阳台','看一会儿钱塘江，回到市民中心附近吃饭。'],
    ['hz-b0j29c61zr','武林门码头','从码头沿运河走一小段，不用赶船。'],
    ['scenic-b0ffg97jk0','金沙印象城','在下沙逛一圈，去高沙一带吃晚饭。']
  ];
  function dinnerPlans(data,s,mark,accept){
    const origin=bases[s.origin].slice(1);
    for(const [id,name,why] of supperWalks){
      const r=data.lookup.get(id);
      if(!r||r.coordinateSystem!=='GCJ-02')continue;
      const food=explore.nearby([r],data.food,900).filter(({place})=>place.coordinateSystem==='GCJ-02'&&
        place.category==='正餐'&&(!s.hide||!mark('place',place.id).visited));
      if(!food.length)continue;
      const meal=s.dinnerId?food.find(x=>x.place.id===s.dinnerId):food[0];
      if(!meal)continue;
      const play=Math.min(75,Number(r.stay.split('–').at(-1)));
      const between=nearest5(5+meal.distance/1000*20),out=commute(origin,r.coord,s.mode),back=commute(meal.place.coord,origin,s.mode);
      const transit=out+back+between,breakMin=60;
      const depart=Math.max(rail.minutes(s.start),1050-play-out-between);
      const first=depart+out,finish=first+play+between+breakMin,arrive=finish+back+30;
      if(transit>Math.min(s.localMax,120)||arrive>rail.minutes(s.end)||finish>1260||!Number.isFinite(arrive))continue;
      const d={r,kind:'place',points:[r,meal.place],first,finish,depart,arrive,play,between,out,back,transit,breakMin,
        area:r.district,tags:['晚饭','轻松'],art:'village',risk:'请先核实晚市营业和排队情况',supper:meal,food:food.slice(0,3)};
      const p=local([d]);
      p.title=name+'散步吃晚饭';p.reason=why;p.id='supper-'+id+'-'+meal.place.id;
      accept(p,[mark('place',id),mark('place',meal.place.id)]);
    }
  }
  function stationTimes(origins,s){
    if(s.home||!origins?.length)return;
    return Object.fromEntries(origins.map(st=>[st.name.replace(/站$/,''),commute(bases[s.origin].slice(1),st.coord,s.mode)]));
  }
  function localDay(r,places,settings){
    const solo=!r.stops, points=solo?[r]:r.stops.map(id=>places.get(id));
    if(points.some(p=>!p || p.coordinateSystem!=='GCJ-02'))return;
    const origin=bases[settings.origin].slice(1);
    const out=commute(origin,points[0].coord,settings.mode), back=commute(origin,points.at(-1).coord,settings.mode);
    // Only count large, separate inter-site transfers for full-day regional tours.
    const between=points.slice(1).reduce((n,p,i)=>n+(explore.meters(points[i].coord,p.coord)>6000?commute(points[i].coord,p.coord,settings.mode):0),0);
    const transit=out+back+between;
    const museum=points.some(p=>p.tags?.includes('博物馆')||/展览馆|美术馆/.test(p.name));
    const indoor=(solo&&museum)||indoors.has(r.id);
    const hike=solo?/山风景区|古道|森林公园|峡谷|玉皇山|大慈岩|飞来峰/.test(r.name):
      (r.outdoor?.theme==='山林徒步'||/中等|进阶|上坡/.test(r.difficulty)||/登|茶山|山林|竹径|山顶|山脚|九溪|宝石山|古道|十里琅珰|北高峰|老和山/.test(r.name));
    const kids=points.some(p=>p.tags?.includes('亲子')||/动漫博物馆|科技馆|科技博物馆/.test(p.name));
    const tags=[indoor&&'室内',museum&&'看展',hike&&'徒步',!hike&&'轻松',kids&&'亲子',
      /江|湖|山|溪|茶园|湿地|绿道|林|海|河岸/.test(r.name+points.map(p=>p.name).join(''))&&'山水',
      /街|古|老|村|坊|文化|遗址|寺|桥|历史/.test(r.name+points.map(p=>p.name).join(''))&&'人文'].filter(Boolean);
    const duration=solo?Math.max(...String(r.stay).match(/\d+/g).map(Number)):explore.hours(r)*60;
    const play=r.duration?.includes('1 天')?390:duration;
    if(!Number.isFinite(play)||transit>settings.localMax || transit>Math.max(80,play*1.15))return;
    const start=rail.minutes(settings.start), end=rail.minutes(settings.end);
    const open=r.id==='qianjiang-evening'?900:museum?570:indoor?600:solo?540:480;
    const depart=Math.max(start,open-out), first=depart+out;
    const breakMin=play>=240?75:play>=150?45:20;
    const finish=first+play+breakMin+between;
    const arrive=finish+back+30;
    if(arrive>end || (settings.span===0&&arrive-depart>330) || (indoor&&museum&&finish>1020) ||
      (hike&&finish>990) || (museum&&first>=930) || (!evening.has(r.id)&&finish>1125))return;
    const risk=hike?'上山前核对步道开放和天气':museum?'出发前核实预约与开馆日':r.outdoor?'确认末段接驳和回程车次':'核对沿途开放时间';
    const art=indoor?'museum':hike?'forest':tags.includes('人文')?'village':tags.includes('山水')?'lake':'skyline';
    return {r,kind:solo?'place':'route',points,depart,arrive,out,back,between,first,finish,breakMin,play,transit,
      risk,tags,art,indoor,hike,museum,area:r.region||r.district};
  }
  function local(days,name){
    const tags=[...new Set(days.flatMap(d=>d.tags))].filter(t=>!['室内','轻松'].includes(t)||days.every(d=>d.tags.includes(t)));
    const sum=k=>days.reduce((n,d)=>n+d[k],0), d=days[0];
    return {id:days.map(day=>day.r.id).join('+'),title:name||d.r.name,area:days.length>1?'杭州 · 每晚回家':d.area,
      coord:d.points[0].coord,days,depart:d.depart,arrive:days.at(-1).arrive,play:sum('play'),transit:sum('transit'),
      reason:name?days.map(x=>x.r.name).join(' → '):d.r.reason||d.r.see||d.r.why||d.r.summary,
      art:d.art,tags,indoor:days.every(x=>x.indoor),risk:days.find(x=>x.hike)?.risk||d.risk};
  }
  function trains(c,pair=c){
    const tags=[];
    const pace=rail.pace(c,pair);
    if(c.points.includes(c.stops[c.culture.index]))tags.push('看展','人文');
    if(c.points.includes(c.stops[c.nature.index]))tags.push('山水');
    if(c.points.some(p=>/三清山|岳麓山|鼓山|云龙山|千佛山|烂柯山|琅琊山|北固山|齐山|宜兴竹海|莫干山|五泄|敬亭山/.test(p.name)))tags.push('徒步');
    if(!tags.includes('徒步')&&(pace.ideal||(!pace.penalties.length&&pace.tier<=1&&pair.cost.transit<=pair.cost.play)))tags.push('轻松');
    const transfer=pair.a.fromStation===pair.b.toStation?'':'去返杭州车站不同';
    const first=pair.cost.daily[0],lateMuseum=first.start+first.access>=810&&/博物|美术馆|科技馆/.test(c.points[0].name);
    const warnings=[transfer,lateMuseum?'下午才到展馆，先核对停止入馆时间':'',...pace.penalties].filter(Boolean);
    return {id:'rail-'+c.id,title:c.name,area:c.area,coord:c.coord,art:c.scene,
      city:{...c,a:pair.a,b:pair.b,cost:pair.cost,pace},depart:pair.cost.depart,arrive:pair.cost.arrive,
      play:pair.cost.play,transit:pair.cost.transit,reason:c.slow?pace.why:c.reason,tags,risk:warnings.join(' · ')||'需核实往返票和预约'};
  }
  function build(data,s,mark=()=>({})){
    const results=[],days=Math.max(1,s.span),localMap=new Map(),items=[...data.routes,...data.places.filter(p=>p.tags?.includes('博物馆')||single.has(p.id))];
    const accept=(plan,marks)=>{
      if((s.hide&&marks.some(m=>m.visited)) || (s.wanted&&!marks.some(m=>m.wantToGo)))return;
      if(!plan.city&&plan.tags.includes('轻松')&&plan.transit>180*days)plan.tags=plan.tags.filter(t=>t!=='轻松');
      if(s.mood!=='随意' && s.mood!=='觅食' && !plan.tags.includes(s.mood))return;
      if(!plan.city){
        for(const d of plan.days){
          if(d.supper)continue;
          const food=explore.nearby(d.points,data.food,1200).filter(({place})=>!s.hide||!mark('place',place.id).visited);
          d.food=food.slice(0,3);
        }
        if(s.mood==='觅食'&&!plan.days.some(d=>d.food.length))return;
      }
      plan.want=marks.some(m=>m.wantToGo);plan.visited=marks.some(m=>m.visited);
      // Beyond three hours of actual visits per day, leave room for meals and wandering.
      const target=days*(s.span===0?150:s.slow&&days===2?180:s.slow&&days===3?210:300);
      const efficiency=plan.play/(plan.play+plan.transit);
      const coverage=cap(plan.play/target,0,1);
      plan.rating=efficiency*48+coverage*35+(plan.want?22:marks.some(m=>m.favorite)?8:0)-
        (plan.visited?16:0)-Math.max(0,plan.arrive-1200)/15-Math.max(0,465-plan.depart)/15;
      if(plan.city&&plan.city.a.fromStation!==plan.city.b.toStation)plan.rating-=5;
      if(s.slow&&plan.city&&days>1){
        const {tier,ride,penalties}=plan.city.pace;
        plan.rating+=(days===2?[26,7,-4,-18,-30]:[14,6,-4,-18,-30])[tier]-
          Math.max(0,ride-60)/12-penalties.length*2;
        if(days===2)plan.rating-=Math.max(0,plan.transit-360)/20+
          plan.city.plan.reduce((n,d)=>n+Math.max(0,d.stops.length-1),0)*1.5;
      }
      if(plan.city && plan.city.cost.daily.some(d=>d.spare<45))plan.rating-=4;
      if(plan.city && plan.city.cost.daily.some((d,i)=>dow(add(s.date,i))===1 && plan.city.plan[i].stops.some(j=>/博物|美术|科技馆/.test(plan.city.stops[j].name))))plan.monday=true;
      if(!plan.city && plan.days.some((d,i)=>d.museum&&dow(add(s.date,i))===1))plan.monday=true;
      if(plan.monday){plan.rating-=15;plan.risk='行程遇周一，先核查闭馆日 · '+plan.risk}
      results.push(plan);
    };
    if(s.scope!=='坐火车'&&!s.easy){
      if(days===1)dinnerPlans(data,s,mark,accept);
      for(const r of items){
        const day=localDay(r,data.lookup,s);
        if(!day)continue;
        localMap.set(r.id,day);
        if(days===1)accept(local([day]),[mark(day.kind,r.id)]);
      }
      if(days>1)for(const [name,...ids] of sets){
        const seq=ids.slice(0,days).map(id=>localMap.get(id));
        if(seq.every(Boolean))accept(local(seq,name),seq.map(d=>mark(d.kind,d.r.id)));
      }
    }
    if(s.span>0 && s.scope!=='留杭州'){
      const railPlans=rail.options(data.cities,{...s,home:s.home||30,stationTimes:stationTimes(data.origins,s),days,limit:days===1?60:s.limit,after:'00:00',before:'23:59',query:'',
        earliest:rail.minutes(s.start),latest:rail.minutes(s.end)});
      for(const c of railPlans)accept(trains(c),[mark('place',rail.cityMarkId(c.id))]);
    }
    const compare={short:(a,b)=>a.transit-b.transit,play:(a,b)=>b.play-a.play,late:(a,b)=>b.depart-a.depart,early:(a,b)=>a.arrive-b.arrive};
    results.sort((a,b)=>(compare[s.sort]?.(a,b)||b.rating-a.rating||a.transit-b.transit));
    // Give the first screen both nearby and overnight options without promoting a rushed trip.
    if(s.sort==='fit' && s.scope==='全部' && results.length>3){
      const i=results.findIndex(x=>!!x.city!==!!results[0].city && x.rating>=results[0].rating-25);
      if(i>2)results.splice(2,0,...results.splice(i,1));
    }
    return results;
  }
  function calendar(id,date,entries){
    const escape=s=>String(s).replace(/\\/g,'\\\\').replace(/\r?\n/g,'\\n').replace(/([,;])/g,'\\$1');
    const stamp=new Date().toISOString().replace(/[-:]/g,'').split('.')[0]+'Z';
    const utc=(i,min)=>new Date(Date.parse(add(date,i)+'T00:00:00+08:00')+min*60000).toISOString().replace(/[-:]/g,'').split('.')[0]+'Z';
    const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Hangzhou Atlas//Weekend//ZH','CALSCALE:GREGORIAN'];
    entries.forEach(({start,end,title,detail},i)=>lines.push('BEGIN:VEVENT','UID:'+id+'-'+date+'-'+i+'@hz-atlas','DTSTAMP:'+stamp,
      'DTSTART:'+utc(i,start),'DTEND:'+utc(i,end),'SUMMARY:'+escape(title),'DESCRIPTION:'+escape(detail),'END:VEVENT'));
    lines.push('END:VCALENDAR');
    const encoder=new TextEncoder();
    return lines.map(line=>{
      let out='',n=0;
      for(const ch of line){
        const size=encoder.encode(ch).length;
        if(n+size>75){out+='\r\n ';n=1}
        out+=ch;n+=size;
      }
      return out;
    }).join('\r\n')+'\r\n';
  }
  function waypoints(p,i){
    const c=p.city;
    if(!c)return p.days[i].points;
    const points=c.plan[i].stops.map(j=>c.stops[j]);
    const station={name:c.station+'站',coord:c.coord,amapId:c.amapId};
    if(i===0)points.unshift(station);
    if(i===c.plan.length-1)points.push(station);
    return points.map(x=>({...x,coordinateSystem:'GCJ-02',coordinatePrecision:'poi'}));
  }
  // Keep the user's sort order. Alternatives should change the outing, not merely its title.
  function picks(plans){
    if(!plans.length)return [];
    const first=plans[0], chosen=[];
    const keys=p=>p.city?[p.id]:p.days.flatMap(d=>d.points.map(x=>x.id));
    const seen=new Set();
    function take(p,label){
      if(!p||chosen.length>=3)return;
      chosen.push({p,label});
      keys(p).forEach(id=>seen.add(id));
    }
    const fresh=p=>!keys(p).some(id=>seen.has(id));
    take(first,'首选');
    if(first.city?.slow&&first.city.plan.length===2){
      const nearby=plans.filter(p=>fresh(p)&&p.city?.pace.ideal&&!p.monday);
      take(nearby.find(p=>p.art!==first.art)||nearby[0],'另一座近城');
    }
    if(!first.indoor)take(plans.find(p=>p.indoor&&fresh(p)&&!p.monday),'室内备选');
    const other=plans.find(p=>!!p.city!==!!first.city&&fresh(p)&&p.transit<=p.play&&!p.monday);
    take(other,first.city?'留在杭州':'坐车换座城');
    const easy=plans.filter(p=>fresh(p)&&p.transit<first.transit&&p.play>=first.play*.5).sort((a,b)=>a.transit-b.transit)[0];
    take(easy,'少赶路');
    if(first.indoor)take(plans.find(p=>!p.indoor&&!p.city&&fresh(p)),'出门走走');
    for(const p of plans){
      if(chosen.length===3)break;
      if(fresh(p))take(p,'换个去处');
    }
    return chosen;
  }
  function search(plans,query){
    const words=query.trim().toLowerCase().split(/\s+/);
    if(!words[0])return plans;
    return plans.filter(p=>{
      const c=p.city;
      const text=[p.title,p.area,...p.tags,p.reason,...(c?[c.station,c.foods,c.meal,...c.points.map(x=>x.name)]:
        p.days.flatMap(d=>[d.r.name,d.area,...d.points.map(x=>x.name),...d.food.map(x=>x.place.name)]))].join(' ').toLowerCase();
      return words.every(w=>text.includes(w));
    });
  }
  // Only identifiers and planning inputs travel with a link. Resolve all text and points locally.
  function tripHash(record){
    const {id,date,settings:s,dinnerId}=record;
    const q=new URLSearchParams({trip:id,date,n:s.span,o:s.origin,start:s.start,mode:s.mode,slow:s.slow?'1':'0'});
    if(dinnerId)q.set('meal',dinnerId);
    if(id.startsWith('rail-')){
      q.set('home',s.home);
      for(const k of ['go','back','from','to'])q.set(k,record[k]);
    }
    return '#weekend?'+q;
  }
  function readTrip(hash){
    if(!hash.startsWith('#weekend?')||hash.length>800)return;
    const q=new URLSearchParams(hash.slice(9));
    const id=q.get('trip'),date=q.get('date'),start=q.get('start'),mode=q.get('mode'),dinnerId=q.get('meal');
    const span=Number(q.get('n')),origin=Number(q.get('o')),home=Number(q.get('home'));
    if(!id||!/^[a-zA-Z0-9_+-]{1,220}$/.test(id)||!validDate(date)||!q.has('n')||!q.has('o')||
      ![0,1,2,3].includes(span)||!Number.isInteger(origin)||!bases[origin]||!['drive','transit'].includes(mode)||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(start)||![0,15,30,45,60,90].includes(home)||
      (dinnerId&&!/^[a-zA-Z0-9_-]{1,100}$/.test(dinnerId)))return;
    const settings={...defaults(),date,autoDate:false,span,origin,home,start,mode,slow:q.get('slow')==='1',
      end:'23:59',localMax:480,limit:999,scope:id.startsWith('rail-')?'坐火车':'留杭州'};
    const rec={id,date,settings,dinnerId};
    if(id.startsWith('rail-')){
      for(const k of ['go','back','from','to']){
        if(!q.get(k)||q.get(k).length>12)return;
        rec[k]=q.get(k);
      }
    }
    return rec;
  }
  return {bases,sets,single,defaults,build,add,dow,today,soon,nextDate,weekendDate,validDate,localDay,commute,stationTimes,duration,trains,waypoints,picks,search,calendar,tripHash,readTrip};
})(typeof module==='undefined'?Rail:require('./rail.js'),typeof module==='undefined'?Explore:require('./explore.js'));
if(typeof module!=='undefined')module.exports=Weekend;
