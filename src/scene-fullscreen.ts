import Phaser from 'phaser';

type Obstacle = { rect: Phaser.GameObjects.Rectangle; vx: number };
type Coin = { dot: Phaser.GameObjects.Arc; vx: number };

export class GameScene extends Phaser.Scene {
  // player
  private player!: Phaser.GameObjects.Arc;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd!: any;
  private speed = 360;
  private radius = 18;

  // state
  private running = true;
  private paused = false;

  // UI / score
  private score = 0;
  private scoreText!: Phaser.GameObjects.Text;
  private mult = 1;
  private multText!: Phaser.GameObjects.Text;
  private multDecayMs = 2500;      // lose multiplier if no coin within this window
  private sinceLastCoin = 0;

  // spawners
  private obstacles: Obstacle[] = [];
  private coins: Coin[] = [];
  private lastObsSpawn = 0;
  private lastCoinSpawn = 0;
  private spawnObsEveryMs = 1100;  // tightens with score
  private spawnCoinEveryMs = 900;  // coins are frequent for flow
  private baseObstacleSpeed = 240;

  // layout paddings (top UI reserved area)
  private topSafe = 96;
  private bottomSafe = 24;
  private leftSafe = 16;
  private rightSafe = 16;

  create(){
    // listen for resize to reposition UI if needed
    this.scale.on(Phaser.Scale.Events.RESIZE, () => this.relayout());

    // background bands (redrawn on relayout too)
    this.drawBackground();

    // UI
    this.scoreText = this.add.text(16, 16, 'Score: 0', {
      fontFamily: 'sans-serif', fontSize: '18px', color: '#ffffff'
    }).setDepth(5);

    this.multText = this.add.text(16, 42, 'x1', {
      fontFamily: 'sans-serif', fontSize: '16px', color: '#a3e635'
    }).setDepth(5);

    this.add.text(this.scale.width / 2, 28, 'Skyline Sprint', {
      fontFamily: 'sans-serif', fontSize: '26px', color: '#ffffff'
    }).setOrigin(0.5).setDepth(5);

    this.add.text(this.scale.width / 2, 56, 'Move: Arrows/WASD • Pause: Esc', {
      fontFamily: 'sans-serif', fontSize: '14px', color: '#94a3b8'
    }).setOrigin(0.5).setDepth(5);

    // player
    this.player = this.add.circle(this.scale.width * 0.3, this.scale.height * 0.6, this.radius, 0x22c55e);

    // input
    this.cursors = this.input.keyboard!.createCursorKeys();
    this.wasd = this.input.keyboard!.addKeys('W,A,S,D');

    // pause / resume
    this.input.keyboard!.on('keydown-ESC', () => {
      if (!this.running) return;
      this.paused = !this.paused;
      this.showPauseOverlay(this.paused);
    });

    // restart on SPACE after game over
    this.input.keyboard!.on('keydown-SPACE', () => {
      if (!this.running) this.scene.restart();
    });

    this.relayout();
  }

  private relayout(){
    // clear & redraw background bands to match new size
    this.children.each(c => {
      if ((c as any).__bg) c.destroy();
    });
    this.drawBackground();
  }

  private drawBackground(){
    const { width, height } = this.scale;

    const bg1 = this.add.rectangle(0, 0, width, height, 0x1e293b).setOrigin(0); (bg1 as any).__bg = true;
    const lane1 = this.add.rectangle(0, height * 0.35, width, 8, 0xf59e0b).setOrigin(0); (lane1 as any).__bg = true;
    const lane2 = this.add.rectangle(0, height * 0.65, width, 8, 0xf59e0b).setOrigin(0); (lane2 as any).__bg = true;
  }

  private playfieldBounds(){
    // rectangle where gameplay happens (full screen minus small UI padding)
    const w = this.scale.width, h = this.scale.height;
    return {
      minX: this.leftSafe + this.radius,
      maxX: w - this.rightSafe - this.radius,
      minY: this.topSafe + this.radius,
      maxY: h - this.bottomSafe - this.radius
    };
  }

  private spawnObstacle(){
    const { width } = this.scale;
    const pf = this.playfieldBounds();
    const y = Phaser.Math.Between(pf.minY, pf.maxY);
    const w = Phaser.Math.Between(26, 46);
    const h = Phaser.Math.Between(18, 30);
    const speed = this.baseObstacleSpeed + Math.min(300, this.score * 0.5);

    const rect = this.add.rectangle(width + w, y, w, h, 0xef4444).setOrigin(0.5);
    this.obstacles.push({ rect, vx: -speed });
  }

  private spawnCoin(){
    const { width } = this.scale;
    const pf = this.playfieldBounds();
    const y = Phaser.Math.Between(pf.minY, pf.maxY);
    const r = 8;
    const speed = (this.baseObstacleSpeed * 0.75) + Math.min(200, this.score * 0.4);

    const dot = this.add.circle(width + r, y, r, 0xfacc15).setOrigin(0.5);
    this.coins.push({ dot, vx: -speed });
  }

  private showPauseOverlay(show: boolean){
    // simple dimmer text
    const id = '__pause';
    const existing = this.children.getByName(id) as Phaser.GameObjects.Text | null;
    if (existing) existing.destroy();
    if (!show) return;

    const t = this.add.text(this.scale.width/2, this.scale.height/2, 'Paused\nPress Esc to Resume', {
      fontFamily: 'sans-serif', fontSize: '28px', color: '#ffffff', align: 'center'
    }).setOrigin(0.5).setDepth(10).setName(id);
  }

  private gameOver(){
    this.running = false;
    const { width, height } = this.scale;
    this.add.text(width/2, height/2, `Game Over\nScore: ${Math.floor(this.score)}\nPress SPACE to Restart`, {
      fontFamily: 'sans-serif', fontSize: '28px', color: '#ffffff', align: 'center'
    }).setOrigin(0.5).setDepth(20);
  }

  update(_t: number, dtMs: number){
    if (!this.running || this.paused) return;
    const dt = dtMs / 1000;

    // movement (arrows or WASD)
    let dx = 0, dy = 0;
    if (this.cursors.left?.isDown || this.wasd.A?.isDown) dx -= 1;
    if (this.cursors.right?.isDown || this.wasd.D?.isDown) dx += 1;
    if (this.cursors.up?.isDown || this.wasd.W?.isDown) dy -= 1;
    if (this.cursors.down?.isDown || this.wasd.S?.isDown) dy += 1;

    const moving = dx || dy;
    const len = moving ? Math.hypot(dx, dy) : 1;
    const pf = this.playfieldBounds();

    // update player
    const vx = (dx/len) * this.speed * dt;
    const vy = (dy/len) * this.speed * dt;
    this.player.x = Phaser.Math.Clamp(this.player.x + vx, pf.minX, pf.maxX);
    this.player.y = Phaser.Math.Clamp(this.player.y + vy, pf.minY, pf.maxY);

    // score & multiplier logic
    if (moving) this.score += dtMs * 0.02 * this.mult;
    this.scoreText.setText(`Score: ${Math.floor(this.score)}`);
    this.sinceLastCoin += dtMs;
    if (this.sinceLastCoin > this.multDecayMs && this.mult > 1){
      this.mult = 1;
      this.multText.setText('x1');
    }

    // dynamic difficulty (only ramps while moving to feel fair)
    if (moving){
      this.spawnObsEveryMs = Math.max(550, 1100 - Math.floor(this.score * 0.6));
      this.spawnCoinEveryMs = Math.max(700, 900 - Math.floor(this.score * 0.3));
    }

    // spawn timers
    this.lastObsSpawn += dtMs;
    this.lastCoinSpawn += dtMs;
    if (this.lastObsSpawn >= this.spawnObsEveryMs){
      this.lastObsSpawn = 0; this.spawnObstacle();
    }
    if (this.lastCoinSpawn >= this.spawnCoinEveryMs){
      this.lastCoinSpawn = 0; this.spawnCoin();
    }

    // move obstacles + collide with player (circle vs rect)
    for (let i = this.obstacles.length - 1; i >= 0; i--){
      const o = this.obstacles[i];
      o.rect.x += o.vx * dt;
      if (o.rect.x < -80){ o.rect.destroy(); this.obstacles.splice(i,1); continue; }
      const circle = new Phaser.Geom.Circle(this.player.x, this.player.y, this.radius);
      if (Phaser.Geom.Intersects.CircleToRectangle(circle, o.rect.getBounds())) {
        this.gameOver(); return;
      }
    }

    // move coins + pickups (circle vs circle distance)
    for (let i = this.coins.length - 1; i >= 0; i--){
      const c = this.coins[i];
      c.dot.x += c.vx * dt;
      if (c.dot.x < -40){ c.dot.destroy(); this.coins.splice(i,1); continue; }

      const dxp = c.dot.x - this.player.x;
      const dyp = c.dot.y - this.player.y;
      const dist2 = dxp*dxp + dyp*dyp;
      const rSum = this.radius + c.dot.radius;
      if (dist2 <= rSum * rSum){
        // pickup!
        c.dot.destroy(); this.coins.splice(i,1);
        this.score += 25 * this.mult;
        this.sinceLastCoin = 0;
        this.mult = Math.min(5, this.mult + 1);
        this.multText.setText('x' + this.mult);
        // small pop effect
        const pop = this.add.circle(this.player.x, this.player.y, 2, 0xfacc15).setDepth(8);
        this.tweens.add({ targets: pop, radius: 28, alpha: 0, duration: 220, onComplete: () => pop.destroy() });
      }
    }
  }
}
