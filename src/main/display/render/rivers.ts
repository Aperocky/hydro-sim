import * as PIXI from 'pixi.js';
import { Sim } from '../../sim/sim';
import { RiverOutflow } from '../../components/flow';
import { Square, SquareUtil } from '../../components/square';
import * as constants from '../../constant/constant';


const SPRITE_SIZE = constants.SPRITE_SIZE;
const VOLUME_START = 30000000;
const VOLUME_ONE_PIXEL = 100000000;
const VOLUME_MAX_WIDTH = 5000000000;
const WIDTH_EXPONENT = Math.log(SPRITE_SIZE) / Math.log(VOLUME_MAX_WIDTH / VOLUME_ONE_PIXEL);


type RiverLine = {
    loc: Square;
    flowTo: Square;
    width: number;
}


function getLineWidth(volume: number): number {
    // Constant percentage growth: each doubling of flow adds about 28% width.
    if (volume >= VOLUME_MAX_WIDTH) return SPRITE_SIZE;
    return Math.pow(volume / VOLUME_ONE_PIXEL, WIDTH_EXPONENT);
}


export class RiverManager {

    graphics: PIXI.Graphics;
    currentRivers: RiverLine[];
    private detailGraphics: PIXI.Graphics | null = null;
    private detailDirty = true;

    constructor() {
        this.graphics = new PIXI.Graphics();
        this.currentRivers = [];
    }

    clear() {
        this.graphics.clear();
        this.currentRivers = [];
    }

    getRivers(sim: Sim) {
        this.currentRivers = [];
        let drawn = new Set<number>();
        let followed = new Set<number>();
        let continuation: Square[] = [];
        let append = (square: Square, outflow: RiverOutflow) => {
            if (outflow.volume <= 0) return;
            let key = (square.i * sim.size + square.j) * 10 + outflow.direction;
            if (drawn.has(key)) return;
            let offset = constants.DIRECTIONS.get(outflow.direction);
            let flowTo = sim.map[square.i + offset[0]][square.j + offset[1]];
            // Lake tiles already supply the connection when both ends are water.
            if (square.submerged && flowTo.submerged) return;
            drawn.add(key);
            this.currentRivers.push({loc: square, flowTo, width: Math.max(0.4, getLineWidth(outflow.volume))});
            if (!flowTo.submerged) continuation.push(flowTo);
        };
        for (let row of sim.map) {
            for (let square of row) {
                for (let outflow of square.flow.outFlows) {
                    if (outflow.volume >= VOLUME_START) append(square, outflow);
                }
            }
        }
        // Keep the downstream end of a visible channel connected even if aquifer
        // losses or a fork reduce its flow below the normal drawing threshold.
        for (let index = 0; index < continuation.length; index++) {
            let square = continuation[index];
            let key = square.i * sim.size + square.j;
            if (followed.has(key)) continue;
            followed.add(key);
            for (let outflow of square.flow.outFlows) append(square, outflow);
        }
        // A spillway can be a dry shoreline tile: connect the lake edge to the
        // channel's starting center rather than leaving half a tile of bare land.
        for (let basin of Array.from(new Set(sim.superBasins.values()))) {
            if (!basin.isFull || !basin.basinHold || basin.basinHold.holdMember < 0) continue;
            let loc = SquareUtil.locFromId(basin.basinHold.holdMember);
            let hold = sim.map[loc.i][loc.j];
            if (hold.submerged) continue;
            let outlet = hold.flow.outFlows.find(flow => drawn.has((hold.i * sim.size + hold.j) * 10 + flow.direction));
            if (!outlet) continue;
            let direction = constants.DIRECTIONS.get(outlet.direction);
            let shore: Square | null = null;
            let bestAlignment = -Infinity;
            SquareUtil.getAdjacentSquares(hold.i, hold.j, sim.size).forEach((coords, key) => {
                let square = sim.map[coords[0]][coords[1]];
                if (!square.submerged || sim.superBasins.get(square.basin) !== basin) return;
                let offset = constants.DIRECTIONS.get(key);
                let alignment = -(offset[0] * direction[0] + offset[1] * direction[1]) / Math.hypot(...offset);
                if (alignment > bestAlignment) {
                    shore = square;
                    bestAlignment = alignment;
                }
            });
            if (shore) this.currentRivers.push({loc: shore, flowTo: hold, width: Math.max(0.4, getLineWidth(outlet.volume))});
        }
    }

    draw(mapContainer: PIXI.Container) {
        this.graphics.clear();
        this.detailDirty = true;
        this.drawLines(this.graphics, false, 0x10a5f5);
        if (this.graphics.parent !== mapContainer) mapContainer.addChild(this.graphics);
    }

    setDetailed(detailed: boolean, mapContainer: PIXI.Container): void {
        this.graphics.visible = !detailed;
        if (detailed && !this.detailGraphics) {
            this.detailGraphics = new PIXI.Graphics();
            mapContainer.addChild(this.detailGraphics);
        }
        if (!this.detailGraphics) return;
        this.detailGraphics.visible = detailed;
        if (!detailed || !this.detailDirty) return;
        this.detailDirty = false;
        this.detailGraphics.clear();
        this.drawLines(this.detailGraphics, true, 0x314d3f, 0.30);
        this.drawLines(this.detailGraphics, true, 0x508a97);
    }

    private drawLines(graphics: PIXI.Graphics, detailed: boolean, color: number, bankWidth = 0): void {
        let caps = new Map<string, {x: number; y: number; radius: number}>();
        let cap = (x: number, y: number, radius: number) => {
            let key = x + ',' + y;
            if (!caps.has(key) || caps.get(key).radius < radius) caps.set(key, {x, y, radius});
        };
        this.currentRivers.forEach((river) => {
            let x = river.loc.i * SPRITE_SIZE + SPRITE_SIZE/2;
            let y = river.loc.j * SPRITE_SIZE + SPRITE_SIZE/2;
            let dx = (river.flowTo.i - river.loc.i) * SPRITE_SIZE;
            let dy = (river.flowTo.j - river.loc.j) * SPRITE_SIZE;
            // End just inside the water tile, including diagonal corner entries.
            let overlap = river.loc.submerged || river.flowTo.submerged
                ? (detailed ? 1.05 : 0.5) / Math.sqrt(dx * dx + dy * dy) : 0;
            let start = river.loc.submerged ? 0.5 - overlap : 0;
            let end = river.flowTo.submerged ? 0.5 + overlap : 1;
            let width = detailed ? Math.min(1.75, river.width * 0.57) + bankWidth : river.width;
            let startX = x + dx * start, startY = y + dy * start;
            let endX = x + dx * end, endY = y + dy * end;
            if (detailed) {
                let turn = (Math.imul(river.loc.i, 31) + river.loc.j + river.flowTo.j) % 2 ? 0.08 : -0.08;
                graphics.lineStyle(width, color);
                graphics.moveTo(startX, startY);
                graphics.quadraticCurveTo((startX + endX) / 2 - dy * turn, (startY + endY) / 2 + dx * turn, endX, endY);
                cap(startX, startY, width / 2);
                cap(endX, endY, width / 2);
            } else {
                graphics.lineStyle(width, color);
                graphics.moveTo(startX, startY);
                graphics.lineTo(endX, endY);
            }
        });
        if (caps.size) {
            graphics.lineStyle(0);
            graphics.beginFill(color);
            for (let {x, y, radius} of caps.values()) graphics.drawCircle(x, y, radius);
            graphics.endFill();
        }
    }
}
