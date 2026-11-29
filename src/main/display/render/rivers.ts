import * as PIXI from 'pixi.js';
import { Sim } from '../../sim/sim';
import { RiverOutflow } from '../../components/flow';
import { Square, SquareUtil } from '../../components/square';
import * as constants from '../../constant/constant';
import { curveReaches, Reach, RiverLine, WorldBounds } from './riverGeometry';
import { drawRiverReaches, RIVER_PASSES, RiverPass } from './riverStyle';
import { channelWidth, streamOpacity } from './riverScale';
import { RiverTerrain } from './riverTerrain';


const SPRITE_SIZE = constants.SPRITE_SIZE;
const VOLUME_START = 30000000;
const VOLUME_ONE_PIXEL = 100000000;
const VOLUME_MAX_WIDTH = 5000000000;
const WIDTH_EXPONENT = Math.log(SPRITE_SIZE) / Math.log(VOLUME_MAX_WIDTH / VOLUME_ONE_PIXEL);
const DETAIL_MIN_FLOW = 10_000_000;
const CHUNK_SIZE = 16;
const WIDTH_STEP = 1.24;


type RiverView = 'overview' | 'middle' | 'close';


function getLineWidth(volume: number): number {
    // Constant percentage growth: each doubling of flow adds about 28% width.
    if (volume >= VOLUME_MAX_WIDTH) return SPRITE_SIZE;
    return Math.pow(volume / VOLUME_ONE_PIXEL, WIDTH_EXPONENT);
}


export class RiverManager {

    graphics: PIXI.Graphics;
    currentRivers: RiverLine[];
    private detailLayer: PIXI.Container | null = null;
    private reachChunks: Map<string, Map<number, Reach[]>> | null = null;
    private passes = new Map<RiverPass, PIXI.Container>();
    private renderedChunks = new Map<string, Map<number, PIXI.Graphics[]>>();
    private sim: Sim;
    private view: RiverView = 'overview';
    private riverTerrain: RiverTerrain | null = null;

    constructor() {
        this.graphics = new PIXI.Graphics();
        this.currentRivers = [];
    }

    clear() {
        this.graphics.clear();
        this.currentRivers = [];
        this.resetDetail();
    }

    destroy(): void {
        this.clear();
        this.detailLayer?.destroy({children: true});
        this.graphics.destroy();
    }

    getRivers(sim: Sim) {
        this.resetDetail();
        this.sim = sim;
        this.currentRivers = this.collectRivers(sim, VOLUME_START, volume => Math.max(0.4, getLineWidth(volume)), true);
    }

    private collectRivers(sim: Sim, minimum: number, widthOf: (volume: number) => number, keepContinuations = false): RiverLine[] {
        let rivers: RiverLine[] = [];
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
            rivers.push({loc: square, flowTo, width: widthOf(outflow.volume)});
            if (keepContinuations && !flowTo.submerged) continuation.push(flowTo);
        };
        for (let row of sim.map) {
            for (let square of row) {
                for (let outflow of square.flow.outFlows) {
                    if (outflow.volume >= minimum) append(square, outflow);
                }
            }
        }
        // The overview can follow the downstream end of a river past its entry threshold.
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
            if (shore) rivers.push({loc: shore, flowTo: hold, width: widthOf(outlet.volume)});
        }
        return rivers;
    }

    draw(mapContainer: PIXI.Container) {
        this.graphics.clear();

        for (let {loc, flowTo, width} of this.currentRivers) {
            let x = (loc.i + 0.5) * SPRITE_SIZE;
            let y = (loc.j + 0.5) * SPRITE_SIZE;
            let dx = (flowTo.i - loc.i) * SPRITE_SIZE;
            let dy = (flowTo.j - loc.j) * SPRITE_SIZE;
            // End just inside the water tile, including diagonal corner entries.
            let overlap = loc.submerged || flowTo.submerged ? 0.5 / Math.sqrt(dx * dx + dy * dy) : 0;
            let start = loc.submerged ? 0.5 - overlap : 0;
            let end = flowTo.submerged ? 0.5 + overlap : 1;
            this.graphics.lineStyle(width, 0x10a5f5);
            this.graphics.moveTo(x + dx * start, y + dy * start);
            this.graphics.lineTo(x + dx * end, y + dy * end);
        }
        if (this.graphics.parent !== mapContainer) mapContainer.addChild(this.graphics);
    }

    getTerrain(): RiverTerrain {
        this.prepareDetail();
        return this.riverTerrain;
    }

    setView(view: RiverView, mapContainer: PIXI.Container, scale: number, bounds: WorldBounds, middleOpacity: number): void {
        this.graphics.alpha = view === 'close' ? 0 : 1 - middleOpacity;
        this.graphics.visible = this.graphics.alpha > 0;
        if (view === 'overview') {
            if (this.detailLayer) this.detailLayer.visible = false;
            return;
        }
        if (!this.detailLayer) {
            this.detailLayer = new PIXI.Container();
            for (let pass of RIVER_PASSES) {
                let layer = new PIXI.Container();
                this.passes.set(pass, layer);
                this.detailLayer.addChild(layer);
            }
        }
        this.detailLayer.visible = true;
        this.detailLayer.alpha = view === 'close' ? 1 : middleOpacity;
        if (view !== this.view) {
            for (let key of this.renderedChunks.keys()) this.dropChunk(key);
        }
        this.view = view;
        this.prepareDetail();
        if (this.detailLayer.parent !== mapContainer) mapContainer.addChild(this.detailLayer);

        let chunk = CHUNK_SIZE * SPRITE_SIZE;
        let left = Math.floor((bounds.left - SPRITE_SIZE * 2) / chunk);
        let top = Math.floor((bounds.top - SPRITE_SIZE * 2) / chunk);
        let right = Math.floor((bounds.right + SPRITE_SIZE * 2) / chunk);
        let bottom = Math.floor((bounds.bottom + SPRITE_SIZE * 2) / chunk);
        let wanted = new Set<string>();
        for (let x = left; x <= right; x++) {
            for (let y = top; y <= bottom; y++) {
                let key = x + ',' + y;
                let groups = this.reachChunks.get(key);
                if (!groups) continue;
                wanted.add(key);
                this.renderChunk(key, groups, view === 'close', scale);
            }
        }
        for (let key of this.renderedChunks.keys()) {
            if (!wanted.has(key)) this.dropChunk(key);
        }
    }

    private prepareDetail(): void {
        if (this.reachChunks) return;
        let reaches = curveReaches(this.collectRivers(this.sim, DETAIL_MIN_FLOW, channelWidth), this.sim.map);
        this.riverTerrain = new RiverTerrain(reaches);
        this.reachChunks = new Map();
        for (let reach of reaches) {
            let {i, j} = reach.river.loc;
            let key = Math.floor(i / CHUNK_SIZE) + ',' + Math.floor(j / CHUNK_SIZE);
            let groups = this.reachChunks.get(key) ?? new Map<number, Reach[]>();
            if (!groups.size) this.reachChunks.set(key, groups);
            let band = Math.floor(Math.log(reach.river.width) / Math.log(WIDTH_STEP));
            let group = groups.get(band) ?? [];
            if (!group.length) groups.set(band, group);
            group.push(reach);
        }
    }

    private renderChunk(key: string, groups: Map<number, Reach[]>, detailed: boolean, scale: number): void {
        let rendered = this.renderedChunks.get(key) ?? new Map<number, PIXI.Graphics[]>();
        for (let [band, reaches] of groups) {
            let projectedWidth = Math.pow(WIDTH_STEP, band + 0.5) * scale;
            let opacity = streamOpacity(projectedWidth);
            let parts = rendered.get(band);
            if (!parts && opacity > 0) {
                let passes = detailed ? RIVER_PASSES : ['water', 'riffles'] as const;
                parts = passes.map(pass => {
                    let graphics = new PIXI.Graphics();
                    drawRiverReaches(graphics, reaches, detailed, pass);
                    this.passes.get(pass).addChild(graphics);
                    return graphics;
                });
                rendered.set(band, parts);
            }
            for (let graphics of parts ?? []) {
                graphics.alpha = opacity;
                graphics.visible = opacity > 0;
            }
        }
        if (rendered.size) this.renderedChunks.set(key, rendered);
    }

    private dropChunk(key: string): void {
        for (let parts of this.renderedChunks.get(key).values()) {
            for (let graphics of parts) {
                graphics.parent.removeChild(graphics);
                graphics.destroy();
            }
        }
        this.renderedChunks.delete(key);
    }

    private resetDetail(): void {
        for (let key of this.renderedChunks.keys()) this.dropChunk(key);
        this.reachChunks = null;
        this.riverTerrain = null;
    }
}
