import { terrainRandom } from './canopy';
import { smooth } from './surfaceSampling';
import { Color } from './waterPalette';

const DRY_WOODLAND: Color = [125, 126, 84];
const WET_WOODLAND: Color = [76, 106, 60];
const EXPOSED_ROCK: Color = [148, 142, 123];
const PALE_UPLAND: Color = [216, 215, 205];

export function woodlandAppearance(precipitation: number, altitude: number, slope: number): {
    density: number; ground: Color; exposed: number;
} {
    let wet = smooth((precipitation - 220) / 1350);
    let high = smooth((altitude - 450) / 1350);
    let exposed = smooth((slope - 8) / 70);
    let density = (0.45 + 2.35 * wet) * (1 - 0.79 * exposed) * (1 - 0.78 * high);
    let ground = DRY_WOODLAND.map((channel, i) => {
        let earth = channel + (WET_WOODLAND[i] - channel) * wet;
        return earth + (EXPOSED_ROCK[i] - earth) * exposed * 0.78;
    }) as Color;
    return {density, ground, exposed};
}

export function uplandGround(ground: Color, altitude: number): Color {
    let pale = smooth((altitude - 1450) / 1350) * 0.92;
    if (pale === 0) return ground;
    return ground.map((channel, i) => channel + (PALE_UPLAND[i] - channel) * pale) as Color;
}

export function duneRelief(x: number, y: number): number {
    let drift = Math.sin(x * 0.055 + y * 0.043) * 1.18 + Math.sin(y * 0.10 - x * 0.031) * 0.74;
    let ridge = x * 0.14 + y * 0.26 + drift;
    let stoss = Math.cos(ridge);
    let slip = Math.max(0, Math.sin(ridge + 0.76)) ** 5;
    let amplitude = 0.74 + 0.26 * Math.sin(x * 0.084 - y * 0.048);
    return (stoss * 15 - slip * 16) * amplitude;
}

const SALT_SIZE = 112;
const SALT_CELLS = 14;
let saltCrust: Float32Array | undefined;

function buildSaltCrust(): Float32Array {
    let crust = new Float32Array(SALT_SIZE * SALT_SIZE);
    let cells = Array.from({length: SALT_CELLS}, (_, i) => Array.from({length: SALT_CELLS}, (_, j) => ({
        x: 0.12 + 0.76 * terrainRandom(i * 2 + 11, j),
        y: 0.12 + 0.76 * terrainRandom(i, j * 2 + 13),
        tone: terrainRandom(i + 5, j + 37) - 0.5,
    })));
    const wrap = (n: number) => (n + SALT_CELLS) % SALT_CELLS;
    for (let y = 0; y < SALT_SIZE; y++) {
        let gy = (y + 0.5) * SALT_CELLS / SALT_SIZE;
        let row = Math.floor(gy);
        for (let x = 0; x < SALT_SIZE; x++) {
            let gx = (x + 0.5) * SALT_CELLS / SALT_SIZE;
            let column = Math.floor(gx);
            let nearest = Infinity, next = Infinity, tone = 0, light = 0;
            for (let i = column - 1; i <= column + 1; i++) {
                for (let j = row - 1; j <= row + 1; j++) {
                    let seed = cells[wrap(i)][wrap(j)];
                    let dx = gx - i - seed.x, dy = gy - j - seed.y;
                    let distance = dx * dx + dy * dy;
                    if (distance < nearest) {
                        next = nearest;
                        nearest = distance;
                        tone = seed.tone;
                        light = dx + dy;
                    } else if (distance < next) {
                        next = distance;
                    }
                }
            }
            let gap = next - nearest;
            let crack = smooth(1 - gap / 0.24);
            let ridge = smooth(1 - Math.abs(gap - 0.23) / 0.19);
            crust[y * SALT_SIZE + x] = tone * 22 - crack * 32 + ridge * (5 + light * 14);
        }
    }
    return crust;
}

export function saltCrustRelief(x: number, y: number): number {
    saltCrust ??= buildSaltCrust();
    return saltCrust[(y % SALT_SIZE) * SALT_SIZE + (x % SALT_SIZE)];
}
