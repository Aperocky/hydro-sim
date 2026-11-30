import { SquareUtil } from '../main/components/square';
import { cliffLedgeAtEdge, detailedCliff } from '../main/display/render/cliffArt';
import { curveReaches } from '../main/display/render/riverGeometry';
import { RiverTerrain } from '../main/display/render/riverTerrain';

function levelGround(size = 3) {
    return Array.from({length: size}, (_, i) => Array.from({length: size}, (_, j) =>
        Object.assign(SquareUtil.createSquare(0, 0), {i, j, altitude: 800})));
}

test.each([[99, 0], [100, 1], [149.9, 1], [150, 2], [199.9, 2], [200, 3], [250, 4]])(
    'a %j m downhill drop draws %j ledges', (drop, layers) => {
        let map = levelGround();
        map[2][1].altitude -= drop;
        let cliff = detailedCliff(map, map[1][1]);
        expect(cliff?.layers ?? 0).toBe(layers);
        if (cliff) expect([cliff.di, cliff.dj]).toEqual([1, 0]);
    });

test('ledges face the strongest drop, including diagonal drops', () => {
    let map = levelGround();
    map[1][0].altitude = 690;
    map[2][2].altitude = 595;
    expect(detailedCliff(map, map[1][1])).toEqual({di: 1, dj: 1, layers: 3});
});

test('the cliff above lake water uses the exposed drop to the lake surface', () => {
    let map = levelGround();
    Object.assign(map[1][0], {altitude: 530, depth: 150, submerged: true});
    expect(detailedCliff(map, map[1][1])).toEqual({di: 0, dj: -1, layers: 1});
    map[1][1].submerged = true;
    expect(detailedCliff(map, map[1][1])).toBeNull();
});

test('a canyon wall faces across the river even when the downstream tile is lower', () => {
    let map = levelGround();
    let bank = map[0][1], upstream = map[1][1], downstream = map[1][2];
    upstream.altitude = 650;
    downstream.altitude = 595;
    let river = new RiverTerrain(curveReaches([{loc: upstream, flowTo: downstream, width: 1, volume: 800_000_000}]));
    expect(detailedCliff(map, bank)).toEqual({di: 1, dj: 1, layers: 3});
    expect(detailedCliff(map, bank, river)).toEqual({di: 1, dj: 0, layers: 2});
});

test('a cliff falling along the river still faces downstream', () => {
    let map = levelGround();
    let upstream = map[1][1], downstream = map[1][2];
    downstream.altitude = 590;
    let river = new RiverTerrain(curveReaches([{loc: upstream, flowTo: downstream, width: 1, volume: 800_000_000}]));
    expect(detailedCliff(map, upstream, river)).toEqual({di: 0, dj: 1, layers: 3});
});

test('a wall on the inside of a river bend joins both banks', () => {
    let map = levelGround(5);
    let channel = [map[0][1], map[1][1], map[2][1], map[2][2], map[2][3], map[2][4]];
    for (let square of channel) square.altitude = 640;
    let river = new RiverTerrain(curveReaches(channel.slice(0, -1).map((loc, index) => ({
        loc, flowTo: channel[index + 1], width: 1, volume: 800_000_000,
    }))));
    let corner = detailedCliff(map, map[1][2], river);
    expect(corner).toEqual({di: 1, dj: -1, layers: 2, corner: 'bend'});
});

test.each([1, -1])('ledge segments join along both banks of a diagonal river (%i)', direction => {
    let size = 7, map = levelGround(size);
    let row = (i: number) => direction > 0 ? i : size - 1 - i;
    let channel = map.map((column, i) => column[row(i)]);
    for (let square of channel) square.altitude = 640;
    let river = new RiverTerrain(curveReaches(channel.slice(0, -1).map((loc, index) => ({
        loc, flowTo: channel[index + 1], width: 1, volume: 800_000_000,
    }))));
    for (let side of [1, -1]) {
        let near = detailedCliff(map, map[3][row(3) + side], river);
        let far = detailedCliff(map, map[3 - side * direction][row(3) + side], river);
        expect(near).toEqual({di: side * direction, dj: -side, layers: 2, corner: 'diagonal'});
        expect(far).toEqual({di: side * direction, dj: -side, layers: 2});
        for (let rank = 0; rank < 2; rank++) {
            let a = cliffLedgeAtEdge(near!, rank, 0, far!), b = cliffLedgeAtEdge(far!, rank, 0, near!);
            expect(a.crest).toEqual({x: b.crest.x - side * direction, y: b.crest.y});
            expect(a.foot).toEqual({x: b.foot.x - side * direction, y: b.foot.y});
        }
    }
});

test('shared layers join exactly across tiles and an extra ledge tapers at the join', () => {
    let a = {di: 1, dj: 0, layers: 3}, b = {di: 1, dj: 0, layers: 2};
    for (let rank = 0; rank < 2; rank++) {
        let first = cliffLedgeAtEdge(a, rank, 0, b), second = cliffLedgeAtEdge(b, rank, 1, a);
        expect(first.crest).toEqual({x: second.crest.x, y: second.crest.y + 1});
        expect(first.foot).toEqual({x: second.foot.x, y: second.foot.y + 1});
    }
    let extra = cliffLedgeAtEdge(a, 2, 0, b);
    expect(extra.crest).toEqual(extra.foot);
});

test('a diagonal corner joins a straight cliff around a bend', () => {
    let straight = {di: 1, dj: 0, layers: 2}, bend = {di: 1, dj: 1, layers: 2};
    let a = cliffLedgeAtEdge(straight, 0, 1, bend), b = cliffLedgeAtEdge(bend, 0, 1, straight);
    expect(a.crest).toEqual({x: b.crest.x, y: b.crest.y - 1});
    expect(a.foot).toEqual({x: b.foot.x, y: b.foot.y - 1});
    expect(a.crest.x).toBeLessThan(a.foot.x);
});
