jest.mock('pixi.js', () => ({
    Graphics: class {
        segments: number[][] = [];
        starts: number[][] = [];
        clear() { this.segments = []; this.starts = []; }
        lineStyle() {}
        moveTo(x: number, y: number) { this.starts.push([x, y]); }
        lineTo(x: number, y: number) { this.segments.push([x, y]); }
    },
}));

import { RiverManager } from '../main/display/render/rivers';
import { curveReaches, sampleReach } from '../main/display/render/riverGeometry';
import { channelWidth, streamOpacity } from '../main/display/render/riverScale';
import { RiverTerrain } from '../main/display/render/riverTerrain';
import { drawOverviewRivers, drawRiverReaches } from '../main/display/render/riverStyle';
import { SquareUtil } from '../main/components/square';

test('renderer uses each branch volume and clears vanished rivers', () => {
    let map = [[SquareUtil.createSquare(0, 0), SquareUtil.createSquare(0, 0)],
        [SquareUtil.createSquare(0, 0), SquareUtil.createSquare(0, 0)]];
    map.forEach((row, i) => row.forEach((square, j) => Object.assign(square, {i, j})));
    let source = map[0][0];
    source.flow.outFlows = [{direction: 4, volume: 40000000}, {direction: 6, volume: 130000000}];
    source.flow.flowVolume = 170000000;
    let sim: any = {size: 2, map, superBasins: new Map()};
    let manager = new RiverManager();
    let container: any = {addChild: jest.fn()};
    manager.getRivers(sim);
    expect(manager.currentRivers[0].width).toBeCloseTo(0.722741409177, 6);
    expect(manager.currentRivers[1].width).toBeCloseTo(1.097432548980, 6);
    manager.draw(container);
    expect((manager.graphics as any).segments).toHaveLength(2);
    source.flow.outFlows = [];
    source.flow.flowVolume = 0;
    manager.getRivers(sim);
    manager.draw(container);
    expect((manager.graphics as any).segments).toHaveLength(0);
});

test('full lakes do not create fictional outlet lines; actual recorded spills are drawn', () => {
    let source = SquareUtil.createSquare(0, 0), target = SquareUtil.createSquare(0, 0);
    Object.assign(source, {i: 0, j: 0, submerged: true, basin: 1});
    Object.assign(target, {i: 0, j: 1, basin: 2});
    let sourceBasin: any = {isFull: true};
    let targetBasin: any = {};
    let sim: any = {size: 2, map: [[source, target], [SquareUtil.createSquare(0, 0), SquareUtil.createSquare(0, 0)]],
        superBasins: new Map([[1, sourceBasin], [2, targetBasin]])};
    let manager = new RiverManager();
    manager.getRivers(sim);
    expect(manager.currentRivers).toHaveLength(0);
    source.flow.outFlows = [{direction: 4, volume: 40000000}];
    manager.getRivers(sim);
    expect(manager.currentRivers).toHaveLength(1);
    target.submerged = true;
    manager.getRivers(sim);
    expect(manager.currentRivers).toHaveLength(0);
});

function shorelineScene() {
    let map = Array.from({length: 3}, () => Array.from({length: 3}, () => SquareUtil.createSquare(0, 0)));
    map.forEach((row, i) => row.forEach((square, j) => Object.assign(square, {i, j})));
    return {size: 3, map, superBasins: new Map()} as any;
}

test('lake outlets remain connected to dry land within the same basin', () => {
    let sim = shorelineScene();
    sim.map[0][0].submerged = true;
    sim.map[0][0].flow.outFlows = [{direction: 4, volume: 100000000}];
    let manager = new RiverManager();
    manager.getRivers(sim);
    expect(manager.currentRivers).toHaveLength(1);
    manager.draw({addChild() {}} as any);
    expect((manager.graphics as any).starts).toEqual([[2, 3.5]]);
    expect((manager.graphics as any).segments).toEqual([[2, 6]]);
});

test.each([1, 2])('dry spillway joins the lake edge even when its basin label is %s', holdBasin => {
    let sim = shorelineScene();
    let water = sim.map[0][0], hold = sim.map[0][1];
    Object.assign(water, {submerged: true, basin: 1});
    Object.assign(hold, {location: 1, basin: holdBasin});
    sim.superBasins.set(1, {isFull: true, basinHold: {holdMember: 1}});
    sim.superBasins.set(2, {isFull: false});
    hold.flow.outFlows = [{direction: 4, volume: 100000000}];
    let manager = new RiverManager();
    manager.getRivers(sim);
    expect(manager.currentRivers).toHaveLength(2);
    expect(manager.currentRivers.some(river => river.loc === water && river.flowTo === hold)).toBe(true);
    manager.draw({addChild() {}} as any);
    expect((manager.graphics as any).starts).toContainEqual([2, 3.5]);
    expect((manager.graphics as any).segments).toContainEqual([2, 6]);
    hold.flow.outFlows = [];
    manager.getRivers(sim);
    expect(manager.currentRivers).toHaveLength(0);
});

test.each([[4, 0, 1, 2, 4.5], [5, 1, 1, 4 + Math.SQRT1_2 / 2, 4 + Math.SQRT1_2 / 2]])(
    'river mouths overlap water at direction %s without extending to its center', (direction, i, j, x, y) => {
        let sim = shorelineScene();
        sim.map[i][j].submerged = true;
        sim.map[0][0].flow.outFlows = [{direction, volume: 100000000}];
        let manager = new RiverManager();
        manager.getRivers(sim);
        manager.draw({addChild() {}} as any);
        expect((manager.graphics as any).starts).toEqual([[2, 2]]);
        expect((manager.graphics as any).segments[0][0]).toBeCloseTo(x, 10);
        expect((manager.graphics as any).segments[0][1]).toBeCloseTo(y, 10);
    });

test('visible channels continue to lakes below the cutoff without drawing unrelated trickles', () => {
    let sim = shorelineScene();
    sim.map[0][0].flow.outFlows = [{direction: 4, volume: 40000000}];
    sim.map[0][1].flow.outFlows = [{direction: 4, volume: 20000000}];
    sim.map[0][2].submerged = true;
    sim.map[2][0].flow.outFlows = [{direction: 4, volume: 10000000}];
    let manager = new RiverManager();
    manager.getRivers(sim);
    expect(manager.currentRivers).toHaveLength(2);
    expect(manager.currentRivers[1].flowTo).toBe(sim.map[0][2]);
    expect(manager.currentRivers.every(river => river.loc.i === 0)).toBe(true);
});

test('branches at or above 30M remain visible', () => {
    let map = [[SquareUtil.createSquare(0, 0), SquareUtil.createSquare(0, 0)],
        [SquareUtil.createSquare(0, 0), SquareUtil.createSquare(0, 0)]];
    map.forEach((row, i) => row.forEach((square, j) => Object.assign(square, {i, j})));
    map[0][0].flow.outFlows = [{direction: 4, volume: 30000000}, {direction: 6, volume: 37500000}];
    let manager = new RiverManager();
    manager.getRivers({size: 2, map, superBasins: new Map()} as any);
    expect(manager.currentRivers).toHaveLength(2);
    for (let river of manager.currentRivers) {
        expect(river.width).toBeGreaterThan(0.65);
        expect(river.width).toBeLessThan(1);
    }
});


test.each([100000000, 5000000000, 1e15])('flow %s respects width endpoints', volume => {
    let source = SquareUtil.createSquare(0, 0), target = SquareUtil.createSquare(0, 0);
    Object.assign(source, {i: 0, j: 0});
    Object.assign(target, {i: 0, j: 1});
    source.flow.outFlows = [{direction: 4, volume}];
    let manager = new RiverManager();
    manager.getRivers({size: 2, map: [[source, target],
        [SquareUtil.createSquare(0, 0), SquareUtil.createSquare(0, 0)]], superBasins: new Map()} as any);
    expect(manager.currentRivers[0].width).toBe(volume === 100000000 ? 1 : 4);
});

test('each doubling of flow gives the same proportional increase in width', () => {
    let map = Array.from({length: 3}, () => Array.from({length: 3}, () => SquareUtil.createSquare(0, 0)));
    map.forEach((row, i) => row.forEach((square, j) => Object.assign(square, {i, j})));
    map[1][1].flow.outFlows = [2, 4, 6, 8].map((direction, index) => ({direction, volume: 100000000 * Math.pow(2, index)}));
    let manager = new RiverManager();
    manager.getRivers({size: 3, map, superBasins: new Map()} as any);
    let widths = manager.currentRivers.map(river => river.width);
    for (let index = 2; index < widths.length; index++) {
        expect(widths[index] / widths[index - 1]).toBeCloseTo(widths[1] / widths[0], 12);
    }
});

test('the visual river reach shares a tangent through a turn and measures diagonal fall per kilometer', () => {
    let sim = shorelineScene();
    let start = sim.map[0][0], bend = sim.map[1][0], end = sim.map[2][1];
    start.altitude = 100;
    bend.altitude = 80;
    end.altitude = 30;
    let [before, after] = curveReaches([
        {loc: start, flowTo: bend, width: 1, volume: 800_000_000},
        {loc: bend, flowTo: end, width: 1, volume: 800_000_000},
    ]);
    let incoming = sampleReach(before, 1), outgoing = sampleReach(after, 0);
    expect(incoming.point).toEqual(outgoing.point);
    expect(incoming.velocity.y / incoming.velocity.x).toBeCloseTo(outgoing.velocity.y / outgoing.velocity.x);
    expect(before.gradient).toBe(20);
    expect(after.gradient).toBeCloseTo(50 / Math.SQRT2);
});

test('a reach meets the lake surface and extends into the same lake square', () => {
    let sim = shorelineScene();
    let dry = sim.map[0][0], lake = sim.map[1][1];
    dry.altitude = 100;
    Object.assign(lake, {altitude: 30, depth: 46, submerged: true});
    let [reach] = curveReaches([{loc: dry, flowTo: lake, width: 1, volume: 800_000_000}]);
    expect(reach.end.x).toBeGreaterThan(4);
    expect(reach.end.x).toBeLessThan(6);
    expect(reach.end.y).toBeCloseTo(reach.end.x);
    expect(reach.gradient).toBeCloseTo(24 / Math.SQRT2);
});

test('small streams fade into view as their projected width grows', () => {
    let creek = channelWidth(10_000_000);
    let mainRiver = channelWidth(500_000_000);
    expect(streamOpacity(creek * 2.5)).toBe(0);
    expect(streamOpacity(creek * 6)).toBeGreaterThan(0);
    expect(streamOpacity(creek * 6)).toBeLessThan(1);
    expect(streamOpacity(creek * 13)).toBe(1);
    expect(streamOpacity(mainRiver * 3)).toBe(1);
});

test('zoom detail stops at the 10M floor even on a continuation', () => {
    let sim = shorelineScene();
    sim.map[0][0].flow.outFlows = [{direction: 4, volume: 10_000_000}];
    sim.map[0][1].flow.outFlows = [{direction: 4, volume: 9_999_999}];
    let manager = new RiverManager();
    manager.getRivers(sim);
    let terrain = manager.getTerrain();
    expect(terrain.canPlaceProp(0.5, 1, 0.25)).toBe(false);
    expect(terrain.canPlaceProp(0.5, 2, 0.25)).toBe(true);
});

test('river terrain leaves room for a curved channel without clearing the whole tile', () => {
    let sim = shorelineScene();
    let [reach] = curveReaches([{loc: sim.map[0][0], flowTo: sim.map[1][1], width: 1, volume: 800_000_000}]);
    let terrain = new RiverTerrain([reach]);
    expect(terrain.canPlaceProp(0.9, 0.9, 0.5)).toBe(false);
    expect(terrain.canPlaceProp(1.1, 1.1, 0.5)).toBe(false);
    expect(terrain.canPlaceProp(1.3, 0.6, 0.5)).toBe(true);
});

test('detail reaches maximum width at 5B and an 800M channel leaves most of the tile visible', () => {
    expect(channelWidth(800_000_000)).toBeLessThan(2);
    expect(channelWidth(4_999_999_999)).toBeLessThan(channelWidth(5_000_000_000));
    expect(channelWidth(5_000_000_000)).toBeCloseTo(2.48);
    expect(channelWidth(10_000_000_000)).toBe(channelWidth(5_000_000_000));
});

test('a marsh along a river bank affects adjacent reaches', () => {
    let sim = shorelineScene();
    let from = sim.map[1][1], to = sim.map[1][2];
    let line = {loc: from, flowTo: to, width: 1, volume: 800_000_000};
    expect(curveReaches([line], sim.map)[0].marsh).toBe(0);
    sim.map[0][1].previously_submerged = 2;
    sim.map[0][1].flow.aquiferDrain = 120_000;
    expect(curveReaches([line], sim.map)[0].marsh).toBeGreaterThan(0);
});

test('the lake shoreline fades only near a connected river mouth', () => {
    let sim = shorelineScene();
    let from = sim.map[0][1], to = sim.map[1][1];
    let line = {loc: from, flowTo: to, width: 1.4, volume: 800_000_000};
    expect(new RiverTerrain(curveReaches([line])).mouthCoverage(1, 1.5)).toBe(0);
    to.submerged = true;
    let mouth = new RiverTerrain(curveReaches([line]));
    expect(mouth.mouthCoverage(1, 1.5)).toBe(1);
    expect(mouth.mouthCoverage(1, 1.75)).toBeGreaterThan(0);
    expect(mouth.mouthCoverage(1, 2)).toBe(0);
});

function recordingGraphics() {
    return {
        lineStyle: jest.fn(),
        moveTo: jest.fn(),
        lineTo: jest.fn(),
        bezierCurveTo: jest.fn(),
        quadraticCurveTo: jest.fn(),
        beginFill: jest.fn(),
        drawCircle: jest.fn(),
        endFill: jest.fn(),
    };
}

test('only wide rivers have a shoreline, and it ends before the river reaches marsh', () => {
    let sim = shorelineScene();
    let dry = sim.map[0][0], next = sim.map[1][0];
    let volume = 300_000_001;
    let width = channelWidth(volume);
    let graphics = recordingGraphics();
    drawRiverReaches(graphics as any, curveReaches([{loc: dry, flowTo: next, width: channelWidth(300_000_000), volume: 300_000_000}]), true, 'shore');
    expect(graphics.bezierCurveTo).not.toHaveBeenCalled();
    drawRiverReaches(graphics as any, curveReaches([{loc: dry, flowTo: next, width, volume}]), true, 'shore');
    expect(graphics.bezierCurveTo).toHaveBeenCalledTimes(1);
    expect(graphics.bezierCurveTo.mock.calls[0][4]).toBe(6);

    next.previously_submerged = 2;
    next.flow.aquiferDrain = 130_000;
    graphics = recordingGraphics();
    drawRiverReaches(graphics as any, curveReaches([{loc: dry, flowTo: next, width, volume}], sim.map), true, 'shore');
    expect(graphics.bezierCurveTo).toHaveBeenCalled();
    expect(graphics.bezierCurveTo.mock.calls.every(call => call[4] < 4)).toBe(true);

    dry.previously_submerged = 2;
    dry.flow.aquiferDrain = 130_000;
    graphics = recordingGraphics();
    drawRiverReaches(graphics as any, curveReaches([{loc: dry, flowTo: next, width, volume}], sim.map), true, 'shore');
    expect(graphics.bezierCurveTo).not.toHaveBeenCalled();
});

test('a 10 m reach draws bubbles and a 20 m reach reaches full whitewater', () => {
    let sim = shorelineScene();
    let from = sim.map[0][0], to = sim.map[1][0];
    let width = channelWidth(800_000_000);
    function foamAt(drop: number): number[] {
        let graphics = recordingGraphics();
        from.altitude = drop;
        drawRiverReaches(graphics as any, curveReaches([{loc: from, flowTo: to, width, volume: 800_000_000}]), true, 'riffles');
        return graphics.lineStyle.mock.calls.filter(call => call[1] === 0xf4faf8).map(call => call[2]);
    }
    expect(foamAt(5)).toHaveLength(0);
    let bubbles = foamAt(10), rapids = foamAt(20);
    expect(bubbles.length).toBeGreaterThan(0);
    expect(rapids.length).toBeGreaterThan(bubbles.length);
    expect(rapids[0]).toBeGreaterThan(bubbles[0]);
    expect(rapids).toEqual(foamAt(90));
});

test('the original overview keeps its plain blue stroke even for large, steep rivers', () => {
    let sim = shorelineScene();
    let loc = sim.map[0][0], flowTo = sim.map[1][0];
    loc.altitude = 30;
    let graphics = recordingGraphics();
    drawOverviewRivers(graphics as any, [{loc, flowTo, width: 1.6, volume: 1_000_000_000}]);
    expect(graphics.lineStyle.mock.calls).toEqual([[1.6, 0x10a5f5]]);
});

test('middle zoom keeps banks but skips gradient-driven foam', () => {
    let sim = shorelineScene();
    let loc = sim.map[0][0], flowTo = sim.map[1][0];
    loc.altitude = 30;
    let graphics = recordingGraphics();
    let reaches = curveReaches([{loc, flowTo, width: 1.6, volume: 1_000_000_000}]);
    drawRiverReaches(graphics as any, reaches, false, 'riffles');
    expect(graphics.lineStyle).not.toHaveBeenCalled();
    drawRiverReaches(graphics as any, reaches, false, 'shore');
    expect(graphics.bezierCurveTo).toHaveBeenCalled();
});

test('bank crowns can overhang while leaving the center of a wide river open', () => {
    let sim = shorelineScene();
    let width = 2.2;
    let [reach] = curveReaches([{loc: sim.map[0][1], flowTo: sim.map[1][1], width, volume: 3_000_000_000}]);
    let rivers = new RiverTerrain([reach]);
    let crownSize = 0.8;
    let bankDistance = 0.72;
    let y = (6 + width / 2 + bankDistance) / 4;

    expect(rivers.canopyPlacement(1, 1.5, crownSize, false).scale).toBe(0);
    let forest = rivers.canopyPlacement(1, y, crownSize, false);
    let rainforest = rivers.canopyPlacement(1, y, crownSize, true);
    expect(forest.aboveRiver).toBe(true);
    expect(rainforest.aboveRiver).toBe(true);
    expect(rainforest.scale).toBeGreaterThan(forest.scale);
    expect(crownSize * 4 * 0.42 * forest.scale - bankDistance).toBeLessThanOrEqual(width * 0.24 + 1e-9);
    expect(rivers.canopyPlacement(1, 2.8, crownSize, false).aboveRiver).toBe(false);
});
