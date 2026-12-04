'use strict';
(() => {
  const TAU = Math.PI * 2;
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  class PatentCloudView {
    constructor(canvas, {palette, visible, pick, hover, change}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', {alpha: false});
      this.palette = palette;
      this.visible = visible;
      this.onPick = pick;
      this.onHover = hover;
      this.onChange = change;
      this.state = {zoom: 1, yaw: .45, pitch: -.25, panX: 0, panY: 0};
      this.target = {...this.state};
      this.mode = '3d';
      this.manuallyRotated = false;
      this.points = [];
      this.projected = [];
      this.pointers = new Map();
      this.inertia = {x: 0, y: 0, pan: false};
      this.width = 0;
      this.height = 0;
      this.frame = null;
      this.lastTime = 0;
      this.hovered = null;
      this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
      this.sprites = new Map();
      this.bind();
      this.observer = new ResizeObserver(() => this.resize());
      this.observer.observe(canvas);
    }

    setPoints(points, mode) {
      this.cancelGesture();
      this.mode = mode;
      const valid = points.filter(p => Number.isFinite(p.x) && Number.isFinite(p.y) && (mode === '2d' || Number.isFinite(p.z)));
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      for (const p of valid) {
        [p.x, p.y, mode === '2d' ? 0 : p.z].forEach((v, i) => {min[i] = Math.min(min[i], v); max[i] = Math.max(max[i], v);});
      }
      const center = min.map((v, i) => valid.length ? (v + max[i]) / 2 : 0);
      let radius = 0;
      for (const p of valid) radius = Math.max(radius, Math.hypot(p.x - center[0], p.y - center[1], (mode === '2d' ? 0 : p.z) - center[2]));
      const scale = 1.4 / (radius || 1);
      this.points = valid.map(p => ({data: p, x: (p.x - center[0]) * scale, y: (p.y - center[1]) * scale, z: ((mode === '2d' ? 0 : p.z) - center[2]) * scale}));
      this.byId = new Map(this.points.map(p => [p.data.id, p]));
      this.selected = null;
      this.hovered = null;
      this.reset(true);
    }

    resize() {
      if (!this.canvas.getBoundingClientRect().width || !this.canvas.getBoundingClientRect().height) return;
      const rect = this.canvas.getBoundingClientRect();
      const previous = this.width ? Math.min(rect.width, rect.height) / Math.min(this.width, this.height) : 1;
      this.width = rect.width;
      this.height = rect.height;
      for (const c of [this.state, this.target]) {c.panX *= previous; c.panY *= previous;}
      const dpr = Math.min(devicePixelRatio || 1, 2);
      this.canvas.width = Math.round(this.width * dpr);
      this.canvas.height = Math.round(this.height * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.schedule();
    }

    reset(immediate = false) {
      this.stopInertia();
      this.target = {zoom: 1, yaw: this.mode === '3d' ? .45 : 0, pitch: this.mode === '3d' ? -.25 : 0, panX: 0, panY: 0};
      if (immediate) Object.assign(this.state, this.target);
      this.schedule();
    }

    beginVisit() {
      this.cancelGesture();
      this.hovered = null;
      this.onHover?.(null);
      this.manuallyRotated = false;
      this.lastTime = 0;
      this.schedule();
    }

    stopInertia() {this.inertia.x = this.inertia.y = 0;}
    cancelGesture() {
      for (const id of this.pointers.keys()) if (this.canvas.hasPointerCapture(id)) this.canvas.releasePointerCapture(id);
      this.pointers.clear();
      this.gesture = null;
      this.stopInertia();
    }

    zoom(factor, x = this.width / 2, y = this.height / 2) {
      this.stopInertia();
      const before = this.target.zoom;
      this.target.zoom = clamp(before * factor, .35, 32);
      const ratio = this.target.zoom / before;
      const ax = x - this.width / 2, ay = y - this.height / 2;
      this.target.panX = ax - (ax - this.target.panX) * ratio;
      this.target.panY = ay - (ay - this.target.panY) * ratio;
      this.schedule();
    }

    project(point, camera = this.state) {
      const cy = Math.cos(camera.yaw), sy = Math.sin(camera.yaw);
      const cp = Math.cos(camera.pitch), sp = Math.sin(camera.pitch);
      const x = cy * point.x + sy * point.z;
      const z = -sy * point.x + cy * point.z;
      const y = cp * point.y - sp * z;
      const depth = sp * point.y + cp * z;
      const perspective = this.mode === '3d' ? 4 / (4 - depth) : 1;
      const scale = Math.min(this.width, this.height) * .26 * camera.zoom * perspective;
      return {x: this.width / 2 + camera.panX + x * scale,
        y: this.height / 2 + camera.panY - y * scale, depth, perspective};
    }

    focus(id) {
      this.selected = id;
      this.stopInertia();
      const p = this.byId?.get(id);
      if (p) {
        this.target.zoom = Math.max(this.target.zoom, 3);
        const projected = this.project(p, {...this.target, panX: 0, panY: 0});
        this.target.panX = this.width / 2 - projected.x;
        this.target.panY = this.height / 2 - projected.y;
      }
      this.schedule();
    }

    schedule() {
      if (this.frame !== null || document.getElementById('page-cloud').hidden || !this.canvas.getClientRects().length) return;
      this.frame = requestAnimationFrame(time => this.animate(time));
    }

    animate(time) {
      this.frame = null;
      if (document.hidden || document.getElementById('page-cloud').hidden || !this.canvas.getClientRects().length) {this.lastTime = 0; this.stopInertia(); return;}
      const dt = this.lastTime ? clamp(time - this.lastTime, 1, 40) : 16.67;
      this.lastTime = time;
      let active = false;
      if (this.mode === '3d' && this.points.length && !this.manuallyRotated && !this.reducedMotion.matches && !this.pointers.size && !this.hovered) {
        this.target.yaw += dt * .00006;
        active = true;
      }
      if (!this.pointers.size && !this.reducedMotion.matches && Math.hypot(this.inertia.x, this.inertia.y) > .0001) {
        const decay = Math.exp(-dt / 160);
        const factor = 160 * (1 - decay);
        if (this.inertia.pan) {this.target.panX += this.inertia.x * factor; this.target.panY += this.inertia.y * factor;}
        else {this.target.yaw += this.inertia.x * factor; this.target.pitch = clamp(this.target.pitch + this.inertia.y * factor, -1.48, 1.48);}
        this.inertia.x *= decay; this.inertia.y *= decay;
        active = true;
      } else if (!this.pointers.size) this.stopInertia();
      const damping = this.reducedMotion.matches ? 1 : 1 - Math.exp(-dt / (this.pointers.size ? 28 : 95));
      for (const key of Object.keys(this.state)) {
        const delta = this.target[key] - this.state[key];
        const epsilon = ['panX', 'panY'].includes(key) ? .03 : .0001;
        if (Math.abs(delta) > epsilon) {this.state[key] += delta * damping; active = true;}
        else this.state[key] = this.target[key];
      }
      this.draw();
      if (active) this.schedule();
      else this.lastTime = 0;
    }

    sprite(color) {
      if (this.sprites.has(color)) return this.sprites.get(color);
      const image = document.createElement('canvas'); image.width = image.height = 32;
      const c = image.getContext('2d');
      const glow = c.createRadialGradient(16,16,1,16,16,16);
      glow.addColorStop(0, color); glow.addColorStop(.22, color); glow.addColorStop(.4, color + '70'); glow.addColorStop(1, color + '00');
      c.fillStyle = glow; c.fillRect(0,0,32,32);
      this.sprites.set(color, image);
      return image;
    }

    draw() {
      if (!this.width || !this.height) return;
      const ctx = this.ctx, width = this.width, height = this.height;
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#0c172b'; ctx.fillRect(0, 0, width, height);
      // Subtle perspective rings provide orientation without implying semantic axes.
      ctx.save(); ctx.translate(width / 2 + this.state.panX * .08, height / 2 + this.state.panY * .08);
      ctx.strokeStyle = '#91b9ed0c'; ctx.lineWidth = 1;
      for (const radius of [.22,.37,.52]) {ctx.beginPath(); ctx.ellipse(0,0,Math.min(width,height)*radius,Math.min(width,height)*radius*(this.mode === '3d' ? .6 : 1),-.18,0,TAU); ctx.stroke();}
      ctx.restore();
      const colors = Object.keys(this.palette);
      const buckets = Array.from({length: 12}, () => Object.fromEntries(colors.map(key => [key, []])));
      const camera = this.state, cy = Math.cos(camera.yaw), sy = Math.sin(camera.yaw), cp = Math.cos(camera.pitch), sp = Math.sin(camera.pitch);
      const base = Math.min(width, height) * .26 * camera.zoom;
      const pointRadius = 1.5 + .25 * Math.sqrt(camera.zoom);
      this.projected = [];
      for (const p of this.points) {
        if (!this.visible(p.data)) continue;
        const rx = cy * p.x + sy * p.z, rz = -sy * p.x + cy * p.z;
        const ry = cp * p.y - sp * rz, depth = sp * p.y + cp * rz;
        const perspective = this.mode === '3d' ? 4 / (4 - depth) : 1;
        const x = width/2 + camera.panX + rx * base * perspective;
        const y = height/2 + camera.panY - ry * base * perspective;
        if (x < -20 || x > width+20 || y < -20 || y > height+20) continue;
        const radius = clamp(pointRadius * perspective, 1.2, 6);
        const item = {x,y,depth,point:p,radius};
        const section = this.palette[p.data.section] ? p.data.section : '?';
        buckets[clamp(Math.floor((depth+1.5)*4),0,11)][section].push(item);
        this.projected.push(item);
      }
      for (let index = 0; index < buckets.length; index++) {
        ctx.globalAlpha = .4 + index / 11 * .55;
        for (const section of colors) {
          const group = buckets[index][section];
          if (!group.length) continue;
          ctx.fillStyle = this.palette[section]; ctx.beginPath();
          for (const p of group) {ctx.moveTo(p.x+p.radius,p.y);ctx.arc(p.x,p.y,p.radius,0,TAU);}
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      for (const id of new Set([this.selected, this.hovered])) {
        const p = this.projected.find(p => p.point.data.id === id);
        if (!p) continue;
        const glow = (p.radius+6)*5;
        ctx.drawImage(this.sprite(this.palette[p.point.data.section] || this.palette['?']),p.x-glow/2,p.y-glow/2,glow,glow);
        ctx.strokeStyle = id === this.selected ? '#ffffff' : '#b5d8ff'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.radius + 5, 0, TAU); ctx.stroke();
      }
      this.drawCompass();
      this.canvas.dataset.rendered = String(this.projected.length);
      this.canvas.dataset.dimension = this.mode;
      this.canvas.dataset.zoom = this.state.zoom.toFixed(4);
      this.onChange?.(this.state);
    }

    drawCompass() {
      if (this.mode !== '3d') return;
      const ctx = this.ctx;
      const origin = this.project({x:0,y:0,z:0}, {...this.state,panX:0,panY:0});
      const axes = [[{x:1,y:0,z:0}, '#719cdb'], [{x:0,y:1,z:0}, '#73c9b6'], [{x:0,y:0,z:1}, '#b29be3']];
      for (const [point, color] of axes) {
        const end = this.project(point, {...this.state,zoom:1,panX:0,panY:0});
        const unit = Math.min(this.width,this.height)*.26;
        const dx = (end.x-origin.x)/unit*22, dy=(end.y-origin.y)/unit*22;
        ctx.strokeStyle=color;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(37,this.height-35);ctx.lineTo(37+dx,this.height-35+dy);ctx.stroke();
        ctx.fillStyle=color;ctx.beginPath();ctx.arc(37+dx,this.height-35+dy,2.5,0,TAU);ctx.fill();
      }
    }

    hit(x, y) {
      return this.projected.filter(p => Math.hypot(p.x-x,p.y-y) < Math.max(9, p.radius+4))
        .sort((a,b) => b.depth-a.depth || Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y));
    }

    local(event) {const r=this.canvas.getBoundingClientRect();return {x:event.clientX-r.left,y:event.clientY-r.top};}
    gestureCenter() {
      const [a,b] = [...this.pointers.values()];
      return b ? {x:(a.x+b.x)/2,y:(a.y+b.y)/2,distance:Math.hypot(a.x-b.x,a.y-b.y)} : {...a,distance:0};
    }
    bind() {
      const canvas = this.canvas;
      canvas.addEventListener('contextmenu', e => e.preventDefault());
      canvas.addEventListener('pointerdown', e => {
        if (e.button !== 0 && e.button !== 2) return;
        canvas.focus({preventScroll:true});
        this.stopInertia(); this.onHover?.(null);
        const p = this.local(e); this.pointers.set(e.pointerId,p);
        canvas.setPointerCapture(e.pointerId);
        this.gesture = {...this.gestureCenter(), origin:p, moved:this.pointers.size>1, multi:this.pointers.size>1, pan:e.shiftKey||e.button===2||this.mode==='2d', time:e.timeStamp};
      });
      canvas.addEventListener('pointermove', e => {
        const p=this.local(e);
        if (!this.pointers.has(e.pointerId)) {
          if (e.pointerType === 'touch') return;
          const hit=this.hit(p.x,p.y)[0];
          const id=hit?.point.data.id || null;
          if(id!==this.hovered){this.hovered=id;canvas.style.cursor=id?'pointer':'grab';this.schedule();}
          this.onHover?.(hit ? {data:hit.point.data,x:p.x,y:p.y} : null);
          return;
        }
        this.pointers.set(e.pointerId,p);
        const current=this.gestureCenter(), g=this.gesture;
        if(!g)return;
        if (Math.hypot(p.x-g.origin.x,p.y-g.origin.y)>4) g.moved=true;
        const dx=current.x-g.x,dy=current.y-g.y,dt=Math.max(8,e.timeStamp-g.time);
        if(this.pointers.size>1) {
          g.multi=g.moved=true;
          if(g.distance>0&&current.distance>0)this.zoom(current.distance/g.distance,g.x,g.y);
          this.target.panX+=dx;this.target.panY+=dy;
          this.stopInertia();
        } else if (g.moved) {
          if (g.pan) {this.target.panX+=dx;this.target.panY+=dy;}
          else {this.manuallyRotated=true;this.target.yaw+=dx*.006;this.target.pitch=clamp(this.target.pitch+dy*.006,-1.48,1.48);}
          this.inertia={x:dx/dt*(g.pan?1:.006),y:dy/dt*(g.pan?1:.006),pan:g.pan};
        }
        Object.assign(g,current,{time:e.timeStamp});
        this.schedule();
      });
      const release=(e,cancel=false)=>{
        if(!this.pointers.has(e.pointerId))return;
        const g=this.gesture,p=this.local(e);
        this.pointers.delete(e.pointerId);
        if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
        if(cancel)this.stopInertia();
        if(this.pointers.size){const center=this.gestureCenter();this.gesture={...center,origin:center,moved:true,multi:true,pan:true,time:e.timeStamp};return;}
        this.gesture=null;
        if(!cancel&&g&&!g.moved&&!g.multi&&e.button===0) this.onPick?.(this.hit(p.x,p.y).map(p=>p.point.data));
        if(g&&e.timeStamp-g.time>80)this.stopInertia();
        this.schedule();
      };
      canvas.addEventListener('pointerup',e=>release(e));
      canvas.addEventListener('pointercancel',e=>release(e,true));
      canvas.addEventListener('lostpointercapture',e=>{if(this.pointers.has(e.pointerId))release(e,true);});
      canvas.addEventListener('pointerleave',()=>{this.hovered=null;this.onHover?.(null);this.schedule();});
      canvas.addEventListener('wheel', e => {
        e.preventDefault();const p=this.local(e);
        const pixels=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?this.height:1);
        this.zoom(Math.exp(-clamp(pixels,-160,160)*(e.ctrlKey ? .006 : .0018)),p.x,p.y);
        this.onHover?.(null);
      },{passive:false});
      canvas.addEventListener('dblclick',e=>{e.preventDefault();const p=this.local(e);this.zoom(1.8,p.x,p.y);});
      canvas.addEventListener('keydown', e => {
        let used=true;
        this.stopInertia();
        if(e.key==='+'||e.key==='=')this.zoom(1.3);
        else if(e.key==='-')this.zoom(1/1.3);
        else if(e.key==='Home'||e.key==='0')this.reset();
        else if(e.key.startsWith('Arrow')) {
          const horizontal=e.key==='ArrowLeft'||e.key==='ArrowRight',direction=['ArrowRight','ArrowDown'].includes(e.key)?1:-1;
          if(this.mode==='3d'&&!e.shiftKey){this.manuallyRotated=true;if(horizontal)this.target.yaw+=direction*.14;else this.target.pitch=clamp(this.target.pitch+direction*.14,-1.48,1.48);}
          else if(horizontal)this.target.panX-=direction*35;else this.target.panY-=direction*35;
        } else used=false;
        if(used){e.preventDefault();this.schedule();}
      });
      this.reducedMotion.addEventListener('change',()=>this.schedule());
      document.addEventListener('visibilitychange',()=>{if(document.hidden)this.cancelGesture();else this.schedule();});
      window.addEventListener('blur',()=>this.cancelGesture());
    }
  }
  window.PatentCloudView = PatentCloudView;
})();
