const REFERENCE_FLOW = 100_000_000;

// Detail widths have their own range. Preserve more contrast between nearby creeks and rivers.
export function channelWidth(volume: number): number {
    return Math.min(3.10, 0.94 * Math.pow(volume / REFERENCE_FLOW, 0.51));
}

export function streamOpacity(screenWidth: number): number {
    let fade = Math.max(0, Math.min(1, (screenWidth - 0.85) / 1.20));
    return fade * fade * (3 - 2 * fade);
}
