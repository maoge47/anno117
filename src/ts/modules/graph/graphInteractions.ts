import type { Point, ViewBox } from "./graphTypes";

/** Viewport operations the interaction binder needs from the renderer. */
export interface GraphInteractionHost {
    parseViewBox(): ViewBox;
    updateViewBox(viewBox: ViewBox): void;
    clientToSvgPoint(touch: Touch): Point;
    distance(p1: Point, p2: Point): number;
}

export function setupGraphInteractions(svgElement: SVGSVGElement, host: GraphInteractionHost): void {
    let isDragging = false;
    let startX = 0;
    let startY = 0;
    let viewBox = host.parseViewBox();
    const activeTouches = new Map<number, Point>();
    let initialPinchDistance: number | null = null;
    let initialViewBox: ViewBox | null = null;

    svgElement.addEventListener('contextmenu', (e) => e.preventDefault());

    svgElement.addEventListener('mousedown', (e: MouseEvent) => {
        if (e.button === 2) {
            isDragging = true;
            startX = e.clientX;
            startY = e.clientY;
            svgElement!.style.cursor = 'grabbing';
            e.preventDefault();
        }
    });

    svgElement.addEventListener('mousemove', (e: MouseEvent) => {
        if (!isDragging) return;
        const dx = (e.clientX - startX) * (viewBox.width / svgElement!.clientWidth);
        const dy = (e.clientY - startY) * (viewBox.height / svgElement!.clientHeight);
        viewBox.x -= dx;
        viewBox.y -= dy;
        host.updateViewBox(viewBox);
        startX = e.clientX;
        startY = e.clientY;
    });

    svgElement.addEventListener('mouseup', (e: MouseEvent) => {
        if (e.button === 2) {
            isDragging = false;
            svgElement!.style.cursor = 'default';
        }
    });

    svgElement.addEventListener('mouseleave', () => {
        isDragging = false;
        svgElement!.style.cursor = 'default';
    });

    svgElement.addEventListener('wheel', (e: WheelEvent) => {
        e.preventDefault();
        const rect = svgElement!.getBoundingClientRect();
        const mouseX = e.clientX - rect.left;
        const mouseY = e.clientY - rect.top;
        const svgX = viewBox.x + (mouseX / svgElement!.clientWidth) * viewBox.width;
        const svgY = viewBox.y + (mouseY / svgElement!.clientHeight) * viewBox.height;
        const zoomFactor = e.deltaY > 0 ? 1.1 : 0.9;
        const newWidth = viewBox.width * zoomFactor;
        const newHeight = viewBox.height * zoomFactor;
        viewBox.x = svgX - (mouseX / svgElement!.clientWidth) * newWidth;
        viewBox.y = svgY - (mouseY / svgElement!.clientHeight) * newHeight;
        viewBox.width = newWidth;
        viewBox.height = newHeight;
        host.updateViewBox(viewBox);
    });

    svgElement.addEventListener('touchstart', (e: TouchEvent) => {
        if (e.touches.length > 0) e.preventDefault();
        for (let i = 0; i < e.changedTouches.length; i++) {
            const touch = e.changedTouches.item(i);
            if (!touch) continue;
            activeTouches.set(touch.identifier, host.clientToSvgPoint(touch));
        }
        if (activeTouches.size === 1) {
            const point = Array.from(activeTouches.values())[0]!;
            isDragging = true;
            startX = point.x;
            startY = point.y;
            svgElement!.style.cursor = 'grabbing';
        } else if (activeTouches.size === 2) {
            const points = Array.from(activeTouches.values());
            const p1 = points[0]!;
            const p2 = points[1]!;
            initialPinchDistance = host.distance(p1, p2);
            initialViewBox = { ...viewBox };
            isDragging = false;
        }
    }, { passive: false });

    svgElement.addEventListener('touchmove', (e: TouchEvent) => {
        if (e.touches.length > 0) e.preventDefault();
        for (let i = 0; i < e.changedTouches.length; i++) {
            const touch = e.changedTouches.item(i);
            if (!touch) continue;
            activeTouches.set(touch.identifier, host.clientToSvgPoint(touch));
        }
        if (activeTouches.size === 1 && isDragging) {
            const point = Array.from(activeTouches.values())[0]!;
            const dx = (point.x - startX) * (viewBox.width / svgElement!.clientWidth);
            const dy = (point.y - startY) * (viewBox.height / svgElement!.clientHeight);
            viewBox.x -= dx;
            viewBox.y -= dy;
            host.updateViewBox(viewBox);
            startX = point.x;
            startY = point.y;
        } else if (activeTouches.size === 2 && initialPinchDistance && initialViewBox) {
            const points = Array.from(activeTouches.values());
            const p1 = points[0]!;
            const p2 = points[1]!;
            const currentDistance = host.distance(p1, p2);
            if (currentDistance <= 0) return;
            const scale = initialPinchDistance / currentDistance;
            const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
            const focusX = initialViewBox.x + (mid.x / svgElement!.clientWidth) * initialViewBox.width;
            const focusY = initialViewBox.y + (mid.y / svgElement!.clientHeight) * initialViewBox.height;
            const newWidth = initialViewBox.width * scale;
            const newHeight = initialViewBox.height * scale;
            viewBox.x = focusX - (mid.x / svgElement!.clientWidth) * newWidth;
            viewBox.y = focusY - (mid.y / svgElement!.clientHeight) * newHeight;
            viewBox.width = newWidth;
            viewBox.height = newHeight;
            host.updateViewBox(viewBox);
        }
    }, { passive: false });

    const resetTouches = () => {
        activeTouches.clear();
        initialPinchDistance = null;
        initialViewBox = null;
        isDragging = false;
        svgElement!.style.cursor = 'default';
    };

    svgElement.addEventListener('touchend', (e: TouchEvent) => {
        for (let i = 0; i < e.changedTouches.length; i++) {
            const touch = e.changedTouches.item(i);
            if (!touch) continue;
            activeTouches.delete(touch.identifier);
        }
        if (activeTouches.size < 2) {
            initialPinchDistance = null;
            initialViewBox = null;
        }
        if (activeTouches.size === 0) {
            resetTouches();
        } else if (activeTouches.size === 1) {
            const point = Array.from(activeTouches.values())[0]!;
            isDragging = true;
            startX = point.x;
            startY = point.y;
        }
    });

    svgElement.addEventListener('touchcancel', resetTouches);
}
