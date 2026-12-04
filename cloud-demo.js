'use strict';
(() => {
  const sections={A:['人类生活必需','#f28e2b'],B:['作业；运输','#edc948'],C:['化学；冶金','#76b7b2'],D:['纺织；造纸','#59a14f'],E:['固定建筑物','#af7aa1'],F:['机械工程；照明；加热；武器；爆破','#4e79a7'],G:['物理','#e15759'],H:['电学','#9a91c5'],'?':['未分类','#bab0ab']};
  const palette=Object.fromEntries(Object.entries(sections).map(([key,value])=>[key,value[1]]));
  const active=new Set(Object.keys(sections));
  const data=window.PATENT_CLOUD_DATA;
  const canvas=document.getElementById('cloud'),tooltip=document.getElementById('tooltip');
  const rotation=document.getElementById('rotation');
  let pinned=null;
  class PresentationView extends PatentCloudView {
    project(point,camera=this.state){
      const p=super.project(point,camera),factor=1.48;
      return {...p,x:this.width/2+camera.panX+(p.x-this.width/2-camera.panX)*factor,y:this.height/2+camera.panY+(p.y-this.height/2-camera.panY)*factor};
    }
    draw(){
      if(!this.width||!this.height)return;
      const ctx=this.ctx;ctx.globalAlpha=1;ctx.fillStyle='#fff';ctx.fillRect(0,0,this.width,this.height);
      this.projected=[];const groups=Array.from({length:12},()=>Object.fromEntries(Object.keys(palette).map(k=>[k,[]])));
      for(const point of this.points){
        if(!active.has(point.data.section))continue;
        const p=this.project(point);if(p.x< -12||p.x>this.width+12||p.y< -12||p.y>this.height+12)continue;
        const radius=Math.min(5.5,Math.max(1.7,(1.9+Math.min(this.width/1100,1.3))*p.perspective*(1+Math.min(.5,Math.sqrt(this.state.zoom)*.1))));
        const item={...p,point,radius};this.projected.push(item);
        groups[Math.max(0,Math.min(11,Math.floor((p.depth+1.5)*4)))][point.data.section in palette?point.data.section:'?'].push(item);
      }
      for(let index=0;index<groups.length;index++)for(const [key,items] of Object.entries(groups[index])){
        if(!items.length)continue;ctx.fillStyle=palette[key];ctx.globalAlpha=.32+index/11*.46;ctx.beginPath();
        for(const p of items){ctx.moveTo(p.x+p.radius,p.y);ctx.arc(p.x,p.y,p.radius,0,Math.PI*2);}ctx.fill();
      }
      ctx.globalAlpha=1;
      for(const id of new Set([this.hovered,this.selected])){
        const p=this.projected.find(p=>p.point.data.id===id);if(!p)continue;
        ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(p.x,p.y,p.radius+4,0,Math.PI*2);ctx.fill();
        ctx.strokeStyle=palette[p.point.data.section]||palette['?'];ctx.lineWidth=2;ctx.stroke();
        ctx.fillStyle=ctx.strokeStyle;ctx.beginPath();ctx.arc(p.x,p.y,p.radius,0,Math.PI*2);ctx.fill();
      }
      canvas.dataset.rendered=String(this.projected.length);canvas.dataset.dimension='3d';
      rotation.setAttribute('aria-pressed',String(!this.manuallyRotated));rotation.textContent=this.manuallyRotated?'自动旋转':'暂停旋转';
    }
  }
  function showTooltip(hit){
    if(!hit){if(!pinned)tooltip.hidden=true;return;}
    tooltip.querySelector('strong').textContent=hit.data.id;
    tooltip.querySelector('span').textContent=hit.data.title||'名称待补充';
    tooltip.querySelector('small').textContent=(sections[hit.data.section]||sections['?'])[0];
    tooltip.hidden=false;
    tooltip.style.left=Math.max(8,Math.min(hit.x+16,view.width-tooltip.offsetWidth-8))+'px';
    tooltip.style.top=Math.max(8,Math.min(hit.y+16,view.height-tooltip.offsetHeight-8))+'px';
  }
  const view=new PresentationView(canvas,{palette,visible:p=>active.has(p.section),pick:rows=>{
    pinned=rows[0]||null;view.selected=pinned?.id||null;
    if(pinned){const p=view.projected.find(p=>p.point.data.id===pinned.id);showTooltip({data:pinned,x:p.x,y:p.y});}else tooltip.hidden=true;
    view.schedule();
  },hover:hit=>{pinned=null;view.selected=null;showTooltip(hit);},change:()=>{}});
  view.setPoints(data.points,'3d');view.manuallyRotated=false;view.resize();
  const total=data.points.length;
  function summary(){const count=data.points.filter(p=>active.has(p.section)).length;document.getElementById('summary').textContent=count.toLocaleString()+' 件专利 · '+new Set(data.points.filter(p=>active.has(p.section)).map(p=>p.section)).size+' 个 IPC 技术领域';document.getElementById('empty').hidden=count>0;}
  const legend=document.getElementById('legend');
  for(const [key,[label,color]] of Object.entries(sections)){
    if(!data.points.some(p=>p.section===key))continue;
    const button=document.createElement('button');button.type='button';button.dataset.section=key;button.setAttribute('aria-pressed','true');
    const swatch=document.createElement('i');swatch.style.backgroundColor=color;button.append(swatch,document.createTextNode(key+' · '+label));
    button.onclick=()=>{active.has(key)?active.delete(key):active.add(key);button.setAttribute('aria-pressed',String(active.has(key)));pinned=null;view.selected=null;tooltip.hidden=true;summary();view.schedule();};legend.append(button);
  }
  document.getElementById('reset').onclick=()=>{pinned=null;view.selected=null;view.hovered=null;tooltip.hidden=true;view.manuallyRotated=true;view.reset();};
  rotation.onclick=()=>{pinned=null;view.selected=null;view.hovered=null;tooltip.hidden=true;view.stopInertia();view.manuallyRotated=!view.manuallyRotated;view.schedule();};
  const root=document.getElementById('page-cloud'),full=document.getElementById('fullscreen');let expanded=false;
  function expand(value){expanded=value;root.classList.toggle('is-expanded',value);full.textContent=value?'退出全屏':'全屏';view.resize();}
  full.onclick=async()=>{if(expanded){if(document.fullscreenElement)await document.exitFullscreen();expand(false);}else{expand(true);try{await root.requestFullscreen();}catch{}}};
  document.addEventListener('fullscreenchange',()=>expand(!!document.fullscreenElement));
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){pinned=null;view.selected=null;tooltip.hidden=true;if(!document.fullscreenElement)expand(false);view.schedule();}});
  canvas.addEventListener('pointerdown',()=>{pinned=null;tooltip.hidden=true;view.selected=null;});
  canvas.addEventListener('wheel',()=>{pinned=null;tooltip.hidden=true;view.selected=null;},{passive:true});
  summary();window.patentCloudDemo={view,data,active,total};
})();
