import { SPRITE_SIZE } from '../../constant/constant';
import { Point } from '../camera';
import { Reach, sampleReach } from './riverGeometry';

type Bank = {reach: Reach; points: Point[]};
type Mouth = {point: Point; radius: number};

function distanceToBank(bank: Bank, x: number, y: number): number {
    let nearest = Infinity;
    for (let i = 1; i < bank.points.length; i++) {
        let a = bank.points[i - 1], b = bank.points[i];
        let dx = b.x - a.x, dy = b.y - a.y;
        let t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)));
        nearest = Math.min(nearest, (x - a.x - t * dx) ** 2 + (y - a.y - t * dy) ** 2);
    }
    return Math.sqrt(nearest) - bank.reach.river.width / 2;
}

export class RiverTerrain {
    private tiles = new Map<string, Bank[]>();
    private mouths = new Map<string, Mouth[]>();

    constructor(reaches: Reach[]) {
        for (let reach of reaches) {
            // Ground clearance stays stable while hairline streams fade in.
            if (reach.river.width < 0.21) continue;
            let {loc, flowTo, width} = reach.river;
            let start = loc.submerged ? 0.46 : 0;
            let end = flowTo.submerged ? 0.54 : 1;
            let points = Array.from({length: 9}, (_, index) => sampleReach(reach, start + (end - start) * index / 8).point);
            let bank = {reach, points};
            let rim = width / 2 + (reach.marsh ? 1.25 : 0.9);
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

    canPlaceProp(x: number, y: number, size: number): boolean {
        return this.distanceFromChannel(x, y) >= Math.min(0.9, size * SPRITE_SIZE * 0.3);
    }

}
