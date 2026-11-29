import { Square } from '../../components/square';
import { terrainRandom } from './canopy';
import { CARDINAL_EDGES } from './terrainRelief';

type Cliff = {di: number; dj: number; layers: number};

const DIRECTIONS = [
    ...CARDINAL_EDGES,
    {di: -1, dj: -1}, {di: 1, dj: -1}, {di: -1, dj: 1}, {di: 1, dj: 1},
];

export function detailedCliff(map: Square[][], square: Square): Cliff | null {
    if (square.submerged) return null;
    let descent = 0, face: Cliff | null = null;
    for (let {di, dj} of DIRECTIONS) {
        let neighbor = map[square.i + di]?.[square.j + dj];
        if (!neighbor) continue;
        let surface = neighbor.altitude + (neighbor.submerged ? neighbor.depth : 0);
        let drop = square.altitude - surface;
        if (drop < 100 || drop <= descent) continue;
        descent = drop;
        face = {di, dj, layers: 1 + Math.floor((drop - 100) / 50)};
    }
    return face;
}

export function drawDetailedCliffs(context: CanvasRenderingContext2D, map: Square[][],
    startI: number, startJ: number, width: number, height: number, resolution: number): Set<Square> {
    let cliffSquares = new Set<Square>();
    for (let i = Math.max(0, startI - 1); i < Math.min(map.length, startI + width + 1); i++) {
        for (let j = Math.max(0, startJ - 1); j < Math.min(map.length, startJ + height + 1); j++) {
            let square = map[i][j], face = detailedCliff(map, square);
            if (!face) continue;
            cliffSquares.add(square);
            if (i >= startI && i < startI + width && j >= startJ && j < startJ + height) {
                drawCliff(context, square, face, i - startI, j - startJ, resolution);
            }
        }
    }
    return cliffSquares;
}

function drawCliff(context: CanvasRenderingContext2D, square: Square, face: Cliff, x: number, y: number, resolution: number): void {
    let {di, dj, layers} = face;
    let diagonal = di !== 0 && dj !== 0;
    let lip = diagonal ? 0.61 : 0.49;
    let span = Math.min(diagonal ? 0.94 : 0.86, 0.16 + layers * 0.17);
    let step = span / layers;
    let extent = diagonal ? 0.73 : 0.52;
    let light = -(di + dj) * Math.SQRT1_2 / Math.hypot(di, dj);

    context.save();
    context.scale(resolution, resolution);
    context.beginPath();
    context.rect(x, y, 1, 1);
    context.clip();
    context.translate(x + 0.5, y + 0.5);
    context.rotate(Math.atan2(-di, dj));
    for (let n = 0; n < layers; n++) {
        let from = lip - span + n * step;
        drawLedge(context, square, n, from, step, extent, light);
    }
    context.restore();
}

function drawLedge(context: CanvasRenderingContext2D, square: Square, index: number, y: number,
    step: number, extent: number, light: number): void {
    let segments = 7;
    let ridge = Array.from({length: segments + 1}, (_, column) => {
        let phase = terrainRandom(square.i * 17 + column, square.j * 31 + index);
        return {
            x: -extent + 2 * extent * column / segments,
            y: y + step * (phase - 0.5) * 0.30,
        };
    });
    let height = 0.81 * step;
    let shade = Math.round(light * 21);
    let stone = context.createLinearGradient(0, y - step * 0.13, 0, y + height);
    stone.addColorStop(0, `rgb(${161 + shade}, ${148 + shade}, ${130 + shade})`);
    stone.addColorStop(0.37, `rgb(${129 + shade}, ${119 + shade}, ${104 + shade})`);
    stone.addColorStop(1, `rgb(${76 + shade}, ${71 + shade}, ${64 + shade})`);

    context.beginPath();
    context.moveTo(ridge[0].x, ridge[0].y);
    for (let point of ridge.slice(1)) context.lineTo(point.x, point.y);
    for (let i = ridge.length - 1; i >= 0; i--) context.lineTo(ridge[i].x, ridge[i].y + height);
    context.closePath();
    context.fillStyle = stone;
    context.fill();

    for (let column = 1; column < ridge.length; column++) {
        let a = ridge[column - 1], b = ridge[column];
        context.beginPath();
        context.moveTo(a.x, a.y);
        context.lineTo(b.x, b.y);
        context.lineTo(a.x + (b.x - a.x) * 0.40, a.y + height * 0.88);
        context.closePath();
        context.fillStyle = column % 2 ? 'rgba(239,226,202,0.14)' : 'rgba(52,48,44,0.16)';
        context.fill();
    }
    context.beginPath();
    context.moveTo(ridge[0].x, ridge[0].y);
    for (let point of ridge.slice(1)) context.lineTo(point.x, point.y);
    context.strokeStyle = `rgba(228,215,186,${0.42 + light * 0.16})`;
    context.lineWidth = Math.min(0.025, step * 0.19);
    context.stroke();
}
