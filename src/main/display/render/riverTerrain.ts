import { SPRITE_SIZE } from '../../constant/constant';
import { Point } from '../camera';
import { Reach, sampleReach } from './riverGeometry';

type Bank = {reach: Reach; points: Point[]};
type Mouth = {point: Point; radius: number};
const GROUND_CROWN = {scale: 1, aboveRiver: false};
const BLOCKED_CROWN = {scale: 0, aboveRiver: false};
// The crowns have transparent gutters inside their atlas frames.
const CROWN_RADIUS = 0.42;

function segmentDistanceSquared(a: Point, b: Point, x: number, y: number): number {
    let dx = b.x - a.x, dy = b.y - a.y;
    let lengthSquared = dx * dx + dy * dy;
    let t = lengthSquared > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / lengthSquared)) : 0;
    return (x - a.x - t * dx) ** 2 + (y - a.y - t * dy) ** 2;
}

function distanceToBank(bank: Bank, x: number, y: number): number {
    let nearest = Infinity;
    for (let i = 1; i < bank.points.length; i++) {
        nearest = Math.min(nearest, segmentDistanceSquared(bank.points[i - 1], bank.points[i], x, y));
    }
    return Math.sqrt(nearest) - bank.reach.river.width / 2;
}

export class RiverTerrain {
    private tiles = new Map<string, Bank[]>();
    private mouths = new Map<string, Mouth[]>();

    constructor(reaches: Reach[]) {
        for (let reach of reaches) {
            let {loc, flowTo, width} = reach.river;
            let start = loc.submerged ? 0.46 : 0;
            let end = flowTo.submerged ? 0.54 : 1;
            let points = Array.from({length: 9}, (_, index) => sampleReach(reach, start + (end - start) * index / 8).point);
            let bank = {reach, points};
            let rim = width / 2 + SPRITE_SIZE * CROWN_RADIUS;
            let minX = Math.floor((Math.min(...points.map(point => point.x)) - rim) / SPRITE_SIZE);
            let maxX = Math.floor((Math.max(...points.map(point => point.x)) + rim) / SPRITE_SIZE);
            let minY = Math.floor((Math.min(...points.map(point => point.y)) - rim) / SPRITE_SIZE);
            let maxY = Math.floor((Math.max(...points.map(point => point.y)) + rim) / SPRITE_SIZE);
            for (let x = minX; x <= maxX; x++) {
                for (let y = minY; y <= maxY; y++) {
                    let key = x + ',' + y;
                    let banks = this.tiles.get(key) ?? [];
                    if (!banks.length) this.tiles.set(key, banks);
                    banks.push(bank);
                }
            }
            if (loc.submerged || flowTo.submerged) {
                this.addMouth({point: sampleReach(reach, loc.submerged ? 0.44 : 0.56).point, radius: width / 2 + 1});
            }
        }
    }

    private addMouth(mouth: Mouth): void {
        let {point, radius} = mouth;
        let left = Math.floor((point.x - radius) / SPRITE_SIZE);
        let right = Math.floor((point.x + radius) / SPRITE_SIZE);
        let top = Math.floor((point.y - radius) / SPRITE_SIZE);
        let bottom = Math.floor((point.y + radius) / SPRITE_SIZE);
        for (let x = left; x <= right; x++) {
            for (let y = top; y <= bottom; y++) {
                let key = x + ',' + y;
                let mouths = this.mouths.get(key) ?? [];
                if (!mouths.length) this.mouths.set(key, mouths);
                mouths.push(mouth);
            }
        }
    }

    mouthCoverage(x: number, y: number): number {
        let nearby = this.mouths.get(Math.floor(x) + ',' + Math.floor(y));
        let coverage = 0;
        for (let {point, radius} of nearby ?? []) {
            let distance = Math.hypot(x * SPRITE_SIZE - point.x, y * SPRITE_SIZE - point.y);
            let t = Math.max(0, Math.min(1, (1 - distance / radius) * 2.5));
            coverage = Math.max(coverage, t * t * (3 - 2 * t));
        }
        return coverage;
    }

    distanceFromChannel(x: number, y: number): number {
        let banks = this.tiles.get(Math.floor(x) + ',' + Math.floor(y));
        let nearest = Infinity;
        for (let bank of banks ?? []) nearest = Math.min(nearest, distanceToBank(bank, x * SPRITE_SIZE, y * SPRITE_SIZE));
        return nearest;
    }

    channelTangent(x: number, y: number): Point | null {
        let banks = this.tiles.get(Math.floor(x) + ',' + Math.floor(y));
        if (!banks) return null;
        let nearest = (SPRITE_SIZE * 0.64) ** 2;
        let dx = 0, dy = 0;
        for (let {points} of banks) {
            for (let i = 1; i < points.length; i++) {
                let a = points[i - 1], b = points[i];
                let distance = segmentDistanceSquared(a, b, x * SPRITE_SIZE, y * SPRITE_SIZE);
                if (distance >= nearest) continue;
                nearest = distance;
                dx = b.x - a.x;
                dy = b.y - a.y;
            }
        }
        let length = Math.hypot(dx, dy);
        return length > 0 ? {x: dx / length, y: dy / length} : null;
    }

    canPlaceProp(x: number, y: number, size: number): boolean {
        return this.distanceFromChannel(x, y) >= Math.min(0.9, size * SPRITE_SIZE * 0.3);
    }

    canopyPlacement(x: number, y: number, size: number, rainforest: boolean): {scale: number; aboveRiver: boolean} {
        let banks = this.tiles.get(Math.floor(x) + ',' + Math.floor(y));
        if (!banks) return GROUND_CROWN;
        let radius = size * SPRITE_SIZE * CROWN_RADIUS;
        let allowedRadius = radius;
        let overhang = false;
        for (let bank of banks) {
            let distance = distanceToBank(bank, x * SPRITE_SIZE, y * SPRITE_SIZE);
            if (distance < 0.06) return BLOCKED_CROWN;
            if (distance >= radius) continue;
            overhang = true;
            let width = bank.reach.river.width;
            let wide = Math.min(1, Math.max(0, (width - 0.55) / 0.75));
            let cover = rainforest ? 0.94 - 0.64 * wide : 0.82 - 0.58 * wide;
            allowedRadius = Math.min(allowedRadius, distance + width * cover);
        }
        // Very near-bank trees can stay at their original size below the water layer.
        if (!overhang || allowedRadius < radius * 0.60) return GROUND_CROWN;
        return {scale: allowedRadius / radius, aboveRiver: true};
    }

}
