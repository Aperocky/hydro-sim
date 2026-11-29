import { Square } from '../../components/square';
import { Biome, getBiome } from '../../sim/util/biome';
import { RiverTerrain } from './riverTerrain';
import { lakeCoverage, smooth } from './surfaceSampling';
import { WATER_BANK } from './waterPalette';

export type MiddlePalette = {colors: ImageData; basinEdges?: Uint8Array};
type Sample = {offset: number; wet: number; marsh: number};

export function paintMiddleColors(context: CanvasRenderingContext2D, map: Square[][], palette: MiddlePalette,
    startI: number, startJ: number, width: number, height: number, resolution: number, rivers: RiverTerrain | null): ImageData {
    let size = map.length;
    let pixels = palette.colors.data;
    let raster = context.createImageData(width * resolution, height * resolution);
    let dryMask = context.createImageData(raster.width, raster.height);
    let samples: Sample[][] = [];
    for (let i = -1; i <= width; i++) {
        let column: Sample[] = [];
        for (let j = -1; j <= height; j++) {
            let x = Math.max(0, Math.min(size - 1, startI + i));
            let y = Math.max(0, Math.min(size - 1, startJ + j));
            let square = map[x][y];
            column.push({offset: (y * size + x) * 4, wet: Number(square.submerged), marsh: Number(getBiome(square) === Biome.Marsh)});
        }
        samples.push(column);
    }

    for (let y = 0; y < raster.height; y++) {
        let gy = (y + 0.5) / resolution + 0.5;
        let j = Math.floor(gy), v = smooth((gy - j - 0.29) / 0.42);
        let worldY = startJ + (y + 0.5) / resolution;
        for (let x = 0; x < raster.width; x++) {
            let gx = (x + 0.5) / resolution + 0.5;
            let i = Math.floor(gx), u = smooth((gx - i - 0.29) / 0.42);
            let a = samples[i][j], b = samples[i + 1][j], c = samples[i][j + 1], d = samples[i + 1][j + 1];
            let ab = (1 - u) * (1 - v), bb = u * (1 - v), cb = (1 - u) * v, db = u * v;
            let aw = a.wet * ab, bw = b.wet * bb, cw = c.wet * cb, dw = d.wet * db;
            let wet = aw + bw + cw + dw;
            let coverage = lakeCoverage(wet, a.wet, b.wet, c.wet, d.wet, u, v);
            let marsh = a.marsh * ab + b.marsh * bb + c.marsh * cb + d.marsh * db;
            let feather = smooth(marsh * 3.5) * 0.24;
            let water = smooth((coverage - 0.42 + feather) / (0.16 + 2 * feather));
            let shore = 1 - smooth(marsh * 3.5);
            if (coverage > 0.16 && coverage < 0.85 && shore > 0 && rivers) {
                shore *= 1 - rivers.mouthCoverage(startI + (x + 0.5) / resolution, worldY);
            }
            let coast = smooth(1 - Math.abs(coverage - 0.39) / 0.23) * shore * 0.58;
            let shallows = smooth(1 - Math.abs(coverage - 0.62) / 0.23) * shore * 0.27;
            let offset = (y * raster.width + x) * 4;
            for (let channel = 0; channel < 3; channel++) {
                let ac = pixels[a.offset + channel], bc = pixels[b.offset + channel];
                let cc = pixels[c.offset + channel], dc = pixels[d.offset + channel];
                let waterColor = ac * aw + bc * bw + cc * cw + dc * dw;
                let landColor = ac * (ab - aw) + bc * (bb - bw) + cc * (cb - cw) + dc * (db - dw);
                if (wet > 0) waterColor /= wet;
                if (wet < 1) landColor /= 1 - wet;
                landColor += (WATER_BANK[channel] - landColor) * coast;
                waterColor += (WATER_BANK[channel] - waterColor) * shallows;
                raster.data[offset + channel] = landColor * (1 - water) + waterColor * water;
            }
            raster.data[offset + 3] = 255;
            dryMask.data[offset + 3] = 255 * (1 - water);
        }
    }
    context.putImageData(raster, 0, 0);
    return dryMask;
}

export function paintMiddleBasinEdges(context: CanvasRenderingContext2D, edges: Uint8Array, size: number,
    startI: number, startJ: number, width: number, height: number, resolution: number): void {
    context.fillStyle = 'rgba(196, 58, 46, 0.30)';
    for (let j = 0; j < height; j++) {
        for (let i = 0; i < width; i++) {
            if (edges[(startJ + j) * size + startI + i]) {
                context.fillRect(i * resolution, j * resolution, resolution, resolution);
            }
        }
    }
}
