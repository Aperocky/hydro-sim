import { Square } from '../../components/square';
import { SPRITE_SIZE } from '../../constant/constant';
import { Point } from '../camera';
import { Biome, getBiome } from '../../sim/util/biome';
import { CARDINAL_EDGES } from './terrainRelief';

export type RiverLine = {loc: Square; flowTo: Square; width: number; volume: number};
export type WorldBounds = {left: number; top: number; right: number; bottom: number};
export type Reach = {
    river: RiverLine;
    start: Point;
    controlFrom: Point;
    controlTo: Point;
    end: Point;
    gradient: number;
    marsh: number;
    marshFrom: number;
    marshTo: number;
};

function unit(x: number, y: number): Point {
    let length = Math.hypot(x, y);
    return length ? {x: x / length, y: y / length} : {x: 0, y: 0};
}

function heading(river: RiverLine): Point {
    return unit(river.flowTo.i - river.loc.i, river.flowTo.j - river.loc.j);
}

function shorePoint(square: Square, toward: Point, offset: number): Point {
    return {
        x: (square.i + 0.5) * SPRITE_SIZE + toward.x * offset,
        y: (square.j + 0.5) * SPRITE_SIZE + toward.y * offset,
    };
}

function waterLevel(square: Square): number {
    return square.altitude + (square.submerged ? square.depth : 0);
}

export function reachGradient({loc, flowTo}: RiverLine, distance: number): number {
    return Math.max(0, (waterLevel(loc) - waterLevel(flowTo)) / distance);
}

export function curveReaches(rivers: RiverLine[], map?: Square[][]): Reach[] {
    let incoming = new Map<Square, RiverLine>();
    let outgoing = new Map<Square, RiverLine>();
    let marsh = new Map<Square, number>();
    function marshAt(square: Square): number {
        let cached = marsh.get(square);
        if (cached !== undefined) return cached;
        let weight = getBiome(square) === Biome.Marsh ? 1 : 0;
        if (weight === 0 && map && !square.submerged) {
            for (let {di, dj} of CARDINAL_EDGES) {
                let neighbor = map[square.i + di]?.[square.j + dj];
                if (neighbor && getBiome(neighbor) === Biome.Marsh) {
                    weight = 0.42;
                    break;
                }
            }
        }
        marsh.set(square, weight);
        return weight;
    }
    for (let river of rivers) {
        if ((incoming.get(river.flowTo)?.width ?? 0) < river.width) incoming.set(river.flowTo, river);
        if ((outgoing.get(river.loc)?.width ?? 0) < river.width) outgoing.set(river.loc, river);
    }

    function tangent(at: Square, reachDirection: Point): Point {
        let from = incoming.get(at), to = outgoing.get(at);
        if (!from || !to || at.submerged) return reachDirection;
        let a = heading(from), b = heading(to);
        let forward = unit(a.x + b.x, a.y + b.y);
        // Secondary branches may leave a junction at a very different angle.
        if (forward.x * reachDirection.x + forward.y * reachDirection.y < 0.25) return reachDirection;
        return forward;
    }

    return rivers.map(river => {
        let {loc, flowTo} = river;
        let direction = heading(river);
        let distance = Math.hypot(flowTo.i - loc.i, flowTo.j - loc.j);
        let intoLake = Math.max(0, distance * SPRITE_SIZE / 2 - 1.65);
        let start = shorePoint(loc, direction, loc.submerged ? intoLake : 0);
        let end = shorePoint(flowTo, direction, flowTo.submerged ? -intoLake : 0);
        let from = tangent(loc, direction), to = tangent(flowTo, direction);
        let handle = Math.hypot(end.x - start.x, end.y - start.y) * 0.38;
        let marshFrom = marshAt(loc), marshTo = marshAt(flowTo);
        return {
            river, start, end,
            controlFrom: {x: start.x + from.x * handle, y: start.y + from.y * handle},
            controlTo: {x: end.x - to.x * handle, y: end.y - to.y * handle},
            gradient: reachGradient(river, distance),
            marsh: (marshFrom + marshTo) / 2, marshFrom, marshTo,
        };
    });
}

export function sampleReach(reach: Reach, t: number): {point: Point; velocity: Point} {
    let {start, controlFrom, controlTo, end} = reach;
    let s = 1 - t;
    let a = s * s * s, b = 3 * s * s * t, c = 3 * s * t * t, d = t * t * t;
    return {
        point: {
            x: a * start.x + b * controlFrom.x + c * controlTo.x + d * end.x,
            y: a * start.y + b * controlFrom.y + c * controlTo.y + d * end.y,
        },
        velocity: {
            x: 3 * (s * s * (controlFrom.x - start.x) + 2 * s * t * (controlTo.x - controlFrom.x) + t * t * (end.x - controlTo.x)),
            y: 3 * (s * s * (controlFrom.y - start.y) + 2 * s * t * (controlTo.y - controlFrom.y) + t * t * (end.y - controlTo.y)),
        },
    };
}
