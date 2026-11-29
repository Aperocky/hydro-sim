import { Square } from '../../components/square';
import { CLIFF_GRADIENT } from '../../sim/util/biome';

export const CARDINAL_EDGES = [
    {di: 0, dj: -1, angle: 0},
    {di: 1, dj: 0, angle: Math.PI / 2},
    {di: 0, dj: 1, angle: Math.PI},
    {di: -1, dj: 0, angle: -Math.PI / 2},
];

export function slopeVector(map: Square[][], square: Square): {x: number; y: number} {
    let altitudeAt = (di: number, dj: number) =>
        map[Math.max(0, Math.min(map.length - 1, square.i + di))]
            [Math.max(0, Math.min(map.length - 1, square.j + dj))].altitude;
    let nw = altitudeAt(-1, -1), n = altitudeAt(0, -1), ne = altitudeAt(1, -1);
    let w = altitudeAt(-1, 0), e = altitudeAt(1, 0);
    let sw = altitudeAt(-1, 1), s = altitudeAt(0, 1), se = altitudeAt(1, 1);
    return {
        x: ((ne + 2 * e + se) - (nw + 2 * w + sw)) / 8,
        y: ((sw + 2 * s + se) - (nw + 2 * n + ne)) / 8,
    };
}

export function downhillFaces(map: Square[][], square: Square): number[] {
    let drops = CARDINAL_EDGES.map(({di, dj}) =>
        square.altitude - (map[square.i + di]?.[square.j + dj]?.altitude ?? square.altitude));
    let max = Math.max(...drops);
    if (max < CLIFF_GRADIENT * 0.7 && square.flow.heightDiff <= CLIFF_GRADIENT) return [0, 0, 0, 0];
    // A second face is useful at diagonal drops, provided that edge also descends.
    return drops.map(drop => drop >= Math.max(CLIFF_GRADIENT * 0.46, max * 0.57) ? drop : 0);
}

export function reliefLight(slope: {x: number; y: number}): number {
    return -(slope.x + slope.y) * Math.SQRT1_2 / Math.max(50, Math.hypot(slope.x, slope.y));
}
