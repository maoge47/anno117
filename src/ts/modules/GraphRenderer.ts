import type { Goods } from '../types/Goods';
import type { RecipeListItem } from '../types/RecipeList';
import { ProductionCalculator } from './ProductionCalculator';
import { GoodsRepository } from './GoodRepository';
import { t, tName } from './i18n';
import { calculateMaxDepth, calculateTreeWidth, resolveLabelGeometry } from './graph/graphGeometry';
import { showGraphInfoMenu } from './graph/graphInfoMenu';
import { setupGraphInteractions } from './graph/graphInteractions';
import type { GoodMetadata, GraphRendererConfig, NodeData, Point, ViewBox } from './graph/graphTypes';

const CENTER_X = 200;
const CENTER_Y = 40;

/**
 * Renders dependency graphs inside an external SVG template.
 * Singleton — always access via GraphRenderer.getInstance().
 */

export class GraphRenderer {
    private static _instance: GraphRenderer | null = null;

    public static getInstance(): GraphRenderer {
        if (!GraphRenderer._instance) {
            GraphRenderer._instance = new GraphRenderer();
        }
        return GraphRenderer._instance;
    }

    templatePath: string;
    svgMarkup: string | null;
    svgElement: SVGSVGElement | null;
    interactionsBound: boolean;
    private viewBoxes: Map<string, ViewBox> = new Map();
    private currentGoodId: string | null = null;

    private constructor(config: GraphRendererConfig = {}) {
        const { templatePath = 'svg/dependency-graph.svg' } = config;

        this.templatePath = templatePath;
        this.svgMarkup = null;
        this.svgElement = null;
        this.interactionsBound = false;
        this.displayInfoMenue = this.displayInfoMenue.bind(this);
    }

    async attach(container: HTMLElement | null, goodId?: string): Promise<void> {
        if (!container) return;

        if (this.svgElement && this.currentGoodId) {
            this.viewBoxes.set(this.currentGoodId, this.parseViewBox());
        }

        this.currentGoodId = goodId ?? null;
        const savedViewBox = goodId ? this.viewBoxes.get(goodId) : undefined;
        const viewBoxAttr = savedViewBox
            ? `${savedViewBox.x} ${savedViewBox.y} ${savedViewBox.width} ${savedViewBox.height}`
            : '0 0 400 400';

        const svgElement = document.createElement('svg');
        svgElement.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        svgElement.setAttribute('id', 'dependency-graph');
        svgElement.setAttribute('class', 'dependency-graph');
        svgElement.setAttribute('viewBox', viewBoxAttr);
        this.svgMarkup = svgElement.outerHTML;
        container.innerHTML = this.svgMarkup;
        this.svgElement = container.querySelector('#dependency-graph') as SVGSVGElement | null;
        this.interactionsBound = false;
        this.setupInteractions();
    }

    render(productionData: Goods, allBuildings: Record<string, number>): void {
        if (!this.svgElement || !productionData) return;
        this.clearSvg();
        if (!allBuildings || Object.keys(allBuildings).length === 0) return;

        const maxDepth = calculateMaxDepth(productionData);
        this.renderRecursiveGraph(productionData, CENTER_X, CENTER_Y, 0, allBuildings, null, null, maxDepth);
    }

    clearSvg(): void {
        if (!this.svgElement) return;
        while (this.svgElement.firstChild) {
            this.svgElement.removeChild(this.svgElement.firstChild);
        }
    }

    renderRecursiveGraph(
        prodData: Goods,
        x: number,
        y: number,
        depth: number,
        allBuildings: Record<string, number>,
        parentX: number | null,
        parentY: number | null,
        maxDepth: number
    ): void {
        if (!prodData || depth > 5) return;

        const good = this.findGood(prodData.id, prodData);
        const hasFuel = prodData.needs_fuel === true;
        const buildings = allBuildings[prodData.id] || 0;
        const buildingType = prodData.type || '';

        let textAlign: 'left' | 'right' = 'left';
        if (depth === 0) {
            textAlign = 'left';
        } else if (parentX !== null && parentX !== undefined) {
            textAlign = x < parentX ? 'left' : x > parentX ? 'right' : x < CENTER_X ? 'left' : 'right';
        } else {
            textAlign = x < CENTER_X ? 'left' : 'right';
        }

        const inputs = Array.isArray(prodData.input) ? prodData.input : [];
        const isLeaf = inputs.length === 0 || inputs.every((input) => input.start_of_chain);

        this.addNode({
            x,
            y,
            good,
            buildings,
            textAlign,
            hasFuel,
            buildingType,
            prodNode: prodData,
            depth,
            maxDepth,
            isLeaf,
            startOfChain: prodData.start_of_chain === true,
            buildingCost: prodData.building_cost,
            maintenanceCost: prodData.maintanance_cost,
            productivity: this.calculateProductivity(prodData)
        });

        if (typeof parentX === 'number' && typeof parentY === 'number') {
            this.drawLink(parentX, parentY + 32, x, y - 32, depth === 0);
        }

        if (!inputs.length) return;
        const nextY = y + 120;

        const inputWidths = inputs.map((input) => {
            if (Array.isArray(input.input)) return calculateTreeWidth(input);
            return 1;
        });
        const totalWidth = inputWidths.reduce((sum, width) => sum + width, 0);

        let hasRightAlignedText = false;
        let probeOffset = x - (totalWidth * 90) / 2;
        inputWidths.forEach((width) => {
            const tentativeX = probeOffset + (width * 90) / 2;
            if (tentativeX >= CENTER_X) {
                hasRightAlignedText = true;
            }
            probeOffset += width * 90;
        });

        const nodeSpacing = hasRightAlignedText ? 160 : 120;
        let currentOffset = x - (totalWidth * nodeSpacing) / 2;

        inputs.forEach((input, index) => {
            if (!input.id) return;
            const widthUnits = inputWidths[index] ?? 1;
            const inputX = currentOffset + (widthUnits * nodeSpacing) / 2;
            currentOffset += widthUnits * nodeSpacing;

            if (Array.isArray(input.input)) {
                this.renderRecursiveGraph(input, inputX, nextY, depth + 1, allBuildings, x, y, maxDepth);
                return;
            }

            if (input.start_of_chain) {
                const inputGood = this.findGood(input.id, input);
                const inputBuildings = allBuildings[input.id] || 0;

                let align: 'left' | 'right' = 'left';
                align = inputX < x ? 'left' : inputX > x ? 'right' : inputX < CENTER_X ? 'left' : 'right';

                this.addNode({
                    x: inputX,
                    y: nextY,
                    good: inputGood,
                    buildings: inputBuildings,
                    textAlign: align,
                    hasFuel: false,
                    buildingType: input.type || '',
                    prodNode: input,
                    depth: depth + 1,
                    maxDepth,
                    isLeaf: true,
                    startOfChain: true,
                    buildingCost: input.building_cost,
                    maintenanceCost: input.maintanance_cost,
                    productivity: this.calculateProductivity(input)
                });
                this.drawLink(x, y + 32, inputX, nextY - 32, false);
            }
        });
    }

    addNode(nodeData: NodeData): void {
        if (!this.svgElement) return;
        const { x, y, good, buildings, textAlign, hasFuel, buildingType, prodNode, depth, maxDepth, isLeaf, startOfChain, buildingCost, maintenanceCost, productivity } = nodeData;
        const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');

        const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        const size = 64;
        rect.setAttribute('x', String(x - size / 2));
        rect.setAttribute('y', String(y - size / 2));
        rect.setAttribute('width', String(size));
        rect.setAttribute('height', String(size));
        rect.setAttribute('rx', '12');
        rect.setAttribute('ry', '12');
        rect.setAttribute('class', 'graph-node');
        group.appendChild(rect);

        const img = document.createElementNS('http://www.w3.org/2000/svg', 'image') as any;
        img.setAttributeNS('http://www.w3.org/1999/xlink', 'href', `./assets/icons/${good.icon || good.id}.png`);
        img.setAttribute('x', String(x - size / 2));
        img.setAttribute('y', String(y - size / 2));
        img.setAttribute('width', String(size));
        img.setAttribute('height', String(size));
        img.dataset.goodId = good.id;
        img.productionData = { buildingCost, maintenanceCost, buildings, good, productivity };
        img.addEventListener('mousedown', this.displayInfoMenue);
        group.appendChild(img);

        if (hasFuel) {
            this.addCornerImage(group, x, y, size, './assets/icons/charcoal.png');
        } else {
            for (const icon of ProductionCalculator.getInstance().getActiveVisualModifiersForNode(prodNode)) {
                this.addCornerImage(group, x, y, size, `./assets/icons/${icon}`, true);
            }
        }



        const { labelX, labelAnchor, labelY, buildingsY } = resolveLabelGeometry({
            x,
            y,
            textAlign,
            label: tName(good.displayName || good.id),
            buildings: buildings.toFixed(2),
            depth,
            maxDepth,
            isLeaf,
            startOfChain
        });

        const labelText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        labelText.setAttribute('x', String(labelX));
        labelText.setAttribute('y', String(labelY));
        labelText.setAttribute('text-anchor', labelAnchor);
        labelText.setAttribute('class', 'graph-text');
        labelText.setAttribute('data-role', 'label');
        labelText.setAttribute('data-good-id', good.id || '');
        labelText.textContent = tName(good.displayName || good.id) || t('good');
        group.appendChild(labelText);

        const buildingText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        buildingText.setAttribute('x', String(labelX));
        buildingText.setAttribute('y', String(buildingsY));
        buildingText.setAttribute('text-anchor', labelAnchor);
        buildingText.setAttribute('class', 'graph-subtext');
        buildingText.setAttribute('data-role', 'buildings');
        buildingText.setAttribute('data-good-id', good.id || '');
        buildingText.textContent = `${buildings.toFixed(2)}x`;
        group.appendChild(buildingText);

        this.svgElement.appendChild(group);
    }

    drawLink(x1: number, y1: number, x2: number, y2: number, primary: boolean): void {
        if (!this.svgElement) return;
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.setAttribute('x1', String(x1));
        line.setAttribute('y1', String(y1));
        line.setAttribute('x2', String(x2));
        line.setAttribute('y2', String(y2));
        line.setAttribute('class', primary ? 'graph-link' : 'graph-link-secondary');
        this.svgElement.insertBefore(line, this.svgElement.firstChild);
    }

    addCornerImage(group: SVGGElement, x: number, y: number, size: number, href: string, filled: boolean = false): void {
        const icon = document.createElementNS('http://www.w3.org/2000/svg', 'image');
        const iconSize = Math.round(size * 0.56);
        const cornerX = x + size / 2 - iconSize + 6;
        const cornerY = y + size / 2 - iconSize + 6;
        icon.setAttributeNS('http://www.w3.org/1999/xlink', 'href', href);
        icon.setAttribute('x', String(cornerX));
        icon.setAttribute('y', String(cornerY));
        icon.setAttribute('width', String(iconSize));
        icon.setAttribute('height', String(iconSize));

        if (filled) {
            // square with rounded corners as background for better visibility
            const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
            bg.setAttribute('x', String(cornerX));
            bg.setAttribute('y', String(cornerY));
            bg.setAttribute('width', String(iconSize));
            bg.setAttribute('height', String(iconSize));
            bg.setAttribute('rx', '5');
            bg.setAttribute('ry', '5');
            // color depends on whether it's a fuel icon or a modifier icon
            bg.setAttribute('fill', '#5f032e');
            group.appendChild(bg);
        }
        group.appendChild(icon);
    }

    calculateProductivity(node: Goods): number {
        return ProductionCalculator.getInstance().getProductivity(node);
    }

    findGood(id: string, node?: Goods): GoodMetadata {
        const goods = GoodsRepository.getInstance().getGoodsList();
        const found = goods.find((good: RecipeListItem) => good.id === id);
        if (found) {
            return {
                id: found.id,
                displayName: found.displayName,
                icon: found.icon
            };
        }
        return { id, displayName: node?.name || id, icon: id };
    }

    setupInteractions(): void {
        if (!this.svgElement || this.interactionsBound) return;
        this.interactionsBound = true;
        setupGraphInteractions(this.svgElement, this);
    }

    parseViewBox(): ViewBox {
        if (!this.svgElement) {
            return { x: 0, y: 0, width: 400, height: 400 };
        }
        const viewBoxStr = this.svgElement.getAttribute('viewBox');
        if (!viewBoxStr) {
            return { x: 0, y: 0, width: 400, height: 400 };
        }
        const vb = viewBoxStr.split(' ').map(Number).filter(v => !Number.isNaN(v));
        if (vb.length !== 4) {
            return { x: 0, y: 0, width: 400, height: 400 };
        }
        return { x: vb[0]!, y: vb[1]!, width: vb[2]!, height: vb[3]! };
    }

    updateViewBox(viewBox: ViewBox): void {
        this.svgElement?.setAttribute('viewBox', `${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`);
        if (this.currentGoodId) {
            this.viewBoxes.set(this.currentGoodId, { ...viewBox });
        }
    }

    clientToSvgPoint(touch: Touch): Point {
        const rect = this.svgElement!.getBoundingClientRect();
        return {
            x: touch.clientX - rect.left,
            y: touch.clientY - rect.top
        };
    }

    distance(p1: Point, p2: Point): number {
        const dx = p1.x - p2.x;
        const dy = p1.y - p2.y;
        return Math.hypot(dx, dy);
    }

    /**
     * Click Event on the icon
     */
    displayInfoMenue(event: MouseEvent): void {
        showGraphInfoMenu(event);
    }
}
