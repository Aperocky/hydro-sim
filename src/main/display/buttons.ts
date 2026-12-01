import PAGE from './elements';
import { controller } from './main';
import { DisplayState, AlphaDisplayState } from './controller';
import { GodModeAction } from '../sim/util/godMode';

export function registerButtons(): void {
    let buttons = PAGE.buttons;
    let queuedTurns = 0;
    let advancing = false;
    let turnTimer: number | null = null;

    function advanceTurn(): void {
        turnTimer = null;
        queuedTurns--;
        controller.runTurn();
        let nextTurnAt = performance.now() + 200;
        controller.mapContainer.afterViewRender(() => {
            if (queuedTurns > 0) {
                turnTimer = window.setTimeout(advanceTurn, Math.max(0, nextTurnAt - performance.now()));
            } else {
                advancing = false;
            }
        });
    }

    function queueTurns(count: number): void {
        queuedTurns += count;
        if (advancing) return;
        advancing = true;
        advanceTurn();
    }

    function selectGodMode(action: GodModeAction): void {
        let selected = controller.changeGodModeAction(action);
        buttons.godPrecipButton.setAttribute('aria-pressed', String(selected === GodModeAction.PRECIPITATION));
        buttons.godAltitudeButton.setAttribute('aria-pressed', String(selected === GodModeAction.ALTITUDE));
    }

    buttons.loadButton.addEventListener('click', () => {
        if (turnTimer !== null) window.clearTimeout(turnTimer);
        turnTimer = null;
        queuedTurns = 0;
        advancing = false;
        controller.reloadMap();
    });
    buttons.retractTools.addEventListener('click', () => {
        selectGodMode(GodModeAction.NONE);
        PAGE.tools.open = false;
        PAGE.tools.querySelector('summary')?.focus();
    });
    buttons.mapLayer.addEventListener('change', () => controller.changeBaseDisplayState(buttons.mapLayer.value as DisplayState));
    buttons.mapOverlay.addEventListener('change', () => controller.changeAlphaDisplayState(buttons.mapOverlay.value as AlphaDisplayState));
    buttons.zoomIn.addEventListener('click', () => controller.mapContainer.zoom(1.5));
    buttons.zoomOut.addEventListener('click', () => controller.mapContainer.zoom(1 / 1.5));
    buttons.zoomFit.addEventListener('click', () => controller.mapContainer.fit());
    buttons.runButton.addEventListener('click', () => queueTurns(1));
    buttons.decadeButton.addEventListener('click', () => queueTurns(10));
    buttons.godPrecipButton.addEventListener('click', () => selectGodMode(GodModeAction.PRECIPITATION));
    buttons.godAltitudeButton.addEventListener('click', () => selectGodMode(GodModeAction.ALTITUDE));
    buttons.godSize.addEventListener('input', () => {
        buttons.godSizeValue.textContent = buttons.godSize.value;
        controller.changeGodModeSize(Number(buttons.godSize.value));
    });
    buttons.godAmplitude.addEventListener('input', () => {
        buttons.godAmplitudeValue.textContent = buttons.godAmplitude.value;
        controller.changeGodModeAmplitude(Number(buttons.godAmplitude.value));
    });
    buttons.dryButton.addEventListener('click', () => controller.changePrecipitation(0.8));
    buttons.wetButton.addEventListener('click', () => controller.changePrecipitation(1.2));
    buttons.shiftButton.addEventListener('click', () => controller.shiftPrecipitation());
    buttons.earthquakeButton.addEventListener('click', () => controller.earthquake());
}
