import { SPRITE_SIZE } from '../../constant/constant';
import { Point } from '../camera';
import { Reach, sampleReach } from './riverGeometry';

type Bank = {reach: Reach; points: Point[]};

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

    constructor(reaches: Reach[]) {
        for (let reach of reaches) {
            // These channels are visible throughout close zoom. Hairline streams use the
            // same curved banks, without rebuilding terrain textures as they fade in.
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
        }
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

    paint(context: CanvasRenderingContext2D, i: number, j: number, width: number, height: number, resolution: number): boolean {
        let banks = new Set<Bank>();
        for (let x = i; x < i + width; x++) {
            for (let y = j; y < j + height; y++) {
                this.tiles.get(x + ',' + y)?.forEach(bank => banks.add(bank));
            }
        }
        if (!banks.size) return false;

        context.save();
        context.scale(resolution / SPRITE_SIZE, resolution / SPRITE_SIZE);
        context.translate(-i * SPRITE_SIZE, -j * SPRITE_SIZE);
        context.lineCap = context.lineJoin = 'round';
        const edges = [
            {spread: 1.55, y: 0.14, color: 'rgba(37, 45, 30, 0.12)', wet: 'rgba(63, 91, 62, 0.13)'},
            {spread: 1.04, y: -0.09, color: 'rgba(188, 168, 119, 0.23)', wet: 'rgba(89, 127, 81, 0.28)'},
            {spread: 0.48, y: 0.04, color: 'rgba(62, 50, 36, 0.28)', wet: 'rgba(45, 84, 71, 0.26)'},
        ];
        for (let edge of edges) {
            for (let {reach, points} of banks) {
                context.strokeStyle = reach.marsh ? edge.wet : edge.color;
                context.lineWidth = reach.river.width + edge.spread * Math.min(1, 0.32 + reach.river.width * 0.62) * (1 + reach.marsh * 0.32);
                context.beginPath();
                context.moveTo(points[0].x, points[0].y + edge.y);
                for (let point of points.slice(1)) context.lineTo(point.x, point.y + edge.y);
                context.stroke();
            }
        }
        context.restore();
        return true;
    }
}
