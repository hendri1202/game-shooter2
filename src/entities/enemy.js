import { Entity } from "./entity.js";
import { TAU, rnd, dist2, fromAngle } from "../util.js";

export class Enemy extends Entity {
  constructor(x, y, kind = 'chaser') {
    super(x, y);
    this.kind = kind; // 'chaser' | 'fast' | 'tank'
    this.r = kind === 'tank' ? 18 : 12;
    this.hp = kind === 'tank' ? 8 : (kind === 'fast' ? 2 : 3);
    this.speed = kind === 'tank' ? 55 : (kind === 'fast' ? 120 : 85);
    this.color = kind === 'tank' ? '#ffd24d' : (kind === 'fast' ? '#ff6b6b' : '#ff4df0');
    this.t = 0;
    this.reward = kind === 'tank' ? 25 : (kind === 'fast' ? 10 : 12);
  }
  update(dt, game) {
    this.t += dt;
    const p = game.player;
    if (!p) return;
    let dx = p.x - this.x, dy = p.y - this.y;
    const d = Math.hypot(dx, dy) || 1;
    dx /= d; dy /= d;
    let spd = this.speed;
    if (this.kind === 'fast') spd += Math.sin(this.t * 6) * 20;
    if (this.kind === 'chaser') spd += Math.sin((this.x + this.y) * 0.02) * 10;
    this.vx = dx * spd; this.vy = dy * spd;
    super.update(dt, game);
    this.angle = Math.atan2(dy, dx);
    // Keep inside bounds
    this.x = Math.max(0, Math.min(game.w, this.x));
    this.y = Math.max(0, Math.min(game.h, this.y));
  }
  hit(dmg) {
    this.hp -= dmg;
    if (this.hp <= 0) this.alive = false;
  }
  draw(ctx) {
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.angle);
    ctx.strokeStyle = this.color; ctx.lineWidth = 2; ctx.shadowColor = this.color; ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(this.r, 0);
    ctx.lineTo(-this.r * 0.6, this.r * 0.7);
    ctx.lineTo(-this.r * 0.6, -this.r * 0.7);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }
}

