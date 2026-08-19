// Desenha o mapa em tiles e as entidades (jogador, NPCs, objetos) no canvas.
import { TILE_SIZE } from "../data/worldMap.js";

const TILE_ORDER = [
  "grass", "grass_detail", "path", "water", "tree", "wall_stone",
  "dungeon_floor", "dungeon_wall", "sand", "tall_grass", "village_floor", "bush",
];

export class Renderer {
  constructor(canvas, imagens) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.ctx.imageSmoothingEnabled = false;
    this.imagens = imagens;
    this.tilesetTileW = 64; // cada tile no tileset ja esta em 64x64 (upscale do gerador)
  }

  camera(playerPx, mapaWpx, mapaHpx) {
    const vw = this.canvas.width;
    const vh = this.canvas.height;
    let cx = playerPx.x - vw / 2;
    let cy = playerPx.y - vh / 2;
    cx = Math.max(0, Math.min(cx, Math.max(0, mapaWpx - vw)));
    cy = Math.max(0, Math.min(cy, Math.max(0, mapaHpx - vh)));
    return { x: cx, y: cy };
  }

  desenhar({ grid, player, npcs, objetos, mostrarPronto }) {
    const ctx = this.ctx;
    const mapaWpx = grid[0].length * TILE_SIZE;
    const mapaHpx = grid.length * TILE_SIZE;
    const playerPx = { x: player.x * TILE_SIZE + TILE_SIZE / 2, y: player.y * TILE_SIZE + TILE_SIZE / 2 };
    const cam = this.camera(playerPx, mapaWpx, mapaHpx);

    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    const tileset = this.imagens.tileset;
    const colStart = Math.max(0, Math.floor(cam.x / TILE_SIZE));
    const rowStart = Math.max(0, Math.floor(cam.y / TILE_SIZE));
    const colEnd = Math.min(grid[0].length - 1, Math.ceil((cam.x + this.canvas.width) / TILE_SIZE));
    const rowEnd = Math.min(grid.length - 1, Math.ceil((cam.y + this.canvas.height) / TILE_SIZE));

    for (let ty = rowStart; ty <= rowEnd; ty++) {
      for (let tx = colStart; tx <= colEnd; tx++) {
        const idx = grid[ty][tx];
        const sx = idx * this.tilesetTileW;
        const dx = tx * TILE_SIZE - cam.x;
        const dy = ty * TILE_SIZE - cam.y;
        ctx.drawImage(tileset, sx, 0, this.tilesetTileW, this.tilesetTileW, dx, dy, TILE_SIZE, TILE_SIZE);
      }
    }

    // objetos (baus, nos de coleta, entrada de masmorra)
    objetos.forEach((o) => {
      const img = this.imagens[o.imgKey];
      if (!img) return;
      const dx = o.x * TILE_SIZE - cam.x;
      const dy = o.y * TILE_SIZE - cam.y;
      if (dx < -TILE_SIZE || dy < -TILE_SIZE || dx > this.canvas.width || dy > this.canvas.height) return;
      ctx.drawImage(img, dx, dy, TILE_SIZE, TILE_SIZE);
    });

    // npcs
    (npcs || []).forEach((n) => {
      const img = this.imagens[n.id] || this.imagens.npc_marker;
      const dx = n.x * TILE_SIZE - cam.x;
      const dy = n.y * TILE_SIZE - cam.y;
      ctx.drawImage(img, dx, dy, TILE_SIZE, TILE_SIZE);
      ctx.fillStyle = "#f1e9d8";
      ctx.font = "12px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(n.nome, dx + TILE_SIZE / 2, dy - 4);
    });

    // jogador (spritesheet 4 frames de 64x64: idle, walk1, idle, walk2)
    const sheet = this.imagens[player.spriteKey];
    if (sheet) {
      const frame = player.frame || 0;
      const sx = frame * 64;
      const dx = playerPx.x - cam.x - 32;
      const dy = playerPx.y - cam.y - 48;
      ctx.save();
      if (player.dir === "esquerda") {
        ctx.translate(dx + 64, dy);
        ctx.scale(-1, 1);
        ctx.drawImage(sheet, sx, 0, 64, 64, 0, 0, 64, 64);
      } else {
        ctx.drawImage(sheet, sx, 0, 64, 64, dx, dy, 64, 64);
      }
      ctx.restore();
    }

    if (mostrarPronto) {
      ctx.fillStyle = "rgba(245,165,36,0.9)";
      ctx.font = "bold 14px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(mostrarPronto, this.canvas.width / 2, 28);
    }
  }
}

export { TILE_ORDER };
