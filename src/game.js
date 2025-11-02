import { Player } from "./entities/player.js";
import { Enemy } from "./entities/enemy.js";
import { Bullet } from "./entities/bullet.js";
import { Particle } from "./entities/particle.js";
import { PowerUp } from "./entities/powerup.js";
import { clamp, rnd, rndi, dist2, TAU } from "./util.js";
import { SFX, resume as resumeAudio, setAudioEnabled } from "./audio.js";

export class Game {
  constructor(canvas, input, settings) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.input = input;
    this.settings = { audio:true, shake:true, particles:'med', ...(settings||{}) };
    setAudioEnabled(!!this.settings.audio);

    this.lastTime = 0; this.acc = 0; this.running = false; this.state = 'menu';
    this.w = 0; this.h = 0; this.dpr = Math.max(1, (window.devicePixelRatio||1));
    this.resize();
    window.addEventListener('resize', () => this.resize());

    this.player = null;
    this.bullets = [];
    this.enemies = [];
    this.particles = [];
    this.powerups = [];
    this.score = 0;
    this.high = Number(localStorage.getItem('neon-arena:highscore')||'0') || 0;
    this.waveTime = 0; this.spawnTimer = 0; this.spawnInterval = 1.2; this.time = 0;
    this.shake = 0; this.bgTime = 0;
    this.onHud = null; this.onGameOver = null;
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.max(1, window.devicePixelRatio||1);
    this.dpr = dpr;
    this.canvas.width = Math.floor(rect.width * dpr);
    this.canvas.height = Math.floor(rect.height * dpr);
    this.w = this.canvas.width;
    this.h = this.canvas.height;
    this.ctx.setTransform(1,0,0,1,0,0);
  }

  start() {
    this.running = true; this.state = 'playing';
    resumeAudio();
    this.resetWorld();
    this.lastTime = performance.now();
    requestAnimationFrame((t)=>this.loop(t));
    SFX.start();
  }
  pause() { this.state = 'paused'; }
  resume() { if (this.state==='paused'){ this.state='playing'; this.lastTime=performance.now(); requestAnimationFrame((t)=>this.loop(t)); } }
  restart() { this.start(); }

  setSettings(s) { this.settings = { ...this.settings, ...s }; setAudioEnabled(!!this.settings.audio); }

  resetWorld() {
    const cx = this.w/2, cy = this.h/2;
    this.player = new Player(cx, cy);
    this.bullets.length = 0; this.enemies.length = 0; this.particles.length = 0; this.powerups.length = 0;
    this.score = 0; this.waveTime = 0; this.spawnInterval = 1.2; this.spawnTimer = 0; this.time = 0; this.shake = 0;
  }

  loop(now) {
    if (!this.running) return;
    const dt = Math.min(0.033, (now - this.lastTime) / 1000);
    this.lastTime = now;
    if (this.state === 'playing') {
      this.update(dt);
    }
    this.draw();
    if (this.state !== 'paused') requestAnimationFrame((t)=>this.loop(t));
  }

  update(dt) {
    this.time += dt; this.bgTime += dt;
    const p = this.player;
    p.update(dt, this);

    // Spawning difficulty curve
    this.waveTime += dt; this.spawnTimer -= dt;
    const targetInterval = clamp(1.2 - Math.min(0.8, Math.floor(this.waveTime/10)*0.1) - (this.waveTime*0.008), 0.35, 1.2);
    this.spawnInterval = this.spawnInterval*0.98 + targetInterval*0.02;
    while (this.spawnTimer <= 0) {
      this.spawnEnemy();
      this.spawnTimer += this.spawnInterval;
    }

    // Update enemies
    for (const e of this.enemies) e.update(dt, this);
    // Update bullets
    for (const b of this.bullets) b.update(dt, this);
    for (const pu of this.powerups) pu.update(dt, this);
    for (const pa of this.particles) pa.update(dt, this);

    // Collisions: bullets vs enemies
    for (const b of this.bullets) {
      if (!b.friendly || !b.alive) continue;
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const rr = (b.r + e.r); const rr2 = rr*rr;
        if (dist2(b.x, b.y, e.x, e.y) <= rr2) {
          e.hit(b.damage); b.alive = false; if (!e.alive) this.onEnemyKilled(e);
          break;
        }
      }
    }

    // Player vs enemies (touch damage)
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const rr = (this.player.r + e.r); const rr2 = rr*rr;
      if (dist2(this.player.x, this.player.y, e.x, e.y) <= rr2) {
        this.player.takeDamage(e.kind==='tank'? 24 : 15, this);
        if (this.settings.audio) SFX.hit();
        e.alive = false; this.onEnemyKilled(e, true);
      }
    }

    // Player vs powerups
    for (const pu of this.powerups) {
      const rr = (this.player.r + pu.r), rr2 = rr*rr;
      if (dist2(this.player.x, this.player.y, pu.x, pu.y) <= rr2) {
        pu.apply(this.player); if (this.settings.audio) SFX.power();
      }
    }

    // Cleanup
    this.enemies = this.enemies.filter(o=>o.alive);
    this.bullets = this.bullets.filter(o=>o.alive);
    this.powerups = this.powerups.filter(o=>o.alive);
    this.particles = this.particles.filter(o=>o.alive);

    // Shake decay
    this.shake *= 0.9; if (this.shake < 0.02) this.shake = 0;

    // HUD update
    if (this.onHud) this.onHud({ score: this.score, high: this.high, hp: Math.max(0, Math.round(this.player.hp)), shield: Math.round(this.player.shield) });

    // Game over
    if (this.player.hp <= 0) {
      this.state = 'over';
      this.running = true; // keep drawing one more time
      this.high = Math.max(this.high, this.score);
      localStorage.setItem('neon-arena:highscore', String(this.high));
      if (this.onGameOver) this.onGameOver({ score: this.score, high: this.high });
    }
  }

  onEnemyKilled(e, byTouch = false) {
    this.score += e.reward;
    // Particles on death
    const count = this.settings.particles==='high'? 26 : this.settings.particles==='med'? 16 : 8;
    for (let i=0;i<count;i++){
      const a = Math.random()*TAU; const sp = rnd(30, 160);
      const vx = Math.cos(a)*sp, vy = Math.sin(a)*sp;
      this.particles.push(new Particle(e.x, e.y, vx, vy, rnd(0.3,0.9), e.color));
    }
    if (!byTouch && this.settings.audio) SFX.explode();
    // Chance to drop powerup
    if (Math.random() < 0.12) {
      const kinds = ['rapid','spread','heal','shield'];
      const kind = kinds[(Math.random()*kinds.length)|0];
      this.powerups.push(new PowerUp(e.x, e.y, kind));
    }
  }

  spawnEnemy() {
    const margin = 24;
    const side = rndi(0,3); // 0 top, 1 right, 2 bottom, 3 left
    let x = 0, y = 0;
    if (side===0){ x = rnd(0, this.w); y = -margin; }
    if (side===1){ x = this.w + margin; y = rnd(0, this.h); }
    if (side===2){ x = rnd(0, this.w); y = this.h + margin; }
    if (side===3){ x = -margin; y = rnd(0, this.h); }
    // Difficulty weights
    const t = this.waveTime;
    let kind = 'chaser';
    const r = Math.random();
    if (t > 8 && r < 0.25) kind = 'fast';
    if (t > 20 && r < 0.42) kind = 'fast';
    if (t > 30 && r < 0.16) kind = 'tank';
    const e = new Enemy(x, y, kind);
    this.enemies.push(e);
  }

  drawBackground(ctx) {
    const w = this.w, h = this.h;
    // subtle animated grid
    ctx.save();
    ctx.globalAlpha = 0.8;
    const g = ctx.createLinearGradient(0,0,0,h);
    g.addColorStop(0,'#0d1320'); g.addColorStop(1,'#0a0f17');
    ctx.fillStyle = g; ctx.fillRect(0,0,w,h);
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = 'rgba(84,225,255,0.08)';
    const t = this.bgTime * 20;
    const step = 36;
    ctx.translate((t % step), (t % step));
    for (let x=-step; x<w+step; x+=step) {
      ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,h); ctx.stroke();
    }
    for (let y=-step; y<h+step; y+=step) {
      ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(w,y); ctx.stroke();
    }
    ctx.restore();
  }

  draw() {
    const ctx = this.ctx;
    const w = this.w, h = this.h;
    ctx.save();
    ctx.setTransform(1,0,0,1,0,0);
    this.drawBackground(ctx);

    // Apply screen shake
    if (this.settings.shake && this.shake>0){
      const s = this.shake; ctx.translate((Math.random()-0.5)*8*s,(Math.random()-0.5)*8*s);
    }

    // Draw powerups, bullets, particles, enemies, player
    for (const pu of this.powerups) pu.draw(ctx);
    for (const b of this.bullets) b.draw(ctx);
    for (const e of this.enemies) e.draw(ctx);
    for (const pa of this.particles) pa.draw(ctx);
    this.player.draw(ctx);

    // HUD small bars (HP/Shield) bottom-left
    const hpPct = Math.max(0, this.player.hp/this.player.maxHp);
    const shPct = Math.max(0, this.player.shield/this.player.maxShield);
    const barW = 180, barH = 10, pad = 8;
    const x0 = 10, y0 = h - 10 - (barH*2 + pad);
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(x0, y0, barW, barH);
    ctx.fillStyle = '#ff6b6b'; ctx.fillRect(x0, y0, barW*hpPct, barH);
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(x0, y0+barH+pad, barW, barH);
    ctx.fillStyle = '#54e1ff'; ctx.fillRect(x0, y0+barH+pad, barW*shPct, barH);
    ctx.restore();

    ctx.restore();
  }
}
