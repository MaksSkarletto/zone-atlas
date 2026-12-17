
'use strict';
window.X10_ENCOUNTER = (() => {
  const data = window.X10_ENCOUNTER_DATA;
  if (!data) return null;
  const plans = window.X10_PLANS;
  const ns = 'http://www.w3.org/2000/svg';
  const step = 10, units = 8, split = -15;
  const enabled = id => document.getElementById('x10-'+id).checked;
  const points = Object.values(data.routes).flatMap(route => route.points);
  const xMin = plans?.frame.xMin ?? Math.floor(Math.min(...points.map(p => p.x)) / step) * step - step;
  const xMax = plans?.frame.xMax ?? Math.ceil(Math.max(...points.map(p => p.x)) / step) * step + step;
  const zMin = plans?.frame.zMin ?? Math.floor(Math.min(...points.map(p => p.z)) / step) * step - step;
  const zMax = plans?.frame.zMax ?? Math.ceil(Math.max(...points.map(p => p.z)) / step) * step + step;
  const image = {width:(xMax-xMin)*units,height:(zMax-zMin)*units};
  const floor = point => point.y < split ? 'lower' : 'upper';
  const visible = point => document.getElementById('x10-'+floor(point)).checked;
  const project = point => ({x:(point.x-xMin)*units,y:(zMax-point.z)*units});
  const normalize = point => {
    const {x,y}=project(point);
    return {u:x/image.width,v:y/image.height};
  };
  const idShort = npc => '№'+npc.id.split('_').at(-1);
  const coords = point => [point.x,point.y,point.z].map(value=>value.toFixed(2)).join(' / ');
  const card = (name,fields) => ({name,encounterFields:fields});

  function shape(parent, tag, attrs, value) {
    const node=document.createElementNS(ns,tag);
    for(const [key,val] of Object.entries(attrs))node.setAttribute(key,val);
    if(value)node.textContent=value;
    parent.append(node);
    return node;
  }

  function line(parent,a,b,className) {
    return shape(parent,'line',{x1:a.x,y1:a.y,x2:b.x,y2:b.y,class:className,'vector-effect':'non-scaling-stroke'});
  }

  function interactive(element,label,action) {
    element.setAttribute('role','button');
    element.setAttribute('tabindex','0');
    element.setAttribute('aria-label',label);
    shape(element,'title',{},label);
    element.addEventListener('click',action);
    element.addEventListener('keydown',event=>{
      if(event.key==='Enter'||event.key===' '){event.preventDefault();action(event);}
    });
  }

  function grid(stage) {
    const svg=shape(stage,'svg',{class:'x10-grid',width:image.width,height:image.height,'aria-label':'Координатная сетка X/Z'});
    for(let x=xMin;x<=xMax;x+=step){
      const offset=(x-xMin)*units;
      line(svg,{x:offset,y:0},{x:offset,y:image.height},x===0?'x10-axis':'x10-gridline');
      shape(svg,'text',{x:offset+3,y:15},'X '+x);
    }
    for(let z=zMin;z<=zMax;z+=step){
      const offset=(zMax-z)*units;
      line(svg,{x:0,y:offset},{x:image.width,y:offset},z===0?'x10-axis':'x10-gridline');
      shape(svg,'text',{x:4,y:offset+13},'Z '+z);
    }
    return svg;
  }

  function render(stage,select,getSelectedNpc) {
    if (plans) {
      const plan = document.createElement('img');
      plan.className = 'x10-plan';
      plan.alt = 'Навигационные области и сечения коллизий X‑10';
      plan.draggable = false;
      plan.src = document.getElementById('x10-upper').checked ? 'images/x10-upper.svg' : 'images/x10-lower.svg';
      stage.append(plan);
    }
    const svg=grid(stage);
    for (const point of enabled('technical') ? plans?.cross ?? [] : []) {
      const location = project(document.getElementById('x10-upper').checked ? point.upper : point);
      const mark = shape(svg,'text',{class:'x10-connection',x:location.x,y:location.y},'⇅');
      interactive(mark,'Навигационная связь уровней',()=>select(card('Связь уровней X‑10',[
        ['Нижний узел X / Y / Z',coords(point)],['Верхний узел X / Y / Z',coords(point.upper)],
        ['Источник','Связанные узлы level.ai: '+point.navNodes.join(', ')],
        ['Тип сооружения','По графу не установлен']
      ])));
    }
    const selected = getSelectedNpc();
    const scoped = enabled('selected') && selected;
    const behaviorNpcs = scoped ? data.npcs.filter(npc => npc.id === selected) : data.npcs;
    const marks=new Map();
    function mark(point,type,npc) {
      if(!visible(point))return;
      const key=[point.x,point.y,point.z].join(',');
      if(!marks.has(key))marks.set(key,{point,walk:[],look:[]});
      marks.get(key)[type].push(npc);
    }
    for(const patrol of enabled('patrol') ? data.patrols : []){
      if(scoped && !patrol.npcs.includes(selected)) continue;
      const route=data.routes[patrol.path];
      const group=shape(svg,'g',{class:'x10-patrol '+floor(route.points[0])});
      for(const edge of route.links){
        const a=route.points[edge.from],b=route.points[edge.to];
        if(visible(a)&&visible(b))line(group,project(a),project(b),'x10-patrol-line');
      }
      for(const point of route.points){
        if(!visible(point))continue;
        const {x,y}=project(point);
        const dot=shape(group,'circle',{class:'x10-route-point',cx:x,cy:y,r:3});
        shape(dot,'title',{},patrol.path+' · '+point.index+' · '+coords(point));
      }
    }
    if (enabled('gaze')) {
      const defs=shape(svg,'defs',{});
      const arrow=shape(defs,'marker',{id:'x10-gaze-arrow',viewBox:'0 0 8 8',refX:7,refY:4,markerWidth:6,markerHeight:6,orient:'auto'});
      shape(arrow,'path',{d:'M0 0 L8 4 L0 8 Z',fill:'#e4d8ff'});
    }
    for(const npc of behaviorNpcs){
      const walk=data.routes[npc.behavior.walk.value].points;
      const look=npc.behavior.look ? data.routes[npc.behavior.look.value].points : [];
      if(enabled('walk'))for(const point of walk)mark(point,'walk',npc);
      if(enabled('look'))for(const point of look)mark(point,'look',npc);
      if(enabled('gaze') && walk.length===1 && look.length===1 && visible(walk[0]) && visible(look[0])){
        const vector=line(svg,project(walk[0]),project(look[0]),'x10-gaze');
        vector.setAttribute('marker-end','url(#x10-gaze-arrow)');
      }
    }
    for(const item of marks.values()){
      const {x,y}=project(item.point);
      const group=shape(svg,'g',{class:'x10-mark '+floor(item.point),transform:'translate('+x+' '+y+')'});
      if(item.walk.length)shape(group,'circle',{class:'x10-walk',r:10,'vector-effect':'non-scaling-stroke'});
      if(item.look.length)shape(group,'rect',{class:'x10-look',x:-4,y:-4,width:8,height:8,transform:'rotate(45)','vector-effect':'non-scaling-stroke'});
      const labels=[['Walk',item.walk],['Look',item.look]].filter(([,npcs])=>npcs.length)
        .map(([type,npcs])=>[type,npcs.map(idShort).join(', ')]);
      const name=labels.map(pair=>pair.join(' ')).join(' · ');
      interactive(group,name,()=>select(card(name,[['X / Y / Z',coords(item.point)],...labels])));
    }
    if (enabled('show')) renderSpawn(svg,select);
  }

  function npcCard(npc) {
    return {...card(npc.id,[
      ['Спавн X / Y / Z',coords(npc.spawn)],['Walk',npc.behavior.walk.value],
      ['Look',npc.behavior.look?.value??'Не назначен'],['Профиль',npc.template]
    ]),npcId:npc.id};
  }

  function renderSpawn(svg,select) {
    const shared = new Map();
    for(const npc of data.npcs.filter(npc=>visible(npc.spawn))){
      const {x,y}=project(npc.spawn), key=x+','+y;
      if(!shared.has(key))shared.set(key,[]);
      shared.get(key).push(npc);
    }
    for(const group of shared.values())for(const npc of group){
      const {x,y}=project(npc.spawn);
      const marked=shape(svg,'g',{transform:'translate('+x+' '+y+')'});
      const dot=shape(marked,'circle',{class:'x10-npc-dot',r:6,'data-npc':npc.id});
      const label=group.length===1 ? npc.id : '2 NPC на общей точке · '+group.map(idShort).join(' и ');
      interactive(dot,label,()=>{
        if(group.length===1){select(npcCard(npc));return;}
        select({...card('2 NPC на общей точке',[['Спавн X / Y / Z',coords(npc.spawn)]]),
          encounterChoices:group.map(entry=>({label:idShort(entry)+' · '+entry.id,card:npcCard(entry)}))});
      });
      if(group.length>1&&npc===group.at(-1))shape(marked,'text',{class:'x10-pair-count',x:0,y:0},'×2');
    }
  }

  function list(append,select) {
    for(const npc of data.npcs){
      append(idShort(npc)+' · '+(npc.behavior.scheme.value==='patrol'?'патруль':'позиция'),()=>select(npcCard(npc)));
    }
    for(const patrol of data.patrols){
      const route=data.routes[patrol.path];
      append(patrol.path,()=>select(card(patrol.path,[
        ['NPC',patrol.npcs.join(', ')],['Точки walk',String(route.points.length)],
        ['Связи маршрута',String(route.links.length)],['Look','Не назначен']
      ])));
    }
  }
  function position(point,kind) {
    const matched = plans?.extras[kind].find(entry=>entry.id===point.id);
    if (!matched) return null;
    const world={...point,y:matched.y};
    return visible(world)?normalize(world):null;
  }
  return {level:data.level,image,normalize,render,list,position};
})();


