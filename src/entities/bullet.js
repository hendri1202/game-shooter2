import { Entity } from "./entity.js";

export class Bullet extends Entity {
  constructor(x, y, vx, vy, friendly = true, color = '#54e1ff') {
    super(x, y);
    this.vx = vx; this.vy = vy; this.r = 3.2;
    this.friendly = friendly; this.color = color; this.damage = 1;
    this.life = 2.0;
  }
  update(dt, game) {
    super.update(dt, game);
    this.life -= dt; if (this.life <= 0) this.alive = false;
    // Out of bounds
    if (this.x < -10 || this.y < -10 || this.x > game.w + 10 || this.y > game.h + 10) this.alive = false;
  }
  draw(ctx) {
    ctx.save();
    ctx.fillStyle = this.color;
    ctx.shadowColor = this.color; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

