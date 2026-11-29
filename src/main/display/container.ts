import * as PIXI from "pixi.js";
import PAGE from './elements';
import { Sim } from '../sim/sim';
import { Square, SquareUtil } from '../components/square';
import { SpriteUtil } from './render/sprite';
import { RiverManager } from './render/rivers';
import { basinBoundaryTest } from './render/basinBoundaries';
import { Console } from './console';
import * as COLOR from '../constant/colors';
import dataStore from './helper/dataStore';
import generalInfo from '../sim/read/generalInfo';
import { Biome, getBiome } from '../sim/util/biome';
import { MapCamera, Point } from './camera';
import { MapInput } from './mapInput';
import { TerrainDetails, TerrainTint } from './render/details';
import { reliefLight, slopeVector } from './render/terrainRelief';
import * as constants from '../constant/constant';


const SPRITE_SIZE = constants.SPRITE_SIZE;
const MAP_PIXEL_SIZE = constants.MAP_SIZE * SPRITE_SIZE;
const HILLSHADE_STRENGTH = 0.35;


export class MapContainer {
    private app: PIXI.Application;
    private mapContainer = new PIXI.Container();
    private riverLayer = new PIXI.Container();
    private selection = new PIXI.Graphics();
    private middleTerrain = new TerrainDetails('middle');
    private details = new TerrainDetails('close', () => this.requestRender());
    private terrain = document.createElement('canvas');
    private terrainContext: CanvasRenderingContext2D;
    private terrainPixels: ImageData;
    private terrainSprite: PIXI.Sprite;
    private camera = new MapCamera(MAP_PIXEL_SIZE);
    private input: MapInput;
    private riverManager = new RiverManager();
    private sim: Sim;
    private simMap: Square[][];
    private simSize: number;
    private hovered: Square | null = null;
    private pinned: Square | null = null;
    private brushSquare: Square | null = null;
    private brushHandler: ((square: Square) => boolean) | null = null;
    private brushTimer: number | null = null;
    private brushRadius = 15;
    private brushEnabled = false;
    private terrainTint: TerrainTint = 'terrain';
    private frame: number | null = null;
    private inspectorDirty = true;

    constructor() {
        PAGE.inspector.open = window.matchMedia('(min-width: 761px)').matches;
        this.terrain.width = this.terrain.height = constants.MAP_SIZE;
        this.terrainContext = this.terrain.getContext('2d', {alpha: false});
        this.terrainSprite = new PIXI.Sprite(PIXI.Texture.from(this.terrain, {scaleMode: PIXI.SCALE_MODES.NEAREST}));

        let canvas = document.createElement('canvas');
        canvas.tabIndex = 0;
        canvas.setAttribute('aria-label', 'Interactive watershed map');
        PAGE.mapSpace.appendChild(canvas);
        this.app = new PIXI.Application({
            view: canvas, antialias: true, autoStart: false, backgroundColor: 0x111c19,
            autoDensity: true, resolution: Math.min(window.devicePixelRatio || 1, 2),
        });
        this.mapContainer.addChild(this.terrainSprite, this.middleTerrain.layer, this.details.layer, this.riverLayer, this.selection);
        this.app.stage.addChild(this.mapContainer);
        this.input = new MapInput(canvas, this.camera, {
            changed: () => this.requestRender(),
            hover: point => this.hover(point),
            select: point => this.pin(this.squareAt(point)),
            startPaint: point => this.startBrush(this.squareAt(point)),
            stopPaint: () => this.stopBrush(),
            fit: () => this.fit(),
            unpin: () => this.pin(null),
        });
        PAGE.clearSelection.addEventListener('click', () => this.pin(null));
        new ResizeObserver(() => this.resize()).observe(PAGE.mapSpace);
        this.resize();
    }

    initialize(sim: Sim): void {
        this.stopBrush();
        this.sim = sim;
        this.simMap = sim.map;
        this.simSize = sim.size;
        this.hovered = this.pinned = null;
        this.terrain.width = this.terrain.height = sim.size;
        this.terrainPixels = this.terrainContext.createImageData(sim.size, sim.size);
        this.terrainSprite.scale.set(SPRITE_SIZE);
        this.riverManager.clear();
        this.camera.setMapSize(sim.size * SPRITE_SIZE);
        dataStore.setGeneralInfo(generalInfo(sim));
        this.renderRivers(sim);
        this.refreshInspector();
    }

    private resize(): void {
        let width = Math.max(1, PAGE.mapSpace.clientWidth);
        let height = Math.max(1, PAGE.mapSpace.clientHeight);
        this.app.renderer.resize(width, height);
        this.camera.resize(width, height);
        this.requestRender();
    }

    fit(): void {
        this.camera.fit();
        this.hover(null);
        this.requestRender();
    }

    zoom(factor: number): void {
        this.camera.zoomAt(factor, this.camera.width / 2, this.camera.height / 2);
        this.hover(null);
        this.requestRender();
    }

    private squareAt(point: Point | null): Square | null {
        if (!point || !this.simMap) return null;
        let {x, y} = this.camera.worldPoint(point.x, point.y);
        return this.simMap[Math.floor(x / SPRITE_SIZE)]?.[Math.floor(y / SPRITE_SIZE)] || null;
    }

    private hover(point: Point | null): void {
        let square = this.squareAt(point);
        if (square === this.hovered) return;
        this.hovered = square;
        if (this.brushTimer !== null) this.brushSquare = square;
        if (!this.pinned) this.inspectorDirty = true;
        this.requestRender();
    }

    private pin(square: Square | null): void {
        this.pinned = square;
        if (square) PAGE.inspector.open = true;
        this.refreshInspector();
    }

    refreshInspector(): void {
        PAGE.year.textContent = 'Year ' + this.sim.turn;
        this.inspectorDirty = true;
        this.requestRender();
    }

    private renderInspector(): void {
        let square = this.pinned || this.hovered;
        PAGE.clearSelection.hidden = !this.pinned;
        PAGE.inspectorMode.textContent = this.pinned ? 'Pinned' : square ? 'Tile' : 'Watershed';
        if (square) {
            Console.displaySquare(square, this.sim.superBasins.get(square.basin), square.flow.heightDiff);
        } else {
            Console.displayGeneralInfo();
        }
    }

    setGodModeHandler(handler: (square: Square) => boolean): void {
        this.brushHandler = handler;
    }

    setBrush(enabled: boolean, radius: number): void {
        this.brushEnabled = enabled;
        this.brushRadius = radius;
        this.input.setBrush(enabled);
        if (!enabled) this.stopBrush();
        PAGE.hint.textContent = enabled ? 'Drag to sculpt · Hold Space to pan' : 'Drag to pan · Scroll to zoom · Click to pin a tile';
        this.requestRender();
    }

    private startBrush(square: Square | null): void {
        this.stopBrush();
        this.brushSquare = square;
        if (!square || !this.brushHandler?.(square)) return;
        this.brushTimer = window.setInterval(() => {
            if (this.brushSquare) this.brushHandler(this.brushSquare);
        }, 200);
    }

    private stopBrush(): void {
        if (this.brushTimer !== null) window.clearInterval(this.brushTimer);
        this.brushTimer = null;
        this.brushSquare = null;
    }

    renderRivers(sim: Sim): void {
        this.riverManager.getRivers(sim);
        this.riverManager.draw(this.riverLayer);
        this.requestRender();
    }

    private requestRender(): void {
        if (this.frame !== null) return;
        this.frame = requestAnimationFrame(() => {
            this.frame = null;
            let {x, y, width, height, scale, fitScale} = this.camera;
            this.mapContainer.position.set(x, y);
            this.mapContainer.scale.set(scale);
            PAGE.zoomLevel.textContent = Math.round(scale / fitScale * 100) + '%';

            if (this.simMap) {
                let topLeft = this.camera.worldPoint(0, 0);
                let bottomRight = this.camera.worldPoint(width, height);
                let tileSize = scale * SPRITE_SIZE;
                let middleStart = Math.max(9, Math.sqrt(width * height / 15000));
                let detailStart = Math.max(29, middleStart * 2.5);
                let detailOpacity = Math.max(0, Math.min(1, (tileSize - detailStart) / 11));
                let middleOpacity = detailOpacity === 1 ? 0 : Math.max(0, Math.min(1, (tileSize - middleStart) / 5));
                this.terrainSprite.visible = detailOpacity < 1;
                let bounds = {
                    left: topLeft.x, top: topLeft.y, right: bottomRight.x, bottom: bottomRight.y,
                };
                this.middleTerrain.update(this.simMap, this.terrainPixels, bounds, middleOpacity, this.terrainTint);
                let riverTerrain = detailOpacity > 0 ? this.riverManager.getTerrain() : null;
                this.details.update(this.simMap, this.terrainPixels, bounds, detailOpacity, this.terrainTint, riverTerrain);
                this.riverManager.setView(detailOpacity >= 0.5 ? 'close' : middleOpacity > 0 ? 'middle' : 'overview',
                    this.riverLayer, scale, bounds, middleOpacity);
                this.drawSelection();
                if (this.inspectorDirty) {
                    this.inspectorDirty = false;
                    this.renderInspector();
                }
            }
            this.app.render();
        });
    }

    private drawSelection(): void {
        this.selection.clear();
        let square = this.pinned || this.hovered;
        if (square) {
            let x = square.i * SPRITE_SIZE, y = square.j * SPRITE_SIZE;
            this.selection.lineStyle(1.4 / this.camera.scale, 0xf9edbd);
            this.selection.drawRect(x, y, SPRITE_SIZE, SPRITE_SIZE);
        }
        if (this.brushEnabled && this.hovered) {
            let x = (this.hovered.i + 0.5) * SPRITE_SIZE;
            let y = (this.hovered.j + 0.5) * SPRITE_SIZE;
            this.selection.lineStyle(1 / this.camera.scale, 0xf9edbd, 0.8);
            this.selection.drawCircle(x, y, this.brushRadius * SPRITE_SIZE);
        }
    }

    private paintTerrain(colorAt: (square: Square, index: number) => number): void {
        let pixels = this.terrainPixels.data;
        for (let i = 0; i < this.simSize; i++) {
            for (let j = 0; j < this.simSize; j++) {
                let index = j * this.simSize + i;
                this.writeTerrainPixel(pixels, index, colorAt(this.simMap[i][j], index));
            }
        }
        this.terrainContext.putImageData(this.terrainPixels, 0, 0);
        this.middleTerrain.clear();
        this.details.clear();
        let texture = this.terrainSprite.texture;
        // The canvas keeps the same texture when a new watershed is generated.
        texture.baseTexture.setRealSize(this.simSize, this.simSize);
        texture.update();
        this.requestRender();
    }

    private writeTerrainPixel(pixels: Uint8ClampedArray, index: number, color: number): void {
        let offset = index * 4;
        pixels[offset] = (color >> 16) & 255;
        pixels[offset + 1] = (color >> 8) & 255;
        pixels[offset + 2] = color & 255;
        pixels[offset + 3] = 255;
    }

    createColorMap(mapType = 'base'): void {
        this.terrainTint = mapType === 'base' || mapType === 'flora' ? 'terrain' : 'continuous';
        this.paintTerrain(square => {
            let color = this.getBaseTint(mapType, square);
            return SpriteUtil.getColorCode(color[0], color[1], color[2]);
        });
    }

    getBaseTint(mapType: string, square: Square): number[] {
        if (square.submerged) return SpriteUtil.getColor(square.depth, COLOR.MAP_CONFIG['lake']);
        let baseConf = COLOR.MAP_CONFIG[mapType];
        switch(mapType) {
            case 'base': {
                let gradient = this.getLocalGradient(square);
                let darkening = gradient <= 1 ? 0
                    : gradient <= 10 ? 0.08 * (gradient - 1) / 9
                    : gradient <= 50 ? 0.08 + 0.1 * (gradient - 10) / 40
                    : 0.18 + 0.1 * Math.min(1, (gradient - 50) / 150);
                let reliefColor = SpriteUtil.getColor(square.altitude, baseConf)
                    .map(channel => Math.floor(channel * (1 - darkening)));
                if (getBiome(square) === Biome.Marsh) {
                    reliefColor = reliefColor.map((channel, index) => 0.67 * channel + 0.33 * COLOR.BIOME_COLORS.marsh[index]);
                }
                return this.applyHillshade(reliefColor, square);
            }
            case 'altitude': {
                return SpriteUtil.getColor(square.altitude, baseConf);
            }
            case 'flora': {
                return COLOR.BIOME_COLORS[getBiome(square)];
            }
            case 'flatness': {
                let gradient = this.getLocalGradient(square);
                // Remap: 0-1 -> 0 (green), 1-10 -> 0-1 (green->orange), 10-50 -> 1-2 (orange->brown), 50-200 -> 2-3 (brown->red)
                let scaled: number;
                if (gradient <= 1) {
                    scaled = 0;
                } else if (gradient <= 10) {
                    scaled = (gradient - 1) / 9;
                } else if (gradient <= 50) {
                    scaled = 1 + (gradient - 10) / 40;
                } else {
                    scaled = 2 + (gradient - 50) / 150;
                }
                let flatnessColor = SpriteUtil.getColorMapColor('flatness', scaled, 1, 100);
                return this.applyHillshade(flatnessColor, square);
            }
        }
    }

    getAlphaTint(mapType: string, square: Square): number[] {
        let alphaConf = COLOR.MAP_CONFIG[mapType];
        switch(mapType) {
            case 'precip': {
                return SpriteUtil.getColor(square.precipitation, alphaConf);
            }
            case 'aquifer': {
                if (square.submerged) {
                    return [255, 255, 255];
                }
                let aquiferPercentFull = square.flow.aquifer/square.flow.aquiferMax;
                return SpriteUtil.getColor(aquiferPercentFull, alphaConf);
            }
            case 'flora': {
                return COLOR.BIOME_COLORS[getBiome(square)];
            }
            case 'sedimentation': {
                let sedimentation = square.flow.currentSedimentation > 0
                    ? square.flow.currentSedimentation : square.flow.totalSedimentation;
                return sedimentation >= 0
                    ? COLOR.SEDIMENTATION_COLOR : COLOR.EROSION_COLOR;
            }
            default: {
                return [255, 255, 255]
            }
        }
    }

    createAlphaColorMap(baseMapType: string, alphaMapType: string): void {
        // The Biome base map changes overview colors. Close-up analysis overlays
        // still use the standard terrain underneath.
        let biomeBase = baseMapType === 'flora';
        if (alphaMapType === 'basin') {
            const isBasinBoundary = basinBoundaryTest(this.sim.superBasins);
            const colors = this.terrainContext.createImageData(this.simSize, this.simSize);
            const edges = new Uint8Array(this.simSize * this.simSize);
            this.terrainTint = {colors, edges};
            this.paintTerrain((square, index) => {
                let base = this.getBaseTint(baseMapType, square);
                let neutral = SpriteUtil.alphaBlend([100, 100, 100], base, COLOR.OVERLAY_ALPHA);
                let closeNeutral = biomeBase
                    ? SpriteUtil.alphaBlend([100, 100, 100], this.getBaseTint('base', square), COLOR.OVERLAY_ALPHA) : neutral;
                this.writeTerrainPixel(colors.data, index, closeNeutral);
                if (!isBasinBoundary(square.edgeOf)) return neutral;
                edges[index] = 1;
                return SpriteUtil.alphaBlend([200, 0, 0], base, COLOR.OVERLAY_ALPHA);
            });
            return;
        }
        let closeColors = biomeBase && alphaMapType !== 'flora'
            ? this.terrainContext.createImageData(this.simSize, this.simSize) : null;
        this.terrainTint = alphaMapType === 'flora' ? 'terrain' : closeColors ? {colors: closeColors} : 'continuous';
        this.paintTerrain((square, index) => {
            let baseColor = this.getBaseTint(baseMapType, square);
            let alphaColor = this.getAlphaTint(alphaMapType, square);
            let alpha = alphaMapType === 'flora' ? 0.4 : COLOR.OVERLAY_ALPHA;
            if (alphaMapType === 'sedimentation') {
                let sedimentation = square.flow.currentSedimentation > 0
                    ? square.flow.currentSedimentation : square.flow.totalSedimentation;
                let magnitude = Math.min(Math.abs(sedimentation), 100);
                alpha = magnitude < 0.05 ? 0
                    : 0.1 + 0.45 * Math.log1p(magnitude) / Math.log1p(100);
            }
            if (closeColors) {
                let closeBase = this.getBaseTint('base', square);
                this.writeTerrainPixel(closeColors.data, index, SpriteUtil.alphaBlend(alphaColor, closeBase, alpha));
            }
            return SpriteUtil.alphaBlend(alphaColor, baseColor, alpha);
        })
    }

    getLocalGradient(square: Square): number {
        let adjacents = SquareUtil.getAdjacentSquares(square.i, square.j, this.simSize);
        let maxDiff = 0;
        adjacents.forEach((coords) => {
            let adj = this.simMap[coords[0]][coords[1]];
            let diff = Math.abs(square.altitude - adj.altitude);
            if (diff > maxDiff) maxDiff = diff;
        });
        return maxDiff;
    }

    applyHillshade(color: number[], square: Square): number[] {
        let brightness = 1 + reliefLight(slopeVector(this.simMap, square)) * HILLSHADE_STRENGTH;
        return color.map((channel) => Math.max(0, Math.min(255, Math.floor(channel * brightness))));
    }
}
