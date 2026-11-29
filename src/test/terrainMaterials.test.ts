import { saltCrustRelief, woodlandAppearance } from '../main/display/render/terrainMaterials';

test('rain thickens woodland while altitude and slope thin it', () => {
    let wetLowland = woodlandAppearance(1500, 400, 0);
    let dryLowland = woodlandAppearance(250, 400, 0);
    let wetHighland = woodlandAppearance(1500, 1850, 0);
    let steepWoodland = woodlandAppearance(1500, 400, 70);

    expect(wetLowland.density).toBeGreaterThan(dryLowland.density);
    expect(wetHighland.density).toBeLessThan(wetLowland.density);
    expect(steepWoodland.density).toBeLessThan(wetLowland.density);
    expect(wetHighland.ground.every((channel, i) => channel > wetLowland.ground[i])).toBe(true);
    expect(steepWoodland.exposed).toBeGreaterThan(wetLowland.exposed);
});

test('salt crust has deterministic depressions and raised edges', () => {
    let surface = Array.from({length: 48 * 48}, (_, i) => saltCrustRelief(i % 48, Math.floor(i / 48)));
    expect(Math.min(...surface)).toBeLessThan(-25);
    expect(Math.max(...surface)).toBeGreaterThan(10);
    let before = saltCrustRelief(17, 31);
    saltCrustRelief(43, 12);
    expect(saltCrustRelief(17, 31)).toBe(before);
});
