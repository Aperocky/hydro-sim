import { MapContainer } from './container';
import { SimAdapter } from './simAdapter';
import { Square } from '../components/square';
import { GodModeAction } from '../sim/util/godMode';


export enum DisplayState {
    BASE = "base",
    ALTITUDE = "altitude",
    FLORA = "flora",
    FLATNESS = "flatness",
}

export enum AlphaDisplayState {
    NONE = "none",
    PRECIP = "precip",
    BASIN = "basin",
    AQUIFER = "aquifer",
    FLORA = "flora",
    SEDIMENTATION = "sedimentation",
}

export class StateController {

    displayState: DisplayState;
    alphaDisplayState: AlphaDisplayState
    mapContainer: MapContainer;
    simAdapter: SimAdapter;
    godModeAction: GodModeAction;
    godModeSize: number;
    godModeAmplitude: number;

    constructor() {
        this.displayState = DisplayState.BASE;
        this.alphaDisplayState = AlphaDisplayState.NONE;
        this.godModeAction = GodModeAction.NONE;
        this.godModeSize = 15;
        this.godModeAmplitude = 10;
        this.mapContainer = new MapContainer();
        this.simAdapter = new SimAdapter()
        this.mapContainer.initialize(this.simAdapter.sim);
        this.mapContainer.setGodModeHandler((square) => this.applyGodMode(square));
        this.refreshColors();
    }

    reloadMap() {
        this.simAdapter.reloadSim();
        this.mapContainer.initialize(this.simAdapter.sim);
        this.refreshColors();
    }

    changeBaseDisplayState(displayState: DisplayState): void {
        if (this.displayState == displayState) {
            return;
        }
        this.displayState = displayState;
        this.refreshColors();
    }

    changeAlphaDisplayState(alphaDisplayState: AlphaDisplayState): void {
        if (this.alphaDisplayState == alphaDisplayState) {
            return;
        }
        this.alphaDisplayState = alphaDisplayState;
        this.refreshColors();
    }

    private refreshDisplay(): void {
        this.mapContainer.renderRivers(this.simAdapter.sim);
        this.refreshColors();
        this.mapContainer.refreshInspector();
    }

    private refreshColors(): void {
        if (this.alphaDisplayState != AlphaDisplayState.NONE) {
            this.mapContainer.createAlphaColorMap(this.displayState, this.alphaDisplayState);
        } else {
            this.mapContainer.createColorMap(this.displayState);
        }
    }

    changePrecipitation(ratio: number): void {
        this.simAdapter.changePrecipitation(ratio);
        this.refreshDisplay();
    }

    shiftPrecipitation(): void {
        this.simAdapter.shiftPrecipitation();
        this.refreshDisplay();
    }

    earthquake(): void {
        this.simAdapter.earthquake();
        this.refreshDisplay();
    }

    changeGodModeAction(action: GodModeAction): GodModeAction {
        this.godModeAction = this.godModeAction === action ? GodModeAction.NONE : action;
        this.mapContainer.setBrush(this.godModeAction !== GodModeAction.NONE, this.godModeSize);
        return this.godModeAction;
    }

    changeGodModeSize(size: number): void {
        this.godModeSize = size;
        this.mapContainer.setBrush(this.godModeAction !== GodModeAction.NONE, this.godModeSize);
    }

    changeGodModeAmplitude(amplitude: number): void {
        this.godModeAmplitude = amplitude;
    }

    private applyGodMode(square: Square): boolean {
        if (this.godModeAction === GodModeAction.NONE) return false;
        this.simAdapter.applyGodMode(
            square, this.godModeAction, this.godModeSize, this.godModeAmplitude);
        this.refreshDisplay();
        return true;
    }

    runTurn() {
        this.simAdapter.run();
        this.refreshDisplay();
    }

}
