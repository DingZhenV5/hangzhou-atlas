const WeekendUI=(()=>{
  const W=Weekend, $w=s=>document.querySelector('#week '+s), time=Rail.formatTime, dur=W.duration;
  const dialog=document.getElementById('week'), sheet=$w('#wk-sheet'), form=$w('#wk-form');
  const field=name=>form.elements.namedItem(name);
  const search=$w('#wk-search');
  const ids=['date','start','end','origin','mode','localMax','home','limit','station','wanted','slow'];
  const storage='hz-weekend-1';
  const weather=new Map();
  const read=()=>{try{return JSON.parse(localStorage.getItem(storage))||{}}catch{return {}}};
  let data,settings,saved,shared,candidates=[],compared=[],shown=6,active,chosenIndex=0,view,previousHash='';
  const moods=['随意','轻松','山水','徒步','看展','人文','觅食','室内','亲子','晚饭'];
  const scopes=['全部','留杭州','坐火车'];
  const labels=['半天','一天','两天','三天'];
  const mark=(kind,id)=>UserState.getMark(kind,id);
  const art=name=>`<svg aria-hidden="true" viewBox="0 0 84 42"><use href="./scenery.svg#${name}"/></svg>`;
  const railLabel=t=>t.no+'　'+t.fromStation+' '+t.start+' → '+t.toStation+' '+t.end;
  const markRef=plan=>plan.city?['place',Rail.cityMarkId(plan.city.id)]:[plan.days[0].kind,plan.days[0].r.id];
  const short=n=>dur(n).replace(/ 小时/,'h').replace(/ 分/,'m').replaceAll(' ','');
  const dateText=(date)=>date.slice(5).replace('-','/')+' 周'+'日一二三四五六'[W.dow(date)];
  const dayText=(date,i)=>dateText(W.add(date,i));
  const range=s=>dateText(s.date)+(s.span>1?' — '+dayText(s.date,s.span-1):'');
  const keyOf=p=>p.id;
  const stops=(p,i)=>p.city?p.city.plan[i].stops.map(j=>p.city.stops[j]):p.days[i].points;
  const meals=(p,i)=>p.city?p.city.foods:p.days[i].food.map(x=>x.place.name).join(' / ');
  const playRatio=p=>Math.round(100*p.play/(p.play+p.transit));
  function validSettings(s){
    const clock=t=>typeof t==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t);
    return W.validDate(s?.date)&&Number.isInteger(s.span)&&!!labels[s.span]&&
      Number.isInteger(s.origin)&&!!W.bases[s.origin]&&clock(s.start)&&clock(s.end)&&
      moods.includes(s.mood)&&scopes.includes(s.scope)&&
      ['mode','home','station','limit','localMax'].every(k=>Array.from(field(k).options).some(o=>o.value===String(s[k])))&&
      ['home','limit','localMax'].every(k=>Number.isInteger(s[k]))&&
      Array.from($w('#wk-sort').options).some(o=>o.value===s.sort);
  }
  function persist(){
    try{localStorage.setItem(storage,JSON.stringify({settings,saved}));return true}catch{return false}
  }
  function controls(){
    const easy=$w('#wk-easy');
    easy.hidden=settings.span!==2||settings.scope==='留杭州';
    easy.setAttribute('aria-pressed',String(!!settings.easy));
    easy.querySelector('b').textContent=settings.easy?'✓ 轻松住一晚':'轻松住一晚';
    for(const id of ids){
      if(field(id).type==='checkbox')field(id).checked=!!settings[id];
      else field(id).value=settings[id];
    }
    $w('#wk-sort').value=settings.sort;
    $w('#wk-saved').textContent=saved?'已选 · '+saved.name.slice(0,7):'已选行程';
    $w('#wk-saved').hidden=!saved;
    $w('#wk-dates').textContent=range(settings);
    const pills=(id,list,key)=>{ $w(id).innerHTML=list.map((label,i)=>{
      const value=key==='span'?i:label;
      const selected=key==='scope'&&settings.easy?'坐火车':settings[key];
      return `<button type="button" data-set="${key}" data-value="${value}" aria-pressed="${value===selected}" ${settings.span===0&&value==='坐火车'?'disabled':''}>${label}</button>`;
    }).join('')};
    pills('#wk-days',labels,'span');pills('#wk-scope',scopes,'scope');pills('#wk-mood',moods,'mood');
    const train=(settings.station||'各站')+' · 单程'+(settings.span===1||settings.easy?'1h 内':settings.limit===999?'不限':settings.limit/60+'h 内');
    field('limit').disabled=settings.span===1||settings.easy;
    if(field('limit').disabled)field('limit').value='60';
    const times=W.stationTimes(data.origins,settings);
    $w('#wk-estimates').textContent=times?Object.entries(times).map(([k,v])=>k+'站 '+v+' 分').join(' · '):'';
    $w('#wk-extra summary').textContent=W.bases[settings.origin][0]+' · '+(settings.mode==='drive'?'自驾':'公交')+'　'+
      (settings.span===0||settings.scope==='留杭州'?'交通 ≤ '+short(settings.localMax):train);
  }
  function note(p){
    const notes=[];
    if(p.want)notes.push('想去清单');
    if(p.visited)notes.push('去过');
    if(p.monday)notes.push('核查闭馆日');
    else if(p.city?.slow)notes.push(p.city.pace.label);
    else if(p.indoor)notes.push('室内为主');
    else if(p.city && p.transit>p.play)notes.push('交通较多');
    else if(p.city && p.city.a.fromStation!==p.city.b.toStation)notes.push('去返不同站');
    else if(p.tags.includes('徒步'))notes.push('留意山路');
    else if(p.transit<=100)notes.push('少赶路');
    return notes.join(' · ');
  }
  function preview(p){
    if(p.city)return p.city.points.map(x=>x.name).slice(0,4).join(' → ');
    if(p.days.length>1)return p.days.map(d=>d.r.name).join(' / ');
    return p.days[0].kind==='place'?p.reason:p.days[0].points.map(x=>x.name).slice(0,4).join(' → ');
  }
  function meter(p){
    const meals=p.city?p.city.cost.daily.reduce((s,b)=>s+b.meals,0):p.days.reduce((s,d)=>s+d.breakMin,0);
    return `<div class="wk-meter" aria-label="游玩、交通和用餐占比"><i style="flex:${p.play}"></i><i style="flex:${p.transit}"></i><i style="flex:${meals}"></i></div>
      <div class="wk-legend"><span>游玩 <b>${short(p.play)}</b></span><span>交通 <b>${short(p.transit)}</b></span><span>用餐休息 <b>${short(meals)}</b></span></div>`;
  }
  function card(p,i){
    const check=compared.includes(keyOf(p)), where=p.city?'火车 · '+p.area:(p.days[0].supper?'傍晚 · ':p.days.length===1&&p.days[0].kind==='place'?'单点 · ':'')+(p.area||'杭州');
    const food=p.city?p.city.foods.split('、').slice(0,2).join('、'):p.days[0].food[0]?.place.name;
    return `<article class="wk-card">
      <button class="wk-body" data-see="${i}">
        <div class="wk-top"><div><small>${i===0&&settings.sort==='fit'?'优先看看　':''}${html(where)} </small><h3>${html(p.title)}</h3></div>${art(p.art)}</div>
        <p class="wk-desc">${html(preview(p))}</p>
        ${p.city?.slow&&settings.span===2&&p.city.weekend?'<p class="wk-pace">'+html(p.reason)+'</p>':''}
        <div class="wk-clock"><span>${time(p.depart)} <em>出门</em></span><i></i><span>${time(p.arrive)} <em>${settings.span>1?'最后一天到家':'到家'}</em></span></div>
        ${meter(p)}
        <p class="wk-eat">${food?'顺路吃　'+html(food):html(p.risk)}</p>
      </button>
      <div class="wk-foot"><button data-pick="${i}" aria-pressed="${check}">${check?'✓ 已加入':'＋ 对比'}</button><small>${html(note(p))}</small><button data-see="${i}">看安排 →</button></div>
    </article>`;
  }
  const earliest=s=>s.date===W.today()?time(Math.max(Rail.minutes(s.start),W.soon())):s.start;
  const compute=s=>W.build(data,{...s,start:earliest(s),hide:hideVisited},mark);
  function clearSearch(){search.value=''}
  function refresh(reset=true){
    if(settings.span!==2||settings.scope==='留杭州'||!settings.slow)settings.easy=false;
    if(reset)shown=6;
    const live=$w('#wk-live');
    live.hidden=earliest(settings)===settings.start;
    live.textContent='今天按 '+earliest(settings)+' 后出门筛选，含约 15 分准备时间。';
    controls();
    const available=compute(settings);
    candidates=W.search(available,search.value);
    compared=compared.filter(id=>available.some(x=>x.id===id));
    persist();
    if(reset)$w('#wk-main').scrollTop=0;
    list();
  }
  function list(){
    const trains=candidates.filter(p=>p.city).length,local=candidates.length-trains;
    $w('#wk-pick').hidden=!candidates.length;
    $w('#wk-count').textContent=candidates.length?(settings.easy?trains+' 座近城':'本地 '+local+'　火车 '+trains):'没有合适的方案';
    $w('#wk-list').innerHTML=candidates.length?
      `${settings.easy?'<p class="wk-easy-hint">第二天 9 点后离开住处，返站和候车之外再留至少 45 分钟。再次点击可取消筛选。</p>':''}<div class="wk-grid">${candidates.slice(0,shown).map(card).join('')}</div>
      ${shown<candidates.length?'<button id="wk-more">再看 '+Math.min(6,candidates.length-shown)+' 个 ↓</button>':''}
      <p class="wk-fine">时间均为估算，另留机动时间。${settings.slow?'休闲游优先近处住一晚，兼顾每天的游玩内容、转场时间和早晚作息。':'综合推荐优先考虑游玩占比、可玩时长和想去记录。'}${trains?'火车按 '+html(data.cities[0].go.date)+' 样本筛选，出发前查 12306。':''}</p>`:
      `<div class="wk-empty">${art('bridge')}<h3>换个条件试试</h3><p>已按出门、回家和换乘时间过滤。${settings.span===1?'跨城一日游只选单程火车不超过一小时的方案。':''}</p>
      ${settings.easy?'<button data-easy-off>放宽「轻松住一晚」</button>':''}${search.value?'<button data-clear-query>清空搜索</button>':''}
      ${settings.slow&&settings.span===2&&W.search(compute({...settings,slow:false,easy:false}),search.value).length?'<button data-standard>查原行程</button>':''}
      ${relaxations()}<button data-reset>恢复默认条件</button></div>`;
    const dock=$w('#wk-dock');
    dock.hidden=!compared.length;
    dock.innerHTML=`<button data-clear>清空</button><span>${compared.length} / 3 已选</span><button data-compare ${compared.length<2?'disabled':''}>对比安排 →</button>`;
  }
  function relaxations(){
    const options=[['wanted',false,'不限想去'],['scope','全部','不限范围'],['mood','随意','不限主题'],['span',2,'改为两天'],['span',3,'改为三天'],['end','21:30','晚点回家'],['start','07:00','早些出门'],['localMax',240,'放宽本地交通']];
    if(settings.date===W.today())options.unshift(['date',W.add(W.today(),1),'明天去']);
    return options.filter(([k,v])=>settings[k]!==v).map(([k,v,t])=>[k,v,t,W.search(compute({...settings,[k]:v,easy:k==='span'||k==='scope'?false:settings.easy}),search.value).length])
      .filter(x=>x[3]).slice(0,3).map(([k,v,t,n])=>`<button data-set="${k}" data-value="${v}">${t} · ${n} 个</button>`).join('');
  }
  function openSheet(content){
    $w('#wk-content').innerHTML=content;
    const actions=$w('.wk-actions'),status=$w('#wk-status');
    if(actions&&status)actions.append(status);
    if(!sheet.open)sheet.showModal();
    sheet.scrollTop=0;
  }
  function recommendations(remaining=candidates){
    const choices=W.picks(remaining);
    const next=remaining.filter(p=>!choices.some(x=>x.p===p));
    const first=choices[0].p;
    const text=({fit:first.city&&settings.slow&&settings.span===2?'近处住一晚，少转场、晚点出发':'按游玩时间、路上耗时和你的收藏来选',early:'按最早到家排序',late:'按最晚出门排序',short:'按交通最少排序',play:'按游玩最长排序'})[settings.sort];
    openSheet(`<div class="wk-sheet-title"><small>${range(settings)} · ${text}</small><h2>这次去${html(first.title)}</h2>
      <p>${html(first.reason)}</p></div>
      <div class="wk-repick"><button data-pick-weather>一起查天气 ↗</button>
      ${candidates.length>choices.length?'<button data-repick>'+(next.length?'换一组 · 还剩 '+next.length+' 个':'回到首组')+'</button>':''}</div>
      <small>Open-Meteo · 每天首站附近</small>
      <div id="wk-advice" role="status"></div>
      ${choices.map(({p,label},i)=>{
        const diff=first.transit-p.transit;
        const trade=i&&Math.abs(diff)>=15?' · 路上'+(diff>0?'少':'多')+dur(Math.abs(diff)):'';
        return `<section class="wk-day"><small>${label} · ${time(p.depart)} 出门 · ${time(p.arrive)} 到家${trade}</small><h3>${html(p.title)}</h3>
          <p>${html(preview(p))}</p>${i&&Rail.overnight(p.city)?'<p class="wk-pace">'+html(p.reason)+'</p>':''}${meter(p)}
          <div class="wk-risk">${html(p.risk)}</div><div class="wk-peek"></div>
          <button data-see="${candidates.indexOf(p)}">看这趟安排 →</button></section>`;
      }).join('')}`);
    const again=$w('[data-repick]');
    if(again)again.onclick=()=>recommendations(next.length?next:candidates);
    $w('[data-pick-weather]').onclick=async e=>{
      const btn=e.currentTarget,advice=$w('#wk-advice'),boxes=[...sheet.querySelectorAll('.wk-peek')];
      btn.disabled=true;advice.textContent='正在查天气…';
      const reports=await Promise.all(choices.map(async({p},i)=>{
        try{
          const rows=await getForecast(p);
          boxes[i].textContent=rows.map(x=>x.day+' '+x.min+'～'+x.max+'℃ · 降水 '+(x.rain==null?'未知':x.rain+'%')).join('　');
          return rows;
        }catch(err){boxes[i].textContent=err.message;return []}
      }));
      const wet=reports[0].some(x=>x.rain>=60),inside=choices.find(x=>x.p.indoor);
      advice.textContent=!reports.some(x=>x.length)?'':wet&&!first.indoor?
        (inside?'首选有较大降水概率，建议改去'+inside.p.title+'。':'首选有较大降水概率，请核对天气再出发。'):'降水概率为每日最高值，请留意临近预报。';
      btn.disabled=false;
    };
  }
  function compare(){
    if(search.value){clearSearch();refresh(false)}
    const plans=compared.map(id=>candidates.find(p=>p.id===id));
    const row=(title,fn)=>'<tr><th>'+title+'</th>'+plans.map(p=>'<td>'+fn(p)+'</td>').join('')+'</tr>';
    openSheet(`<div class="wk-sheet-title"><small>${range(settings)}</small><h2>哪一趟更合适？</h2></div>
      <table class="wk-compare">${row('去处',p=>'<b>'+html(p.title)+'</b>')}
      ${row('出门',p=>time(p.depart))}${row('到家',p=>time(p.arrive))}
      ${settings.span>1?row('次日出发',p=>time(p.city?p.city.cost.daily[1].start:p.days[1].depart)):''}
      ${plans.some(p=>Rail.overnight(p.city))?row('建议住',p=>html(Rail.overnight(p.city)?.area||(p.city?'自行安排':'杭州家中'))):''}
      ${row('游玩',p=>short(p.play))}${row('交通',p=>short(p.transit))}
      ${settings.slow?row('节奏',p=>p.city?html(p.city.pace.label):p.days.length>1?'每天回家':'杭州本地'):''}
      ${row('游玩占比',p=>playRatio(p)+'%')}${row('重点',p=>html(preview(p)))}
      ${row('吃什么',p=>html(meals(p,0).split(' / ')[0]||'需另找'))}
      ${row('注意',p=>html(p.risk))}${row('详情',p=>'<button data-see="'+candidates.indexOf(p)+'">查看</button>')}</table>
      <p class="wk-fine">游玩占比按游玩时间 ÷（游玩＋交通）计算。交通包括等车和接驳，未计酒店过夜。</p>`);
  }
  function entries(p,s){
    const c=p.city;
    return Array.from({length:Math.max(s.span,1)},(_,i)=>{
      const d=c?c.plan[i]:p.days[i],b=c?.cost.daily[i],first=i===0,last=i===s.span-1;
      const start=c?(first?p.depart:b.start):d.depart;
      const end=c?(last?p.arrive:b.end-b.spare+30):d.arrive;
      const rows=[];
      if(c&&first)rows.push('家到车站 '+dur(c.cost.home)+'，另留 30 分进站。','去程 '+railLabel(c.a));
      if(c)rows.push((first?'出站到首站':'住处到首站')+'预留 '+dur(b.access)+(b.between?'，景点间另留 '+dur(b.between):'')+'。');
      else rows.push('从'+W.bases[s.origin][0]+'到首站预留 '+dur(d.out)+(d.between&&!d.supper?'，远距离转场另留 '+dur(d.between):'')+'。');
      const arrive=c?b.start+b.access:d.first;
      rows.push('约 '+time(arrive)+' 到首站　'+stops(p,i).map((x,j)=>x.name+(c&&d.visitMin?'（'+d.visitMin[j]+' 分）':'')).join(' → '));
      if(d.supper)rows.push('散步 '+dur(d.play)+'，再留 '+dur(d.between)+' 步行到餐馆。',time(d.finish-d.breakMin)+' 在'+d.supper.place.name+'吃晚饭，先确认营业。',d.supper.place.address);
      else rows.push(c?d.text:d.r.id==='science-square'?'先看自然标本，再去科技馆体验互动展项。':d.r.summary||d.r.description||d.r.see);
      if(!c && d.r.outdoor)rows.push(d.r.outdoor.access,d.r.outdoor.back);
      if(!c && d.r.tip)rows.push(d.r.tip);
      if(c&&first)rows.push('当地风味　'+c.foods,c.meal);
      if(!c&&!d.supper&&meals(p,i))rows.push('附近可选　'+meals(p,i));
      if(c&&last)rows.push(time(b.end-b.exit)+' 前动身去'+c.station+'站，预留 '+dur(b.exit)+' 接驳和进站。','返程 '+railLabel(c.b)+'，下车后留 '+dur(c.cost.backHome)+' 回家。');
      if(c&&last)rows.push('当天机动 '+dur(b.spare)+'，超时优先缩短末站，保留返站时间。');
      if(c&&!last){
        const stay=Rail.overnight(c);
        rows.push('当天预留 '+dur(b.exit)+' 到住处，住宿需自行安排。');
        if(stay)rows.push('建议住'+stay.area+'，约 '+stay.checkIn+' 到住处，次日 '+stay.start+' 出发。'+stay.tip);
      }
      if(!c)rows.push('约 '+time(d.finish)+' 开始返程，回家留 '+d.back+' 分及 30 分缓冲。');
      rows.push('游玩 '+dur(c?b.play:d.play)+' · 交通 '+dur(c?b.transit:d.transit)+' · 用餐休息 '+dur(c?b.meals:d.breakMin));
      if(c&&first)rows.push('参考班表 '+c.go.date+'，请在 12306 核对实际日期。');
      return {start,end,title:(s.span>1?'第 '+(i+1)+' 天 · ':'')+(c?p.title:d.r.name),detail:rows.filter(Boolean).join('\n')};
    });
  }
  function timeline(text){
    return '<p class="wk-timeline">'+String(text).split('\n').map(line=>{
      const type=/^(去程|返程|约 \d\d:|\d\d:)/.test(line)?'step':/^(当地风味|附近可选)/.test(line)?'meal':'';
      return '<span class="'+type+'">'+html(line).replace(/\b\d{2}:\d{2}\b/g,t=>'<b>'+t+'</b>')+'</span>';
    }).join('')+'</p>';
  }
  function navigation(p,i,s){
    const points=W.waypoints(p,i);
    const links=points.map((x,j)=>`<a href="${html(amapDestinationUrl(x))}" target="_blank" rel="noopener noreferrer">${j+1}　${html(x.name)} ↗</a>`).join('');
    return AmapTrip.controls(points,p.days?.[i].supper?'walk':p.city||s.mode==='drive'?'car':'walk')+
      `<details><summary>分站导航 · ${points.length} 站</summary>${links}</details>`;
  }
  function display(p,s){
    return entries(p,s).map((e,i)=>{
      const d=p.days?.[i],c=p.city;
      const food=d?d.food.map(({place,origin,distance})=>`<a href="${html(amapDestinationUrl(place,false,true))}" target="_blank" rel="noopener noreferrer">${html(place.name)} ↗<small>距${html(origin.name)}直线约 ${distanceText(distance)}</small></a>`).join(''):'';
      return `<section class="wk-day"><small>${dayText(s.date,i)}　${time(e.start)} – ${time(e.end)}</small>
        <h3>${html(e.title)}</h3>${timeline(e.detail)}
        ${navigation(p,i,s)}
        ${food?'<details><summary>沿途吃饭 · '+d.food.length+' 家</summary>'+food+'</details>':''}
        <button data-map="${i}">${c?'城市地图与资料':d.supper?'散步起点':'在地图上看这一天'} ↗</button>
        ${d?.supper?'<button data-restaurant>晚饭门店与推荐理由 ↗</button>':''}</section>`;
    }).join('');
  }
  function backup(p){
    if(p.indoor)return '出门前确认预约和临时闭馆通知。';
    if(p.city){const c=p.city;return '下雨时可缩短户外段，优先确认'+c.stops[c.culture.index].name+'能否预约。'+c.transfer}
    const near=data.museums.map(r=>({r,d:Explore.meters(p.coord,r.coord)})).filter(x=>x.d<8000&&(!hideVisited||!mark('place',x.r.id).visited))
      .sort((a,b)=>a.d-b.d)[0];
    return near?'雨天备选：首站附近的'+near.r.name+'，直线约 '+distanceText(near.d)+'。出发前先确认开放。':'下雨前请核查步道开放，或改选「室内」。';
  }
  function stayCard(p){
    const stay=Rail.overnight(p.city);
    if(!stay)return '';
    const url=stay.point&&amapDestinationUrl({...stay.point,coordinateSystem:'GCJ-02'},false,true);
    return `<section class="wk-stay"><strong>建议住${html(stay.area)}</strong>
      <div><span><b>${stay.checkIn}</b>到住处</span><span><b>${stay.start}</b>次日出发</span><span><b>${stay.leave}</b>动身去车站</span></div>
      ${url?'<a href="'+html(url)+'" target="_blank" rel="noopener noreferrer">看附近地标 · '+html(stay.point.name)+' ↗</a>':''}</section>`;
  }
  function alternatives(c){
    if(!c)return '';
    const buttons=[];
    for(const span of [1,2,3]){
      const same=span===settings.span;
      if(same&&(!c.weekend||span!==2))continue;
      const slow=same?!settings.slow:settings.slow;
      const date=settings.autoDate?W.weekendDate(span):settings.date;
      const next=compute({...settings,scope:'坐火车',span,slow,date,easy:false}).find(p=>p.city.id===c.id);
      if(!next)continue;
      const label=same?(slow?'改为慢游':'看原行程'):['','当天往返','住一晚','住两晚'][span];
      buttons.push(`<button data-variant="${span}" data-slow="${slow}">${label} · 玩 ${short(next.play)} ↗</button>`);
    }
    return buttons.length?'<div class="wk-alternatives">'+buttons.join('')+'</div>':'';
  }
  function detail(i,selectedPair=0){
    chosenIndex=i;
    const base=candidates[i], c=base.city;
    active=selectedPair?{...base,...W.trains(c,c.pairs[selectedPair])}:base;
    if(selectedPair&&base.monday)active.risk='行程遇周一，先核查闭馆日 · '+active.risk;
    const p=active;
    view='detail';
    const [kind,id]=markRef(p);
    const trainPicker=c&&c.pairs.length>1?`<label class="wk-train">符合时间预算的往返组合
      <select id="wk-pair">${c.pairs.map(({a,b,cost},j)=>`<option value="${j}" ${j===selectedPair?'selected':''}>${time(cost.depart)} 出门 · ${time(cost.arrive)} 到家　${a.fromStation} ${a.no} / ${b.toStation} ${b.no}</option>`).join('')}</select></label>`:'';
    openSheet(`<div class="wk-sheet-title"><small>${range(settings)}　${html(p.area)}${c?.slow?' · '+html(p.city.pace.label):''}</small><h2>${html(p.title)}</h2>
      <p>${html(p.reason)}</p></div>
      ${meter(p)}<p class="wk-risk">${html(p.risk)}</p>
      ${stayCard(p)}
      ${alternatives(c)}
      ${trainPicker&&c.slow?'<details><summary>换往返车次 · '+p.city.a.no+' / '+p.city.b.no+'</summary>'+trainPicker+'</details>':trainPicker}
      ${c?'<p class="wk-fine">按 '+c.go.date+' 直达样本估算。<a href="https://www.12306.cn/index/" target="_blank" rel="noopener">去 12306 核对 ↗</a></p>':'<p class="wk-fine">'+W.bases[settings.origin][0]+'出发，按'+(settings.mode==='drive'?'自驾或打车':'公共交通')+'粗估。请核对实际通行时间。</p>'}
      <section class="wk-weather"><button data-weather>查出行日天气 ↗</button><small>按目的地区域查询 <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a></small><div id="wk-forecast"></div></section>
      ${display(p,settings)}<p class="wk-fine">${html(backup(p))}</p>
      <div class="wk-actions"><button data-save>定下这趟</button>${p.days?.length>1?'':'<button data-want>'+ (mark(kind,id).wantToGo?'取消想去':'＋ 想去')+'</button>'}<button data-copy>文字</button><button data-link>链接</button><button data-ics>日历 ↓</button></div>
      <div id="wk-status" role="status"></div>`);
    if(weather.has(weatherKey(p)))renderForecast(weather.get(weatherKey(p)));
  }
  function weatherKey(p){return p.id+'-'+settings.date+'-'+settings.span+'-'+settings.slow}
  function renderForecast(rows){
    $w('#wk-forecast').innerHTML=rows.map(({day,min,max,rain})=>`<div>${day}　${min}～${max}℃　降水概率 ${rain==null?'未知':rain+'%'}</div>`).join('')+
      (rows.some(d=>d.rain>=60)?'<p>有较高降水概率，优先考虑室内备选。</p>':'')+
      '<small>按每天首站附近估算，概率取当日最高值。</small>';
  }
  async function getForecast(p){
    const key=weatherKey(p),n=Math.max(1,settings.span),date=settings.date;
    if(date<W.today()||W.add(date,n-1)>W.add(W.today(),15))throw Error('所选日期超出近期预报范围。');
    if(weather.has(key))return weather.get(key);
    try{
      const coords=Array.from({length:n},(_,i)=>gcjToWgs(stops(p,i)[0].coord));
      const params=new URLSearchParams({latitude:coords.map(c=>c[1].toFixed(2)).join(','),longitude:coords.map(c=>c[0].toFixed(2)).join(','),
        daily:'temperature_2m_max,temperature_2m_min,precipitation_probability_max',timezone:'Asia/Shanghai',start_date:date,end_date:W.add(date,n-1)});
      const response=await fetch('https://api.open-meteo.com/v1/forecast?'+params,{signal:AbortSignal.timeout(9000),referrerPolicy:'no-referrer'});
      if(!response.ok)throw Error();
      const result=await response.json();
      const rows=coords.map((_,i)=>{
        const d=(Array.isArray(result)?result[i]:result).daily,j=d.time.indexOf(W.add(date,i));
        const max=d.temperature_2m_max[j],min=d.temperature_2m_min[j],rain=d.precipitation_probability_max[j];
        if(!Number.isFinite(min)||!Number.isFinite(max))throw Error();
        return {day:dayText(date,i),min:Math.round(min),max:Math.round(max),rain:Number.isFinite(rain)?rain:null};
      });
      weather.set(key,rows);
      return rows;
    }catch{throw Error('暂时无法获取预报，出发前请查看当地天气。')}
  }
  async function forecast(btn){
    const target=$w('#wk-forecast');
    btn.disabled=true;target.textContent='正在查询…';
    try{
      const rows=await getForecast(active);
      if(target.isConnected)renderForecast(rows);
    }catch(err){target.textContent=err.message}
    finally{btn.disabled=false}
  }

  function record(p){
    const s={...settings,autoDate:false,start:time(Math.min(p.depart,Rail.minutes(earliest(settings))))};
    return {id:p.id,name:p.title,date:s.date,settings:s,entries:entries(p,s),dinnerId:p.days?.[0].supper?.place.id,...(p.city?Rail.pairKey(p.city):{})};
  }
  function savedView(incoming=false){
    const rec=incoming?shared:saved;
    if(!rec)return;
    view=incoming?'shared':'saved';
    const plan=computeSaved(rec);
    openSheet(`<div class="wk-sheet-title"><small>${incoming?'分享的行程 · 尚未保存':'已选行程 · 保存在本机'}</small><h2>${html(rec.name)}</h2>
      <p>${html(range(rec.settings))}</p></div>
      ${plan?stayCard(plan):''}
      ${rec.entries.map((e,i)=>`<section class="wk-day"><small>${W.add(rec.date,i)===W.today()?'今天 · ':''}${dayText(rec.date,i)}　${time(e.start)} – ${time(e.end)}</small><h3>${html(e.title)}</h3>${plan?navigation(plan,i,rec.settings):''}${timeline(e.detail)}</section>`).join('')}
      <div class="wk-actions">${incoming?'<button data-save>保存到本机</button>':'<button data-restore>打开原方案</button>'}<button data-copy>文字</button>${plan?'<button data-link>链接</button>':''}<button data-ics>日历 ↓</button>${incoming?'':'<button data-remove>移除</button>'}</div><div id="wk-status" role="status"></div>`);
  }
  function openLink(){
    const rec=W.readTrip(location.hash);
    const plan=rec&&validSettings(rec.settings)&&computeSaved(rec);
    if(!plan){
      openSheet('<h2>无法还原这趟行程</h2><p class="wk-fine">链接不完整，或路线、车次已有变化。请关闭此页重新选一趟。</p>');
      return;
    }
    shared={...rec,name:plan.title,entries:entries(plan,rec.settings)};
    savedView(true);
  }
  function computeSaved(r){
    const p=W.build(data,{...r.settings,dinnerId:r.dinnerId,hide:false,wanted:false},mark).find(p=>p.id===r.id);
    if(!p||(r.entries&&r.entries.length!==Math.max(r.settings.span,1)))return;
    if(!p.city)return p;
    const pair=p.city.pairs.find(b=>Rail.matchesPair(b,r));
    return pair?{...p,...W.trains(p.city,pair)}:undefined;
  }
  function restore(){
    const r=saved;
    const loaded=computeSaved(r);
    if(!loaded){$w('#wk-status').textContent='数据已变化，原方案可继续复制或导出。';return}
    if(loaded.visited&&hideVisited){$w('#wk-status').textContent='这趟已标为去过，取消隐藏后可再查看。';return}
    if(r.date<W.today()||(r.date===W.today()&&r.entries[0].start<W.soon())){
      $w('#wk-status').textContent='已过计划出门时间，直接用上面的分站导航即可。';return;
    }
    settings={...r.settings,slow:!!r.settings.slow,wanted:false};clearSearch();refresh();
    const i=candidates.findIndex(p=>p.id===r.id);
    if(i<0){$w('#wk-status').textContent='当前筛选下无法重开，仍可导出原计划。';return}
    const pair=loaded.city?.pairs.findIndex(p=>Rail.matchesPair(p,r))??0;
    if(pair<0){$w('#wk-status').textContent='班次已变化，请重新挑选。';return}
    detail(i,pair);
  }
  async function exportPlan(ics,link=false){
    const r=view==='saved'?saved:view==='shared'?shared:record(active);
    const status=$w('#wk-status');
    if(ics){
      const url=URL.createObjectURL(new Blob([W.calendar(r.id,r.date,r.entries)],{type:'text/calendar;charset=utf-8'}));
      const link=document.createElement('a');
      link.href=url;link.download=r.date+'-'+r.name+'.ics';link.click();
      setTimeout(()=>URL.revokeObjectURL(url),10000);
      status.textContent='已生成日历文件，导入前请核实日期和车次。';
    }else{
      const content=link?location.origin+location.pathname+W.tripHash(r):
        r.entries.map((e,i)=>W.add(r.date,i)+' '+time(e.start)+'–'+time(e.end)+' '+e.title+'\n'+e.detail).join('\n\n');
      try{await navigator.clipboard.writeText(content);status.textContent=link?'已复制行程链接，包含日期和出发地「'+W.bases[r.settings.origin][0]+'」。':'行程已复制'}
      catch{const box=document.createElement('textarea');box.value=content;status.replaceChildren(box);box.select()}
    }
  }
  function goMap(i,restaurant=false){
    const p=active;
    sheet.close();dialog.close();
    if(restaurant){setView('food');select('place',p.days[0].supper.place.id,{scene:true})}
    else if(p.city)Circle.openPlan(p.city);
    else{
      const {r,kind}=p.days[i];
      setView('play');setTab(kind==='place'?'places':r.outdoor?'outskirts':'routes');
      select(kind,r.id,{scene:true});
    }
    const btn=document.createElement('button');
    btn.id='wk-return';btn.textContent='‹ 返回周末方案';
    btn.onclick=()=>{open();const index=candidates.findIndex(plan=>plan.id===p.id);if(index>=0){
      const j=candidates[index].city?.pairs.findIndex(pair=>Rail.matchesPair(pair,Rail.pairKey(p.city)));
      detail(index,j>0?j:0);
    }};
    $('#detail-content .detail-inner')?.prepend(btn);
  }
  function close(){
    if(sheet.open)sheet.close();
    dialog.close();
    if(location.hash==='#weekend')history.replaceState(null,'',location.pathname+location.search+previousHash);
  }
  function open(){
    const linked=location.hash.startsWith('#weekend?');
    if(!data)return;
    if(dialog.open){if(linked)openLink();return}
    previousHash=location.hash==='#weekend'||linked?'':location.hash;
    field('date').min=W.today();
    if(settings.date<W.today()||settings.autoDate){settings.autoDate=true;settings.date=W.weekendDate(settings.span)}
    if(!state.selected&&!linked)history.replaceState(null,'','#weekend');
    refresh(false);
    dialog.showModal();
    if(linked)openLink();
  }
  function reset(){
    settings=W.defaults();compared=[];clearSearch();refresh();
  }
  function init(rail){
    const museums=state.places.filter(x=>x.tags?.includes('博物馆'));
    data={routes:state.routes,places:state.places,museums,food:state.food,lookup:placeById(),cities:rail?.cities||[],origins:rail?.origins};
    W.bases.forEach(([name],i)=>field('origin').add(new Option(name,i)));
    const stored=read()||{};
    saved=Array.isArray(stored.saved?.entries)&&stored.saved.entries.length>0&&stored.saved.entries.length<=3&&
      stored.saved.entries.every(e=>Number.isFinite(e?.start)&&Number.isFinite(e.end))&&
      typeof stored.saved.name==='string'&&stored.saved.date===stored.saved.settings?.date&&validSettings(stored.saved.settings)?stored.saved:null;
    settings=validSettings(stored.settings)?{...W.defaults(),...stored.settings}:W.defaults();
    if(stored.settings?.slow==null&&settings.autoDate&&settings.span===1&&settings.scope==='全部'&&settings.mood==='随意'&&settings.sort==='fit')settings.span=2;
    AmapTrip.bind(sheet);
    field('date').min=W.today();
    $('#week-open').disabled=false;
    $('#week-open').onclick=open;
    function jump(day){
      const next=W.nextDate();
      settings.date=W.add(next,(day+7-W.dow(next))%7);
      settings.autoDate=false;refresh();
    }
    $w('#wk-next').onclick=()=>jump(6);
    $w('#wk-sun').onclick=()=>jump(0);
    $w('#wk-today').onclick=()=>{settings.date=W.today();settings.autoDate=false;refresh()};
    search.oninput=()=>refresh();
    $w('#wk-saved').onclick=()=>savedView();
    window.addEventListener('hashchange',()=>{if(location.hash.startsWith('#weekend?'))open()});
    $w('#wk-pick').onclick=()=>recommendations();
    $w('#wk-easy').onclick=()=>{settings.easy=!settings.easy;if(settings.easy)settings.slow=true;refresh()};
    $w('#wk-exit').onclick=close;
    $w('#wk-dismiss').onclick=()=>sheet.close();
    $w('#wk-reset').onclick=reset;
    dialog.addEventListener('cancel',e=>{if(e.target===dialog){e.preventDefault();close()}});
    form.onsubmit=e=>e.preventDefault();
    form.onchange=e=>{
      const el=e.target;
      if(!el.checkValidity()){el.reportValidity();return}
      if(el.name==='date')settings.autoDate=false;
      if(ids.includes(el.name))settings[el.name]=el.type==='checkbox'?el.checked:['home','limit','localMax','origin'].includes(el.name)?Number(el.value):el.value;
      refresh();
    };
    $w('#wk-sort').onchange=e=>{settings.sort=e.target.value;refresh()};
    dialog.addEventListener('click',e=>{
      const b=e.target.closest('button');
      if(!b)return;
      const k=b.dataset;
      if(k.set){
        const value=k.set==='span'||k.set==='localMax'?Number(k.value):k.set==='wanted'?false:k.value;
        settings[k.set]=value;
        if(k.set==='scope'&&value!=='坐火车')settings.easy=false;
        if(value==='晚饭'){
          if(settings.span>1)settings.span=1;
          settings.scope='留杭州';
          if(settings.autoDate)settings.date=W.nextDate();
        }
        if(settings.mood==='晚饭'&&(settings.span>1||settings.scope==='坐火车'))settings.mood='随意';
        if(k.set==='date')settings.autoDate=false;
        if(k.set==='span'&&settings.autoDate)settings.date=W.weekendDate(value);
        if(k.set==='span'&&value===0&&settings.scope==='坐火车')settings.scope='全部';
        refresh();
      }else if(b.id==='wk-more'){shown+=6;list()}
      else if('reset' in k)reset();
      else if('easyOff' in k){settings.easy=false;refresh()}
      else if('standard' in k){settings.slow=false;settings.easy=false;refresh()}
      else if('clearQuery' in k){clearSearch();refresh()}
      else if('see' in k)detail(+k.see);
      else if('variant' in k){
        const id=active.id;
        settings.span=Number(k.variant);settings.slow=k.slow==='true';
        if(settings.autoDate)settings.date=W.weekendDate(settings.span);
        clearSearch();refresh();
        const i=candidates.findIndex(p=>p.id===id);
        if(i<0){sheet.close();return}
        detail(i);
      }
      else if('pick' in k){
        const id=candidates[+k.pick].id;
        if(compared.includes(id))compared=compared.filter(v=>v!==id);
        else if(compared.length<3)compared.push(id);
        else{$w('#wk-dock span').textContent='最多 3 个，请先取消一个';return}
        list();
      }else if('clear' in k){compared=[];list()}
      else if('compare' in k)compare();
      else if('map' in k)goMap(+k.map);
      else if('restaurant' in k)goMap(0,true);
      else if('weather' in k)forecast(b);
      else if('save' in k){
        const incoming=view==='shared'?shared:record(active);
        if(saved&&W.tripHash(saved)!==W.tripHash(incoming)&&b.textContent!=='替换已选行程？'){b.textContent='替换已选行程？';return}
        saved=incoming;controls();
        if(view==='shared')savedView();
        $w('#wk-status').textContent=persist()?'已保存，可从「已选行程」找回。':'仅本次有效，建议复制行程。';
      }else if('remove' in k){
        if(b.textContent!=='确认移除？'){b.textContent='确认移除？';return}
        saved=null;persist();sheet.close();controls();
      }else if('restore' in k)restore();
      else if('copy' in k||'ics' in k||'link' in k)exportPlan('ics' in k,'link' in k);
      else if('want' in k){
        const [kind,id]=markRef(active),was=mark(kind,id);
        if(was.visited&&b.textContent!=='改为想去？'){b.textContent='改为想去？';return}
        UserState.setStatus(kind,id,'wantToGo',!was.wantToGo);
        b.textContent=was.wantToGo?'＋ 想去':'取消想去';
      }
    });
    sheet.onchange=e=>{if(e.target.id==='wk-pair')detail(chosenIndex,+e.target.value)};
    sheet.addEventListener('close',()=>{
      if(location.hash.startsWith('#weekend?'))history.replaceState(null,'','#weekend');
      if(dialog.open)refresh(false)
    });
  }
  return {init,open};
})();
