import Phaser from 'phaser';

type Obstacle = {
  rect: Phaser.GameObjects.Rectangle;
  vx: number;
};

export class Play extends Phaser.Scene {
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private speed = 260;

  private player!: Phaser.GameObjects.Arc;
  private playerRadius = 18;

  private obstacles: Obstacle[] = [];
  private lastSpawn = 0;
  private spawnEveryMs = 1100; // tightens as score rises
  private baseObstacleSpeed = 180;

  private score = 0;
  private scoreText!: Phaser.GameObjects.Text;
  private running = true;

  create(){
    const { width, height } = this.scale;

    // BG first
    this.add.rectangle(0, 0, width, height, 0x1e293b).setOrigin(0);           // sky
    this.add.rectangle(0, height*0.66, width, height*0.34, 0x334155).setOrigin(0); // road
    this.add.rectangle(0, height*0.25, width, 8, 0xf59e0b).setOrigin(0);       // stripe
    this.add.rectangle(0, height*0.5, width, 8, 0xf59e0b).setOrigin(0);        // stripe

    // UI
    this.add.text(width/2, 44, 'Skyline Sprint', {
      fontFamily: 'sans-serif', fontSize: '26px', color: '#ffffff'
    }).setOrigin(0.5).setDepth(5);

    this.add.text(width/2, 76, 'Arrow keys to move • Avoid blocks', {
      fontFamily: 'sans-serif', fontSize: '14px', color: '#a3e635'
    }).setOrigin(0.5).setDepth(5);

    this.scoreText = this.add.text(16, 16, 'Score: 0', {
      fontFamily: 'sans-serif', fontSize: '18px', color: '#ffffff'
    }).setDepth(5);

    // Player (no physics body)
    this.player = this.add.circle(width*0.3, height*0.6, this.playerRadius, 0x22c55e);

    // Input
    this.cursors = this.input.keyboard!.createCursorKeys();

    // Restart on SPACE after game over
    this.input.keyboard!.on('keydown-SPACE', () => {
      if (!this.running) this.scene.restart();
    });
  }

  private spawnObstacle(){
    const { width, height } = this.scale;

    const minY = height * 0.66 + 20;
    const maxY = height - 30;
    const y = Phaser.Math.Between(minY, maxY);

    const w = Phaser.Math.Between(24, 42);
    const h = Phaser.Math.Between(18, 28);
    const speed = this.baseObstacleSpeed + Math.min(220, this.score * 0.6);

    const rect = this.add.rectangle(width + w, y, w, h, 0xef4444).setOrigin(0.5);
    this.obstacles.push({ rect, vx: -speed });
  }

  private endRun(){
    this.running = false;

    const { width, height } = this.scale;
    this.add.text(
      width/2, height/2,
      `Game Over\nScore: ${Math.floor(this.score)}\nPress SPACE to Restart`,
      { fontFamily: 'sans-serif', fontSize: '24px', color: '#ffffff', align: 'center' }
    ).setOrigin(0.5).setDepth(10);
  }

  update(_: number, dtMs: number){
    if (!this.running) return;

    const dt = dtMs / 1000; // seconds

    // Movement (manual)
    let dx = 0, dy = 0;
    if (this.cursors.left?.isDown)  dx -= 1;
    if (this.cursors.right?.isDown) dx += 1;
    if (this.cursors.up?.isDown)    dy -= 1;
    if (this.cursors.down?.isDown)  dy += 1;

    const len = Math.hypot(dx, dy) || 1;
    const vx = (dx/len) * this.speed;
    const vy = (dy/len) * this.speed;

    this.player.x += vx * dt;
    this.player.y += vy * dt;

    // clamp to screen
    const { width, height } = this.scale;
    this.player.x = Phaser.Math.Clamp(this.player.x, this.playerRadius, width - this.playerRadius);
    this.player.y = Phaser.Math.Clamp(this.player.y, this.playerRadius, height - this.playerRadius);

    // Score & difficulty
    this.score += dtMs * 0.02;
    this.scoreText.setText(`Score: ${Math.floor(this.score)}`);
    this.spawnEveryMs = Math.max(600, 1100 - Math.floor(this.score));

    // Spawning
    this.lastSpawn += dtMs;
    if (this.lastSpawn >= this.spawnEveryMs){
      this.lastSpawn = 0;
      this.spawnObstacle();
    }

    // Move obstacles and check collisions
    for (let i = this.obstacles.length - 1; i >= 0; i--){
      const o = this.obstacles[i];
    }}
}