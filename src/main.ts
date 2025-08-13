import Phaser from 'phaser';

// Player emoji (change if you want): 🐱 🐶 🐼 🦝 🦊 🐯
const PLAYER_EMOJI = '🦊';

// -------- Types --------
type CircleOb = {
  node: Phaser.GameObjects.Arc;  // obstacle circle
  vx: number;
  r: number;
  baseY: number;
  t: number; amp: number; freq: number; // tiny bob so it feels alive
};

type Coin = {
  dot: Phaser.GameObjects.Arc;
  ring: Phaser.GameObjects.Arc;
  label: Phaser.GameObjects.Text;
  vx: number;
  baseY: number;
  t: number; amp: number; freq: number;
  r: number;
};

class GameScene extends Phaser.Scene {
  // background image
  private bg!: Phaser.GameObjects.Image;

  // player
  private player!: Phaser.GameObjects.Text;
  private playerR = 22;

  // input
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd!: any;
  private speed = 360;
  private moveDX = 0;
  private moveDY = 0;

  // dash
  private dashActive = false;
  private dashDir = new Phaser.Math.Vector2(0, 0);
  private dashMs = 180;
  private dashSpeed = 900;
  private dashCooldownMs = 800;
  private dashTimer = 0;
  private dashCooldownTimer = 0;

  // HUD
  private score = 0; // coins-only scoring
  private scoreText!: Phaser.GameObjects.Text;
  private mult = 1;
  private multText!: Phaser.GameObjects.Text;
  private multDecayMs = 2500;
  private sinceLastCoin = 0;
  private dashBarBg!: Phaser.GameObjects.Rectangle;
  private dashBarFill!: Phaser.GameObjects.Rectangle;

  // state
  private running = true;
  private paused = false;
  private runTimeMs = 0;

  // spawners
  private circles: CircleOb[] = [];
  private coins: Coin[] = [];
  private lastCircleSpawn = 0;
  private lastCoinSpawn = 0;
  private spawnCircleEveryMs = 1000;
  private spawnCoinEveryMs = 900;

  // layout
  private topSafe = 80;   // small HUD margin; set to 0 if you want truly everywhere
  private bottomSafe = 24;
  private leftSafe = 16;
  private rightSafe = 16;

  // touch
  private touchActive = false;
  private touchId: number | null = null;
  private touchStartX = 0;
  private touchStartY = 0;
  private lastTapAt = 0;

  preload(){
    // Your image in public/img/background.jpg
    this.load.image('bg', '/img/background.jpg');
  }

  // -------- lifecycle helpers --------
  private resetState(){
    this.running = true; this.paused = false;
    this.runTimeMs = 0;
    this.score = 0; this.mult = 1; this.sinceLastCoin = 0;

    this.circles = []; this.coins = [];
    this.lastCircleSpawn = 0; this.lastCoinSpawn = 0;
    this.spawnCircleEveryMs = 1000; this.spawnCoinEveryMs = 900;

    this.moveDX = 0; this.moveDY = 0;
    this.touchActive = false; this.touchId = null;

    this.dashActive = false;
    this.dashTimer = 0; this.dashCooldownTimer = 0;
    this.dashDir.set(0, 0);
  }

  create(){
    // clean old listeners on restart
    this.input.keyboard?.removeAllListeners();
    this.input.removeAllListeners();

    this.resetState();

    this.scale.on(Phaser.Scale.Events.RESIZE, () => this.relayout());

    // background (cover-fit)
    this.bg = this.add.image(0, 0, 'bg').setOrigin(0).setDepth(0);
    this.updateBgCover();
    // subtle shade for UI contrast
    const shade = this.add.rectangle(0, 0, this.scale.width, this.scale.height, 0x000000, 0.18)
      .setOrigin(0).setDepth(3); (shade as any).__bg = true;

    // HUD
    this.scoreText = this.add.text(16, 16, 'Score: 0', { fontFamily: 'sans-serif', fontSize: '18px', color: '#ffffff' }).setDepth(40);
    this.multText  = this.add.text(16, 42, 'x1',       { fontFamily: 'sans-serif', fontSize: '16px', color: '#a3e635' }).setDepth(40);

    this.add.text(this.scale.width / 2, 28, 'Skyline Sprint', { fontFamily: 'sans-serif', fontSize: '26px', color: '#ffffff' })
      .setOrigin(0.5).setDepth(40);

    this.add.text(this.scale.width / 2, 56,
      'Collect $ coins to score • Avoid colored circles • Dash: Shift / Double-tap • Pause: Esc',
      { fontFamily: 'sans-serif', fontSize: '14px', color: '#e2e8f0' }
    ).setOrigin(0.5).setDepth(40);

    // Dash bar
    this.dashBarBg   = this.add.rectangle(this.scale.width - 120, 28, 96, 10, 0x111827).setOrigin(0.5).setDepth(41);
    this.dashBarFill = this.add.rectangle(this.scale.width - 120, 28, 96, 10, 0x22c55e).setOrigin(0.5).setDepth(42);
    this.dashBarFill.width = 96;

    // Player
    this.player = this.add.text(
      this.scale.width * 0.3, this.scale.height * 0.6, PLAYER_EMOJI,
      { fontFamily: 'Apple Color Emoji, Segoe UI Emoji, Noto Color Emoji, sans-serif', fontSize: this.playerFontSize() + 'px' }
    ).setOrigin(0.5).setDepth(50);

    // Keyboard
    this.cursors = this.input.keyboard!.createCursorKeys();
    this.wasd = this.input.keyboard!.addKeys('W,A,S,D');
    this.input.keyboard!.on('keydown-ESC',   () => { if (this.running){ this.paused = !this.paused; this.showPauseOverlay(this.paused); }});
    this.input.keyboard!.on('keydown-SPACE', () => { if (!this.running) this.scene.restart(); });
    this.input.keyboard!.on('keydown-SHIFT', () => this.tryDash());

    // Touch
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      const now = performance.now();
      if (now - this.lastTapAt < 260) this.tryDash();
      this.lastTapAt = now;
      if (!this.touchActive){ this.touchActive = true; this.touchId = p.id; this.touchStartX = p.x; this.touchStartY = p.y; }
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!this.touchActive || p.id !== this.touchId) return;
      const dx = p.x - this.touchStartX, dy = p.y - this.touchStartY;
      const len = Math.hypot(dx, dy), dead = 8;
      if (len > dead){ this.moveDX = dx/len; this.moveDY = dy/len; } else { this.moveDX = this.moveDY = 0; }
    });
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (p.id === this.touchId){ this.touchActive = false; this.touchId = null; this.moveDX = this.moveDY = 0; }
    });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.keyboard?.removeAllListeners();
      this.input.removeAllListeners();
      const pause = this.children.getByName('__pause'); if (pause) pause.destroy();
    });

    this.relayout();
  }

  // -------- layout --------
  private playerFontSize(){ return Math.max(28, Math.round(Math.min(this.scale.width, this.scale.height) / 20)); }
  private updateBgCover(){
    const { width, height } = this.scale;
    const src = this.textures.get('bg').getSourceImage() as HTMLImageElement;
    const iw = src?.width || 1, ih = src?.height || 1;
    const scale = Math.max(width / iw, height / ih);
    const w = Math.ceil(iw * scale), h = Math.ceil(ih * scale);
    this.bg.setDisplaySize(w, h);
    this.bg.setPosition((width - w) / 2, (height - h) / 2);
  }
  private relayout(){
    this.updateBgCover();
    this.dashBarBg.setPosition(this.scale.width - 120, 28);
    this.dashBarFill.setPosition(this.scale.width - 120, 28);
    this.player.setFontSize(this.playerFontSize());
  }
  private playfieldBounds(){
    const w = this.scale.width, h = this.scale.height;
    return { minX: this.leftSafe + this.playerR, maxX: w - this.rightSafe - this.playerR,
             minY: this.topSafe + this.playerR,  maxY: h - this.bottomSafe - this.playerR };
  }

  // -------- overlays --------
  private showPauseOverlay(show: boolean){
    const id = '__pause';
    const existing = this.children.getByName(id) as Phaser.GameObjects.Text | null;
    if (existing) existing.destroy();
    if (!show) return;
    this.add.text(this.scale.width/2, this.scale.height/2, 'Paused\nPress Esc to Resume', {
      fontFamily: 'sans-serif', fontSize: '28px', color: '#ffffff', align: 'center'
    }).setOrigin(0.5).setDepth(60).setName(id);
  }
  private gameOver(){
    this.running = false;
    const { width, height } = this.scale;
    this.add.text(width/2, height/2, `Game Over\nScore: ${Math.floor(this.score)}\nPress SPACE to Restart`, {
      fontFamily: 'sans-serif', fontSize: '28px', color: '#ffffff', align: 'center'
    }).setOrigin(0.5).setDepth(60);
  }

  // -------- color helper --------
  private randColor(): number {
    // bright-but-not-neon HSL → hex
    const h = Phaser.Math.Between(0, 360);
    const s = Phaser.Math.Between(60, 90) / 100;
    const l = Phaser.Math.Between(45, 65) / 100;

    const c = (1 - Math.abs(2 * l - 1)) * s;
    const hp = h / 60;
    const x = c * (1 - Math.abs((hp % 2) - 1));
    let r = 0, g = 0, b = 0;
    if (0 <= hp && hp < 1) { r = c; g = x; b = 0; }
    else if (1 <= hp && hp < 2) { r = x; g = c; b = 0; }
    else if (2 <= hp && hp < 3) { r = 0; g = c; b = x; }
    else if (3 <= hp && hp < 4) { r = 0; g = x; b = c; }
    else if (4 <= hp && hp < 5) { r = x; g = 0; b = c; }
    else if (5 <= hp && hp < 6) { r = c; g = 0; b = x; }
    const m = l - c/2;
    r = Math.round((r + m) * 255);
    g = Math.round((g + m) * 255);
    b = Math.round((b + m) * 255);
    return (r << 16) | (g << 8) | b;
  }

  // -------- spawners --------
  private spawnCircle(){
    const { width } = this.scale;
    const pf = this.playfieldBounds();

    // anywhere on the (safe) screen
    const baseY = Phaser.Math.Between(pf.minY, pf.maxY);

    // varied sizes (small → big)
    const r = Phaser.Math.Between(12, 40);
    const color = this.randColor();

    const node = this.add.circle(width + r, baseY, r, color).setDepth(18);

    // gentle bob
    const amp = Phaser.Math.Between(2, 5);
    const freq = Phaser.Math.FloatBetween(1.4, 2.6);

    const speed = 220 + Math.min(320, this.runTimeMs * 0.05); // ramps with survival time
    this.circles.push({ node, vx: -speed, r, baseY, t: 0, amp, freq });
  }

  private spawnCoin(){
    const { width } = this.scale;
    const pf = this.playfieldBounds();
    const baseY = Phaser.Math.Between(pf.minY, pf.maxY);
    const r = 9;
    const speed = 180 + Math.min(260, this.runTimeMs * 0.04);
    const amp = Phaser.Math.Between(10, 24);
    const freq = Phaser.Math.FloatBetween(2.0, 3.5);

    const dot  = this.add.circle(width + r, baseY, r, 0xffea00).setOrigin(0.5).setDepth(18);
    const ring = this.add.circle(width + r, baseY, r + 6, 0xffea00, 0.25).setOrigin(0.5).setDepth(17);
    const label = this.add.text(width + r, baseY, '$', { fontFamily: 'sans-serif', fontSize: '14px', color: '#0d0f13' })
      .setOrigin(0.5).setDepth(19).setStroke('#000000', 2);

    this.coins.push({ dot, ring, label, vx: -speed, baseY, t: 0, amp, freq, r });
  }

  // -------- dash --------
  private tryDash(){
    if (this.paused || !this.running) return;
    if (this.dashActive || this.dashCooldownTimer > 0) return;

    const dir = new Phaser.Math.Vector2(this.moveDX, this.moveDY);
    if (dir.length() === 0){
      const toCenter = new Phaser.Math.Vector2(this.scale.width/2 - this.player.x, this.scale.height/2 - this.player.y).normalize();
      dir.copy(toCenter);
    } else dir.normalize();

    this.dashActive = true; this.dashDir.copy(dir);
    this.dashTimer = this.dashMs; this.dashCooldownTimer = this.dashCooldownMs;

    // ghost trail
    for (let i = 0; i < 6; i++){
      const ghost = this.add.text(this.player.x, this.player.y, this.player.text, {
        fontFamily: this.player.style.fontFamily as string, fontSize: this.player.style.fontSize as string, color: '#ffffff'
      }).setOrigin(0.5).setAlpha(0.5).setDepth(49);
      this.tweens.add({ targets: ghost, alpha: 0, y: ghost.y - 8, duration: 240 + i*25, onComplete: () => ghost.destroy() });
    }
    this.cameras.main.shake(120, 0.004);
  }

  // -------- main loop --------
  update(_t: number, dtMs: number){
    if (!this.running || this.paused) return;
    const dt = dtMs / 1000;
    this.runTimeMs += dtMs;

    const pf = this.playfieldBounds();

    // input (keyboard + touch)
    let dx = 0, dy = 0;
    if (this.cursors.left?.isDown || this.wasd.A?.isDown) dx -= 1;
    if (this.cursors.right?.isDown || this.wasd.D?.isDown) dx += 1;
    if (this.cursors.up?.isDown || this.wasd.W?.isDown) dy -= 1;
    if (this.cursors.down?.isDown || this.wasd.S?.isDown) dy += 1;
    if (this.touchActive){ dx = this.moveDX; dy = this.moveDY; }

    const moving = dx !== 0 || dy !== 0;
    const len = moving ? Math.hypot(dx, dy) : 1;

    // move player
    const vx = (dx/len) * this.speed * dt;
    const vy = (dy/len) * this.speed * dt;
    this.player.x = Phaser.Math.Clamp(this.player.x + vx, pf.minX, pf.maxX);
    this.player.y = Phaser.Math.Clamp(this.player.y + vy, pf.minY, pf.maxY);
    this.player.setDepth(50);

    // dash
    if (this.dashActive){
      const dvx = this.dashDir.x * this.dashSpeed * dt;
      const dvy = this.dashDir.y * this.dashSpeed * dt;
      this.player.x = Phaser.Math.Clamp(this.player.x + dvx, pf.minX, pf.maxX);
      this.player.y = Phaser.Math.Clamp(this.player.y + dvy, pf.minY, pf.maxY);
      this.dashTimer -= dtMs; if (this.dashTimer <= 0) this.dashActive = false;
    }
    if (this.dashCooldownTimer > 0){
      this.dashCooldownTimer -= dtMs;
      const pct = 1 - Phaser.Math.Clamp(this.dashCooldownTimer / this.dashCooldownMs, 0, 1);
      this.dashBarFill.width = 96 * pct;
      this.dashBarFill.setFillStyle(pct >= 1 ? 0x22c55e : 0x64748b);
    } else { this.dashBarFill.width = 96; this.dashBarFill.setFillStyle(0x22c55e); }

    // multiplier decay (score only from coins)
    this.sinceLastCoin += dtMs;
    if (this.sinceLastCoin > this.multDecayMs && this.mult > 1){ this.mult = 1; this.multText.setText('x1'); }
    this.scoreText.setText(`Score: ${Math.floor(this.score)}`);

    // spawn cadence ramps with survival time (not score)
    this.lastCircleSpawn += dtMs;
    this.lastCoinSpawn += dtMs;

    const circleEvery = Math.max(520, this.spawnCircleEveryMs - Math.floor(this.runTimeMs * 0.06));
    const coinEvery   = Math.max(680, this.spawnCoinEveryMs   - Math.floor(this.runTimeMs * 0.04));

    if (this.lastCircleSpawn >= circleEvery){ this.lastCircleSpawn = 0; this.spawnCircle(); }
    if (this.lastCoinSpawn   >= coinEvery){   this.lastCoinSpawn   = 0; this.spawnCoin();   }

    // move circles + collide
    for (let i = this.circles.length - 1; i >= 0; i--){
      const o = this.circles[i];
      o.t += dt;
      const bob = Math.sin(o.t * o.freq) * o.amp;

      o.node.x += o.vx * dt;
      o.node.y  = o.baseY + bob;

      if (o.node.x < -o.r - 60){
        o.node.destroy();
        this.circles.splice(i, 1);
        continue;
      }

      if (!this.dashActive){
        const dxp = o.node.x - this.player.x, dyp = o.node.y - this.player.y;
        const sum = this.playerR + o.r;
        if (dxp*dxp + dyp*dyp <= sum*sum){ this.gameOver(); return; }
      }
    }

    // move coins + pickups (score ONLY here)
    for (let i = this.coins.length - 1; i >= 0; i--){
      const c = this.coins[i];
      c.t += dt;
      const wiggle = Math.sin(c.t * c.freq) * c.amp;

      c.dot.x  += c.vx * dt; c.ring.x += c.vx * dt; c.label.x += c.vx * dt;
      c.dot.y   = c.baseY + wiggle;   c.ring.y  = c.baseY + wiggle;  c.label.y = c.baseY + wiggle;

      if (c.dot.x < -40){ c.dot.destroy(); c.ring.destroy(); c.label.destroy(); this.coins.splice(i,1); continue; }

      const dxp2 = c.dot.x - this.player.x, dyp2 = c.dot.y - this.player.y;
      const sum = this.playerR + c.r;
      if (dxp2*dxp2 + dyp2*dyp2 <= sum*sum){
        c.dot.destroy(); c.ring.destroy(); c.label.destroy(); this.coins.splice(i,1);
        this.score += 25 * this.mult;               // <- points come from coins only
        this.sinceLastCoin = 0;
        this.mult = Math.min(5, this.mult + 1); this.multText.setText('x' + this.mult);
        const pop = this.add.circle(this.player.x, this.player.y, 2, 0xffea00).setDepth(55);
        this.tweens.add({ targets: pop, radius: 28, alpha: 0, duration: 220, onComplete: () => pop.destroy() });
      }
    }
  }
}

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#0d0f13',
  width: window.innerWidth,
  height: window.innerHeight,
  scale: { mode: Phaser.Scale.RESIZE, autoCenter: Phaser.Scale.NO_CENTER },
  scene: [GameScene]
});
