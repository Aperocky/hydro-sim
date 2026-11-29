import { lakeCoverage } from '../main/display/render/surfaceSampling';

test.each([[1, 0, 0, 1], [0, 1, 1, 0]])('water owns the shared corner for diagonal lake cells %j %j %j %j', (a, b, c, d) => {
    expect(lakeCoverage(0.5, a, b, c, d, 0.5, 0.5)).toBeGreaterThan(0.7);
});

test('prioritizing diagonal water leaves ordinary shores and shared sample edges alone', () => {
    expect(lakeCoverage(0.5, 1, 0, 1, 0, 0.5, 0.5)).toBe(0.5);
    expect(lakeCoverage(0.5, 1, 0, 0, 1, 0, 0.5)).toBe(0.5);
});
