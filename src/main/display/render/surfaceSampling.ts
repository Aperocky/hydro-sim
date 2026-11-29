export function smooth(value: number): number {
    let t = Math.max(0, Math.min(1, value));
    return t * t * (3 - 2 * t);
}

export function lakeCoverage(wet: number, a: number, b: number, c: number, d: number, u: number, v: number): number {
    // In a checkerboard corner, give the saddle to water. The added coverage
    // fades to zero at the edges of the sample, so it cannot create a seam.
    if (a === d && b === c && a !== b) {
        return wet + 0.28 * 16 * u * (1 - u) * v * (1 - v);
    }
    return wet;
}
