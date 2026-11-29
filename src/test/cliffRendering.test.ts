import { SquareUtil } from '../main/components/square';
import { detailedCliff } from '../main/display/render/cliffArt';

function levelGround() {
    return Array.from({length: 3}, (_, i) => Array.from({length: 3}, (_, j) =>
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
