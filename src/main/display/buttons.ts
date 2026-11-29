import PAGE from './elements';
import { controller } from './main';
import { DisplayState, AlphaDisplayState } from './controller';
import { GodModeAction } from '../sim/util/godMode';

export function registerButtons(): void {
    let buttons = PAGE.buttons;
    buttons.loadButton.addEventListener('click', () => controller.reloadMap());
    buttons.mapLayer.addEventListener('change', () => controller.changeBaseDisplayState(buttons.mapLayer.value as DisplayState));
    buttons.mapOverlay.addEventListener('change', () => controller.changeAlphaDisplayState(buttons.mapOverlay.value as AlphaDisplayState));
    buttons.zoomIn.addEventListener('click', () => controller.mapContainer.zoom(1.5));
    buttons.zoomOut.addEventListener('click', () => controller.mapContainer.zoom(1 / 1.5));
    buttons.zoomFit.addEventListener('click', () => controller.mapContainer.fit());
    buttons.runButton.addEventListener('click', () => controller.runTurn());
    buttons.decadeButton.addEventListener('click', () => {
        buttons.decadeButton.disabled = true;
        buttons.runButton.disabled = true;
        let map = controller.simAdapter.sim;
        let turns = 0;
        function step(): void {
            if (turns === 10 || controller.simAdapter.sim !== map) {
                buttons.decadeButton.disabled = false;
                buttons.runButton.disabled = false;
                return;
            }
            controller.runTurn();
            turns++;
            window.setTimeout(step, 200);
        }
        step();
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
