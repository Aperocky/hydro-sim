import * as PIXI from 'pixi.js';
import { Square } from '../../components/square';
import { SPRITE_SIZE } from '../../constant/constant';
import { Biome, getBiome } from '../../sim/util/biome';
import { Point } from '../camera';
import { Reach, reachGradient, RiverLine, sampleReach } from './riverGeometry';
import { colorCode, lakeColor, WATER_BANK } from './waterPalette';
import { smooth } from './surfaceSampling';

const RIVER_WATER = 0x3d7c8b;
const MIDDLE_WATER = 0x10a5f5;
const RIVER_SHORE = colorCode(WATER_BANK);
const MIN_SHORE_FLOW = 300_000_000;
const FOAM_COLOR = 0xf4faf8;
type Stroke = {color: number; width: number; opacity: number};
export const RIVER_PASSES = ['shore', 'marsh water', 'water', 'riffles'] as const;
export type RiverPass = typeof RIVER_PASSES[number];

function shoreStrength(volume: number): number {
    return volume > MIN_SHORE_FLOW ? 0.62 + 0.38 * smooth((volume - MIN_SHORE_FLOW) / 950_000_000) : 0;
}

function whitewater(gradient: number): number {
    return smooth((gradient - 4) / 16);
}

export function drawOverviewRivers(graphics: PIXI.Graphics, rivers: RiverLine[]): void {
    for (let river of rivers) {
        let strength = shoreStrength(river.volume);
        if (strength > 0) drawOverviewReach(graphics, river, strength);
    }
    for (let river of rivers) drawOverviewReach(graphics, river, 0);
}

function drawOverviewReach(graphics: PIXI.Graphics, river: RiverLine, shore: number): void {
    let {loc, flowTo, width} = river;
    let x = (loc.i + 0.5) * SPRITE_SIZE, y = (loc.j + 0.5) * SPRITE_SIZE;
    let dx = (flowTo.i - loc.i) * SPRITE_SIZE, dy = (flowTo.j - loc.j) * SPRITE_SIZE;
    let length = Math.hypot(dx, dy);
    let start = loc.submerged ? 0.5 - 0.5 / length : 0;
    let end = flowTo.submerged ? 0.5 + 0.5 / length : 1;
    if (shore) {
        let fromDry = !loc.submerged && getBiome(loc) !== Biome.Marsh;
        let toDry = !flowTo.submerged && getBiome(flowTo) !== Biome.Marsh;
        if (!fromDry && !toDry) return;
        start = fromDry ? 0 : 0.55;
        end = toDry ? 1 : 0.45;
        graphics.lineStyle(width + 0.49 * shore, RIVER_SHORE, 0.82 * shore);
    } else {
        let foam = whitewater(reachGradient(river, length / SPRITE_SIZE));
        graphics.lineStyle(width, blendColor(MIDDLE_WATER, FOAM_COLOR, foam * 0.88));
    }
    graphics.moveTo(x + dx * start, y + dy * start);
    graphics.lineTo(x + dx * end, y + dy * end);
}

export function drawRiverReaches(graphics: PIXI.Graphics, reaches: Reach[], detailed: boolean, pass: RiverPass): void {
    switch (pass) {
        case 'shore':
            drawRiverShores(graphics, reaches);
            break;
        case 'marsh water':
            drawRiverStroke(graphics, reaches, reach => ({
                color: RIVER_WATER,
                width: reach.river.width + Math.min(0.34, reach.river.width * 0.34) * reach.marsh,
                opacity: reach.marsh * 0.24,
            }), true);
            break;
        case 'water':
            drawRiverStroke(graphics, reaches, reach => ({
                color: detailed ? RIVER_WATER : blendColor(MIDDLE_WATER, FOAM_COLOR, whitewater(reach.gradient) * 0.56),
                width: reach.river.width, opacity: 1 - reach.marsh * (detailed ? 0.22 : 0.12),
            }), detailed);
            break;
        case 'riffles':
            for (let reach of reaches) drawRiffles(graphics, reach, detailed);
            break;
    }
}

function drawRiverStroke(graphics: PIXI.Graphics, reaches: Reach[], style: (reach: Reach) => Stroke, detailed: boolean): void {
    let caps = new Map<Square, {point: Point; stroke: Stroke}>();
    for (let reach of reaches) {
        let {loc, flowTo} = reach.river;
        let stroke = style(reach);
        if (!stroke.opacity) continue;
        if (detailed && (loc.submerged || flowTo.submerged)) {
            drawMouth(graphics, reach, stroke);
        } else drawCurve(graphics, reach, stroke);

        for (let [square, point] of [[loc, reach.start], [flowTo, reach.end]] as const) {
            if (square.submerged) continue;
            if ((caps.get(square)?.stroke.width ?? 0) < stroke.width) caps.set(square, {point, stroke});
        }
    }
    drawCaps(graphics, caps);
}

function drawCaps(graphics: PIXI.Graphics, caps: Map<Square, {point: Point; stroke: Stroke}>): void {
    if (!caps.size) return;
    graphics.lineStyle(0);
    for (let {point, stroke} of caps.values()) {
        graphics.beginFill(stroke.color, stroke.opacity);
        graphics.drawCircle(point.x, point.y, stroke.width / 2);
        graphics.endFill();
    }
}

function drawCurve(graphics: PIXI.Graphics, reach: Reach, stroke: Stroke, first = 0, last = 1): void {
    graphics.lineStyle(stroke.width, stroke.color, stroke.opacity);
    if (first === 0 && last === 1) {
        graphics.moveTo(reach.start.x, reach.start.y);
        graphics.bezierCurveTo(reach.controlFrom.x, reach.controlFrom.y, reach.controlTo.x, reach.controlTo.y, reach.end.x, reach.end.y);
        return;
    }
    let a = sampleReach(reach, first), b = sampleReach(reach, last);
    let handle = (last - first) / 3;
    graphics.moveTo(a.point.x, a.point.y);
    graphics.bezierCurveTo(a.point.x + handle * a.velocity.x, a.point.y + handle * a.velocity.y,
        b.point.x - handle * b.velocity.x, b.point.y - handle * b.velocity.y, b.point.x, b.point.y);
}

function drawRiverShores(graphics: PIXI.Graphics, reaches: Reach[]): void {
    let caps = new Map<Square, {point: Point; stroke: Stroke}>();
    for (let reach of reaches) {
        let {loc, flowTo, width} = reach.river;
        let strength = shoreStrength(reach.river.volume);
        if (strength === 0) continue;
        let fromDry = !loc.submerged && reach.marshFrom < 1;
        let toDry = !flowTo.submerged && reach.marshTo < 1;
        if (!fromDry && !toDry) continue;
        let stroke = {color: RIVER_SHORE, width: width + 0.44 * strength, opacity: 0.78 * strength};
        if (fromDry && toDry) {
            drawCurve(graphics, reach, stroke);
        } else {
            // Fade the dry bank out before the centerline enters a lake or marsh.
            for (let [first, last, fade] of [[0, 0.31, 1], [0.30, 0.40, 0.59], [0.39, 0.47, 0.23]]) {
                drawCurve(graphics, reach, {...stroke, opacity: stroke.opacity * fade},
                    fromDry ? first : 1 - last, fromDry ? last : 1 - first);
            }
        }
        for (let [square, point, dry] of [[loc, reach.start, fromDry], [flowTo, reach.end, toDry]] as const) {
            if (dry && (caps.get(square)?.stroke.width ?? 0) < stroke.width) caps.set(square, {point, stroke});
        }
    }
    drawCaps(graphics, caps);
}

function drawMouth(graphics: PIXI.Graphics, reach: Reach, stroke: Stroke): void {
    let wet = reach.river.loc.submerged ? reach.river.loc : reach.river.flowTo;
    let lake = lakeColor(wet.depth);
    let floodedAtStart = reach.river.loc.submerged;
    function part(from: number, to: number, width: number, color: number, opacity: number): void {
        let first = floodedAtStart ? 1 - to : from;
        let last = floodedAtStart ? 1 - from : to;
        drawCurve(graphics, reach, {width, color, opacity}, first, last);
    }
    let fadeStart = 0.48;
    part(0, fadeStart + 0.02, stroke.width, stroke.color, stroke.opacity);
    let steps = 9;
    for (let i = 0; i < steps; i++) {
        let fraction = (i + 0.5) / steps;
        let fade = fraction * fraction * (3 - 2 * fraction);
        let from = fadeStart + i / steps * (1 - fadeStart);
        let to = Math.min(1, from + (1 - fadeStart) / steps + 0.013);
        let width = stroke.width * (1 + fade * 0.16);
        let color = blendColor(stroke.color, lake, fade);
        part(from, to, width, color, stroke.opacity * (1 - fade));
    }
}

function blendColor(from: number, to: number, fraction: number): number {
    if (fraction === 0) return from;
    let blend = (shift: number) => {
        let a = (from >> shift) & 255;
        return Math.round(a + (((to >> shift) & 255) - a) * fraction) << shift;
    };
    return blend(16) | blend(8) | blend(0);
}

function drawRiffles(graphics: PIXI.Graphics, reach: Reach, detailed: boolean): void {
    let force = whitewater(reach.gradient);
    if (force < 0.08) return;
    let width = reach.river.width;
    if (!detailed && width < 0.54) return; // The middle stroke color carries the effect on smaller streams.
    let first = reach.river.loc.submerged ? 0.57 : 0.08;
    let last = reach.river.flowTo.submerged ? 0.43 : 0.92;
    let count = Math.max(1, Math.round((detailed ? 4 + 4 * force : 2 + 2 * force) * (last - first)));
    drawCurve(graphics, reach, {
        width: width * (0.39 + force * 0.26),
        color: 0xb0dddd,
        opacity: force * 0.38,
    }, first, last);

    let {i, j} = reach.river.loc;
    for (let n = 0; n < count; n++) {
        let grain = Math.sin(i * 2.157 + j * 1.61 + n * 3.813);
        let t = first + (last - first) * ((n + 0.5 + grain * 0.18) / count);
        let {point, velocity} = sampleReach(reach, t);
        let length = Math.hypot(velocity.x, velocity.y);
        if (length === 0) continue;
        let dx = velocity.x / length, dy = velocity.y / length;
        let side = (n % 2 ? 1 : -1) * (0.73 + grain * 0.21);
        let spread = width * (0.25 + force * 0.13);
        let curl = width * (0.13 + grain * 0.06);
        let thickness = Math.min(width * 0.23, 0.05 + force * (0.095 + width * 0.065));
        graphics.lineStyle(thickness, FOAM_COLOR, 0.29 + force * 0.60);
        graphics.moveTo(point.x - dy * spread * side, point.y + dx * spread * side);
        graphics.quadraticCurveTo(point.x + dx * curl - dy * spread * side * 0.28,
            point.y + dy * curl + dx * spread * side * 0.28, point.x + dy * spread * 0.62, point.y - dx * spread * 0.62);
        if (!detailed || force < 0.45 || width < 0.48) continue;
        graphics.lineStyle(thickness * 0.62, 0xcfe9e3, force * 0.68);
        graphics.moveTo(point.x + dy * spread * side * 0.56, point.y - dx * spread * side * 0.56);
        graphics.lineTo(point.x + dx * curl * 1.24 + dy * spread * side * 0.71,
            point.y + dy * curl * 1.24 - dx * spread * side * 0.71);
    }
}
