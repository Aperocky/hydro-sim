import { duneRelief, saltCrustRelief, uplandGround, woodlandAppearance } from '../main/display/render/terrainMaterials';

test('rain thickens woodland while altitude and slope thin it', () => {
    let wetLowland = woodlandAppearance(1500, 400, 0);
    let dryLowland = woodlandAppearance(250, 400, 0);
    let wetHighland = woodlandAppearance(1500, 1850, 0);
    let steepWoodland = woodlandAppearance(1500, 400, 70);

    expect(wetLowland.density).toBeGreaterThan(0.75);
    expect(dryLowland.density).toBeLessThan(0.18);
    expect(wetHighland.density).toBeLessThan(wetLowland.density);
    expect(steepWoodland.density).toBeLessThan(wetLowland.density);
    expect(steepWoodland.exposed).toBeGreaterThan(wetLowland.exposed);
});

test('every land palette can become paler, with the old 1000 m effect now at 2000 m', () => {
    let ground: [number, number, number] = [171, 147, 105];
    expect(uplandGround(ground, 1000)).toEqual(ground);
    expect(uplandGround(ground, 2000).map(channel => Math.round(channel))).toEqual([186, 170, 138]);
    expect(uplandGround(ground, 2800).every((channel, index) => channel > ground[index])).toBe(true);
});

test('dunes have both raised crests and shaded faces', () => {
    let relief = Array.from({length: 48 * 48}, (_, i) => duneRelief(i % 48, Math.floor(i / 48)));
    expect(Math.min(...relief)).toBeLessThan(-8);
    expect(Math.max(...relief)).toBeGreaterThan(8);
});

test('salt crust has deterministic depressions and raised edges', () => {
    let surface = Array.from({length: 48 * 48}, (_, i) => saltCrustRelief(i % 48, Math.floor(i / 48)));
    expect(Math.min(...surface)).toBeLessThan(-25);
    expect(Math.max(...surface)).toBeGreaterThan(10);
    let before = saltCrustRelief(17, 31);
    saltCrustRelief(43, 12);
    expect(saltCrustRelief(17, 31)).toBe(before);
});
