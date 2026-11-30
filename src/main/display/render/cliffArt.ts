import { Square } from '../../components/square';
import { Point } from '../camera';
import { terrainRandom } from './canopy';
import { RiverTerrain } from './riverTerrain';
import { smooth } from './surfaceSampling';
import { CARDINAL_EDGES } from './terrainRelief';

type Cliff = {di: number; dj: number; layers: number; corner?: 'bend' | 'diagonal'};
type CliffPort = {side: Point; toward: Point};
type RiverBankFace = {face: Cliff; drop: number; tangent: Point};

const DIRECTIONS = [
    ...CARDINAL_EDGES,
    {di: -1, dj: -1}, {di: 1, dj: -1}, {di: -1, dj: 1}, {di: 1, dj: 1},
];

function exposedDrop(square: Square, neighbor: Square): number {
    return square.altitude - neighbor.altitude - (neighbor.submerged ? neighbor.depth : 0);
}

function ledgeCount(drop: number): number {
    return 1 + Math.floor((drop - 100) / 50);
}

export function detailedCliff(map: Square[][], square: Square, rivers?: RiverTerrain | null): Cliff | null {
    if (square.submerged) return null;
    let steepest = 0, face: Cliff | null = null;
    let bankDrop = 0, bankScore = 0, bank: Cliff | null = null;
    let cardinalBanks: RiverBankFace[] = [];
    for (let {di, dj} of DIRECTIONS) {
        let neighbor = map[square.i + di]?.[square.j + dj];
        if (!neighbor) continue;
        let drop = exposedDrop(square, neighbor);
        if (drop < 100) continue;
        let layers = ledgeCount(drop);
        if (drop > steepest) {
            steepest = drop;
            face = {di, dj, layers};
        }
        let tangent = rivers?.channelTangent(neighbor.i + 0.5, neighbor.j + 0.5);
        if (!tangent) continue;
        let length = Math.hypot(di, dj);
        let across = 1 - Math.abs(di * tangent.x + dj * tangent.y) / length;
        if (across < 0.20) continue;
        let score = across * Math.sqrt(drop) / length;
        if (!di || !dj) cardinalBanks.push({face: {di, dj, layers}, drop, tangent});
        if (score > bankScore) {
            bankScore = score;
            bankDrop = drop;
            bank = {di, dj, layers};
        }
    }
    // The river guides a real bank face, while a much larger drop still reads as a fall.
    if (!bank || bankDrop < steepest * 0.68) return face;
    let banks = cardinalBanks.filter(item => item.drop >= steepest * 0.68).sort((a, b) => b.drop - a.drop);
    let first = banks[0];
    for (let second of banks.slice(1)) {
        if (second.face.di * first.face.di + second.face.dj * first.face.dj !== 0) continue;
        let di = first.face.di + second.face.di, dj = first.face.dj + second.face.dj;
        let bend = Math.abs(second.tangent.x * first.tangent.x + second.tangent.y * first.tangent.y) < 0.92;
        // A straight diagonal channel has two adjacent downhill tiles on the same bank.
        // Their shared face crosses the far edges and joins the diagonal faces one tile back.
        let acrossChannel = [first.tangent, second.tangent].every(tangent =>
            Math.abs(di * tangent.x + dj * tangent.y) * Math.SQRT1_2 <= 0.35);
        if (bend || acrossChannel) return {
            di, dj, layers: Math.max(first.face.layers, second.face.layers), corner: bend ? 'bend' : 'diagonal',
        };
    }
    return bank;
}

function cliffPorts({di, dj, corner}: Cliff): [CliffPort, CliffPort] {
    let across = corner ? -1 : 1;
    if (di && dj) return [
        {side: {x: di * across, y: 0}, toward: {x: 0, y: dj}},
        {side: {x: 0, y: dj * across}, toward: {x: di, y: 0}},
    ];
    let toward = {x: di, y: dj};
    return [
        {side: {x: -dj, y: di}, toward},
        {side: {x: dj, y: -di}, toward},
    ];
}

function sharedCliff(port: CliffPort, neighbor?: Cliff): Cliff | null {
    if (!neighbor) return null;
    let connected = cliffPorts(neighbor).some(other => other.side.x === -port.side.x && other.side.y === -port.side.y
        && other.toward.x === port.toward.x && other.toward.y === port.toward.y);
    return connected ? neighbor : null;
}

function cliffNeighbor(map: Square[][], cliffs: ReadonlyMap<Square, Cliff>, square: Square, {side}: CliffPort): Cliff | undefined {
    return cliffs.get(map[square.i + side.x]?.[square.j + side.y]);
}

function connectRiverBank(map: Square[][], cliffs: ReadonlyMap<Square, Cliff>, square: Square, face: Cliff,
    rivers: RiverTerrain): Cliff {
    let {i, j} = square;
    let {di, dj} = face;
    if (face.corner) return face;
    let drop = exposedDrop(square, map[i + di][j + dj]);
    let diagonal = di !== 0 && dj !== 0;
    let alternatives = diagonal ? [{di, dj: 0}, {di: 0, dj}] : [{di: dj, dj: di}, {di: -dj, dj: -di}];
    // A rounded channel can hide a bank from the direction check at a turn.
    // Use the alternate face when both neighboring ledges meet it and the drop supports it.
    for (let direction of alternatives) {
        let neighbor = map[i + direction.di]?.[j + direction.dj];
        if (!neighbor) continue;
        let directDrop = exposedDrop(square, neighbor);
        if (directDrop < Math.max(100, drop * 0.68) || !rivers.channelTangent(neighbor.i + 0.5, neighbor.j + 0.5)) continue;
        let alternate: Cliff = diagonal ? {...direction, layers: ledgeCount(directDrop)} : {
            di: di + direction.di, dj: dj + direction.dj, layers: Math.max(face.layers, ledgeCount(directDrop)), corner: 'bend',
        };
        if (cliffPorts(alternate).every(port => sharedCliff(port, cliffNeighbor(map, cliffs, square, port)))) return alternate;
    }
    return face;
}

function stepSize(layers: number): number {
    return Math.min(0.88, 0.16 + layers * 0.17) / layers;
}

function atPort({side, toward}: CliffPort, inset: number): Point {
    return {x: side.x * 0.5 + toward.x * (0.5 - inset), y: side.y * 0.5 + toward.y * (0.5 - inset)};
}

export function cliffLedgeAtEdge(face: Cliff, rank: number, edge: number, neighbor?: Cliff): {crest: Point; foot: Point} {
    let port = cliffPorts(face)[edge];
    let joins = sharedCliff(port, neighbor);
    let connected = joins && joins.layers > rank;
    let step = stepSize(connected ? Math.max(face.layers, joins.layers) : face.layers);
    let inset = (rank + 1) * step;
    let crest = atPort(port, inset);
    let foot = connected ? atPort(port, inset - 0.81 * step) : crest;
    return {crest, foot};
}

export function drawDetailedCliffs(context: CanvasRenderingContext2D, map: Square[][],
    startI: number, startJ: number, width: number, height: number, resolution: number, rivers?: RiverTerrain | null): Map<Square, Cliff> {
    let candidates = new Map<Square, Cliff>();
    let padding = rivers ? 2 : 1;
    for (let i = Math.max(0, startI - padding); i < Math.min(map.length, startI + width + padding); i++) {
        for (let j = Math.max(0, startJ - padding); j < Math.min(map[i].length, startJ + height + padding); j++) {
            let square = map[i][j], face = detailedCliff(map, square, rivers);
            if (face) candidates.set(square, face);
        }
    }
    let cliffs = candidates;
    if (rivers) {
        cliffs = new Map(candidates);
        for (let [square, face] of candidates) {
            if (square.i < startI - 1 || square.i > startI + width || square.j < startJ - 1 || square.j > startJ + height) continue;
            cliffs.set(square, connectRiverBank(map, candidates, square, face, rivers));
        }
    }
    for (let i = startI; i < startI + width; i++) {
        for (let j = startJ; j < startJ + height; j++) {
            let square = map[i][j], face = cliffs.get(square);
            if (!face) continue;
            let neighbors = cliffPorts(face).map(port => cliffNeighbor(map, cliffs, square, port));
            drawCliff(context, square, face, neighbors, i - startI, j - startJ, resolution);
        }
    }
    return cliffs;
}

function drawCliff(context: CanvasRenderingContext2D, square: Square, face: Cliff, neighbors: (Cliff | undefined)[],
    x: number, y: number, resolution: number): void {
    let {di, dj, layers} = face;
    let length = Math.hypot(di, dj);
    let normal = {x: di / length, y: dj / length};
    let light = -(normal.x + normal.y) * Math.SQRT1_2;

    context.save();
    context.scale(resolution, resolution);
    context.beginPath();
    context.rect(x, y, 1, 1);
    context.clip();
    context.translate(x + 0.5, y + 0.5);
    for (let rank = layers - 1; rank >= 0; rank--) {
        let ports = cliffPorts(face);
        let step = stepSize(layers);
        let crestInset = (rank + 1) * step, footInset = (rank + 1 - 0.81) * step;
        let nominal = ports.map(port => ({
            crest: atPort(port, crestInset),
            foot: atPort(port, footInset),
        }));
        let edges = ports.map((_, index) => cliffLedgeAtEdge(face, rank, index, neighbors[index]));
        let ridge: Point[] = [], base: Point[] = [];
        for (let column = 0; column <= 8; column++) {
            let t = column / 8;
            let from = smooth(1 - t * 3);
            let to = smooth(1 - (1 - t) * 3);
            let ripple = (terrainRandom(square.i * 17 + column, square.j * 31 + rank) - 0.5)
                * step * 0.23 * (1 - from - to);
            let point = (part: 'crest' | 'foot') => {
                let a = nominal[0][part], b = nominal[1][part];
                let start = edges[0][part], end = edges[1][part];
                let elbow = face.corner === 'bend' ? 2 * t * (1 - t) : 0;
                let inset = part === 'crest' ? crestInset : footInset;
                return {
                    x: a.x * (1 - t - elbow / 2) + b.x * (t - elbow / 2) + di * (0.5 - inset) * elbow
                        + (start.x - a.x) * from + (end.x - b.x) * to + normal.x * ripple,
                    y: a.y * (1 - t - elbow / 2) + b.y * (t - elbow / 2) + dj * (0.5 - inset) * elbow
                        + (start.y - a.y) * from + (end.y - b.y) * to + normal.y * ripple,
                };
            };
            ridge.push(point('crest'));
            base.push(point('foot'));
        }
        drawLedge(context, ridge, base, step, light);
    }
    context.restore();
}

function drawLedge(context: CanvasRenderingContext2D, ridge: Point[], base: Point[], step: number, light: number): void {
    let center = ridge[4], foot = base[4];
    let shade = Math.round(light * 21);
    let stone = context.createLinearGradient(center.x, center.y, foot.x, foot.y);
    stone.addColorStop(0, `rgb(${161 + shade}, ${148 + shade}, ${130 + shade})`);
    stone.addColorStop(0.37, `rgb(${129 + shade}, ${119 + shade}, ${104 + shade})`);
    stone.addColorStop(1, `rgb(${76 + shade}, ${71 + shade}, ${64 + shade})`);

    context.beginPath();
    context.moveTo(ridge[0].x, ridge[0].y);
    for (let point of ridge.slice(1)) context.lineTo(point.x, point.y);
    for (let i = base.length - 1; i >= 0; i--) context.lineTo(base[i].x, base[i].y);
    context.closePath();
    context.fillStyle = stone;
    context.fill();

    for (let column = 1; column < ridge.length; column++) {
        let a = ridge[column - 1], b = ridge[column], c = base[column - 1], d = base[column];
        context.beginPath();
        context.moveTo(a.x, a.y);
        context.lineTo(b.x, b.y);
        context.lineTo(c.x * 0.6 + d.x * 0.4, c.y * 0.6 + d.y * 0.4);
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
