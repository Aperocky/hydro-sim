export type Color = [number, number, number];

export const SHALLOW_WATER: Color = [100, 151, 135];
export const DEEP_WATER: Color = [33, 89, 112];
export const WATER_BANK: Color = [160, 157, 105];
export const MARSH_GROUND: Color = [65, 103, 72];
export const MARSH_SHALLOWS: Color = [97, 132, 93];
export const MARSH_WATER: Color = [64, 109, 94];

export function waterDepthShade(depth: number): number {
    return 0.25 + 0.75 * Math.min(1, Math.log1p(Math.max(0, depth)) / 4);
}

export function colorCode(color: Color): number {
    return (Math.round(color[0]) << 16) | (Math.round(color[1]) << 8) | Math.round(color[2]);
}

export function lakeColor(depth: number): number {
    let shade = waterDepthShade(depth);
    return colorCode(SHALLOW_WATER.map((channel, index) => channel + (DEEP_WATER[index] - channel) * shade) as Color);
}
