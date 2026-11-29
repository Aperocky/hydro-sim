export type Point = {x: number; y: number};

function clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, value));
}

export class MapCamera {
    width = 1;
    height = 1;
    scale = 1;
    fitScale = 1;
    x = 0;
    y = 0;

    constructor(private mapSize: number) {}

    resize(width: number, height: number): void {
        let center = this.worldPoint(this.width / 2, this.height / 2);
        let wasFit = this.scale === this.fitScale;
        this.width = width;
        this.height = height;
        this.fitScale = Math.max(0.05, Math.min(width - 32, height - (width < 760 ? 144 : 116)) / this.mapSize);
        if (wasFit) {
            this.fit();
        } else {
            this.scale = Math.max(this.fitScale, this.scale);
            this.x = width / 2 - center.x * this.scale;
            this.y = height / 2 - center.y * this.scale;
            this.constrain();
        }
    }

    setMapSize(size: number): void {
        this.mapSize = size;
        this.resize(this.width, this.height);
        this.fit();
    }

    fit(): void {
        this.scale = this.fitScale;
        this.x = (this.width - this.mapSize * this.scale) / 2;
        this.y = (this.height - this.mapSize * this.scale) / 2 + (this.width < 760 ? 25 : 12);
    }

    worldPoint(x: number, y: number): Point {
        return {x: (x - this.x) / this.scale, y: (y - this.y) / this.scale};
    }

    zoomAt(factor: number, x: number, y: number): void {
        let point = this.worldPoint(x, y);
        this.scale = clamp(this.scale * factor, this.fitScale, Math.max(24, this.fitScale));
        this.x = x - point.x * this.scale;
        this.y = y - point.y * this.scale;
        this.constrain();
    }

    pan(dx: number, dy: number): void {
        this.x += dx;
        this.y += dy;
        this.constrain();
    }

    private constrain(): void {
        let extent = this.mapSize * this.scale;
        // Leave enough of the map on screen to grab after panning.
        let visibleX = Math.min(80, this.width / 4, extent / 2);
        let visibleY = Math.min(80, this.height / 4, extent / 2);
        this.x = clamp(this.x, visibleX - extent, this.width - visibleX);
        this.y = clamp(this.y, visibleY - extent, this.height - visibleY);
    }
}
