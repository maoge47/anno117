import { ZH_DATA_NAMES } from './dataNames';

export type Language = 'en' | 'zh';

const LANGUAGE_KEY = 'anno117_calculator_lang';

const ZH: Record<string, string> = {
    // Page title / static shell
    'Anno 117 Production Calculator': 'Anno 117 生产计算器',
    'Anno 117 Production Calculator | Plan Your Production Chains': 'Anno 117 生产计算器 | 规划你的生产链',
    'Toggle Region': '切换地区',
    'Switch language': '切换语言',
    'Select a Good': '选择商品',
    'Select a good from the table to view its production chain details.': '从列表中选择一种商品以查看其生产链详情。',
    // Regions
    'Latium': '拉丁姆',
    'Albion': '阿尔比恩',

    // App / goods list
    'Error loading goods list. Please try again later.': '加载商品列表出错，请稍后重试。',
    'Search goods...': '搜索商品…',
    'Search goods': '搜索商品',

    // Production chain view
    'Production Chain: {name}': '生产链：{name}',
    'Back to list': '返回列表',
    'Loading production data for': '正在加载生产数据：',
    'Output / min': '每分钟产量',
    'Auto Ratio': '自动配比',
    'Dependency Graph': '依赖关系图',
    'Building Cost:': '建筑成本：',
    'Maintenance:': '维护成本：',
    'No direct base input required.': '无需直接基础原料。',
    'Inputs': '原料',
    'No fuel dependency.': '无需燃料。',
    'Fuel': '燃料',
    'Base {time}': '基础 {time}',
    'No active boost': '无生效加成',
    'Boosted': '已加成',
    'Modifier Settings': '加成设置',
    'Apply productivity boosts to improve efficiency.': '应用生产力加成以提高效率。',
    'No modifier settings registered.': '未注册加成设置。',
    '{name} Settings': '{name} 设置',
    'None': '无',
    'Coal': '煤炭',
    'No detailed production data available for this good.': '该商品暂无详细生产数据。',
    'ID:': 'ID：',
    'Icon:': '图标：',

    // Graph tooltip
    'Productivity:': '生产力：',
    'Required:': '需求：',
    'Construction Cost': '建筑成本',
    'Maintenance': '维护成本',
    'good': '商品',

    // Save analysis
    'Save Analysis': '存档分析',
    'Production Calculator': '生产计算器',
    'Choose an Anno 117 save file (.a8s). The file is read locally in your browser and is never modified.':
        '选择 Anno 117 存档文件（.a8s）。文件只会在你的浏览器中本地解析，不会被修改。',
    'Population is counted from your islands. In Anno 117, goods consumption depends on the number of residences, so demand is residences × the game consumption rate. Buildings use the selected productivity boosts and are rounded up.':
        '人口统计自你的岛屿。Anno 117 的商品消耗按住宅数量计算，因此需求 = 住宅数 × 游戏中的消费率。建筑数量按所选择的生产力加成计算并向上取整。',
    'Publish for phone': '发布给手机查看',
    'Publishing...': '正在发布…',
    'Published. Open this page on your phone.': '已发布，请在手机打开本页面。',
    'Publish failed.': '发布失败。',
    'Showing the shared analysis.': '正在显示已共享的分析结果。',
    'Search buildings or goods...': '搜索建筑或商品…',
    'Search buildings or goods': '搜索建筑或商品',
    'Filter buildings': '筛选建筑',
    'All': '全部',
    'Shortage': '有缺口',
    'Surplus': '有富余',
    'Balanced': '差额为 0',
    'No matching buildings.': '没有符合条件的建筑。',
    'Productivity boosts': '生产力加成',
    'Field Irrigation (+50% farms)': '农田灌溉（农场 +50%）',
    'Aqua Arborica (+50% plantations)': 'Aqua Arborica（种植园 +50%）',
    'Hushing (+50% mines)': '水力采矿（矿井 +50%）',
    'Specialist items:': '专家物品：',
    'Total population': '总人口',
    'Residences': '住宅数',
    'Classes': '阶级数',
    'Population by class': '各阶级人口',
    'Production buildings': '需建生产建筑',
    'Buildings to build': '需建生产建筑',
    'Existing buildings': '现有建筑',
    'Existing blueprints': '现有蓝图',
    'Building difference': '建筑差额',
    'Region': '地区',
    'Class': '阶级',
    'Population': '人口',
    'Building': '建筑',
    'Good': '商品',
    'Demand / min': '需求/分',
    'Exact': '理论数量',
    'To build': '需建',
    'Not counted (no production data): {list}': '未计入（缺少生产数据）：{list}',
    'Region total: {buildings} buildings across {types} types': '该区域共需建 {buildings} 座建筑（{types} 类）',
    'Actual: {actual}, planned: {planned}': '已建 {actual} 座，蓝图 {planned} 座',
    'No production buildings found.': '未找到需要建造的生产建筑。',
    'Analyzing save game...': '正在解析存档…',
    'Save game analyzed.': '存档解析完成。',
    'Could not read save game: {error}': '无法读取存档：{error}',
    'Not an Anno 117 save game': '不是 Anno 117 存档',
    'Save game has no data.a7s': '存档中缺少 data.a7s',
    'Unknown FileDB format': '未知的 FileDB 格式',
    'Aegyptus': '埃及',
    'Unknown': '未知',

    // Island supply & demand
    'Island supply & demand': '各岛供需',
    'No islands found.': '未找到岛屿数据。',
    'Islands': '岛屿',
    'Resident demand is calculated from each island\'s residences. Local capacity is based on existing buildings on that island, with blueprints listed separately. Balance = local capacity − resident demand. Transfer advice only considers existing buildings.':
        '居民需求按各岛住宅数计算；本岛产能按该岛现有建筑计算，蓝图单独列出。差额 = 本岛产能 − 居民需求。调拨建议仅基于现有建筑。',
    'Resident demand / min': '居民需求/分',
    'Local capacity / min': '本岛产能/分',
    'Blueprint capacity / min': '蓝图产能/分',
    'Balance / min': '差额/分',
    'Status': '状态',
    'Transfer advice': '调拨建议',
    'With blueprints: {balance}': '含蓝图：{balance}',
    'Import from {islands}': '可从 {islands} 调入',
    'Export to {islands}': '可调往 {islands}',
    'No surplus island — build new capacity.': '无富余岛可调，需新建产能',
    'Available for export': '可外调',
    'No matching goods.': '没有符合条件的商品。',
    '{population} pop. · {residences} residences': '人口 {population} · 住宅 {residences}',
    'Shipping advice': '航运建议',
    'Local build': '本地补建',
    'Shipping parameters': '航运参数',
    'Shipping parameters: detour {detour} · speed {speed} tiles/min · port {port} min/stop':
        '航运参数：绕行 {detour} · 航速 {speed} 格/分 · 靠港 {port} 分/次',
    'Overview': '概览',
    'How it works': '说明',
    'Productivity boosts — {aqueduct}, {items} items': '生产力加成 — {aqueduct}，物品 {items} 个',
    'Aqueduct on ({count})': '水渠开（{count} 项）',
    'Aqueduct off': '水渠关',
    'Detour factor': '绕行系数',
    'Ship speed (tiles/min)': '航速（格/分）',
    'Port stop time (min/stop)': '靠港装卸（分/次）',
    'Shipping estimate: straight-line distance × detour factor; round trip = 2 × sailing time + 2 port stops; suggested batch = ceil(1.1 × shortage × (round trip + 1)), with one 50-unit slot per island. Local build = buildings needed to cover the shortage locally.':
        '航运估算：直线距离 × 绕行系数；往返周期 = 2 × 航行时间 + 2 次靠港装卸；建议每趟运输量 = ceil(1.1 × 缺口 × (往返周期 + 1))，按每岛 1 个 50 单位槽位计算。本地补建 = 在本岛补齐缺口需要的建筑数。',
    '{island} ({region} · {distance} tiles · round trip {minutes} min)': '{island}（{region} · {distance} 格 · 往返 {minutes} 分）',
    'Per trip {batch} (per ship {perShip}) · {ships} ships · slot use {utilization}%': '每趟 {batch}（每船 {perShip}）· {ships} 艘船 · 槽利用率 {utilization}%',
    'Source surplus is short (available {amount}/min)': '来源富余不足（可供 {amount}/分）',
    'Tight capacity (over 85% slot use)': '运力偏紧（槽利用率超过 85%）',
    'Cross-region or missing coordinates — cannot estimate shipping.': '跨区域或缺少坐标，无法估算船期',
    '{count} buildings': '{count} 座',

    // Modifiers
    'Aqueducts': '水渠',
    'Water infrastructure boosts for farms, plantations, and mines.': '为农田、种植园和矿井提供水利加成。',
    'Aqueduct Network': '水渠网络',
    'Master switch for all aqueduct boosts.': '所有水渠加成的总开关。',
    'Field Irrigation': '农田灌溉',
    'Arable Farms get +50% productivity.': '可耕农田获得 +50% 生产力。',
    'Aqua Arborica': 'Aqua Arborica',
    'Plantations get +50% productivity.': '种植园获得 +50% 生产力。',
    'Hushing': '水力采矿',
    'Mines get +50% productivity.': '矿井获得 +50% 生产力。',
    'Items': '物品',
    'Apply per-item productivity boosts from compatible item sets.': '应用兼容物品套装中每件物品的生产力加成。',
    '{name}: +{percent} productivity': '{name}：+{percent} 生产力',

    // Cost resources
    'Money': '第纳尔',
    'Timber': '木材',
    'Tiles': '瓦片',
    'Concrete': '混凝土',
    'Marble': '大理石',
    'Mosaics': '马赛克',
    'Granite': '花岗岩',
    'Wattle & Daub': '编篱抹泥',
    'Plebeian': '平民',
    'Libertus': '自由民',
    'Patrician': '贵族',
    'Equites': '骑士',
    'Nobles': '显贵',
    'Smith': '铁匠',
    'Mercators': '商人',
    'Alderman': '市政官',
    'Wader': '涉水劳工',
    'Charcoal': '木炭',

    // Trade route audit
    'Trade routes': '航线审计',
    'Trade routes are read from the save: each route\'s stations, load/unload goods per 50-unit slot, and the ship assigned to it with its hold contents and status. The audit flags routes without a ship, cargo that does not match the route setup, unused or overflowing slots, and load/unload mismatches.':
        '贸易航线直接从存档读取：每条航线的站点、每 50 单位槽位的装卸货物，以及分配船只的货舱与状态。审计会标出：未分配船只、船上货物与航线配置不符、槽位闲置或不足、装卸槽数不匹配。',
    'No trade routes found.': '未找到贸易航线。',
    'Route {id}': '路线 {id}',
    'Routes': '航线',
    'Assigned ships': '在航船只',
    'Idle ships': '闲置船只',
    'Idle ships:': '闲置船只：',
    'Warnings': '警告',
    'Station': '站点',
    'Load / unload': '装卸配置',
    'Ship': '船只',
    'Hold': '货舱',
    'Cargo': '货物',
    'Load': '装',
    'Unload': '卸',
    'Slot {index}': '槽位 {index}',
    'No goods': '无货物',
    'Empty hold': '空舱',
    'No stations found.': '未找到站点。',
    'No ship assigned to this route.': '该航线未分配船只。',
    'Ship #{id} not found in the save.': '存档中未找到船只 #{id}。',
    'Ship #{id} carries goods this route does not handle: {goods}': '船只 #{id} 载有本航线未配置的货物：{goods}',
    'Ship #{id} has {shipSlots} slots but the route only uses {routeSlots}.': '船只 #{id} 有 {shipSlots} 个槽位，但航线只用了 {routeSlots} 个。',
    'Route uses {routeSlots} slots but ship #{id} only has {shipSlots}.': '航线配置了 {routeSlots} 个槽位，但船只 #{id} 只有 {shipSlots} 个。',
    '{good}: {loadSlots} slot(s) loaded but {unloadSlots} unloaded.': '{good}：装了 {loadSlots} 槽，卸了 {unloadSlots} 槽。',
    'No goods configured on this route.': '该航线未配置任何货物。',
    '{count} warnings': '{count} 条警告',
    '{count} warning': '{count} 条警告',
    '{count} notes': '{count} 条提示',
    '{count} note': '{count} 条提示',
    'No issues': '无异常',
    '{count} stations': '{count} 个站点',
    '{count} station': '{count} 个站点',
    '{count} ships': '{count} 艘船',
    '{count} ship': '{count} 艘船',
    'Route status {code}': '状态码 {code}',
    'Heading to a building': '正停靠/前往建筑',
    '{slots} slots · {capacity} capacity': '{slots} 槽 · 容量 {capacity}',
    '{used} / {capacity} loaded': '已载 {used} / {capacity}',
    '{slots} slots': '{slots} 槽',

    // Supply-route linkage & arrival alerts
    'Supply & routes': '供需联动',
    'Arrival alerts': '到货预警',
    'Existing route': '现有航线',
    'Covered': '已覆盖',
    'Capacity short': '运力不足',
    'Uncovered': '未覆盖',
    'Source short': '来源不足',
    'Shortage risk': '断供风险',
    'Overflow risk': '爆仓风险',
    'Normal': '正常',
    'Gap entries': '缺口条目',
    'Alert entries': '预警条目',
    '{distance} tiles': '{distance} 格',
    'round trip {minutes} min': '往返 {minutes} 分',
    '{capacity} / trip': '每趟 {capacity}',
    'Build a new route: {slots} slot(s) needed per trip.': '需新建航线：每趟需要 {slots} 个槽位。',
    'Short by {slots} slot(s) ({amount} per trip short).': '还差 {slots} 个槽位（每趟差 {amount} 单位）。',
    'Existing route loads from an island without surplus; switch to the suggested source ({slots} slot(s) needed).':
        '现有航线装货岛无富余，建议改从建议来源岛运输（需要 {slots} 个槽位）。',
    'Coverage {coverage}/min vs {required}/min required.': '现有运力 {coverage}/分，需要 {required}/分。',
    'Capacity {capacity} per trip vs {suggested} suggested.': '现有每趟运力 {capacity}，建议每趟 {suggested}。',
    'Idle ships that fit: {ships}': '可用闲置船：{ships}',
    'No idle ship with enough slots.': '没有槽位足够的闲置船。',
    'Uses another surplus source than the suggested one.': '使用了其他富余岛而非建议来源岛。',
    'Route vs supply mismatches ({count})': '航线与供需不匹配（{count} 条）',
    'Source island has no surplus ({balance}/min).': '来源岛无富余（差额 {balance}/分）。',
    'Destination island has no shortage ({balance}/min).': '目的岛不缺货（差额 {balance}/分）。',
    'No consumable shortages with a shipping suggestion.': '没有带航运建议的居民消费品缺口。',
    'No supply-route linkage data in this analysis.': '该分析结果中没有供需联动数据。',
    'No arrival alert data in this analysis.': '该分析结果中没有到货预警数据。',
    'Current stock per good is not read from the save yet: alerts compare the arrival per trip with one cycle of consumption (round trip + 1 min), not a stock countdown.':
        '当前逐商品库存尚未从存档解析：预警只比较每趟到货量与一个周期（往返 + 1 分）的消耗量，不是库存倒计时。',
    'No routed goods with a known consumption rate.': '没有已知消耗率且有航线覆盖的商品。',
    'Arrival {percent}% of storage': '到货量占仓储 {percent}%',
    'Short {amount}/trip vs cycle use: add {slots} slot(s).': '每趟少 {amount}（低于周期消耗）：建议增加 {slots} 个槽位。',
    'Excess {amount}/trip over cycle use.': '每趟多出 {amount}（高于周期消耗）。',
    'Reduce {slots} slot(s) or extend the interval.': '建议减少 {slots} 个槽位或拉长间隔。',
    'Extend the interval or raise storage capacity.': '建议拉长间隔或提高仓储上限。',
    'Arrival matches cycle consumption.': '每趟到货与周期消耗匹配。',
    '{rate}/min × cycle': '{rate}/分 × 周期',
    'Search islands, goods or routes...': '搜索岛屿、商品或航线…',
    'Search islands, goods or routes': '搜索岛屿、商品或航线',
    'Filter linkage': '筛选供需联动',
    'Filter alerts': '筛选预警',
    'No matching entries.': '没有符合条件的条目。',
    'Deficit / min': '缺口/分',
    'Suggested source': '建议来源岛',
    'Suggested per trip': '建议每趟',
    'Advice': '建议',
    'Arrival / trip': '每趟到货',
    'Cycle (min)': '周期（分）',
    'Cycle use': '周期消耗',
    'Warehouse capacity': '仓库容量',
    'Supply-route linkage compares each consumable shortage and its suggested shipping batch with the player\'s configured trade route slots: each slot carries 50 units and is matched by load/unload station and slot index. It reports covered, capacity-short, uncovered and source-short gaps, suggests idle ships, and flags route legs whose source has no surplus or whose destination has no shortage.':
        '供需联动把每个居民消费品缺口及其建议每趟运输量，与玩家已配置的航线槽位对上：每个槽位 50 单位，按装/卸站点与槽位下标配对。结果分为已覆盖、运力不足、未覆盖、来源不足，并给出可用闲置船建议；同时标出来源岛无富余或目的岛不缺货的航段。',
    'Arrival alerts compare the arrival per trip (route slots × 50) with one cycle of consumption (round trip + 1 min). Arrivals below 90% of cycle use flag a shortage risk; arrivals above the suggested batch on a pure consumer island or above half of the island\'s warehouse capacity flag an overflow risk. Warehouse capacity is the sum of StorageCapacityRegistered on built warehouse buildings of the island. Current per-good stock is not decoded from the save yet, so no stock countdown is shown.':
        '到货预警把每趟到货量（航线槽数 × 50）与一个周期（往返 + 1 分）的消耗量比较：低于周期消耗 90% 记为断供风险；高于建议每趟量且目的岛为纯消费岛或到货量达到仓库容量一半及以上记为爆仓风险。仓库容量为岛上已建成仓储类建筑的 StorageCapacityRegistered 之和。当前逐商品库存尚未从存档解析，因此不显示库存倒计时。',

    // Skins
    'Theme': '主题',
    'Roman Wine': '罗马酒红',
    'Olive Grove': '橄榄园',
    'Mare Nostrum': '地中海蓝',
    'Imperial Purple': '帝国紫',
    'Marble Hall': '大理石厅',
    'Nocturne Gold': '夜巡流金',
};

let language: Language = 'en';

export function initLanguage(): Language {
    try {
        const stored = localStorage.getItem(LANGUAGE_KEY);
        if (stored === 'en' || stored === 'zh') {
            language = stored;
        } else {
            language = (navigator.language || 'en').toLowerCase().startsWith('zh') ? 'zh' : 'en';
        }
    } catch {
        language = (navigator.language || 'en').toLowerCase().startsWith('zh') ? 'zh' : 'en';
    }
    document.documentElement.lang = language === 'zh' ? 'zh-CN' : 'en';
    return language;
}

export function getLanguage(): Language {
    return language;
}

export function setLanguage(next: Language): void {
    language = next;
    try {
        localStorage.setItem(LANGUAGE_KEY, next);
    } catch {
        // ignore storage errors
    }
    document.documentElement.lang = next === 'zh' ? 'zh-CN' : 'en';
}

export function t(text: string, vars?: Record<string, string | number>): string {
    let out = language === 'zh' ? (ZH[text] ?? text) : text;
    if (vars) {
        for (const [key, value] of Object.entries(vars)) {
            out = out.split(`{${key}}`).join(String(value));
        }
    }
    return out;
}

export function tName(name: string): string {
    if (language !== 'zh' || !name) return name;
    return ZH_DATA_NAMES[name] ?? ZH_DATA_NAMES[name.trim()] ?? name;
}

export function translatePage(): void {
    document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((element) => {
        element.textContent = t(element.dataset.i18n ?? '');
    });
    document.querySelectorAll<HTMLElement>('[data-i18n-aria-label]').forEach((element) => {
        element.setAttribute('aria-label', t(element.dataset.i18nAriaLabel ?? ''));
    });
    document.title = t('Anno 117 Production Calculator | Plan Your Production Chains');
}
