import { t } from "../i18n";

export function buildCostElements(costs: Record<string, number> = {}): HTMLElement[] {
    const entries = Object.entries(costs).filter(([, amount]) => amount > 0);
    if (!entries.length) {
        const none = document.createElement('span');
        none.className = 'cost-none';
        none.textContent = t('None');
        return [none];
    }
    return entries.map(([resource, amount]) => {
        const label = t(resource.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()));
        return buildCostElement(resource, String(amount), label);
    });
}

export function buildCostElement(resource: string, amountText: string, label: string): HTMLElement {
    const item = document.createElement('span');
    item.className = 'cost-resource';
    item.innerHTML = `<img src="./assets/icons/${resource}.png" alt="${label}" class="cost-icon" onerror="this.style.display='none';"/><span class="cost-amount">${amountText}</span>`;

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

    return item;
}
