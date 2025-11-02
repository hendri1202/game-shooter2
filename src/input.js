export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.mouse = { x: 0, y: 0, down: false, has: false };
    this.touches = new Map();
    this.leftTouchId = null;
    this.rightTouchId = null;
    this.leftOrigin = null;
    this.rightOrigin = null;

    window.addEventListener('keydown', e => {
      if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key)) e.preventDefault();
      this.keys.add(e.key);
    });
    window.addEventListener('keyup', e => this.keys.delete(e.key));

    canvas.addEventListener('mousemove', e => {
      const rect = canvas.getBoundingClientRect();
      this.mouse.x = (e.clientX - rect.left) * (canvas.width / rect.width);
      this.mouse.y = (e.clientY - rect.top) * (canvas.height / rect.height);
      this.mouse.has = true;
    });
    canvas.addEventListener('mousedown', () => { this.mouse.down = true; });
    window.addEventListener('mouseup', () => { this.mouse.down = false; });

    canvas.addEventListener('touchstart', e => this.onTouchStart(e), { passive: false });
    canvas.addEventListener('touchmove', e => this.onTouchMove(e), { passive: false });
    canvas.addEventListener('touchend', e => this.onTouchEnd(e), { passive: false });
    canvas.addEventListener('touchcancel', e => this.onTouchEnd(e), { passive: false });
  }

  onTouchStart(e) {
    e.preventDefault();
    const rect = this.canvas.getBoundingClientRect();
    for (const t of Array.from(e.changedTouches)) {
      const x = (t.clientX - rect.left) * (this.canvas.width / rect.width);
      const y = (t.clientY - rect.top) * (this.canvas.height / rect.height);
      this.touches.set(t.identifier, { x, y, startX: x, startY: y });
    }
    this.assignTouchRoles();
  }
  onTouchMove(e) {
    e.preventDefault();
    const rect = this.canvas.getBoundingClientRect();
    for (const t of Array.from(e.changedTouches)) {
      if (!this.touches.has(t.identifier)) continue;
      const x = (t.clientX - rect.left) * (this.canvas.width / rect.width);
      const y = (t.clientY - rect.top) * (this.canvas.height / rect.height);
      const obj = this.touches.get(t.identifier);
      obj.x = x; obj.y = y;
    }
  }
  onTouchEnd(e) {
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      this.touches.delete(t.identifier);
      if (this.leftTouchId === t.identifier) this.leftTouchId = null;
      if (this.rightTouchId === t.identifier) this.rightTouchId = null;
    }
    this.assignTouchRoles();
  }

  assignTouchRoles() {
    if (this.touches.size === 0) {
      this.leftTouchId = this.rightTouchId = null;
      return;
    }
    const entries = Array.from(this.touches.entries());
    // Left-most touch is movement; right-most is aim
    entries.sort((a,b)=>a[1].x - b[1].x);
    const left = entries[0];
    const right = entries[entries.length-1];
    this.leftTouchId = left?.[0] ?? null;
    this.rightTouchId = entries.length > 1 ? right?.[0] ?? null : null;
  }

  isKeyDown(...names) { return names.some(n => this.keys.has(n)); }

  getMoveVector() {
    // Desktop
    let x = 0, y = 0;
    if (this.isKeyDown('a','A','ArrowLeft')) x -= 1;
    if (this.isKeyDown('d','D','ArrowRight')) x += 1;
    if (this.isKeyDown('w','W','ArrowUp')) y -= 1;
    if (this.isKeyDown('s','S','ArrowDown')) y += 1;

    // Mobile: left touch acts as joystick
    if (this.leftTouchId != null && this.touches.has(this.leftTouchId)) {
      const t = this.touches.get(this.leftTouchId);
      const dx = t.x - t.startX; const dy = t.y - t.startY;
      const L = Math.hypot(dx, dy);
      const max = 60;
      if (L > 4) {
        x = dx / Math.max(L, 0.0001);
        y = dy / Math.max(L, 0.0001);
      }
    }
    const L = Math.hypot(x, y);
    if (L > 1e-5) { x /= L; y /= L; }
    return { x, y };
  }

  getAimVector(px, py) {
    // Desktop: aim to mouse if present
    if (this.mouse.has) {
      const dx = this.mouse.x - px, dy = this.mouse.y - py;
      const L = Math.hypot(dx, dy);
      if (L > 1e-5) return { x: dx / L, y: dy / L };
    }
    // Mobile: right touch aims; if none, use movement as aim
    if (this.rightTouchId != null && this.touches.has(this.rightTouchId)) {
      const t = this.touches.get(this.rightTouchId);
      const dx = t.x - px, dy = t.y - py; const L = Math.hypot(dx, dy);
      if (L > 8) return { x: dx / L, y: dy / L };
    }
    const mv = this.getMoveVector();
    if (Math.hypot(mv.x, mv.y) > 0.1) return mv;
    return { x: 1, y: 0 }; // default aim
  }

  isFiring() {
    if (this.mouse.down) return true;
    if (this.isKeyDown(' ')) return true;
    // Mobile: if there is any right touch, auto fire
    if (this.rightTouchId != null) return true;
    // If moving on mobile, also auto fire a bit
    if (this.touches.size > 0) return true;
    return false;
  }
}

