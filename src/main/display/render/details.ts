import * as PIXI from 'pixi.js';
import { Square } from '../../components/square';
import { SPRITE_SIZE } from '../../constant/constant';
import { Biome, getBiome } from '../../sim/util/biome';

const CHUNK_SIZE = 16;
const ART_TILE_SIZE = 32;
const VARIANTS = 4;
const PROPS = ['dry', 'grass', 'wood', 'forest', 'reeds', 'rock', 'water'] as const;
type Prop = typeof PROPS[number];
type Bounds = {left: number; top: number; right: number; bottom: number};

function canvas(width: number, height: number): HTMLCanvasElement {
    let surface = document.createElement('canvas');
    surface.width = width;
    surface.height = height;
    return surface;
}

function paintProp(context: CanvasRenderingContext2D, prop: Prop, variant: number): void {
    let seed = variant + 1;
    function random(): number {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
    }
    function ellipse(x: number, y: number, rx: number, ry: number, fill: string): void {
        context.beginPath();
        context.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI);
        context.fillStyle = fill;
        context.fill();
    }

    if (prop === 'water') {
        for (let i = 0; i < 3; i++) {
            let x = 4 + random() * 15, y = 5 + i * 9;
            context.beginPath();
            context.moveTo(x, y);
            context.quadraticCurveTo(x + 4, y - 2, x + 11, y);
            context.strokeStyle = '#d3f6e04d';
            context.lineWidth = 0.65;
            context.stroke();
        }
        return;
    }
    for (let i = 0; i < 18; i++) {
        ellipse(random() * 32, random() * 32, 0.3 + random() * 1.2, 0.4, i % 2 ? '#fff4c629' : '#1a2e1c28');
    }
    if (prop === 'wood' || prop === 'forest') {
        let count = prop === 'forest' ? 5 : 3;
        for (let i = 0; i < count; i++) {
            let x = 5 + 22 * random(), y = 5 + 22 * random(), r = 2.5 + 3 * random();
            ellipse(x + 1.8, y + 1.5, r + 0.7, r * 0.8, '#18281c69');
            ellipse(x, y, r, r, prop === 'forest' ? '#254a31' : '#41613b');
            ellipse(x - 0.8, y - 1.1, r * 0.73, r * 0.66, prop === 'forest' ? '#436b45' : '#6d8b4e');
            ellipse(x - 1.4, y - 1.6, r * 0.39, r * 0.33, '#acc37788');
        }
        return;
    }
    if (prop === 'rock' || prop === 'dry') {
        let count = prop === 'rock' ? 4 : variant;
        for (let i = 0; i < count; i++) {
            let x = 5 + 22 * random(), y = 5 + 22 * random(), r = 1 + 3 * random();
            if (prop === 'dry') r *= 0.65;
            ellipse(x + 1, y + 1, r, r * 0.65, '#322d285e');
            context.beginPath();
            context.moveTo(x - r, y + r / 2);
            context.lineTo(x - r / 2, y - r);
            context.lineTo(x + r / 2, y - r * 0.8);
            context.lineTo(x + r, y + r / 2);
            context.fillStyle = prop === 'rock' ? '#b9ab88' : '#bbb18ea6';
            context.fill();
        }
        return;
    }
    for (let i = 0; i < (prop === 'reeds' ? 7 : 5); i++) {
        let x = 3 + 26 * random(), y = 5 + 24 * random();
        context.beginPath();
        context.moveTo(x - 2, y - 3);
        context.lineTo(x, y);
        context.lineTo(x + 2, y - 4);
        context.moveTo(x, y);
        context.lineTo(x + 0.2, y - (prop === 'reeds' ? 7 : 4));
        context.strokeStyle = prop === 'reeds' ? '#7b763c' : '#506d37';
        context.lineWidth = 0.75;
        context.stroke();
    }
}

function buildAtlas(): HTMLCanvasElement {
    let atlas = canvas(ART_TILE_SIZE * VARIANTS, ART_TILE_SIZE * PROPS.length);
    let context = atlas.getContext('2d');
    PROPS.forEach((prop, row) => {
        for (let i = 0; i < VARIANTS; i++) {
            context.save();
            context.translate(i * ART_TILE_SIZE, row * ART_TILE_SIZE);
            context.beginPath();
            context.rect(0, 0, ART_TILE_SIZE, ART_TILE_SIZE);
            context.clip();
            paintProp(context, prop, i);
            context.restore();
        }
    });
    return atlas;
}

function propFor(square: Square): Prop {
    switch (getBiome(square)) {
        case Biome.Water: return 'water';
        case Biome.Marsh: return 'reeds';
        case Biome.Grassland: return 'grass';
        case Biome.Woodland: return 'wood';
        case Biome.Forest:
        case Biome.Rainforest: return 'forest';
        case Biome.Cliff: return 'rock';
        default: return 'dry';
    }
}

// Trace shallow water and the exposed bank along each wet/dry edge.
function shore(context: CanvasRenderingContext2D, x: number, y: number, edge: [number, number, number, number], shallow: boolean): void {
    let [ax, ay, bx, by] = edge;
    let middleX = (ax + bx) / 2, middleY = (ay + by) / 2;
    let inset = shallow ? 2.3 : 1.2;
    context.beginPath();
    context.moveTo(x + ax, y + ay);
    context.quadraticCurveTo(x + middleX + (16 - middleX) * 0.09, y + middleY + (16 - middleY) * 0.09, x + bx, y + by);
    context.strokeStyle = shallow ? '#b6dfb09c' : '#aad9bd77';
    context.lineWidth = inset;
    context.stroke();
}

const SHORE_EDGES: {di: number; dj: number; edge: [number, number, number, number]}[] = [
    {di: -1, dj: 0, edge: [0, 0, 0, 32]},
    {di: 1, dj: 0, edge: [32, 0, 32, 32]},
    {di: 0, dj: -1, edge: [0, 0, 32, 0]},
    {di: 0, dj: 1, edge: [0, 32, 32, 32]},
];

export class TerrainDetails {
    readonly layer = new PIXI.Container();
    private atlas: HTMLCanvasElement | null = null;
    private chunks = new Map<string, PIXI.Sprite>();
    private visibleChunks = '';

    clear(): void {
        for (let sprite of this.chunks.values()) {
            this.layer.removeChild(sprite);
            sprite.destroy({texture: true, baseTexture: true});
        }
        this.chunks.clear();
        this.visibleChunks = '';
    }

    update(map: Square[][], bounds: Bounds, enabled: boolean): void {
        this.layer.visible = enabled;
        if (!enabled) {
            if (this.chunks.size) this.clear();
            return;
        }

        let size = CHUNK_SIZE * SPRITE_SIZE;
        let lastChunk = Math.ceil(map.length / CHUNK_SIZE) - 1;
        let left = Math.max(0, Math.floor(bounds.left / size));
        let top = Math.max(0, Math.floor(bounds.top / size));
        let right = Math.min(lastChunk, Math.floor(bounds.right / size));
        let bottom = Math.min(lastChunk, Math.floor(bounds.bottom / size));
        let range = [left, top, right, bottom].join(',');
        if (range === this.visibleChunks) return;
        this.visibleChunks = range;
        if (!this.atlas) this.atlas = buildAtlas();

        let needed = new Set<string>();
        for (let i = left; i <= right; i++) {
            for (let j = top; j <= bottom; j++) {
                let key = i + ',' + j;
                needed.add(key);
                if (this.chunks.has(key)) continue;
                let sprite = this.drawChunk(map, i * CHUNK_SIZE, j * CHUNK_SIZE);
                this.chunks.set(key, sprite);
                this.layer.addChild(sprite);
            }
        }
        for (let [key, sprite] of this.chunks) {
            if (needed.has(key)) continue;
            this.layer.removeChild(sprite);
            sprite.destroy({texture: true, baseTexture: true});
            this.chunks.delete(key);
        }
    }

    private drawChunk(map: Square[][], startI: number, startJ: number): PIXI.Sprite {
        let width = Math.min(CHUNK_SIZE, map.length - startI);
        let height = Math.min(CHUNK_SIZE, map.length - startJ);
        let surface = canvas(width * ART_TILE_SIZE, height * ART_TILE_SIZE);
        let context = surface.getContext('2d');
        for (let i = 0; i < width; i++) {
            for (let j = 0; j < height; j++) {
                let square = map[startI + i][startJ + j];
                let x = i * ART_TILE_SIZE, y = j * ART_TILE_SIZE;
                let hash = Math.imul(square.i, 73856093) ^ Math.imul(square.j, 19349663);
                let variant = (hash ^ (hash >>> 13)) >>> 0;
                let row = PROPS.indexOf(propFor(square));
                context.globalAlpha = square.submerged ? 0.36 : 0.82;
                if (!square.submerged || variant % 3 === 0) {
                    context.drawImage(this.atlas, variant % VARIANTS * ART_TILE_SIZE, row * ART_TILE_SIZE,
                        ART_TILE_SIZE, ART_TILE_SIZE, x, y, ART_TILE_SIZE, ART_TILE_SIZE);
                }
                context.globalAlpha = 1;
                if (!square.submerged) continue;
                for (let {di, dj, edge} of SHORE_EDGES) {
                    let neighbor = map[square.i + di]?.[square.j + dj];
                    if (neighbor && !neighbor.submerged) shore(context, x, y, edge, square.depth < 1);
                }
            }
        }
        let sprite = new PIXI.Sprite(PIXI.Texture.from(surface));
        sprite.position.set(startI * SPRITE_SIZE, startJ * SPRITE_SIZE);
        sprite.scale.set(SPRITE_SIZE / ART_TILE_SIZE);
        return sprite;
    }
}
