import { Square } from '../../components/square';
import { Biome, getBiome } from '../../sim/util/biome';
import { RiverTerrain } from './riverTerrain';
import { CARDINAL_EDGES, downhillFaces, reliefLight, slopeVector } from './terrainRelief';

export const MIDDLE_TILE_SIZE = 12;
let surfaceStamps: HTMLCanvasElement[];

function createSurfaceStamps(): HTMLCanvasElement[] {
    return Array.from({length: 4}, (_, variant) => {
        let stamp = document.createElement('canvas');
        stamp.width = stamp.height = MIDDLE_TILE_SIZE;
        let context = stamp.getContext('2d');
        for (let n = 0; n < 12; n++) {
            let x = (n * 7 + Math.floor(n * n / 3) + variant * 3) % MIDDLE_TILE_SIZE;
            let y = (n * 5 + Math.floor(n * n / 4) + variant * 5) % MIDDLE_TILE_SIZE;
            context.fillStyle = n % 2 ? 'rgba(255, 255, 255, 0.10)' : 'rgba(0, 0, 0, 0.08)';
            context.fillRect(x, y, 1.4, 1);
        }
        return stamp;
    });
}

export function drawMiddleTerrain(context: CanvasRenderingContext2D, map: Square[][],
    startI: number, startJ: number, width: number, height: number, rivers: RiverTerrain | null): void {
    if (!surfaceStamps) surfaceStamps = createSurfaceStamps();
    context.save();
    context.scale(MIDDLE_TILE_SIZE, MIDDLE_TILE_SIZE);
    for (let i = 0; i < width; i++) {
        for (let j = 0; j < height; j++) {
            let square = map[startI + i][startJ + j];
            if (!square.submerged) {
                let variant = ((square.i * 43) ^ (square.j * 59) ^ (square.i >>> 2) ^ (square.j >>> 3)) & 3;
                context.drawImage(surfaceStamps[variant], i, j, 1, 1);
                drawSlope(context, i, j, map, square);
            }
            let faces = square.submerged ? null : downhillFaces(map, square);
            for (let [index, {di, dj, angle}] of CARDINAL_EDGES.entries()) {
                let neighbor = map[square.i + di]?.[square.j + dj];
                if (!neighbor) continue;
                let shore = square.submerged && !neighbor.submerged && getBiome(neighbor) !== Biome.Marsh
                    ? 1 - (rivers?.mouthCoverage(square.i + 0.5 + di * 0.5, square.j + 0.5 + dj * 0.5) ?? 0) : 0;
                let drop = faces?.[index];
                if (shore || drop) drawEdge(context, i, j, angle, shore, drop || 0);
            }
        }
    }
    context.restore();
}

function drawSlope(context: CanvasRenderingContext2D, i: number, j: number, map: Square[][], square: Square): void {
    let slope = slopeVector(map, square);
    let magnitude = Math.hypot(slope.x, slope.y);
    if (magnitude < 12) return;
    let strength = Math.min(1, magnitude / 75);
    let dx = slope.x / magnitude * 0.5, dy = slope.y / magnitude * 0.5;
    let x = i + 0.5, y = j + 0.5;
    let light = reliefLight(slope);
    let gradient = context.createLinearGradient(x - dx, y - dy, x + dx, y + dy);
    gradient.addColorStop(0, `rgba(0, 0, 0, ${strength * (0.15 - light * 0.06)})`);
    gradient.addColorStop(0.53, 'transparent');
    gradient.addColorStop(1, `rgba(255, 255, 255, ${strength * (0.12 + light * 0.05)})`);
    context.fillStyle = gradient;
    context.fillRect(i, j, 1, 1);
}

function drawEdge(context: CanvasRenderingContext2D, i: number, j: number, angle: number, shore: number, drop: number): void {
    context.save();
    context.translate(i + 0.5, j + 0.5);
    context.rotate(angle);
    if (shore) {
        let shallows = context.createLinearGradient(0, -0.5, 0, -0.31);
        shallows.addColorStop(0, `rgba(220, 247, 225, ${0.4 * shore})`);
        shallows.addColorStop(1, 'rgba(220, 247, 225, 0)');
        context.fillStyle = shallows;
        context.fillRect(-0.5, -0.5, 1, 0.19);
    } else {
        let depth = Math.min(0.37, 0.15 + drop / 850);
        let lit = Math.cos(angle + Math.PI / 4);
        context.beginPath();
        context.moveTo(-0.5, -0.5);
        context.lineTo(0.5, -0.5);
        context.lineTo(0.5, -0.5 + depth * 0.72);
        context.lineTo(0.18, -0.5 + depth);
        context.lineTo(-0.12, -0.5 + depth * 0.76);
        context.lineTo(-0.36, -0.5 + depth);
        context.lineTo(-0.5, -0.5 + depth * 0.87);
        context.closePath();
        context.fillStyle = `rgba(29, 25, 23, ${0.40 - lit * 0.11})`;
        context.fill();
        context.strokeStyle = `rgba(244, 235, 211, ${0.23 + lit * 0.10})`;
        context.lineWidth = 0.065;
        context.beginPath();
        context.moveTo(-0.49, -0.5 + depth * 0.85);
        context.lineTo(-0.36, -0.5 + depth);
        context.lineTo(-0.12, -0.5 + depth * 0.76);
        context.lineTo(0.18, -0.5 + depth);
        context.lineTo(0.49, -0.5 + depth * 0.72);
        context.stroke();
    }
    context.restore();
}
