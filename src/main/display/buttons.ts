import PAGE from './elements';
import { controller } from './main';
import { DisplayState, AlphaDisplayState } from './controller';
import { GodModeAction } from '../sim/util/godMode';

export function registerButtons(): void {
    let buttons = PAGE.buttons;
    let queuedTurns = 0;
    let decadeTimer: number | null = null;

    function advanceDecade(): void {
        queuedTurns--;
        controller.runTurn();
        decadeTimer = queuedTurns > 0 ? window.setTimeout(advanceDecade, 200) : null;
    }

    buttons.loadButton.addEventListener('click', () => {
        if (decadeTimer !== null) window.clearTimeout(decadeTimer);
        decadeTimer = null;
        queuedTurns = 0;
        controller.reloadMap();
    });
    buttons.retractTools.addEventListener('click', () => {
        PAGE.tools.open = false;
        PAGE.tools.querySelector('summary')?.focus();
    });
    buttons.mapLayer.addEventListener('change', () => controller.changeBaseDisplayState(buttons.mapLayer.value as DisplayState));
    buttons.mapOverlay.addEventListener('change', () => controller.changeAlphaDisplayState(buttons.mapOverlay.value as AlphaDisplayState));
    buttons.zoomIn.addEventListener('click', () => controller.mapContainer.zoom(1.5));
    buttons.zoomOut.addEventListener('click', () => controller.mapContainer.zoom(1 / 1.5));
    buttons.zoomFit.addEventListener('click', () => controller.mapContainer.fit());
    buttons.runButton.addEventListener('click', () => controller.runTurn());
    buttons.decadeButton.addEventListener('click', () => {
        queuedTurns += 10;
        if (decadeTimer === null) advanceDecade();
    });
    let selectGodMode = (action: GodModeAction): void => {
        let selected = controller.changeGodModeAction(action);
        buttons.godPrecipButton.setAttribute('aria-pressed', String(selected === GodModeAction.PRECIPITATION));
        buttons.godAltitudeButton.setAttribute('aria-pressed', String(selected === GodModeAction.ALTITUDE));
    };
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
