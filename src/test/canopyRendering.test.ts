import { SquareUtil } from '../main/components/square';
import { forEachCrown } from '../main/display/render/canopy';

test('neighboring chunks place the same crowns across their shared edge', () => {
    let map = Array.from({length: 8}, (_, i) => Array.from({length: 8}, (_, j) =>
        Object.assign(SquareUtil.createSquare(60, 600), {i, j, vegetation: 'forest'})));

    function edgeCrowns(left: number) {
        let crowns = [];
        forEachCrown(map, left, 0, 4, 8, crown => {
            if (Math.abs(crown.x - 4) < crown.size / 2) crowns.push(crown);
        });
        return crowns;
    }

    expect(edgeCrowns(0).length).toBeGreaterThan(8);
    expect(edgeCrowns(0)).toEqual(edgeCrowns(4));
});
