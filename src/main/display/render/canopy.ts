import { Square } from '../../components/square';
import { Biome, getBiome } from '../../sim/util/biome';
import { slopeVector } from './terrainRelief';

export function terrainRandom(x: number, y: number): number {
    let hash = Math.imul(x, 1597334677) ^ Math.imul(y, 3812015801);
    hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
    return ((hash ^ (hash >>> 16)) >>> 0) / 4294967296;
}

export function isCanopy(biome: Biome): boolean {
    return biome === Biome.Forest || biome === Biome.Rainforest;
}

export type Crown = {x: number; y: number; size: number; angle: number; sprite: number};
const SPACING = 0.35;

export function forEachCrown(map: Square[][], left: number, top: number, width: number, height: number,
    draw: (crown: Crown) => void): void {
    let samples: {forest: number; rainforest: number}[][] = [];
    let hasCanopy = false;
    for (let i = left - 2; i <= left + width + 1; i++) {
        let column = [];
        for (let j = top - 2; j <= top + height + 1; j++) {
            let square = map[i]?.[j];
            let biome = square ? getBiome(square) : null;
            let density = 0;
            if (isCanopy(biome)) {
                hasCanopy = true;
                let {x, y} = slopeVector(map, square);
                density = 1 - Math.min(0.21, Math.max(0, Math.hypot(x, y) - 24) / 260);
            }
            column.push({forest: density, rainforest: biome === Biome.Rainforest ? density : 0});
        }
        samples.push(column);
    }
    if (!hasCanopy) return;

    // One lattice in world coordinates lets the same crowns cross both tile and chunk edges.
    for (let row = Math.floor((top - 0.6) / SPACING); row <= (top + height + 0.6) / SPACING; row++) {
        for (let column = Math.floor((left - 0.6) / SPACING); column <= (left + width + 0.6) / SPACING; column++) {
            let x = (column + 0.08 + 0.84 * terrainRandom(column * 2, row)) * SPACING;
            let y = (row + 0.08 + 0.84 * terrainRandom(column * 2 + 1, row)) * SPACING;
            if (x < left - 0.6 || x > left + width + 0.6 || y < top - 0.6 || y > top + height + 0.6) continue;
            let sx = x - left + 1.5, sy = y - top + 1.5;
            let i = Math.floor(sx), j = Math.floor(sy);
            let u = sx - i, v = sy - j;
            let a = samples[i][j], b = samples[i + 1][j], c = samples[i][j + 1], d = samples[i + 1][j + 1];
            let ab = (1 - u) * (1 - v), bb = u * (1 - v), cb = (1 - u) * v, db = u * v;
            let cover = a.forest * ab + b.forest * bb + c.forest * cb + d.forest * db;
            let variation = terrainRandom(column, row * 3 + 10);
            // The interpolated edge rounds corners, with small irregularities along the treeline.
            if (cover < 0.41 + variation * 0.17) continue;
            let wet = map[Math.floor(x)]?.[Math.floor(y)]?.submerged;
            if (wet) continue;
            let rainforest = a.rainforest * ab + b.rainforest * bb + c.rainforest * cb + d.rainforest * db;
            let fringe = Math.min(1, (cover - 0.40) * 3.8);
            let tropical = rainforest > cover * (0.35 + variation * 0.3);
            let deciduous = terrainRandom(column * 3 + 7, row) < 0.18;
            draw({
                x, y,
                sprite: tropical ? 2 : deciduous ? 0 : 1,
                size: (0.56 + variation * 0.35) * (0.62 + fringe * 0.38),
                angle: (terrainRandom(column + 21, row * 2) - 0.5) * 1.65,
            });
        }
    }
}
