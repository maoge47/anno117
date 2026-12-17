import type { Goods } from "../../types/Goods";
import type { LabelGeometry } from "./graphTypes";

export function resolveLabelGeometry(params: {
    x: number;
    y: number;
    textAlign: 'left' | 'right';
    label: string;
    buildings: string;
    depth: number;
    maxDepth: number;
    isLeaf: boolean;
    startOfChain: boolean;
}): LabelGeometry {
    const { x, y, textAlign, depth, startOfChain } = params;

    if (depth >= 2 && startOfChain) {
        return { labelX: x, labelY: y + 50, buildingsY: y + 67, labelAnchor: 'middle' };
    }

    const offset = 45;

    if (textAlign === 'right') {
        return {
            labelX: x + offset,
            labelY: y - 5,
            buildingsY: y + 12,
            labelAnchor: 'start'
        };
    }

    return {
        labelX: x - offset,
        labelY: y - 5,
        buildingsY: y + 12,
        labelAnchor: 'end'
    };
}

export function calculateTreeWidth(prodData: Goods): number {
    if (!prodData || !Array.isArray(prodData.input) || !prodData.input.length) {
        return 1;
    }
    return prodData.input.reduce((sum, input) => {
        if (Array.isArray(input.input)) {
            return sum + calculateTreeWidth(input);
        }
        return sum + 1;
    }, 0);
}

export function calculateMaxDepth(prodData: Goods, depth: number = 0): number {
    if (!prodData || !Array.isArray(prodData.input) || !prodData.input.length) {
        return depth;
    }
    return prodData.input.reduce((max, input) => {
        if (Array.isArray(input.input)) {
            return Math.max(max, calculateMaxDepth(input, depth + 1));
        }
        return Math.max(max, depth + 1);
    }, depth);
}
