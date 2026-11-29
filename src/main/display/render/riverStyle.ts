import * as PIXI from 'pixi.js';
import { Square } from '../../components/square';
import { Point } from '../camera';
import { Reach, sampleReach } from './riverGeometry';
import { colorCode, lakeColor, MARSH_SHALLOWS, MARSH_WATER, SHALLOW_WATER, WATER_BANK } from './waterPalette';

const RIVER_WATER = 0x3d7c8b;
const MIDDLE_WATER = 0x10a5f5;
const SHALLOWS = colorCode(SHALLOW_WATER);
const BANK = colorCode(WATER_BANK);
const WETLAND_EDGE = colorCode(MARSH_SHALLOWS);
const WETLAND_WATER = colorCode(MARSH_WATER);

type Stroke = {color: number; width: number; opacity: number; water?: boolean};
export const RIVER_PASSES = ['bank', 'shallows', 'water', 'riffles'] as const;
export type RiverPass = typeof RIVER_PASSES[number];

export function drawRiverReaches(graphics: PIXI.Graphics, reaches: Reach[], detailed: boolean, pass: RiverPass): void {
    switch (pass) {
        case 'bank':
            drawRiverStroke(graphics, reaches, reach => ({
                color: blendColor(BANK, WETLAND_EDGE, reach.marsh),
                width: reach.river.width + Math.min(0.36, reach.river.width * 0.54) * (1 + reach.marsh * 0.6),
                opacity: 0.43 - reach.marsh * 0.23,
            }), true);
            break;
        case 'shallows':
            drawRiverStroke(graphics, reaches, reach => ({
                color: blendColor(SHALLOWS, WETLAND_EDGE, reach.marsh),
                width: reach.river.width + Math.min(0.18, reach.river.width * 0.29) * (1 + reach.marsh),
                opacity: 0.79 - reach.marsh * 0.40,
            }), true);
            break;
        case 'water':
            drawRiverStroke(graphics, reaches, reach => ({
                color: detailed ? blendColor(RIVER_WATER, WETLAND_WATER, reach.marsh) : MIDDLE_WATER,
                width: reach.river.width, opacity: 1, water: true,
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
        if (detailed && (loc.submerged || flowTo.submerged)) {
            drawMouth(graphics, reach, stroke);
        } else {
            graphics.lineStyle(stroke.width, stroke.color, stroke.opacity);
            graphics.moveTo(reach.start.x, reach.start.y);
            graphics.bezierCurveTo(reach.controlFrom.x, reach.controlFrom.y, reach.controlTo.x, reach.controlTo.y, reach.end.x, reach.end.y);
        }

        for (let [square, point] of [[loc, reach.start], [flowTo, reach.end]] as const) {
            if (square.submerged) continue;
            if ((caps.get(square)?.stroke.width ?? 0) < stroke.width) caps.set(square, {point, stroke});
        }
    }
    graphics.lineStyle(0);
    for (let {point, stroke} of caps.values()) {
        graphics.beginFill(stroke.color, stroke.opacity);
        graphics.drawCircle(point.x, point.y, stroke.width / 2);
        graphics.endFill();
    }
}

function drawMouth(graphics: PIXI.Graphics, reach: Reach, stroke: Stroke): void {
    let wet = reach.river.loc.submerged ? reach.river.loc : reach.river.flowTo;
    let lake = lakeColor(wet.depth);
    let floodedAtStart = reach.river.loc.submerged;
    function part(from: number, to: number, width: number, color: number, opacity: number): void {
        let first = floodedAtStart ? 1 - to : from;
        let last = floodedAtStart ? 1 - from : to;
        let a = sampleReach(reach, first), b = sampleReach(reach, last);
        let handle = (last - first) / 3;
        graphics.lineStyle(width, color, opacity);
        graphics.moveTo(a.point.x, a.point.y);
        graphics.bezierCurveTo(a.point.x + handle * a.velocity.x, a.point.y + handle * a.velocity.y,
            b.point.x - handle * b.velocity.x, b.point.y - handle * b.velocity.y, b.point.x, b.point.y);
    }
    let water = stroke.water;
    let fadeStart = water ? 0.48 : 0.42;
    let fadeEnd = water ? 1 : 0.79;
    part(0, fadeStart + 0.02, stroke.width, stroke.color, stroke.opacity);
    let steps = 9;
    for (let i = 0; i < steps; i++) {
        let fraction = (i + 0.5) / steps;
        let fade = fraction * fraction * (3 - 2 * fraction);
        let from = fadeStart + i / steps * (fadeEnd - fadeStart);
        let to = Math.min(fadeEnd, from + (fadeEnd - fadeStart) / steps + 0.013);
        let width = stroke.width * (1 + fade * (water ? 0.16 : -0.30));
        let color = water ? blendColor(stroke.color, lake, fade) : stroke.color;
        part(from, to, width, color, stroke.opacity * (1 - fade));
    }
}

function blendColor(from: number, to: number, fraction: number): number {
    let blend = (shift: number) => {
        let a = (from >> shift) & 255;
        return Math.round(a + (((to >> shift) & 255) - a) * fraction) << shift;
    };
    return blend(16) | blend(8) | blend(0);
}

function drawRiffles(graphics: PIXI.Graphics, reach: Reach, detailed: boolean): void {
    if (reach.gradient < (detailed ? 7 : 38) || reach.river.loc.submerged || reach.river.flowTo.submerged) return;
    let force = Math.min(1, reach.gradient / 72);
    let width = reach.river.width;
    if (width < (detailed ? 0.40 : 0.75)) return;
    let count = detailed ? reach.gradient > 32 ? 3 : reach.gradient > 15 ? 2 : 1 : 1;
    for (let i = 0; i < count; i++) {
        let {point, velocity} = sampleReach(reach, (i + 1) / (count + 1));
        let length = Math.hypot(velocity.x, velocity.y);
        let tx = velocity.x / length, ty = velocity.y / length;
        let spread = width * (0.19 + force * 0.21);
        let bow = width * 0.24;
        graphics.lineStyle(detailed ? 0.035 + force * 0.055 : 0.08, 0xc3e7db,
            ((detailed ? 0.38 : 0.33) + force * 0.34) * (detailed ? 1 - reach.marsh * 0.6 : 1));
        graphics.moveTo(point.x - ty * spread, point.y + tx * spread);
        graphics.quadraticCurveTo(point.x + tx * bow, point.y + ty * bow, point.x + ty * spread, point.y - tx * spread);
    }
}
