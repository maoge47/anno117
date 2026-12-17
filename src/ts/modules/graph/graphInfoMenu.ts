import { t, tName } from "../i18n";

export function showGraphInfoMenu(event: MouseEvent): void {
    if ((event as any).button !== 0) return;

    event.preventDefault();
    event.stopPropagation();

    const currentTarget = event.currentTarget as any;
    const { buildingCost, maintenanceCost, buildings, good } = currentTarget.productionData || {};
    if (!good) return;

    let infoContainer = document.createElement('div');
    infoContainer.classList.add("metadata-container");
    infoContainer.style.position = "absolute";
    infoContainer.style.left = `${event.clientX}px`;
    infoContainer.style.top = `${event.clientY}px`;
    infoContainer.tabIndex = -1;
    infoContainer.style.zIndex = '1000';

    const content = document.createElement('div');
    content.className = 'metadata-content';

    // Header
    const header = document.createElement('div');
    header.className = 'metadata-header';
    header.innerHTML = `
        <img src="./assets/icons/${good.icon || good.id}.png" alt="${tName(good.displayName)}" class="metadata-icon" onerror="this.style.display='none';"/>
        <h4>${tName(good.displayName || good.id)}</h4>
    `;
    content.appendChild(header);

    // Building Count
    const countInfo = document.createElement('div');
    countInfo.className = 'metadata-row';

    if (currentTarget.productionData.productivity) {
        const productivity = currentTarget.productionData.productivity;
        const productivityInfo = document.createElement('div');
        productivityInfo.className = 'metadata-row';
        productivityInfo.innerHTML = `<strong>${t('Productivity:')}</strong> ${((productivity * 100) * Math.min(buildings, 1)).toFixed(0)}%`;
        content.appendChild(productivityInfo);
    }

    countInfo.innerHTML = `<strong>${t('Required:')}</strong> ${buildings ? buildings.toFixed(2) : '0.00'}x`;
    content.appendChild(countInfo);

    // Helper to render cost list
    const renderCostList = (title: string, costs?: Record<string, number>) => {
        if (!costs || Object.keys(costs).length === 0) return null;
        const validCosts = Object.entries(costs).filter(([, amount]) => amount > 0);
        if (validCosts.length === 0) return null;

        const container = document.createElement('div');
        container.className = 'metadata-section';
        container.innerHTML = `<h5>${title}</h5>`;

        const list = document.createElement('div');
        list.className = 'cost-list';

        validCosts.forEach(([resource, amount]) => {
            const item = document.createElement('div');
            item.className = 'cost-resource';
            const label = t(resource.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()));
            item.innerHTML = `<img src="./assets/icons/${resource}.png" alt="${label}" class="cost-icon-small" onerror="this.style.display='none';"/><span>${amount}</span>`;

            item.addEventListener('mouseenter', () => {
                const tip = document.createElement('div');
                tip.className = 'cost-tooltip';
                tip.textContent = label;
                document.body.appendChild(tip);
                const rect = item.getBoundingClientRect();
                const tipRect = tip.getBoundingClientRect();
                tip.style.left = `${rect.left + rect.width / 2 - tipRect.width / 2}px`;
                tip.style.top = `${rect.top - tipRect.height - 4}px`;
            });

            item.addEventListener('mouseleave', () => {
                document.querySelectorAll('.cost-tooltip').forEach(el => el.remove());
            });

            list.appendChild(item);
        });
        container.appendChild(list);
        return container;
    };

    // Costs
    const buildingCostEl = renderCostList(t('Construction Cost'), buildingCost);
    if (buildingCostEl) content.appendChild(buildingCostEl);

    const maintenanceCostEl = renderCostList(t('Maintenance'), maintenanceCost);
    if (maintenanceCostEl) content.appendChild(maintenanceCostEl);

    infoContainer.appendChild(content);
    document.body.appendChild(infoContainer);

    // Focus and cleanup
    setTimeout(() => {
        infoContainer.focus();
    }, 10);

    let closed = false;
    const closeMenu = () => {
        if (closed) return;
        closed = true;
        infoContainer.remove();
        document.removeEventListener('mousedown', outsideClickListener);
    };

    const outsideClickListener = (e: MouseEvent) => {
        if (!infoContainer.contains(e.target as Node)) {
            closeMenu();
        }
    };

    setTimeout(() => {
        document.addEventListener('mousedown', outsideClickListener);
    }, 0);

    infoContainer.addEventListener("focusout", (e: FocusEvent) => {
        if (infoContainer.contains(e.relatedTarget as Node)) return;
        closeMenu();
    });

    // Also close on Escape
    infoContainer.addEventListener('keydown', (e: KeyboardEvent) => {
        if (e.key === 'Escape') closeMenu();
    });
}
