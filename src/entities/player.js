import { Entity } from "./entity.js";
import { Bullet } from "./bullet.js";
import { fromAngle, clamp } from "../util.js";
import { SFX } from "../audio.js";

export class Player extends Entity {
  constructor(x, y) {
    super(x, y);
    this.r = 12; this.speed = 200;
    this.hp = this.maxHp = 100;
    this.shield = 0; this.maxShield = 60;
    this.fireCooldown = 0; this.fireCooldownMax = 0.18; // lower is faster
    this.multi = 1; // bullets per shot
    this.spread = 0; // radians each side
    this.aim = { x: 1, y: 0 };
    this.inv = 0; // i-frames after hit
  }
  update(dt, game) {
    const inp = game.input;
    const mv = inp.getMoveVector();
    this.vx = mv.x * this.speed; this.vy = mv.y * this.speed;
    super.update(dt, game);
    // Bounds
    this.x = clamp(this.x, 0, game.w);
    this.y = clamp(this.y, 0, game.h);

    // Aim + fire
    this.aim = inp.getAimVector(this.x, this.y);
    this.fireCooldown -= dt; if (this.fireCooldown < 0) this.fireCooldown = 0;
    if (inp.isFiring() && this.fireCooldown === 0) {
      this.shoot(game);
      this.fireCooldown = this.fireCooldownMax;
    }
    if (this.inv > 0) this.inv -= dt;
  }
  shoot(game) {
    const baseAng = Math.atan2(this.aim.y, this.aim.x);
    const count = this.multi;
    const spreadTotal = this.spread * (count - 1);
    for (let i = 0; i < count; i++) {
      const a = baseAng + (i * this.spread - spreadTotal / 2);
      const v = fromAngle(a, 420);
      const b = new Bullet(this.x + Math.cos(a) * (this.r + 4), this.y + Math.sin(a) * (this.r + 4), v.x, v.y, true, '#54e1ff');
      b.damage = 1;
      game.bullets.push(b);
    }
    SFX.shoot();
  }
  takeDamage(dmg, game) {
    if (this.inv > 0) return;
    let d = dmg;
    if (this.shield > 0) {
      const absorb = Math.min(this.shield, d);
      this.shield -= absorb; d -= absorb;
    }
    if (d > 0) {
      this.hp -= d; this.inv = 0.2;
      game.shake = Math.min(1.2, game.shake + 0.35);
    }
  }
  draw(ctx) {
    const col = this.inv > 0 ? '#fff' : '#54e1ff';
    ctx.save();
    ctx.translate(this.x, this.y);
    const a = Math.atan2(this.aim.y, this.aim.x);
    ctx.rotate(a);
    ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.shadowColor = col; ctx.shadowBlur = 16;
    const r = this.r;
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.lineTo(-r * 0.7, r * 0.65);
    ctx.lineTo(-r * 0.2, 0);
    ctx.lineTo(-r * 0.7, -r * 0.65);
    ctx.closePath();
    ctx.stroke();
    if (this.shield > 0) {
      const alpha = 0.3 + 0.4 * (this.shield / this.maxShield);
      ctx.globalAlpha = alpha; ctx.shadowBlur = 20; ctx.beginPath(); ctx.arc(0, 0, r + 6, 0, Math.PI*2); ctx.stroke();
    }
    ctx.restore();
  }
}

