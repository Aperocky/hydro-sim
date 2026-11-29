import { SPRITE_SIZE } from '../../constant/constant';

const REFERENCE_FLOW = 100_000_000;
const MAX_FLOW = 5_000_000_000;
const REFERENCE_WIDTH = 0.59;
const MAX_WIDTH = 3.10;
const WIDTH_EXPONENT = Math.log(MAX_WIDTH / REFERENCE_WIDTH) / Math.log(MAX_FLOW / REFERENCE_FLOW);
const DISPLAY_WIDTH_SCALE = 0.80;
const OVERVIEW_EXPONENT = Math.log(SPRITE_SIZE) / Math.log(MAX_FLOW / REFERENCE_FLOW);

// Detail widths have their own range. Preserve more contrast between nearby creeks and rivers.
export function channelWidth(volume: number): number {
    if (volume >= MAX_FLOW) return MAX_WIDTH * DISPLAY_WIDTH_SCALE;
    return REFERENCE_WIDTH * Math.pow(volume / REFERENCE_FLOW, WIDTH_EXPONENT) * DISPLAY_WIDTH_SCALE;
}

export function overviewWidth(volume: number): number {
    let width = volume >= MAX_FLOW ? SPRITE_SIZE : Math.pow(volume / REFERENCE_FLOW, OVERVIEW_EXPONENT);
    return Math.max(0.4, width) * DISPLAY_WIDTH_SCALE;
}

export function streamOpacity(screenWidth: number): number {
    let fade = Math.max(0, Math.min(1, (screenWidth - 0.85) / 1.20));
    return fade * fade * (3 - 2 * fade);
}
