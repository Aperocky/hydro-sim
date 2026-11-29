import { MapCamera, Point } from './camera';

type Pointer = {point: Point; start: Point; moved: boolean; paint: boolean; primary: boolean};
type Actions = {
    changed: () => void;
    hover: (point: Point | null) => void;
    select: (point: Point) => void;
    startPaint: (point: Point) => void;
    stopPaint: () => void;
    fit: () => void;
    unpin: () => void;
};

export class MapInput {
    private pointers = new Map<number, Pointer>();
    private space = false;
    private brush = false;

    constructor(private canvas: HTMLCanvasElement, private camera: MapCamera, private actions: Actions) {
        canvas.addEventListener('wheel', event => {
            event.preventDefault();
            let {x, y} = this.screenPoint(event);
            let unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? this.camera.height : 1;
            let delta = Math.max(-180, Math.min(180, event.deltaY * unit));
            this.camera.zoomAt(Math.exp(-delta * 0.003), x, y);
            this.actions.hover({x, y});
            this.actions.changed();
        }, {passive: false});
        canvas.addEventListener('pointerdown', event => this.start(event));
        canvas.addEventListener('pointermove', event => this.move(event));
        canvas.addEventListener('pointerup', event => this.end(event, false));
        canvas.addEventListener('pointercancel', event => this.end(event, true));
        canvas.addEventListener('lostpointercapture', event => this.end(event, true));
        canvas.addEventListener('pointerleave', () => {
            if (!this.pointers.size) this.actions.hover(null);
        });
        canvas.addEventListener('contextmenu', event => event.preventDefault());
        canvas.addEventListener('keydown', event => {
            let step = 45;
            switch (event.key) {
                case 'ArrowLeft': this.camera.pan(step, 0); break;
                case 'ArrowRight': this.camera.pan(-step, 0); break;
                case 'ArrowUp': this.camera.pan(0, step); break;
                case 'ArrowDown': this.camera.pan(0, -step); break;
                case '+':
                case '=': this.camera.zoomAt(1.5, this.camera.width / 2, this.camera.height / 2); break;
                case '-': this.camera.zoomAt(1 / 1.5, this.camera.width / 2, this.camera.height / 2); break;
                case '0': this.actions.fit(); break;
                case 'Escape': this.actions.unpin(); break;
                default: return;
            }
            event.preventDefault();
            this.actions.hover(null);
            this.actions.changed();
        });
        window.addEventListener('keydown', event => {
            if (event.code !== 'Space' || (event.target !== canvas && event.target !== document.body)) return;
            event.preventDefault();
            this.space = true;
            this.updateCursor();
        });
        window.addEventListener('keyup', event => {
            if (event.code === 'Space') {
                this.space = false;
                this.updateCursor();
            }
        });
        window.addEventListener('blur', () => {
            this.pointers.clear();
            this.actions.stopPaint();
            this.space = false;
            this.updateCursor();
        });
    }

    setBrush(enabled: boolean): void {
        this.brush = enabled;
        this.updateCursor();
    }

    private screenPoint(event: MouseEvent): Point {
        let rect = this.canvas.getBoundingClientRect();
        return {x: event.clientX - rect.left, y: event.clientY - rect.top};
    }

    private start(event: PointerEvent): void {
        if (this.pointers.size >= 2 || event.button > 2) return;
        let point = this.screenPoint(event);
        let primary = event.button === 0 && !this.space;
        let paint = primary && this.brush && event.pointerType !== 'touch';
        this.canvas.focus({preventScroll: true});
        this.canvas.setPointerCapture(event.pointerId);
        this.pointers.set(event.pointerId, {point, start: point, moved: false, paint, primary});
        if (this.pointers.size === 2) {
            this.actions.stopPaint();
            for (let pointer of this.pointers.values()) {
                pointer.moved = true;
                pointer.paint = false;
            }
        } else if (paint) {
            this.actions.startPaint(point);
        } else {
            this.actions.hover(point);
        }
        this.updateCursor();
    }

    private move(event: PointerEvent): void {
        let point = this.screenPoint(event);
        let pointer = this.pointers.get(event.pointerId);
        if (!pointer) {
            if (!this.pointers.size) this.actions.hover(point);
            return;
        }

        let previous = pointer.point;
        pointer.point = point;
        if (pointer.paint) {
            this.actions.hover(point);
            return;
        }
        if (this.pointers.size === 2) {
            let other = Array.from(this.pointers.values()).find(candidate => candidate !== pointer).point;
            let previousDistance = Math.hypot(previous.x - other.x, previous.y - other.y);
            let distance = Math.hypot(point.x - other.x, point.y - other.y);
            if (previousDistance > 0 && distance > 0) {
                this.camera.zoomAt(distance / previousDistance, (previous.x + other.x) / 2, (previous.y + other.y) / 2);
                this.camera.pan((point.x - previous.x) / 2, (point.y - previous.y) / 2);
            }
        } else {
            let wasMoving = pointer.moved;
            if (!pointer.moved && Math.hypot(point.x - pointer.start.x, point.y - pointer.start.y) < 4) return;
            pointer.moved = true;
            let origin = wasMoving ? previous : pointer.start;
            this.camera.pan(point.x - origin.x, point.y - origin.y);
        }
        this.actions.hover(null);
        this.actions.changed();
        this.updateCursor();
    }

    private end(event: PointerEvent, cancelled: boolean): void {
        let pointer = this.pointers.get(event.pointerId);
        if (!pointer) return;
        this.pointers.delete(event.pointerId);
        if (pointer.paint) this.actions.stopPaint();
        if (!cancelled && !pointer.moved && !pointer.paint && pointer.primary) {
            let point = this.screenPoint(event);
            if (this.brush) {
                this.actions.startPaint(point);
                this.actions.stopPaint();
            } else {
                this.actions.select(point);
            }
        }
        this.updateCursor();
    }

    private updateCursor(): void {
        let dragging = Array.from(this.pointers.values()).some(pointer => pointer.moved && !pointer.paint);
        this.canvas.dataset.mode = dragging ? 'pan' : this.brush && !this.space ? 'brush' : 'inspect';
    }
}
