import { Entity } from "./entity.js";
import { TAU } from "../util.js";

export class PowerUp extends Entity {
  constructor(x, y, kind) {
    super(x, y);
    this.kind = kind; // 'rapid' | 'spread' | 'heal' | 'shield'
    this.r = 10; this.t = 0;
  }
  update(dt, game) {
    this.t += dt;
    this.y += Math.sin(this.t * 3) * 10 * dt;
  }
  apply(player) {
    switch (this.kind) {
      case 'rapid': player.fireCooldownMax = Math.max(0.06, player.fireCooldownMax * 0.75); break;
      case 'spread': player.spread = Math.min(0.5, player.spread + 0.08); player.multi = Math.min(5, player.multi + 1); break;
      case 'heal': player.hp = Math.min(player.maxHp, player.hp + 20); break;
      case 'shield': player.shield = Math.min(player.maxShield, player.shield + 30); break;
    }
    this.alive = false;
  }
  color() {
    return this.kind === 'rapid' ? '#54e1ff'
      : this.kind === 'spread' ? '#ff4df0'
      : this.kind === 'heal' ? '#4dff96' : '#ffd24d';
  }
  draw(ctx) {
    const col = this.color();
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.t);
    ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.shadowColor = col; ctx.shadowBlur = 10;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      const r = this.r + Math.sin(this.t * 3 + i) * 2;
      ctx.moveTo(Math.cos(a) * (r - 4), Math.sin(a) * (r - 4));
      ctx.lineTo(Math.cos(a) * (r + 4), Math.sin(a) * (r + 4));
    }
    ctx.stroke();
    ctx.restore();
  }
}

