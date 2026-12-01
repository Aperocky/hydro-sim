import * as PIXI from 'pixi.js';
import { Square } from '../../components/square';
import { SPRITE_SIZE } from '../../constant/constant';
import { Biome, getBiome } from '../../sim/util/biome';
import { drawMiddleTerrain, MIDDLE_TILE_SIZE } from './middleTerrain';
import { MiddlePalette, paintMiddleBasinEdges, paintMiddleColors } from './middleColors';
import { CARDINAL_EDGES, reliefLight, slopeVector } from './terrainRelief';
import { drawDetailedCliffs } from './cliffArt';
import { Crown, forEachCrown, isCanopy, terrainRandom } from './canopy';
import { Color, DEEP_WATER, MARSH_GROUND, MARSH_SHALLOWS, MARSH_WATER, SHALLOW_WATER, WATER_BANK, waterDepthShade } from './waterPalette';
import { RiverTerrain } from './riverTerrain';
import { WorldBounds } from './riverGeometry';
import { lakeCoverage, smooth } from './surfaceSampling';
import { duneRelief, saltCrustRelief, uplandGround, woodlandAppearance } from './terrainMaterials';

const CHUNK_SIZE = 16;
const GROUND_RESOLUTION = 12;
const ART_TILE_SIZE = 48;
const ATLAS_COLUMNS = 3;
const CHUNK_BUDGET_MS = 7;
type ChunkPosition = {i: number; j: number; key: string};

type Sample = {ground: Color; depth: number; wet: number; marsh: number; salt: number; sand: number};
type Prop = {sprite: number; density: number; size: number};

const GROUND: Record<Exclude<Biome, Biome.Woodland>, Color> = {
    [Biome.Water]: [116, 124, 87],
    [Biome.Marsh]: MARSH_GROUND,
    [Biome.SaltPan]: [201, 191, 168],
    [Biome.Cliff]: [135, 124, 111],
    [Biome.Desert]: [171, 147, 105],
    [Biome.Grassland]: [122, 133, 76],
    [Biome.Forest]: [70, 94, 56],
    [Biome.Rainforest]: [65, 93, 60],
};

const PROPS: Partial<Record<Biome, Prop>> = {
    [Biome.Grassland]: {sprite: 3, density: 0.22, size: 0.28},
    [Biome.Desert]: {sprite: 5, density: 0.19, size: 0.39},
    [Biome.SaltPan]: {sprite: 8, density: 0.63, size: 0.46},
};
const SALT_DAMP: Color = [143, 131, 126];

function canvas(width: number, height: number): HTMLCanvasElement {
    let surface = document.createElement('canvas');
    surface.width = width;
    surface.height = height;
    return surface;
}

function mix(a: number, b: number, t: number): number {
    return a + (b - a) * t;
}

export class TerrainDetails {
    readonly layer = new PIXI.Container();
    readonly canopyLayer = new PIXI.Container();
    private atlas: HTMLImageElement | null = null;
    private crownTextures: PIXI.Texture[] | null = null;
    private atlasRequested = false;
    private atlasLoaded = false;
    private chunks = new Map<string, PIXI.Sprite>();
    private overhangs = new Map<PIXI.Sprite, PIXI.Container>();
    private replacements: Map<string, PIXI.Sprite> | null = null;
    private visibleChunks = '';
    private pending: ChunkPosition[] = [];
    private nearby: ChunkPosition[] = [];

    constructor(private view: 'middle' | 'close', private invalidate: () => void) {}

    clear(): void {
        for (let sprite of this.chunks.values()) this.destroy(sprite);
        this.chunks.clear();
        if (this.replacements) {
            for (let sprite of this.replacements.values()) this.destroy(sprite);
            this.replacements = null;
        }
        this.visibleChunks = '';
        this.pending = [];
        this.nearby = [];
    }

    invalidateChunks(): void {
        // Keep the last complete terrain frame while replacements are built.
        if (this.replacements) {
            for (let sprite of this.replacements.values()) this.destroy(sprite);
            this.replacements.clear();
        } else {
            this.replacements = new Map();
        }
        this.visibleChunks = '';
        this.pending = [];
        this.nearby = [];
    }

    private loadAtlas(): void {
        if (this.atlasRequested) return;
        this.atlasRequested = true;
        let image = new Image();
        let finished = () => {
            this.atlasLoaded = true;
            this.invalidate();
        };
        image.onload = () => {
            this.atlas = image;
            finished();
        };
        image.onerror = finished;
        image.src = 'terrain-props.webp';
    }

    update(map: Square[][], bounds: WorldBounds, opacity: number, rivers: RiverTerrain | null = null,
        palette?: MiddlePalette, preload = false): boolean {
        this.layer.alpha = this.canopyLayer.alpha = opacity;
        if (opacity <= 0 && !preload) {
            this.layer.visible = this.canopyLayer.visible = false;
            if (this.chunks.size || this.replacements) this.clear();
            return false;
        }
        if (this.view === 'close' && !this.atlasLoaded) {
            this.loadAtlas();
            this.layer.visible = this.canopyLayer.visible = false;
            return false;
        }

        let size = CHUNK_SIZE * SPRITE_SIZE;
        // A crown belongs to its root chunk and can reach over a neighboring chunk.
        let margin = this.view === 'close' ? SPRITE_SIZE * 0.65 : 0;
        let lastChunk = Math.ceil(map.length / CHUNK_SIZE) - 1;
        let left = Math.max(0, Math.floor((bounds.left - margin) / size));
        let top = Math.max(0, Math.floor((bounds.top - margin) / size));
        let right = Math.min(lastChunk, Math.floor((bounds.right + margin) / size));
        let bottom = Math.min(lastChunk, Math.floor((bounds.bottom + margin) / size));
        let working = this.replacements ?? this.chunks;
        let range = [left, top, right, bottom].join(',');
        if (range !== this.visibleChunks) {
            this.visibleChunks = range;
            this.pending = [];
            let needed = new Set<string>();
            for (let i = left; i <= right; i++) {
                for (let j = top; j <= bottom; j++) {
                    let key = i + ',' + j;
                    needed.add(key);
                    if (!working.has(key)) this.pending.push({i, j, key});
                }
            }
            for (let [key, sprite] of working) {
                if (needed.has(key)) continue;
                // Keep recently visited chunks on the immediate border for reverse drags.
                let i = sprite.x / size, j = sprite.y / size;
                if (i >= left - 1 && i <= right + 1 && j >= top - 1 && j <= bottom + 1) continue;
                this.destroy(sprite);
                working.delete(key);
            }
            this.nearby = this.nearbyChunks(left, top, right, bottom, lastChunk, size, bounds, working);
        }

        let previousFrameCoversView = this.replacements !== null && this.coversView(left, top, right, bottom);
        // While panning inside an active tier, fill newly exposed ground before
        // presenting the moved camera. Initial zoom and year refreshes can still stage.
        let fillBeforeRender = opacity > 0 && this.layer.visible && !previousFrameCoversView;
        let deadline = performance.now() + CHUNK_BUDGET_MS;
        while (this.pending.length && (fillBeforeRender || performance.now() < deadline)) {
            this.addChunk(working, this.pending.pop(), map, rivers, palette);
        }
        let ready = this.pending.length === 0;
        if (ready && this.replacements) {
            for (let sprite of this.chunks.values()) this.destroy(sprite);
            this.chunks = this.replacements;
            this.replacements = null;
            for (let sprite of this.chunks.values()) this.setChunkVisible(sprite, true);
        }
        this.layer.visible = opacity > 0 && (ready || previousFrameCoversView);
        while (ready && opacity > 0 && this.nearby.length && performance.now() < deadline) {
            this.addChunk(this.chunks, this.nearby.pop(), map, rivers, palette);
        }
        this.canopyLayer.visible = this.layer.visible && this.overhangs.size > 0;
        if (!ready || (opacity > 0 && this.nearby.length)) this.invalidate();
        return ready;
    }

    private nearbyChunks(left: number, top: number, right: number, bottom: number, limit: number, size: number,
        bounds: WorldBounds, working: Map<string, PIXI.Sprite>): ChunkPosition[] {
        if (left > right || top > bottom) return [];
        let nearby: {position: ChunkPosition; distance: number}[] = [];
        for (let i = Math.max(0, left - 1); i <= Math.min(limit, right + 1); i++) {
            for (let j = Math.max(0, top - 1); j <= Math.min(limit, bottom + 1); j++) {
                if (i >= left && i <= right && j >= top && j <= bottom) continue;
                let key = i + ',' + j;
                if (working.has(key)) continue;
                let distance = Math.max(bounds.left - (i + 1) * size, i * size - bounds.right, 0)
                    + Math.max(bounds.top - (j + 1) * size, j * size - bounds.bottom, 0);
                nearby.push({position: {i, j, key}, distance});
            }
        }
        let budget = this.view === 'close' ? 8 : 18;
        return nearby.sort((a, b) => a.distance - b.distance).slice(0, budget).reverse().map(entry => entry.position);
    }

    private addChunk(chunks: Map<string, PIXI.Sprite>, {i, j, key}: ChunkPosition, map: Square[][],
        rivers: RiverTerrain | null, palette?: MiddlePalette): void {
        let sprite = this.drawChunk(map, i * CHUNK_SIZE, j * CHUNK_SIZE, rivers, palette);
        this.setChunkVisible(sprite, this.replacements === null);
        chunks.set(key, sprite);
        this.layer.addChild(sprite);
    }

    private setChunkVisible(sprite: PIXI.Sprite, visible: boolean): void {
        sprite.visible = visible;
        let crowns = this.overhangs.get(sprite);
        if (crowns) crowns.visible = visible;
    }

    private coversView(left: number, top: number, right: number, bottom: number): boolean {
        for (let i = left; i <= right; i++) {
            for (let j = top; j <= bottom; j++) {
                if (!this.chunks.has(i + ',' + j)) return false;
            }
        }
        return true;
    }

    private destroy(sprite: PIXI.Sprite): void {
        let crowns = this.overhangs.get(sprite);
        if (crowns) {
            this.canopyLayer.removeChild(crowns);
            crowns.destroy({children: true});
            this.overhangs.delete(sprite);
        }
        this.layer.removeChild(sprite);
        sprite.destroy({texture: true, baseTexture: true});
    }

    private drawChunk(map: Square[][], startI: number, startJ: number, rivers: RiverTerrain | null,
        palette?: MiddlePalette): PIXI.Sprite {
        let width = Math.min(CHUNK_SIZE, map.length - startI);
        let height = Math.min(CHUNK_SIZE, map.length - startJ);
        let close = this.view === 'close';
        let resolution = close ? ART_TILE_SIZE : MIDDLE_TILE_SIZE;
        let surface = canvas(width * resolution, height * resolution);
        let context = surface.getContext('2d', {alpha: false});
        let foreground: Crown[] = [];
        if (close) {
            let ground = this.drawGround(map, startI, startJ, width, height, rivers);
            context.drawImage(ground, 0, 0, surface.width, surface.height);
            let cliffs = drawDetailedCliffs(context, map, startI, startJ, width, height, resolution, rivers);
            if (this.atlas) this.drawProps(context, map, startI, startJ, width, height, rivers, foreground, cliffs);
        } else {
            let dryMask = paintMiddleColors(context, map, palette, startI, startJ, width, height, resolution, rivers);
            let relief = canvas(surface.width, surface.height);
            let reliefContext = relief.getContext('2d');
            drawMiddleTerrain(reliefContext, map, startI, startJ, width, height);
            let mask = canvas(surface.width, surface.height);
            mask.getContext('2d').putImageData(dryMask, 0, 0);
            reliefContext.globalCompositeOperation = 'destination-in';
            reliefContext.drawImage(mask, 0, 0);
            context.drawImage(relief, 0, 0);
            if (palette.basinEdges) paintMiddleBasinEdges(context, palette.basinEdges, map.length, startI, startJ, width, height, resolution);
        }

        let sprite = new PIXI.Sprite(PIXI.Texture.from(surface, {scaleMode: PIXI.SCALE_MODES.LINEAR}));
        sprite.position.set(startI * SPRITE_SIZE, startJ * SPRITE_SIZE);
        sprite.scale.set(SPRITE_SIZE / resolution);
        if (foreground.length) this.addOverhangs(sprite, foreground);
        return sprite;
    }

    private addOverhangs(ground: PIXI.Sprite, crowns: Crown[]): void {
        if (!this.crownTextures) {
            let atlas = PIXI.BaseTexture.from(this.atlas, {
                scaleMode: PIXI.SCALE_MODES.LINEAR, mipmap: PIXI.MIPMAP_MODES.ON,
            });
            let cell = this.atlas.naturalWidth / ATLAS_COLUMNS;
            this.crownTextures = [0, 1, 2].map(index => new PIXI.Texture(atlas, new PIXI.Rectangle(index * cell, 0, cell, cell)));
        }
        let layer = new PIXI.Container();
        for (let crown of crowns) {
            let sprite = new PIXI.Sprite(this.crownTextures[crown.sprite]);
            sprite.anchor.set(0.5);
            sprite.position.set(crown.x * SPRITE_SIZE, crown.y * SPRITE_SIZE);
            sprite.width = sprite.height = crown.size * SPRITE_SIZE;
            sprite.rotation = crown.angle;
            layer.addChild(sprite);
        }
        this.overhangs.set(ground, layer);
        this.canopyLayer.addChild(layer);
    }

    private drawGround(map: Square[][], startI: number, startJ: number,
        width: number, height: number, rivers: RiverTerrain | null): HTMLCanvasElement {
        let surface = canvas(width * GROUND_RESOLUTION, height * GROUND_RESOLUTION);
        let context = surface.getContext('2d');
        let image = context.createImageData(surface.width, surface.height);

        // Samples are centered on tiles. A one-tile border keeps interpolation
        // identical where two chunks meet.
        let samples: Sample[][] = [];
        for (let i = -1; i <= width; i++) {
            let column: Sample[] = [];
            for (let j = -1; j <= height; j++) {
                let x = Math.max(0, Math.min(map.length - 1, startI + i));
                let y = Math.max(0, Math.min(map.length - 1, startJ + j));
                let square = map[x][y], biome = getBiome(square);
                let slope = slopeVector(map, square);
                let light = reliefLight(slope);
                let shade = square.submerged ? 1 : 1 + light * 0.32;
                let base = biome === Biome.Woodland
                    ? woodlandAppearance(square.precipitation, square.altitude, Math.hypot(slope.x, slope.y)).ground : GROUND[biome];
                let material = square.submerged ? base : uplandGround(base, square.altitude);
                let ground = material.map(channel => channel * shade) as Color;
                column.push({ground, wet: square.submerged ? 1 : 0,
                    depth: square.submerged ? square.depth : 0, marsh: Number(biome === Biome.Marsh),
                    salt: Number(biome === Biome.SaltPan), sand: Number(biome === Biome.Desert)});
            }
            samples.push(column);
        }

        for (let y = 0; y < surface.height; y++) {
            let gy = (y + 0.5) / GROUND_RESOLUTION + 0.5;
            let j = Math.floor(gy), v = smooth(gy - j);
            let wy = startJ * GROUND_RESOLUTION + y;
            for (let x = 0; x < surface.width; x++) {
                let gx = (x + 0.5) / GROUND_RESOLUTION + 0.5;
                let i = Math.floor(gx), u = smooth(gx - i);
                let a = samples[i][j], b = samples[i + 1][j], c = samples[i][j + 1], d = samples[i + 1][j + 1];
                let ab = (1 - u) * (1 - v), bb = u * (1 - v), cb = (1 - u) * v, db = u * v;
                let wet = a.wet * ab + b.wet * bb + c.wet * cb + d.wet * db;
                let coverage = lakeCoverage(wet, a.wet, b.wet, c.wet, d.wet, u, v);
                let marsh = a.marsh * ab + b.marsh * bb + c.marsh * cb + d.marsh * db;
                let salt = a.salt * ab + b.salt * bb + c.salt * cb + d.salt * db;
                let sand = a.sand * ab + b.sand * bb + c.sand * cb + d.sand * db;
                let wx = startI * GROUND_RESOLUTION + x;
                let grain = terrainRandom(wx, wy) - 0.5;
                let patch = Math.sin(wx * 0.16 + Math.sin(wy * 0.19)) * Math.cos(wy * 0.13 - wx * 0.06);
                let dampSalt = salt > 0 ? salt * smooth((patch - 0.14) / 0.78) * 0.50 : 0;
                let crust = salt > 0 ? saltCrustRelief(wx, wy) * (salt - dampSalt * 1.3) : 0;
                let dunes = sand > 0 ? duneRelief(wx, wy) * sand : 0;
                let wetlandFringe = Math.min(1, marsh * 2.45) * smooth(wet * 4)
                    * (1 - Math.min(0.82, (coverage - wet) * 3.2));
                let coast = coverage + patch * mix(0.055, 0.13, wetlandFringe);
                let feather = wetlandFringe * 0.20;
                let water = smooth((coast - 0.43 + feather) / (0.14 + feather * 2));
                let shore = smooth(1 - Math.abs(coast - 0.39) / 0.19);
                let mouth = shore > 0 || (coast > 0.4 && coast < 0.78)
                    ? rivers?.mouthCoverage((wx + 0.5) / GROUND_RESOLUTION, (wy + 0.5) / GROUND_RESOLUTION) ?? 0 : 0;
                let dryShore = (1 - smooth(marsh * 3.5)) * (1 - mouth);
                let bank = shore * dryShore * 0.93;
                let depth = wet > 0 && water > 0 ? (a.depth * ab + b.depth * bb + c.depth * cb + d.depth * db) / wet : 0;
                let deep = smooth(coast) * waterDepthShade(depth);
                let ripple = water > 0 ? Math.sin(wy * 1.07 + Math.sin(wx * 0.21)) * 2 : 0;
                let shallows = smooth(1 - Math.abs(coast - 0.60) / 0.18) * 0.56 * dryShore;
                let offset = (y * surface.width + x) * 4;
                for (let channel = 0; channel < 3; channel++) {
                    let ground = a.ground[channel] * ab + b.ground[channel] * bb + c.ground[channel] * cb + d.ground[channel] * db;
                    let shallowColor = mix(SHALLOW_WATER[channel], MARSH_SHALLOWS[channel], wetlandFringe);
                    let deepColor = mix(DEEP_WATER[channel], MARSH_WATER[channel], wetlandFringe);
                    let lake = mix(mix(shallowColor, deepColor, deep), shallowColor, shallows);
                    let land = mix(ground, WATER_BANK[channel], bank);
                    let moss = marsh * Math.max(0, patch);
                    land = mix(land, MARSH_WATER[channel], moss * 0.6);
                    land = mix(land, SALT_DAMP[channel], dampSalt);
                    image.data[offset + channel] = mix(land + crust + dunes + grain * 13 + patch * 10, lake + ripple + grain * 5, water);
                }
                image.data[offset + 3] = 255;
            }
        }
        context.putImageData(image, 0, 0);
        return surface;
    }

    private drawProps(context: CanvasRenderingContext2D, map: Square[][], startI: number, startJ: number,
        width: number, height: number, rivers: RiverTerrain | null, foreground: Crown[], cliffs: ReadonlyMap<Square, unknown>): void {
        let cell = this.atlas.naturalWidth / ATLAS_COLUMNS;
        let draw = (sprite: number, x: number, y: number, size: number, angle: number) => {
            if (rivers && !rivers.canPlaceProp(x + startI, y + startJ, size)) return;
            this.drawSprite(context, cell, sprite, x, y, size, angle);
        };
        // Draw neighboring props as well so crowns can cross chunk boundaries.
        for (let j = Math.max(0, startJ - 1); j < Math.min(map.length, startJ + height + 1); j++) {
            for (let i = Math.max(0, startI - 1); i < Math.min(map.length, startI + width + 1); i++) {
                let square = map[i][j], biome = getBiome(square);
                if (cliffs.has(square)) continue;
                if (biome === Biome.Marsh) {
                    this.drawMarshPlants(square, map, startI, startJ, rivers, draw);
                    continue;
                }
                if (biome === Biome.Woodland) {
                    let slope = slopeVector(map, square);
                    let incline = Math.hypot(slope.x, slope.y);
                    let woodland = woodlandAppearance(square.precipitation, square.altitude, incline);
                    let rockSeed = terrainRandom(i + 37, j + 19);
                    if (rockSeed < woodland.exposed * 0.58) {
                        let x = i - startI + 0.5 - slope.x / incline * 0.24;
                        let y = j - startJ + 0.5 - slope.y / incline * 0.24;
                        draw(5, x, y, 0.26 + woodland.exposed * 0.12, (rockSeed - 0.5) * 0.9);
                    }
                    // Place individual crowns in jittered cells so adding cover doesn't bunch them together.
                    for (let row = 0; row < 3; row++) {
                        for (let column = 0; column < 3; column++) {
                            let sx = i * 3 + column, sy = j * 3 + row;
                            if (terrainRandom(sx + 13, sy + 29) >= woodland.density) continue;
                            let x = i - startI + (column + 0.22 + 0.56 * terrainRandom(sx * 2, sy)) / 3;
                            let y = j - startJ + (row + 0.22 + 0.56 * terrainRandom(sx * 2 + 1, sy)) / 3;
                            let variation = terrainRandom(sx + 31, sy * 3);
                            let size = 0.32 + woodland.density * 0.08 + variation * 0.11;
                            draw(0, x, y, size, (variation - 0.5) * 1.2);
                        }
                    }
                    continue;
                }
                if (isCanopy(biome)) continue;
                let prop = PROPS[biome];
                if (!prop) continue;
                let patch = Math.sin(i * 0.63 + Math.sin(j * 0.64)) * Math.cos(j * 0.57 - i * 0.24);
                let count = Math.floor(prop.density * (1 + patch * 0.31) + terrainRandom(i, j));
                for (let n = 0; n < count; n++) {
                    let variation = terrainRandom(i * 13 + n, j * 17 + 6);
                    let x = i - startI + 0.14 + terrainRandom(i * 13 + n, j * 17 + 1) * 0.72;
                    let y = j - startJ + 0.14 + terrainRandom(i * 13 + n, j * 17 + 2) * 0.72;
                    let size = prop.size * mix(0.78, 1.28, variation);
                    let index = biome === Biome.Desert && variation < 0.21 ? 7 : prop.sprite;
                    draw(index, x, y, size, (variation - 0.5) * 0.6);
                }
            }
        }
        forEachCrown(map, startI, startJ, width, height, crown => {
            if (cliffs.has(map[Math.floor(crown.x)]?.[Math.floor(crown.y)])) return;
            let placement = rivers?.canopyPlacement(crown.x, crown.y, crown.size, crown.sprite === 2);
            if (placement?.scale === 0) return;
            if (placement?.aboveRiver) {
                if (crown.x >= startI && crown.x < startI + width && crown.y >= startJ && crown.y < startJ + height) {
                    foreground.push({...crown, size: crown.size * placement.scale});
                }
                return;
            }
            this.drawSprite(context, cell, crown.sprite, crown.x - startI, crown.y - startJ, crown.size, crown.angle);
        });
    }

    private drawMarshPlants(square: Square, map: Square[][], startI: number, startJ: number, rivers: RiverTerrain | null,
        draw: (sprite: number, x: number, y: number, size: number, angle: number) => void): void {
        let {i, j} = square;
        for (let [edge, {di, dj}] of CARDINAL_EDGES.entries()) {
            if (!map[i + di]?.[j + dj]?.submerged) continue;
            for (let n = 0; n < 3; n++) {
                let seed = terrainRandom(i * 7 + edge, j * 11 + n);
                let along = (n - 1) * 0.26 + (seed - 0.5) * 0.15;
                let offset = 0.36 + 0.12 * seed;
                draw(4, i - startI + 0.5 + di * offset + dj * along,
                    j - startJ + 0.5 + dj * offset + di * along, 0.27 + 0.26 * seed, (seed - 0.5) * 0.8);
            }
        }
        // Test multiple positions so the patches hug curved banks and leave open water between them.
        for (let n = 0; n < 8; n++) {
            let seed = terrainRandom(i * 13 + n, j * 17 + 9);
            let x = i + 0.08 + 0.84 * terrainRandom(i * 13 + n, j * 17 + 3);
            let y = j + 0.08 + 0.84 * terrainRandom(i * 13 + n, j * 17 + 7);
            let bank = rivers?.distanceFromChannel(x, y) ?? Infinity;
            let byRiver = bank > 0 && bank < 0.88;
            if (!byRiver && n >= 3) continue;
            draw(4, x - startI, y - startJ, 0.29 + seed * 0.29, (seed - 0.5) * 0.8);
        }
    }

    private drawSprite(context: CanvasRenderingContext2D, cell: number, index: number,
        x: number, y: number, size: number, angle: number): void {
        let pixels = size * ART_TILE_SIZE;
        context.save();
        context.translate(x * ART_TILE_SIZE, y * ART_TILE_SIZE);
        context.rotate(angle);
        context.drawImage(this.atlas, index % ATLAS_COLUMNS * cell, Math.floor(index / ATLAS_COLUMNS) * cell,
            cell, cell, -pixels / 2, -pixels / 2, pixels, pixels);
        context.restore();
    }
}
