(function(){
  'use strict';

  // ===== util =====
  const TAU = Math.PI * 2;
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const rnd = (min, max) => Math.random() * (max - min) + min;
  const rndi = (min, max) => Math.floor(rnd(min, max + 1));
  const dist2 = (x1, y1, x2, y2) => { const dx = x2 - x1, dy = y2 - y1; return dx*dx + dy*dy; };
  const fromAngle = (a, mag = 1) => ({ x: Math.cos(a) * mag, y: Math.sin(a) * mag });

  // ===== audio (WebAudio with safe gating) =====
  let audioCtx = null, master = null, audioEnabled = true;
  function audioEnsure(){
    if (audioCtx) return;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    try {
      audioCtx = Ctor ? new Ctor() : null;
      if (audioCtx) { master = audioCtx.createGain(); master.gain.value = 0.2; master.connect(audioCtx.destination); }
    } catch { audioCtx = null; }
  }
  function setAudioEnabled(on){ audioEnabled = !!on; if (master) master.gain.value = audioEnabled ? 0.2 : 0.0; }
  function audioResume(){ if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume(); }
  function blip({ freq = 440, type = 'sine', dur = 0.08, gain = 0.4, attack = 0.005, decay = 0.05, slide = 0 }){
    if (!audioEnabled) return; audioEnsure(); if (!audioCtx) return;
    const o = audioCtx.createOscillator(); const g = audioCtx.createGain();
    o.type = type; o.frequency.value = freq; if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), audioCtx.currentTime + dur);
    g.gain.setValueAtTime(0, audioCtx.currentTime);
    g.gain.linearRampToValueAtTime(gain, audioCtx.currentTime + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + attack + decay + dur);
    o.connect(g); g.connect(master); o.start(); o.stop(audioCtx.currentTime + dur + decay + 0.02);
  }
  const SFX = {
    shoot(){ blip({ freq: 620, type: 'square', dur: 0.06, gain: 0.35, slide: -180 }); },
    rocket(){ blip({ freq: 260, type: 'sawtooth', dur: 0.12, gain: 0.45, slide: -120 }); },
    explode(){ blip({ freq: 120, type: 'triangle', dur: 0.24, gain: 0.5, slide: -80 }); },
    hit(){ blip({ freq: 340, type: 'sawtooth', dur: 0.05, gain: 0.35 }); },
    power(){ blip({ freq: 880, type: 'sine', dur: 0.12, gain: 0.35 }); },
    start(){ blip({ freq: 520, type: 'triangle', dur: 0.18, gain: 0.4, slide: 120 }); },
  };

  // ===== input =====
  class Input {
    constructor(canvas){
      this.canvas = canvas; this.keys = new Set();
      this.mouse = { x: 0, y: 0, down: false, alt: false, has: false };
      this.touches = new Map(); this.leftTouchId = null; this.rightTouchId = null;

      window.addEventListener('keydown', e => { if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key)) e.preventDefault(); this.keys.add(e.key); });
      window.addEventListener('keyup', e => this.keys.delete(e.key));

      canvas.addEventListener('mousemove', e => {
        const rect = canvas.getBoundingClientRect();
        this.mouse.x = (e.clientX - rect.left) * (canvas.width / rect.width);
        this.mouse.y = (e.clientY - rect.top) * (canvas.height / rect.height);
        this.mouse.has = true;
      });
      canvas.addEventListener('mousedown', e => { if(e.button===2) this.mouse.alt = true; else this.mouse.down = true; });
      window.addEventListener('mouseup', e => { if(e.button===2) this.mouse.alt = false; else this.mouse.down = false; });
      canvas.addEventListener('contextmenu', e => { e.preventDefault(); });

      canvas.addEventListener('touchstart', e => this.onTouchStart(e), { passive: false });
      canvas.addEventListener('touchmove', e => this.onTouchMove(e), { passive: false });
      canvas.addEventListener('touchend', e => this.onTouchEnd(e), { passive: false });
      canvas.addEventListener('touchcancel', e => this.onTouchEnd(e), { passive: false });
    }
    isKeyDown(...names){ return names.some(n => this.keys.has(n)); }
    onTouchStart(e){ e.preventDefault(); const r = this.canvas.getBoundingClientRect(); for (const t of Array.from(e.changedTouches)){ const x=(t.clientX-r.left)*(this.canvas.width/r.width), y=(t.clientY-r.top)*(this.canvas.height/r.height); this.touches.set(t.identifier,{x,y,startX:x,startY:y}); } this.assignTouchRoles(); }
    onTouchMove(e){ e.preventDefault(); const r = this.canvas.getBoundingClientRect(); for (const t of Array.from(e.changedTouches)){ if(!this.touches.has(t.identifier)) continue; const x=(t.clientX-r.left)*(this.canvas.width/r.width), y=(t.clientY-r.top)*(this.canvas.height/r.height); const o=this.touches.get(t.identifier); o.x=x; o.y=y; } }
    onTouchEnd(e){ e.preventDefault(); for (const t of Array.from(e.changedTouches)){ this.touches.delete(t.identifier); if(this.leftTouchId===t.identifier)this.leftTouchId=null; if(this.rightTouchId===t.identifier)this.rightTouchId=null; } this.assignTouchRoles(); }
    assignTouchRoles(){ if(this.touches.size===0){ this.leftTouchId=this.rightTouchId=null; return; } const entries=Array.from(this.touches.entries()); entries.sort((a,b)=>a[1].x-b[1].x); const left=entries[0]; const right=entries[entries.length-1]; this.leftTouchId=left?.[0]??null; this.rightTouchId=entries.length>1? right?.[0]??null : null; }
    getMoveVector(){ let x=0,y=0; if(this.isKeyDown('a','A','ArrowLeft'))x-=1; if(this.isKeyDown('d','D','ArrowRight'))x+=1; if(this.isKeyDown('w','W','ArrowUp'))y-=1; if(this.isKeyDown('s','S','ArrowDown'))y+=1; if(this.leftTouchId!=null && this.touches.has(this.leftTouchId)){ const t=this.touches.get(this.leftTouchId); const dx=t.x-t.startX, dy=t.y-t.startY; const L=Math.hypot(dx,dy); if(L>4){ x=dx/Math.max(L,1e-4); y=dy/Math.max(L,1e-4); } } const L=Math.hypot(x,y); if(L>1e-5){ x/=L; y/=L; } return {x,y}; }
    getAimVector(px,py){ if(this.mouse.has){ const dx=this.mouse.x-px, dy=this.mouse.y-py; const L=Math.hypot(dx,dy); if(L>1e-5) return {x:dx/L,y:dy/L}; }
      if(this.rightTouchId!=null && this.touches.has(this.rightTouchId)){ const t=this.touches.get(this.rightTouchId); const dx=t.x-px, dy=t.y-py; const L=Math.hypot(dx,dy); if(L>8) return {x:dx/L,y:dy/L}; }
      const mv=this.getMoveVector(); if(Math.hypot(mv.x,mv.y)>0.1) return mv; return {x:1,y:0}; }
    isFiring(){ if(this.mouse.down) return true; if(this.isKeyDown(' ')) return true; if(this.rightTouchId!=null) return true; if(this.touches.size>0) return true; return false; }
    isAltFiring(){ if(this.mouse.alt) return true; if(this.isKeyDown('q','Q','e','E')) return true; return false; }
  }

  // ===== entities =====
  class Entity { constructor(x,y){ this.x=x; this.y=y; this.vx=0; this.vy=0; this.r=10; this.angle=0; this.alive=true; }
    update(dt){ this.x+=this.vx*dt; this.y+=this.vy*dt; }
    draw(ctx){ ctx.save(); ctx.translate(this.x,this.y); ctx.fillStyle='#fff'; ctx.beginPath(); ctx.arc(0,0,this.r,0,TAU); ctx.fill(); ctx.restore(); }
  }

  class Particle { constructor(x,y,vx,vy,life,color){ this.x=x; this.y=y; this.vx=vx; this.vy=vy; this.life=this.lifeMax=life; this.color=color; this.alive=true; this.r=2; }
    update(dt){ this.life-=dt; this.x+=this.vx*dt; this.y+=this.vy*dt; if(this.life<=0) this.alive=false; }
    draw(ctx){ const a=Math.max(0,this.life/this.lifeMax); ctx.save(); ctx.globalAlpha=a; ctx.fillStyle=this.color; ctx.beginPath(); ctx.arc(this.x,this.y,this.r,0,TAU); ctx.fill(); ctx.restore(); }
  }

  class Bullet extends Entity { constructor(x,y,vx,vy,friendly=true,color='#54e1ff'){ super(x,y); this.vx=vx; this.vy=vy; this.r=3.2; this.friendly=friendly; this.color=color; this.damage=1; this.life=2; }
    update(dt,game){ super.update(dt); this.life-=dt; if(this.life<=0) this.alive=false; if(this.x<-10||this.y<-10||this.x>game.w+10||this.y>game.h+10) this.alive=false; }
    draw(ctx){ ctx.save(); ctx.fillStyle=this.color; ctx.shadowColor=this.color; ctx.shadowBlur=10; ctx.beginPath(); ctx.arc(this.x,this.y,this.r,0,Math.PI*2); ctx.fill(); ctx.restore(); }
  }

  class RocketBullet extends Bullet { constructor(x,y,vx,vy,color='#ffa94d'){ super(x,y,vx,vy,true,color); this.r=5; this.damage=3; this.life=3.5; this.aoe=80; this.trail=0; }
    update(dt,game){ super.update(dt,game); this.trail+=dt; if(this.trail>0.03){ this.trail=0; const a=Math.atan2(this.vy,this.vx)+Math.PI; const sp=40; const vx=Math.cos(a)*sp*(0.5+Math.random()); const vy=Math.sin(a)*sp*(0.5+Math.random()); game.particles.push(new Particle(this.x,this.y,vx,vy,0.25,'#ffa94d')); } }
    draw(ctx){ ctx.save(); ctx.fillStyle=this.color; ctx.shadowColor=this.color; ctx.shadowBlur=14; ctx.beginPath(); ctx.arc(this.x,this.y,this.r,0,Math.PI*2); ctx.fill(); ctx.restore(); }
  }

  class PowerUp extends Entity { constructor(x,y,kind){ super(x,y); this.kind=kind; this.r=10; this.t=0; }
    update(dt){ this.t+=dt; this.y+=Math.sin(this.t*3)*10*dt; }
    apply(player){ switch(this.kind){ case 'rapid': player.fireCooldownMax=Math.max(0.06, player.fireCooldownMax*0.75); break; case 'spread': player.spread=Math.min(0.5, player.spread+0.08); player.multi=Math.min(5, player.multi+1); break; case 'heal': player.hp=Math.min(player.maxHp, player.hp+20); break; case 'shield': player.shield=Math.min(player.maxShield, player.shield+30); break; } this.alive=false; }
    color(){ return this.kind==='rapid'?'#54e1ff': this.kind==='spread'?'#ff4df0': this.kind==='heal'?'#4dff96':'#ffd24d'; }
    draw(ctx){ const col=this.color(); ctx.save(); ctx.translate(this.x,this.y); ctx.rotate(this.t); ctx.strokeStyle=col; ctx.lineWidth=2; ctx.shadowColor=col; ctx.shadowBlur=10; ctx.beginPath(); for(let i=0;i<6;i++){ const a=(i/6)*TAU; const r=this.r+Math.sin(this.t*3+i)*2; ctx.moveTo(Math.cos(a)*(r-4), Math.sin(a)*(r-4)); ctx.lineTo(Math.cos(a)*(r+4), Math.sin(a)*(r+4)); } ctx.stroke(); ctx.restore(); }
  }

  class Enemy extends Entity { constructor(x,y,kind='chaser'){ super(x,y); this.kind=kind; this.r=kind==='tank'?18:12; this.hp=kind==='tank'?8:(kind==='fast'?2:3); this.speed=kind==='tank'?55:(kind==='fast'?120:85); this.color=kind==='tank'?'#ffd24d':(kind==='fast'?'#ff6b6b':'#ff4df0'); this.t=0; this.reward=kind==='tank'?25:(kind==='fast'?10:12); }
    update(dt,game){ this.t+=dt; const p=game.player; if(!p) return; let dx=p.x-this.x, dy=p.y-this.y; const d=Math.hypot(dx,dy)||1; dx/=d; dy/=d; let spd=this.speed; if(this.kind==='fast') spd+=Math.sin(this.t*6)*20; if(this.kind==='chaser') spd+=Math.sin((this.x+this.y)*0.02)*10; this.vx=dx*spd; this.vy=dy*spd; super.update(dt); this.angle=Math.atan2(dy,dx); this.x=Math.max(0,Math.min(game.w,this.x)); this.y=Math.max(0,Math.min(game.h,this.y)); }
    hit(dmg){ this.hp-=dmg; if(this.hp<=0) this.alive=false; }
    draw(ctx){ ctx.save(); ctx.translate(this.x,this.y); ctx.rotate(this.angle); ctx.strokeStyle=this.color; ctx.lineWidth=2; ctx.shadowColor=this.color; ctx.shadowBlur=12; ctx.beginPath(); ctx.moveTo(this.r,0); ctx.lineTo(-this.r*0.6, this.r*0.7); ctx.lineTo(-this.r*0.6, -this.r*0.7); ctx.closePath(); ctx.stroke(); ctx.restore(); }
  }

  class Player extends Entity { constructor(x,y){ super(x,y); this.r=12; this.speed=200; this.hp=this.maxHp=100; this.shield=0; this.maxShield=60; this.fireCooldown=0; this.fireCooldownMax=0.18; this.multi=1; this.spread=0; this.aim={x:1,y:0}; this.inv=0; this.rocketCooldown=0; this.rocketCooldownMax=1.2; this.rocketAmmo=0; }
    update(dt,game){ const inp=game.input; const mv=inp.getMoveVector(); this.vx=mv.x*this.speed; this.vy=mv.y*this.speed; super.update(dt); this.x=clamp(this.x,0,game.w); this.y=clamp(this.y,0,game.h); this.aim=inp.getAimVector(this.x,this.y); this.fireCooldown-=dt; if(this.fireCooldown<0) this.fireCooldown=0; if(inp.isFiring() && this.fireCooldown===0){ this.shoot(game); this.fireCooldown=this.fireCooldownMax; } this.rocketCooldown-=dt; if(this.rocketCooldown<0) this.rocketCooldown=0; if(inp.isAltFiring() && this.rocketCooldown===0 && this.rocketAmmo>0){ this.shootRocket(game); this.rocketCooldown=this.rocketCooldownMax; this.rocketAmmo=Math.max(0,this.rocketAmmo-1); if(game && game.profile){ game.profile.rocketAmmo=this.rocketAmmo; saveProfile(game.profile); } } if(this.inv>0) this.inv-=dt; }
    shoot(game){ const baseAng=Math.atan2(this.aim.y,this.aim.x); const count=this.multi; const spreadTotal=this.spread*(count-1); for(let i=0;i<count;i++){ const a=baseAng+(i*this.spread - spreadTotal/2); const v=fromAngle(a,420); const b=new Bullet(this.x+Math.cos(a)*(this.r+4), this.y+Math.sin(a)*(this.r+4), v.x, v.y, true, '#54e1ff'); b.damage=1; game.bullets.push(b); }
      if(game && game.net && typeof game.net.emitShoot==='function'){ game.net.emitShoot({ x:this.x, y:this.y, baseAng, count:this.multi, spread:this.spread }); }
      SFX.shoot(); }
    shootRocket(game){ const baseAng=Math.atan2(this.aim.y,this.aim.x); const v=fromAngle(baseAng,260); const b=new RocketBullet(this.x+Math.cos(baseAng)*(this.r+6), this.y+Math.sin(baseAng)*(this.r+6), v.x, v.y, '#ffa94d'); game.bullets.push(b); if(game && game.net && typeof game.net.emitRocket==='function'){ game.net.emitRocket({ x:this.x, y:this.y, a:baseAng }); } if(game.settings.audio) SFX.rocket(); }
    takeDamage(dmg,game){ if(this.inv>0) return; let d=dmg; if(this.shield>0){ const absorb=Math.min(this.shield,d); this.shield-=absorb; d-=absorb; } if(d>0){ this.hp-=d; this.inv=0.2; game.shake=Math.min(1.2, game.shake+0.35); } }
    draw(ctx){ const col=this.inv>0?'#fff':'#54e1ff'; ctx.save(); ctx.translate(this.x,this.y); const a=Math.atan2(this.aim.y,this.aim.x); ctx.rotate(a); ctx.strokeStyle=col; ctx.lineWidth=2; ctx.shadowColor=col; ctx.shadowBlur=16; const r=this.r; ctx.beginPath(); ctx.moveTo(r,0); ctx.lineTo(-r*0.7, r*0.65); ctx.lineTo(-r*0.2, 0); ctx.lineTo(-r*0.7, -r*0.65); ctx.closePath(); ctx.stroke(); if(this.shield>0){ const alpha=0.3+0.4*(this.shield/this.maxShield); ctx.globalAlpha=alpha; ctx.shadowBlur=20; ctx.beginPath(); ctx.arc(0,0,r+6,0,Math.PI*2); ctx.stroke(); } ctx.restore(); }
  }

  // ===== simple net player (remote) =====
  class RemotePlayer extends Entity {
    constructor(id, x, y, color){ super(x,y); this.id=id; this.r=12; this.color=color||'#ffa94d'; this.aim={x:1,y:0}; this.tx=x; this.ty=y; }
    setTarget(x,y){ this.tx=x; this.ty=y; }
    update(dt){ const k=12; this.x+= (this.tx-this.x)*Math.min(1, k*dt); this.y+= (this.ty-this.y)*Math.min(1, k*dt); }
    draw(ctx){ const col=this.color||'#ffa94d'; ctx.save(); ctx.translate(this.x,this.y); const a=Math.atan2(this.aim.y,this.aim.x); ctx.rotate(a); ctx.strokeStyle=col; ctx.lineWidth=2; ctx.shadowColor=col; ctx.shadowBlur=12; const r=this.r; ctx.beginPath(); ctx.moveTo(r,0); ctx.lineTo(-r*0.7, r*0.65); ctx.lineTo(-r*0.2, 0); ctx.lineTo(-r*0.7, -r*0.65); ctx.closePath(); ctx.stroke(); ctx.restore(); }
  }

  // ===== networking (Socket.IO) =====
  class NetClient {
    constructor(game){ this.game=game; this.socket=null; this.id=null; this.color=this.randomColor(); this.accum=0; this.sendInterval=1/15; this.publicId=null; this.room=null; this.name=null; }
    connect(){ if(typeof io==='undefined'){ console.warn('Socket.IO client not found'); return; } this.socket=io();
      this.socket.on('connect', ()=>{ this.id=this.socket.id; this.name=(this.game.profile?.name)||null; this.socket.emit('hello', { color:this.color, name:this.name }); });
      this.socket.on('init', (data)=>{ this.id=data.id; this.publicId=data.publicId??this.publicId; this.room=data.room??this.room; this.game.peers.clear(); const others=data.players||{}; for(const [pid, p] of Object.entries(others)){ if(pid===this.id) continue; this.addPeer(pid, p); } });
      this.socket.on('join', ({ id, color, name })=>{ if(id===this.id) return; this.addPeer(id, { x:this.game.w/2, y:this.game.h/2, color, name }); });
      this.socket.on('leave', ({ id })=>{ this.removePeer(id); });
      this.socket.on('state', ({ id, x, y, aim })=>{ if(id===this.id) return; const peer=this.game.peers.get(id); if(peer){ peer.setTarget(x,y); if(aim) peer.aim=aim; } else { this.addPeer(id, { x, y, color:'#ffa94d', aim }); } });
      this.socket.on('shoot', ({ id, x, y, a, count, spread, color })=>{ if(id===this.id) return; const g=this.game; const r=12; const c=color||'#ffa94d'; const cnt=count||1; const sp=spread||0; const spreadTotal=sp*(cnt-1); for(let i=0;i<cnt;i++){ const ang=a+(i*sp - spreadTotal/2); const v=fromAngle(ang,420); const b=new Bullet(x+Math.cos(ang)*(r+4), y+Math.sin(ang)*(r+4), v.x, v.y, false, c); b.damage=1; g.bullets.push(b); } });
      this.socket.on('rocket', ({ id, x, y, a, color })=>{ if(id===this.id) return; const g=this.game; const c=color||'#ffa94d'; const r=12; const v=fromAngle(a,260); const b=new RocketBullet(x+Math.cos(a)*(r+6), y+Math.sin(a)*(r+6), v.x, v.y, c); g.bullets.push(b); });
      this.socket.on('world', (snap)=>{ const g=this.game; if(!snap||!Array.isArray(snap.enemies)) return; g.score = typeof snap.score==='number'? snap.score : g.score; // rebuild enemies from snapshot
        const map = new Map(g.enemies.map(e=>[e._id,e])); const next=[]; for(const se of snap.enemies){ let e = map.get(se.id); if(!e){ e=new Enemy(se.x,se.y,se.kind); } e.x=se.x; e.y=se.y; e.kind=se.kind; e.hp=se.hp; e._id=se.id; next.push(e); } g.enemies=next; });
      this.socket.on('coins', ({ delta })=>{ const d=Number(delta)||0; if(!d) return; const prof=this.game.profile||{}; prof.coins=(prof.coins||0)+d; this.game.profile=prof; if(typeof saveProfile==='function') saveProfile(prof); });
      this.socket.on('serverFull', ({ publicId })=>{ console.warn('Server full:', publicId); });
      this.socket.on('serverError', ({ error })=>{ console.warn('Server error:', error); });
    }
    update(dt){ if(!this.socket||!this.socket.connected||!this.game.player) return; this.accum+=dt; if(this.accum>=this.sendInterval){ this.accum=0; const p=this.game.player; this.socket.emit('state', { x:p.x, y:p.y, aim:p.aim }); } }
    emitShoot({ x, y, baseAng, count, spread }){ if(!this.socket||!this.socket.connected) return; this.socket.emit('shoot', { x, y, a:baseAng, count, spread, color:this.color }); }
    emitRocket({ x, y, a }){ if(!this.socket||!this.socket.connected) return; this.socket.emit('rocket', { x, y, a, color:this.color }); }
    async fetchServers(){ try{ const r=await fetch('/api/servers'); if(!r.ok) throw new Error('fail'); const j=await r.json(); return j.servers||[]; }catch{ return []; } }
    async fetchRooms(publicId){ try{ const r=await fetch(`/api/rooms?publicId=${encodeURIComponent(publicId)}`); if(!r.ok) throw new Error('fail'); const j=await r.json(); return j.rooms||[]; }catch{ return []; } }
    joinPublic(publicId, name, roomName){ if(!this.socket||!this.socket.connected) return; this.publicId=publicId; this.name=name||this.name; this.socket.emit('joinPublic', { publicId, name:this.name, color:this.color, roomName }); }
    addPeer(id, data){ const rp=new RemotePlayer(id, data.x??this.game.w/2, data.y??this.game.h/2, data.color||'#ffa94d'); if(data.aim) rp.aim=data.aim; this.game.peers.set(id, rp); }
    removePeer(id){ this.game.peers.delete(id); }
    randomColor(){ const colors=['#ffa94d','#ffd43b','#74c0fc','#e599f7','#8ce99a','#63e6be','#ff8787']; return colors[(Math.random()*colors.length)|0]; }
  }

  // ===== UI helpers =====
  const show = el => el.classList.remove('hidden');
  const hide = el => el.classList.add('hidden');
  function loadSettings(){ try{ const s=JSON.parse(localStorage.getItem('neon-arena:settings')||'{}'); return { audio: s.audio??true, shake: s.shake??true, particles: s.particles??'med' }; }catch{ return { audio:true, shake:true, particles:'med' }; } }
  function saveSettings(s){ localStorage.setItem('neon-arena:settings', JSON.stringify(s)); }
  function applySettingsToUI(settings){ const audio=document.getElementById('opt-audio'); const shake=document.getElementById('opt-shake'); const particles=document.getElementById('opt-particles'); if(audio) audio.checked=!!settings.audio; if(shake) shake.checked=!!settings.shake; if(particles) particles.value=settings.particles||'med'; }
  function readSettingsFromUI(){ const audio=document.getElementById('opt-audio'); const shake=document.getElementById('opt-shake'); const particles=document.getElementById('opt-particles'); return { audio: !!audio?.checked, shake: !!shake?.checked, particles: particles?.value||'med' }; }

  function loadProfile(){ try{ const p=JSON.parse(localStorage.getItem('neon-arena:profile')||'{}'); return { name: p.name||'', coins: Number(p.coins||0)||0, rocketAmmo: Number(p.rocketAmmo||0)||0, upgrades: p.upgrades||{} }; }catch{ return { name:'', coins:0, rocketAmmo:0, upgrades:{} }; } }
  function saveProfile(p){ localStorage.setItem('neon-arena:profile', JSON.stringify(p)); }

  // ===== game core =====
  class Game {
    constructor(canvas, input, settings){
      this.canvas=canvas; this.ctx=canvas.getContext('2d'); this.input=input; this.settings={ audio:true, shake:true, particles:'med', ...(settings||{}) };
      setAudioEnabled(!!this.settings.audio);
      this.lastTime=0; this.running=false; this.state='menu'; this.w=0; this.h=0; this.dpr=Math.max(1, window.devicePixelRatio||1);
      this.resize(); window.addEventListener('resize', ()=>this.resize());
      this.player=null; this.bullets=[]; this.enemies=[]; this.particles=[]; this.powerups=[]; this.peers=new Map(); this.net=null; this.profile=loadProfile(); this.score=0; this.high=Number(localStorage.getItem('neon-arena:highscore')||'0')||0; this.waveTime=0; this.spawnTimer=0; this.spawnInterval=1.2; this.time=0; this.shake=0; this.bgTime=0; this.onHud=null; this.onGameOver=null;
    }
    resize(){ const rect=this.canvas.getBoundingClientRect(); const dpr=Math.max(1, window.devicePixelRatio||1); this.dpr=dpr; this.canvas.width=Math.floor(rect.width*dpr); this.canvas.height=Math.floor(rect.height*dpr); this.w=this.canvas.width; this.h=this.canvas.height; this.ctx.setTransform(1,0,0,1,0,0); }
    start(){ this.running=true; this.state='playing'; audioEnsure(); audioResume(); this.resetWorld(); this.lastTime=performance.now(); requestAnimationFrame(t=>this.loop(t)); SFX.start(); }
    pause(){ this.state='paused'; }
    resume(){ if(this.state==='paused'){ this.state='playing'; this.lastTime=performance.now(); requestAnimationFrame(t=>this.loop(t)); } }
    restart(){ this.start(); }
    setSettings(s){ this.settings={...this.settings, ...s}; setAudioEnabled(!!this.settings.audio); }
    resetWorld(){ const cx=this.w/2, cy=this.h/2; this.player=new Player(cx,cy); this.bullets.length=0; this.enemies.length=0; this.particles.length=0; this.powerups.length=0; this.score=0; this.waveTime=0; this.spawnInterval=1.2; this.spawnTimer=0; this.time=0; this.shake=0;
      // apply profile upgrades and ammo
      const up=this.profile?.upgrades||{}; const p=this.player; const rapid=Number(up.rapid||0)||0; const spread=Number(up.spread||0)||0; const shield=Number(up.shield||0)||0; const maxhp=Number(up.maxhp||0)||0;
      if(rapid>0) p.fireCooldownMax = Math.max(0.04, p.fireCooldownMax * Math.pow(0.85, rapid));
      if(spread>0){ p.multi = Math.min(8, p.multi + spread); p.spread = Math.min(0.6, p.spread + 0.08*spread); }
      if(shield>0){ p.maxShield += 20*shield; p.shield = p.maxShield; }
      if(maxhp>0){ p.maxHp += 10*maxhp; p.hp = p.maxHp; }
      p.rocketAmmo = Number(this.profile?.rocketAmmo||0)||0;
    }
    loop(now){ if(!this.running) return; const dt=Math.min(0.033, (now-this.lastTime)/1000); this.lastTime=now; if(this.state==='playing'){ this.update(dt); } this.draw(); if(this.state!=='paused') requestAnimationFrame(t=>this.loop(t)); }
    update(dt){
      this.time += dt;
      this.bgTime += dt;
      this.updatePlayer(dt);
      this.updateEnemies(dt);
      this.updateProjectiles(dt);
      this.updatePowerups(dt);
      this.checkCollisions();
      this.updateParticles(dt);
      this.updatePeers(dt);
      this.updateSpawns(dt);
      this.updateHud();
      this.updateShake(dt);
      this.cleanupEntities();
      this.checkGameOver();
    }
    updatePlayer(dt) { this.player.update(dt, this); }
    updateEnemies(dt) { for (const e of this.enemies) e.update(dt, this); }
    updateProjectiles(dt) { for (const b of this.bullets) b.update(dt, this); }
    updatePowerups(dt) { for (const p of this.powerups) p.update(dt, this); }
    updateParticles(dt) { for (const p of this.particles) p.update(dt, this); }
    updatePeers(dt) { for (const p of this.peers.values()) if (typeof p.update === 'function') p.update(dt); }
    updateSpawns(dt) {
      if (this.net && this.net.room) return;
      this.waveTime += dt;
      this.spawnTimer -= dt;
      const targetInterval = clamp(1.2 - Math.min(0.8, Math.floor(this.waveTime / 10) * 0.1) - (this.waveTime * 0.008), 0.35, 1.2);
      this.spawnInterval = this.spawnInterval * 0.98 + targetInterval * 0.02;
      while (this.spawnTimer <= 0) {
        this.spawnEnemy();
        this.spawnTimer += this.spawnInterval;
      }
    }
    updateHud() { if (this.onHud) this.onHud({ score: (!!(this.net && this.net.room) ? (this.score || 0) : this.score), high: this.high, hp: Math.max(0, Math.round(this.player.hp)), shield: Math.round(this.player.shield), coins: this.profile?.coins || 0, rockets: this.player.rocketAmmo || 0 }); }
    updateShake() { this.shake *= 0.9; if (this.shake < 0.02) this.shake = 0; }
    cleanupEntities() {
      this.enemies = this.enemies.filter(o => o.alive);
      this.bullets = this.bullets.filter(o => o.alive);
      this.powerups = this.powerups.filter(o => o.alive);
      this.particles = this.particles.filter(o => o.alive);
    }
    checkGameOver() { if (this.player.hp <= 0) { this.state = 'over'; this.running = true; this.high = Math.max(this.high, this.score); localStorage.setItem('neon-arena:highscore', String(this.high)); if (this.onGameOver) this.onGameOver({ score: this.score, high: this.high }); } }
    checkCollisions() {
      const isMp = !!(this.net && this.net.room);
      if (isMp) return;

      for (const b of this.bullets) {
        if (!b.friendly || !b.alive) continue;
        for (const e of this.enemies) {
          if (!e.alive) continue;
          const rr = b.r + e.r, rr2 = rr * rr;
          if (dist2(b.x, b.y, e.x, e.y) <= rr2) {
            if (b.aoe) {
              const r2 = b.aoe * b.aoe;
              for (const e2 of this.enemies) {
                if (!e2.alive) continue;
                if (dist2(b.x, b.y, e2.x, e2.y) <= r2) {
                  e2.hit(b.damage);
                  if (!e2.alive) this.onEnemyKilled(e2);
                }
              }
              if (this.settings.audio) SFX.explode();
              this.shake = Math.min(1.2, this.shake + 0.6);
              const count = this.settings.particles === 'high' ? 36 : this.settings.particles === 'med' ? 22 : 12;
              for (let i = 0; i < count; i++) {
                const a = Math.random() * TAU;
                const sp = rnd(50, 220);
                const vx = Math.cos(a) * sp, vy = Math.sin(a) * sp;
                this.particles.push(new Particle(b.x, b.y, vx, vy, rnd(0.3, 0.9), '#ffa94d'));
              }
            } else {
              e.hit(b.damage);
              if (!e.alive) this.onEnemyKilled(e);
            }
            b.alive = false;
            break;
          }
        }
      }

      for (const e of this.enemies) {
        if (!e.alive) continue;
        const rr = this.player.r + e.r, rr2 = rr * rr;
        if (dist2(this.player.x, this.player.y, e.x, e.y) <= rr2) {
          this.player.takeDamage(e.kind === 'tank' ? 24 : 15, this);
          if (this.settings.audio) SFX.hit();
          e.alive = false;
          this.onEnemyKilled(e, true);
        }
      }

      for (const pu of this.powerups) {
        const rr = this.player.r + pu.r, rr2 = rr * rr;
        if (dist2(this.player.x, this.player.y, pu.x, pu.y) <= rr2) {
          pu.apply(this.player);
          if (this.settings.audio) SFX.power();
        }
      }
    }
    onEnemyKilled(e, byTouch = false) { const isMp = !!(this.net && this.net.room); if (!isMp) { this.score += e.reward; if (this.profile) { this.profile.coins = (this.profile.coins || 0) + e.reward; saveProfile(this.profile); } } const count = this.settings.particles === 'high' ? 26 : this.settings.particles === 'med' ? 16 : 8; for (let i = 0; i < count; i++) { const a = Math.random() * TAU; const sp = rnd(30, 160); const vx = Math.cos(a) * sp, vy = Math.sin(a) * sp; this.particles.push(new Particle(e.x, e.y, vx, vy, rnd(0.3, 0.9), e.color)); } if (!byTouch && this.settings.audio) SFX.explode(); if (Math.random() < 0.12) { const kinds = ['rapid', 'spread', 'heal', 'shield']; const kind = kinds[(Math.random() * kinds.length) | 0]; this.powerups.push(new PowerUp(e.x, e.y, kind)); } }
    spawnEnemy() { const margin = 24; const side = rndi(0, 3); let x = 0, y = 0; if (side === 0) { x = rnd(0, this.w); y = -margin; } if (side === 1) { x = this.w + margin; y = rnd(0, this.h); } if (side === 2) { x = rnd(0, this.w); y = this.h + margin; } if (side === 3) { x = -margin; y = rnd(0, this.h); } const t = this.waveTime; let kind = 'chaser'; const r = Math.random(); if (t > 8 && r < 0.25) kind = 'fast'; if (t > 20 && r < 0.42) kind = 'fast'; if (t > 30 && r < 0.16) kind = 'tank'; const e = new Enemy(x, y, kind); this.enemies.push(e); }
    drawBackground(ctx) { const w = this.w, h = this.h; ctx.save(); ctx.globalAlpha = 0.8; const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0d1320'); g.addColorStop(1, '#0a0f17'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); ctx.restore(); ctx.save(); ctx.strokeStyle = 'rgba(84,225,255,0.08)'; const t = this.bgTime * 20; const step = 36; ctx.translate((t % step), (t % step)); for (let x = -step; x < w + step; x += step) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); } for (let y = -step; y < h + step; y += step) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); } ctx.restore(); }
    draw(){ const ctx=this.ctx; const w=this.w, h=this.h; ctx.save(); ctx.setTransform(1,0,0,1,0,0); this.drawBackground(ctx); if(this.settings.shake && this.shake>0){ const s=this.shake; ctx.translate((Math.random()-0.5)*8*s,(Math.random()-0.5)*8*s); }
      for(const pu of this.powerups) pu.draw(ctx); for(const b of this.bullets) b.draw(ctx); for(const e of this.enemies) e.draw(ctx); for(const pa of this.particles) pa.draw(ctx); for(const peer of this.peers.values()) peer.draw(ctx); this.player.draw(ctx);
      const hpPct=Math.max(0,this.player.hp/this.player.maxHp); const shPct=Math.max(0,this.player.shield/this.player.maxShield); const barW=180, barH=10, pad=8; const x0=10, y0=h-10-(barH*2+pad); ctx.save(); ctx.fillStyle='rgba(255,255,255,0.08)'; ctx.fillRect(x0,y0,barW,barH); ctx.fillStyle='#ff6b6b'; ctx.fillRect(x0,y0,barW*hpPct,barH); ctx.fillStyle='rgba(255,255,255,0.08)'; ctx.fillRect(x0,y0+barH+pad,barW,barH); ctx.fillStyle='#54e1ff'; ctx.fillRect(x0,y0+barH+pad,barW*shPct,barH); ctx.restore();
      ctx.restore();
    }
  }

  // ===== boot =====
  function boot(){
    const canvas=document.getElementById('game');
    const hudScore=document.getElementById('hud-score');
    const hudHigh=document.getElementById('hud-high');
    const hudHp=document.getElementById('hud-hp');
    const menu=document.getElementById('menu');
    const pause=document.getElementById('pause');
    const over=document.getElementById('gameover');
    const finalScore=document.getElementById('final-score');
    const btnStart=document.getElementById('btn-sp');
    const btnMp=document.getElementById('btn-mp');
    const btnShop=document.getElementById('btn-shop');
    const btnSettings=document.getElementById('btn-settings');
    const btnSettings2=document.getElementById('btn-settings-2');
    const btnSettings3=document.getElementById('btn-settings-3');
    const btnSettingsClose=document.getElementById('btn-settings-close');
    const btnPause=document.getElementById('btn-pause');
    const btnResume=document.getElementById('btn-resume');
    const btnRestart=document.getElementById('btn-restart');
    const btnAgain=document.getElementById('btn-again');
    const settingsPanel=document.getElementById('settings');
    const loginPanel=document.getElementById('login');
    const loginName=document.getElementById('login-name');
    const btnLoginGo=document.getElementById('btn-login-go');
    const btnLoginCancel=document.getElementById('btn-login-cancel');
    const serversPanel=document.getElementById('servers');
    const serversList=document.getElementById('servers-list');
    const btnServersRefresh=document.getElementById('btn-servers-refresh');
    const btnServersClose=document.getElementById('btn-servers-close');
    const roomsPanel=document.getElementById('rooms');
    const roomsList=document.getElementById('rooms-list');
    const btnRoomAuto=document.getElementById('btn-room-auto');
    const btnRoomNew=document.getElementById('btn-room-new');
    const btnRoomsBack=document.getElementById('btn-rooms-back');
    const shopPanel=document.getElementById('shop');
    const shopCoins=document.getElementById('shop-coins');
    const shopItems=document.getElementById('shop-items');
    const btnShopClose=document.getElementById('btn-shop-close');

    const settings=loadSettings();
    applySettingsToUI(settings);

    const input=new Input(canvas);
    const game=new Game(canvas,input,settings);
    const profile=game.profile||loadProfile(); game.profile=profile; if(loginName) loginName.value=profile.name||'';
    const net=new NetClient(game); game.net=net; net.connect();

    function fitCanvas(){ canvas.style.width='100%'; canvas.style.height='100%'; game.resize(); }
    fitCanvas();

    game.onHud=({score,high,hp,shield,coins,rockets})=>{ hudScore.textContent=`Score: ${score}`; hudHigh.textContent=`High: ${high}`; hudHp.textContent=`HP: ${hp}${shield>0?`  (+${shield})`:''}`; const hc=document.getElementById('hud-coins'); if(hc) hc.textContent=`Coins: ${coins??0}`; const hr=document.getElementById('hud-rockets'); if(hr) hr.textContent=`Rockets: ${rockets??0}`; };
    game.onGameOver=({score,high})=>{ finalScore.textContent=`Score: ${score}  •  High: ${high}`; show(over); hide(pause); hide(menu); };

    btnStart.addEventListener('click', ()=>{ hide(menu); hide(settingsPanel); hide(loginPanel); hide(serversPanel); hide(shopPanel); audioEnsure(); audioResume(); game.start(); });
    btnMp?.addEventListener('click', ()=>{ hide(settingsPanel); hide(over); if(loginName) loginName.value=game.profile?.name||''; show(loginPanel); });
    btnSettings.addEventListener('click', ()=>{ applySettingsToUI(settings); show(settingsPanel); });
    btnSettings2.addEventListener('click', ()=>{ applySettingsToUI(settings); hide(pause); show(settingsPanel); });
    btnSettings3.addEventListener('click', ()=>{ applySettingsToUI(settings); hide(over); show(settingsPanel); });
    btnSettingsClose.addEventListener('click', ()=>{ const s=readSettingsFromUI(); Object.assign(settings,s); saveSettings(settings); game.setSettings(settings); hide(settingsPanel); });
    btnLoginCancel?.addEventListener('click', ()=>{ hide(loginPanel); });
    btnLoginGo?.addEventListener('click', async()=>{ const name=(loginName?.value||'').trim(); if(name.length<3){ alert('Nama minimal 3 karakter'); return; } game.profile.name=name; saveProfile(game.profile); hide(loginPanel); show(serversPanel); renderServers(); });
    btnServersClose?.addEventListener('click', ()=>{ hide(serversPanel); show(menu); });
    btnServersRefresh?.addEventListener('click', ()=> renderServers());
    btnRoomsBack?.addEventListener('click', ()=>{ hide(roomsPanel); show(serversPanel); });
    btnRoomAuto?.addEventListener('click', ()=>{ if(!game._selServer) return; game.net.joinPublic(game._selServer, game.profile?.name||''); hide(roomsPanel); hide(serversPanel); hide(menu); audioEnsure(); audioResume(); game.start(); });
    btnRoomNew?.addEventListener('click', ()=>{ if(!game._selServer) return; const rn='__new__'; game.net.joinPublic(game._selServer, game.profile?.name||'', rn); hide(roomsPanel); hide(serversPanel); hide(menu); audioEnsure(); audioResume(); game.start(); });
    btnShop?.addEventListener('click', ()=>{ updateShopUI(); hide(over); hide(settingsPanel); show(shopPanel); });
    btnShopClose?.addEventListener('click', ()=>{ hide(shopPanel); show(menu); });
    shopItems?.addEventListener('click', (e)=>{ const t=e.target; if(!(t instanceof HTMLElement)) return; if(!t.classList.contains('buy')) return; const item=t.getAttribute('data-item'); const cost=Number(t.getAttribute('data-cost')||'0'); const prof=game.profile; if((prof.coins||0)<cost){ alert('Coins tidak cukup'); return; } prof.coins=(prof.coins||0)-cost; if(item==='rocket3'){ prof.rocketAmmo=(prof.rocketAmmo||0)+3; } else { prof.upgrades=prof.upgrades||{}; prof.upgrades[item]=(prof.upgrades[item]||0)+1; } saveProfile(prof); updateShopUI(); });
    btnPause.addEventListener('click', ()=>{ game.pause(); show(pause); });
    btnResume.addEventListener('click', ()=>{ hide(pause); game.resume(); });
    btnRestart.addEventListener('click', ()=>{ hide(pause); hide(over); hide(menu); game.restart(); });
    btnAgain.addEventListener('click', ()=>{ hide(over); game.restart(); });

    window.addEventListener('keydown', e=>{ if(e.key==='p'||e.key==='P'){ if(game.state==='playing'){ game.pause(); show(pause); } else if(game.state==='paused'){ hide(pause); game.resume(); } } });

    async function renderServers(){ if(!serversList) return; serversList.innerHTML='Loading...'; const list=await game.net.fetchServers(); if(list.length===0){ serversList.innerHTML='Gagal memuat daftar server'; return; } serversList.innerHTML=''; list.forEach(s=>{ const btn=document.createElement('button'); btn.className='btn'; btn.textContent=`Server ${s.id} — ${s.players}/${s.capacity} ${s.full?'(FULL)':''}`; btn.disabled=!!s.full; btn.addEventListener('click', ()=>{ game._selServer=s.id; hide(serversPanel); show(roomsPanel); renderRooms(s.id); }); serversList.appendChild(btn); }); }
    async function renderRooms(pid){ if(!roomsList) return; roomsList.innerHTML='Loading rooms...'; const rooms=await game.net.fetchRooms(pid); roomsList.innerHTML=''; if(rooms.length===0){ roomsList.textContent='Belum ada room. Klik "Buat Room Baru" atau "Auto Join".'; return; } rooms.forEach(r=>{ const btn=document.createElement('button'); btn.className='btn'; btn.textContent=`${r.name} — ${r.count}/${r.capacity}`; btn.disabled=r.count>=r.capacity; btn.addEventListener('click', ()=>{ game.net.joinPublic(pid, game.profile?.name||'', r.name); hide(roomsPanel); hide(menu); audioEnsure(); audioResume(); game.start(); }); roomsList.appendChild(btn); }); }
    function updateShopUI(){ if(shopCoins) shopCoins.textContent=`Coins: ${game.profile?.coins||0}`; const hc=document.getElementById('hud-coins'); if(hc) hc.textContent=`Coins: ${game.profile?.coins||0}`; const hr=document.getElementById('hud-rockets'); if(hr) hr.textContent=`Rockets: ${game.profile?.rocketAmmo||0}`; }

    show(menu);
  }

  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
