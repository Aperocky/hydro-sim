import { FlowUtil } from '../main/components/flow';
import { Square, SquareUtil } from '../main/components/square';
import { Biome, getBiome, getMoistureIndex, getPotentialBiome, updateBiomeState } from '../main/sim/util/biome';
import { SUBMERGENCE_MEMORY_TURNS, updateSubmergenceHistory } from '../main/sim/util/runTurn';

function makeSquare(aquiferDrain: number, precipitation: number = 0): Square {
    return {
        altitude: 100,
        precipitation,
        flow: {
            ...FlowUtil.initFlow(),
            aquiferDrain,
        },
        basin: SquareUtil.NO_LOCATION,
        edgeOf: new Set(),
        location: SquareUtil.stringRep(0, 0),
        i: 0,
        j: 0,
        submerged: false,
        previously_submerged: 0,
        depth: 0,
    };
}

test('biome classifier treats submerged squares as water', () => {
    let square = makeSquare(0);
    square.submerged = true;

    expect(getBiome(square)).toBe(Biome.Water);
});

test('biome classifier maps base moisture to desert, grassland, and woodland bands', () => {
    expect(getPotentialBiome(makeSquare(0))).toBe(Biome.Desert);
    expect(getPotentialBiome(makeSquare(Math.exp(2.5) * 10000))).toBe(Biome.Grassland);
    expect(getPotentialBiome(makeSquare(Math.exp(3.5) * 10000))).toBe(Biome.Woodland);
    expect(getPotentialBiome(makeSquare(Math.exp(4.5) * 10000))).toBe(Biome.Woodland);
});

test('biome classifier requires wetness and more than 2m current sedimentation for forest biomes', () => {
    let drySediment = makeSquare(Math.exp(3.4) * 10000, 1200);
    drySediment.flow.currentSedimentation = 2.1;
    expect(getPotentialBiome(drySediment)).toBe(Biome.Woodland);

    let wetThinSediment = makeSquare(Math.exp(3.6) * 10000, 1200);
    wetThinSediment.flow.currentSedimentation = 2;
    expect(getPotentialBiome(wetThinSediment)).toBe(Biome.Woodland);

    let forest = makeSquare(Math.exp(3.6) * 10000, 999);
    forest.flow.currentSedimentation = 2.1;
    expect(getPotentialBiome(forest)).toBe(Biome.Forest);

    let rainforest = makeSquare(Math.exp(3.6) * 10000, 1000);
    rainforest.flow.currentSedimentation = 2.1;
    expect(getPotentialBiome(rainforest)).toBe(Biome.Rainforest);
});

test('biome classifier uses current sedimentation depth', () => {
    let square = makeSquare(Math.exp(3.6) * 10000, 1000);
    square.flow.totalSedimentation = 10;
    square.flow.currentSedimentation = 1.9;

    expect(getPotentialBiome(square)).toBe(Biome.Woodland);
});

test('biome classifier maps recently submerged flat squares to marsh', () => {
    let square = makeSquare(Math.exp(4.5) * 10000, 1000);
    square.flow.currentSedimentation = 2.1;
    square.previously_submerged = 19;

    expect(getPotentialBiome(square, 0.5)).toBe(Biome.Marsh);
    expect(getPotentialBiome(square, 1)).toBe(Biome.Rainforest);
});

test('biome classifier maps very recently submerged squares to marsh regardless of slope', () => {
    let square = makeSquare(Math.exp(4.5) * 10000, 1000);
    square.previously_submerged = 4;

    expect(getBiome(square, 100)).toBe(Biome.Marsh);
});

test('grass ends the marsh timer at turn five and only a flood can restart it', () => {
    let square = makeSquare(Math.exp(2.5) * 10000);
    square.vegetation = Biome.Woodland;
    square.previously_submerged = 4;
    let sim = {size: 1, map: [[square]]} as any;

    expect(getBiome(square)).toBe(Biome.Marsh);
    updateSubmergenceHistory(sim);
    updateBiomeState(square);
    expect(getBiome(square)).toBe(Biome.Grassland);
    expect(square.previously_submerged).toBe(SUBMERGENCE_MEMORY_TURNS);

    square.flow.aquiferDrain = Math.exp(3) * 10000;
    updateSubmergenceHistory(sim);
    updateBiomeState(square);
    expect(getBiome(square)).toBe(Biome.Grassland);

    square.submerged = true;
    updateSubmergenceHistory(sim);
    square.submerged = false;
    updateSubmergenceHistory(sim);
    expect(getBiome(square)).toBe(Biome.Marsh);
});

test('a marsh with moisture three keeps its timer on the fifth dry turn', () => {
    let square = makeSquare(Math.exp(3) * 10000);
    square.previously_submerged = 5;

    updateBiomeState(square);

    expect(getBiome(square)).toBe(Biome.Marsh);
    expect(square.previously_submerged).toBe(5);
});

test('biome classifier maps recently submerged dry flats to salt pan over marsh', () => {
    let square = makeSquare(Math.exp(1.5) * 10000);
    square.previously_submerged = 4;

    expect(getBiome(square, 0.5)).toBe(Biome.SaltPan);
});

test('biome classifier maps steep dry squares to cliff', () => {
    let square = makeSquare(Math.exp(4.5) * 10000);
    square.previously_submerged = 9;

    expect(getBiome(square, 101)).toBe(Biome.Cliff);
});

test('moisture index is clamped to zero for dry squares', () => {
    expect(getMoistureIndex(makeSquare(0))).toBe(0);
});

test('vegetation starts as desert and upgrades only one level every five years', () => {
    let square = makeSquare(Math.exp(3.6) * 10000, 1000);
    square.flow.currentSedimentation = 2.1;

    expect(getBiome(square)).toBe(Biome.Desert);
    updateBiomeState(square);
    expect(getBiome(square)).toBe(Biome.Grassland);

    for (let i = 0; i < 5; i++) updateBiomeState(square);
    expect(getBiome(square)).toBe(Biome.Woodland);
    for (let i = 0; i < 5; i++) updateBiomeState(square);
    expect(getBiome(square)).toBe(Biome.Forest);
    for (let i = 0; i < 5; i++) updateBiomeState(square);
    expect(getBiome(square)).toBe(Biome.Rainforest);
});

test('vegetation degrades after three consecutive unsustainable years', () => {
    let square = makeSquare(Math.exp(2) * 10000);
    square.vegetation = Biome.Rainforest;

    updateBiomeState(square);
    updateBiomeState(square);
    expect(getBiome(square)).toBe(Biome.Rainforest);
    updateBiomeState(square);
    expect(getBiome(square)).toBe(Biome.Grassland);
});

test('a sustainable year resets the degradation delay', () => {
    let square = makeSquare(Math.exp(2) * 10000);
    square.vegetation = Biome.Woodland;
    updateBiomeState(square);
    updateBiomeState(square);

    square.flow.aquiferDrain = Math.exp(3.2) * 10000;
    updateBiomeState(square);
    square.flow.aquiferDrain = Math.exp(2) * 10000;
    updateBiomeState(square);
    expect(getBiome(square)).toBe(Biome.Woodland);
});
