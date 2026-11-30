// Element colours live in styles.css as var(--<element>)
const ELEMENT_NAMES = {
    vitalite: 'Vitalité',
    sagesse: 'Sagesse',
    force: 'Force',
    intelligence: 'Intelligence',
    chance: 'Chance',
    agilite: 'Agilité',
    prospection: 'Prospection'
};

const ALL_ELEMENTS = ['vitalite', 'sagesse', 'force', 'intelligence', 'chance', 'agilite', 'prospection'];
const DAMAGE_ELEMENTS = ['force', 'intelligence', 'chance', 'agilite'];
const API_URL = 'https://dofus-retro-optimizer.onrender.com';
const TIES_MAX = 20; // The most tied builds a stat search returns: TIES_MAX in optimizer.py

let selectedElement = null;
let excludedItems = []; // [{ id, name }], kept across searches until the player puts them back

document.addEventListener('DOMContentLoaded', () => {
    setupElementButtons();
    setupModal();
    setupExclusions();
    setupDamageMode();
    checkServerStatus();
    // Keep server alive during the session — ping every 10 minutes
    setInterval(() => fetch(`${API_URL}/api/health`).catch(() => {}), 10 * 60 * 1000);

    const searchBtn = document.getElementById('searchBtn');
    if (searchBtn) {
        searchBtn.addEventListener('click', () => {
            if (selectedElement) runOptimization();
        });
    }
});

async function checkServerStatus() {
    const el = document.getElementById('serverStatus');
    // Retry once — Render free tier may need a moment to wake up
    for (let attempt = 1; attempt <= 2; attempt++) {
        try {
            const res = await fetch(`${API_URL}/api/health`);
            if (res.ok) {
                el.textContent = 'Serveur connecté';
                el.className = 'server-status online';
                return;
            }
        } catch {
            if (attempt === 1) {
                el.textContent = 'Réveil du serveur...';
                await new Promise(r => setTimeout(r, 5000));
            }
        }
    }
    el.textContent = 'Serveur hors ligne';
    el.className = 'server-status offline';
}

function setupElementButtons() {
    const buttons = document.querySelectorAll('.element-btn');
    buttons.forEach(btn => {
        btn.addEventListener('click', () => {
            buttons.forEach(b => {
                b.classList.toggle('active', b === btn);
                b.setAttribute('aria-pressed', b === btn);
            });
            selectedElement = btn.dataset.element;
            document.getElementById('searchBtn').disabled = false;
            gtag('event', 'select_element', { element: selectedElement });
        });
    });
}

function setupModal() {
    const overlay = document.getElementById('modalOverlay');
    const closeBtn = document.getElementById('modalClose');
    closeBtn.addEventListener('click', () => overlay.classList.remove('active'));
    overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.classList.remove('active'); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') overlay.classList.remove('active'); });
}

function setupDamageMode() {
    const toggle = document.getElementById('damageMode');
    toggle.addEventListener('change', () => {
        document.getElementById('damageOptions').hidden = !toggle.checked;
        // Switch rather than clear: exclusion buttons on the current results need an element to search with
        if (toggle.checked && selectedElement && !DAMAGE_ELEMENTS.includes(selectedElement)) {
            document.querySelector('.element-btn[data-element="force"]').click();
        }
        document.querySelectorAll('.element-btn').forEach(btn => {
            btn.disabled = toggle.checked && !DAMAGE_ELEMENTS.includes(btn.dataset.element);
        });
    });
}

function setupExclusions() {
    // Delegated: cards and chips are re-rendered by every search, and cards also appear in the modal
    document.addEventListener('click', async (e) => {
        const excludeBtn = e.target.closest('.exclude-btn');
        const chip = e.target.closest('.excluded-chip');
        if (!excludeBtn && !chip) return;

        if (excludeBtn) {
            excludedItems.push({ id: excludeBtn.dataset.itemId, name: excludeBtn.dataset.itemName });
        } else {
            excludedItems = excludedItems.filter(i => i.id !== chip.dataset.itemId);
        }
        renderExcludedItems();
        document.getElementById('modalOverlay').classList.remove('active');
        await runOptimization();
        // The clicked button no longer exists: keep keyboard focus and bring the new result into view
        document.getElementById('resultsCount').focus();
    });
}

function renderExcludedItems() {
    document.getElementById('excludedItems').innerHTML = excludedItems.length === 0 ? '' : `
        <span>Exclus :</span>
        ${excludedItems.map(i => `<button type="button" class="excluded-chip" data-item-id="${i.id}" aria-label="Réintégrer ${i.name}" title="Réintégrer cet objet">${i.name} &times;</button>`).join('')}`;
}

function setLoading(isLoading) {
    const btn = document.getElementById('searchBtn');
    const spinner = document.getElementById('loadingSpinner');
    btn.disabled = isLoading;
    btn.textContent = isLoading ? 'Recherche en cours...' : 'Rechercher';
    if (spinner) spinner.style.display = isLoading ? 'flex' : 'none';
    // Also prevents overlapping searches, whose responses could arrive out of order
    document.querySelectorAll('.exclude-btn, .excluded-chip').forEach(b => { b.disabled = isLoading; });
}

async function fetchWithRetry(url, options, retries = 2) {
    for (let i = 0; i < retries; i++) {
        try {
            const res = await fetch(url, options);
            if (res.ok) return res;
            throw new Error(`HTTP ${res.status}`);
        } catch (err) {
            if (i < retries - 1) {
                const waitMsg = document.getElementById('searchBtn');
                waitMsg.textContent = 'Nouvelle tentative...';
                await new Promise(r => setTimeout(r, 3000));
            } else {
                throw err;
            }
        }
    }
}

async function runOptimization() {
    const playerLevel = parseInt(document.getElementById('playerLevel').value) || 100;
    const totalPA     = parseInt(document.getElementById('totalPA').value) || 6;
    const totalPM     = parseInt(document.getElementById('totalPM').value) || 3;
    const exoPA       = parseInt(document.getElementById('exoPA').value) || 0;
    const exoPM       = parseInt(document.getElementById('exoPM').value) || 0;
    const damageMode  = document.getElementById('damageMode').checked;
    const spellClass  = damageMode ? document.getElementById('spellClass').value : undefined;
    const withSagesse = damageMode && document.getElementById('withSagesse').checked;

    setLoading(true);
    try {
        const response = await fetchWithRetry(`${API_URL}/api/optimize`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ element: selectedElement, level: playerLevel, totalPA, totalPM, exoPA, exoPM, spellClass, withSagesse, excludedIds: excludedItems.map(i => i.id) })
        });
        const results = await response.json();

        gtag('event', 'search', {
            element: selectedElement,
            level: playerLevel,
            total_pa: totalPA,
            total_pm: totalPM,
            result_score: results[0]?.totalElement ?? 0
        });

        displayResults(results, withSagesse);
    } catch (err) {
        console.error('Optimization error:', err);
        showError('Le serveur ne répond pas. Il est peut-être en train de redémarrer — réessayez dans 30 secondes.');
    } finally {
        setLoading(false);
    }
}

function showError(msg) {
    document.getElementById('resultsCount').textContent = 'Erreur';
    document.getElementById('resultsList').innerHTML = `<div class="error-state"><p>${msg}</p></div>`;
}

// Ordered display groups for extra stats
const STAT_DISPLAY_ORDER = [
    // Damages
    'pct_dmg', 'dmg', 'dmg_fire', 'dmg_water', 'dmg_earth', 'dmg_air', 'dmg_neutral', 'dmg_trap', 'pct_dmg_trap',
    // Resistances %
    'pct_res_neutral', 'pct_res_earth', 'pct_res_fire', 'pct_res_water', 'pct_res_air',
    // Resistances flat
    'res_neutral', 'res_earth', 'res_fire', 'res_water', 'res_air',
    // Weaknesses
    'pct_weak_neutral', 'pct_weak_earth', 'pct_weak_fire', 'pct_weak_water', 'pct_weak_air',
    // Steal
    'steal', 'steal_fire', 'steal_water', 'steal_earth', 'steal_air', 'steal_neutral',
    // Combat
    'crit', 'fail_crit', 'dmg_return', 'pa_drain', 'pm_drain', 'heals', 'range',
    // Misc
    'initiative', 'pods', 'summons'
];

const STAT_LABELS_JS = {
    pct_dmg: '% Dommages', dmg: 'Dommages',
    dmg_fire: 'Dom. Feu', dmg_water: 'Dom. Eau', dmg_earth: 'Dom. Terre',
    dmg_air: 'Dom. Air', dmg_neutral: 'Dom. Neutre',
    dmg_trap: 'Dom. Pièges', pct_dmg_trap: '% Dom. Pièges',
    pct_res_neutral: '% Rés. Neutre', pct_res_earth: '% Rés. Terre',
    pct_res_fire: '% Rés. Feu', pct_res_water: '% Rés. Eau', pct_res_air: '% Rés. Air',
    res_neutral: 'Rés. Neutre', res_earth: 'Rés. Terre',
    res_fire: 'Rés. Feu', res_water: 'Rés. Eau', res_air: 'Rés. Air',
    pct_weak_neutral: '% Faib. Neutre', pct_weak_earth: '% Faib. Terre',
    pct_weak_fire: '% Faib. Feu', pct_weak_water: '% Faib. Eau', pct_weak_air: '% Faib. Air',
    steal: 'Vol', steal_fire: 'Vol Feu', steal_water: 'Vol Eau',
    steal_earth: 'Vol Terre', steal_air: 'Vol Air', steal_neutral: 'Vol Neutre',
    crit: 'Coups Critiques', fail_crit: 'Échec Critique',
    dmg_return: 'Renvoi Dom.', pa_drain: 'PA Retirés', pm_drain: 'PM Retirés',
    heals: 'Soins', range: 'Portée', initiative: 'Initiative',
    pods: 'Pods', summons: 'Invocations'
};

function signed(val) {
    return `${val > 0 ? '+' : ''}${val}`;
}

function statRow(label, val, color = 'var(--muted)') {
    return `<div class="stat"><span style="color:${color};">${label}</span><span class="${val < 0 ? 'neg' : ''}">${signed(val)}</span></div>`;
}

function renderExtraStats(stats) {
    return STAT_DISPLAY_ORDER
        .filter(k => stats?.[k])
        .map(k => statRow(STAT_LABELS_JS[k] || k, stats[k]))
        .join('');
}

function renderItemStats(item) {
    return [
        item.pa ? statRow('PA', item.pa, 'var(--pa)') : '',
        item.pm ? statRow('PM', item.pm, 'var(--pm)') : '',
        ...ALL_ELEMENTS.filter(el => item.elements[el]).map(el => statRow(ELEMENT_NAMES[el], item.elements[el], `var(--${el})`)),
        renderExtraStats(item.stats)
    ].join('');
}

function renderWeaponStats(ws) {
    if (!ws) return '';
    return `
        <div class="tags">
            ${ws.AP        ? `<span class="tag">Coût: ${ws.AP} PA</span>` : ''}
            ${ws.scope     ? `<span class="tag">Portée: ${ws.scope}</span>` : ''}
            ${ws.critical_hit_prob ? `<span class="tag">CC: 1/${ws.critical_hit_prob} (+${ws.critical_hit_bonus || 0})</span>` : ''}
        </div>`;
}

function itemCard(item, showRequirements) {
    const reqHtml = showRequirements && item.requirements?.length > 0 ? `
        <div class="tags">${item.requirements.map(req => `<span class="tag req">${req.type} ${req.value}</span>`).join('')}</div>` : '';

    return `
        <div class="item-card">
            <div class="item-header">
                <span>${getTypeName(item.type)}</span>
                <span>Niv. ${item.level}</span>
            </div>
            <div class="item-name">${item.name}</div>
            ${item.set ? `<div class="item-set">${item.set}</div>` : ''}
            ${reqHtml}
            ${renderWeaponStats(item.weapon_stats)}
            <div class="item-stats">${renderItemStats(item)}</div>
            <button type="button" class="exclude-btn" data-item-id="${item.id}" data-item-name="${item.name}" aria-label="Chercher sans ${item.name}">Chercher sans cet objet</button>
        </div>`;
}

function displayResults(results, withSagesse) {
    const resultsList  = document.getElementById('resultsList');
    const resultsCount = document.getElementById('resultsCount');

    if (!results || results.length === 0 || !results[0]?.items?.length) {
        resultsCount.textContent = '0 combinaisons trouvées';
        resultsList.innerHTML = `<div class="empty-state"><p>Aucune combinaison ne respecte ces PA/PM${document.getElementById('damageMode').checked ? ', ou cette classe n\'a aucun sort à lancer dans cet élément' : ''} à ce niveau${excludedItems.length ? ' sans les objets exclus' : ''}.</p></div>`;
        return;
    }

    const isTradeoff = !!withSagesse;
    const perPA = !!results[0].roundDamage;
    // A stat search returns every build that ties for the best, up to TIES_MAX
    const firstNames = new Set(results[0].items.map(item => item.name));
    resultsCount.textContent = !perPA
        ? (results.length === 1 ? 'Solution optimale (MILP)'
            : `${results.length} solutions optimales à égalité${results.length >= TIES_MAX ? ', et peut-être d\'autres' : ''} : même ${ELEMENT_NAMES[selectedElement]}, à vous de choisir`)
        : `${results.length} combinaison${results.length > 1 ? 's' : ''}, du plus au moins de PA${isTradeoff ? ', et pour chaque total de PA du plus de dommages au plus de Sagesse' : ''}`;
    resultsList.innerHTML = '';

    results.forEach((r, i) => {
        // Total stats summary row — show all elements always
        const summaryHtml = ALL_ELEMENTS.map(el => {
            const total = r.totalStats[el] || 0;
            const setB  = r.setBonuses[el] || 0;
            return `
                <div class="summary-stat${el === selectedElement || (isTradeoff && el === 'sagesse') ? ' is-target' : ''}">
                    <div class="summary-stat-name" style="color:var(--${el});">${ELEMENT_NAMES[el]}</div>
                    <div class="summary-stat-value ${total === 0 ? 'zero' : total < 0 ? 'neg' : ''}">${signed(total)}</div>
                    ${setB !== 0 ? `<div class="summary-set-note">dont ${signed(setB)} panoplie</div>` : ''}
                </div>`;
        }).join('');

        const itemsHtml = `<div class="result-items-grid">${r.items.map(item => itemCard(item, false)).join('')}</div>`;

        const html = `
            <article class="result">
                <div class="result-header">
                    <div class="result-headlines">
                        <div>
                            <span class="stat-name">${r.roundDamage ? `Dommages ${ELEMENT_NAMES[selectedElement]} par tour` : `${ELEMENT_NAMES[selectedElement]} totale`}</span>
                            <span class="stat-value" style="color:var(--${selectedElement});">${r.roundDamage ? `${r.roundDamage[0]} à ${r.roundDamage[1]}` : r.totalElement}</span>
                        </div>
                        ${perPA ? `
                            <div>
                                <span class="stat-name">PA</span>
                                <span class="stat-value" style="color:var(--pa);">${r.totalPA}</span>
                            </div>` : ''}
                        ${isTradeoff ? `
                            <div>
                                <span class="stat-name">Sagesse totale</span>
                                <span class="stat-value" style="color:var(--sagesse);">${r.totalStats.sagesse}</span>
                            </div>` : ''}
                    </div>
                    <div class="result-meta">
                        ${perPA ? '' : `<span class="meta">PA <b>${r.totalPA}</b></span>`}
                        <span class="meta">PM <b>${r.totalPM}</b></span>
                        ${r.roundDamage ? `
                            ${castSpells(r).map(s => `<span class="meta">${s.casts} × ${s.name} <b>${s.damageRange[0]} à ${s.damageRange[1]}</b></span>`).join('')}
                            <span class="meta">Dommages <b>${signed(r.totalDmg)}</b></span>
                            <span class="meta">% Dommages <b>${signed(r.totalPctDmg)}</b></span>` : ''}
                        ${r.setBonus > 0 ? `<span class="meta">Panoplie <b>+${r.setBonus}</b></span>` : ''}
                        <button type="button" class="details-btn" data-result-idx="${i}">Voir le détail</button>
                    </div>
                </div>
                <div class="result-summary-grid">${summaryHtml}</div>
                ${results.length > 1 ? `
                    <details class="result-items"${i === 0 ? ' open' : ''}>
                        <summary>Voir les ${r.items.length} équipements${!perPA && i > 0 ? ` — par rapport à la première : ${r.items.filter(item => !firstNames.has(item.name)).map(item => item.name).join(', ')}` : ''}</summary>
                        ${itemsHtml}
                    </details>` : itemsHtml}
            </article>`;

        resultsList.insertAdjacentHTML('beforeend', html);
    });

    resultsList.querySelectorAll('.details-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const idx = parseInt(btn.dataset.resultIdx);
            gtag('event', 'view_result', { element: selectedElement, score: results[idx]?.totalElement });
            openModal(results[idx]);
        });
    });
}

// The spells the round casts, in the order the search was given them
function castSpells(result) {
    return result.spells.filter(s => s.casts > 0);
}

function getTypeName(type) {
    const names = { weapon: 'Arme', hat: 'Chapeau', cloak: 'Cape', amulet: 'Amulette', ring: 'Anneau', belt: 'Ceinture', boots: 'Bottes', shield: 'Bouclier', pet: 'Familier', mount: 'Monture' };
    return names[type] || type;
}

function openModal(result) {
    const content = document.getElementById('modalContent');
    const overlay = document.getElementById('modalOverlay');

    const setDetailsHtml = result.setDetails?.length > 0 ? `
        <h4>Bonus de panoplie</h4>
        ${result.setDetails.map(s => `
            <div class="set-detail-row">
                <span class="set-detail-name">${s.setName} <span class="set-detail-pieces">${s.pieces} pièces</span></span>
                <div class="set-detail-bonuses">
                    ${s.bonus.pa ? `<span style="color:var(--pa);">${signed(s.bonus.pa)} PA</span>` : ''}
                    ${s.bonus.pm ? `<span style="color:var(--pm);">${signed(s.bonus.pm)} PM</span>` : ''}
                    ${s.bonus.dmg ? `<span>${signed(s.bonus.dmg)} Dommages</span>` : ''}
                    ${s.bonus.pct_dmg ? `<span>${signed(s.bonus.pct_dmg)} % Dommages</span>` : ''}
                    ${ALL_ELEMENTS.filter(el => s.bonus[el]).map(el =>
                        `<span style="color:var(--${el});">${signed(s.bonus[el])} ${ELEMENT_NAMES[el]}</span>`
                    ).join('')}
                </div>
            </div>`).join('')}` : '';

    // Full totals table in modal
    const totalsHtml = `
        <div class="modal-totals">
            <div class="modal-totals-row"><span>PA</span><b style="color:var(--pa);">${result.totalPA}</b></div>
            <div class="modal-totals-row"><span>PM</span><b style="color:var(--pm);">${result.totalPM}</b></div>
            ${result.roundDamage ? `<div class="modal-totals-row"><span>Dommages par tour</span><b>${result.roundDamage[0]} à ${result.roundDamage[1]}</b></div>` : ''}
            ${castSpells(result).map(s => `
                <div class="modal-totals-row"><span>${s.casts} × ${s.name} (niveau ${s.grade}, ${s.pa} PA)</span><b>${s.damageRange[0]} à ${s.damageRange[1]} par lancer</b></div>`).join('')}
            ${[['Dommages', result.totalDmg], ['% Dommages', result.totalPctDmg]].filter(([, val]) => val).map(([label, val]) => `
                <div class="modal-totals-row"><span>${label}</span><b class="${val < 0 ? 'neg' : ''}">${signed(val)}</b></div>`).join('')}
            ${ALL_ELEMENTS.filter(el => result.totalStats[el]).map(el => {
                const total = result.totalStats[el];
                const setB  = result.setBonuses[el] || 0;
                const note  = setB !== 0 ? ` <small>(dont ${signed(setB)} panoplie)</small>` : '';
                return `
                    <div class="modal-totals-row">
                        <span style="color:var(--${el});">${ELEMENT_NAMES[el]}</span>
                        <b class="${total < 0 ? 'neg' : ''}">${signed(total)}${note}</b>
                    </div>`;
            }).join('')}
        </div>`;

    content.innerHTML = `
        <h2 class="modal-title" id="modalTitle">Combinaison optimale — ${ELEMENT_NAMES[selectedElement]}</h2>
        ${totalsHtml}
        ${setDetailsHtml}
        <h4>Équipements</h4>
        <div class="result-items-grid">${result.items.map(item => itemCard(item, true)).join('')}</div>`;

    overlay.classList.add('active');
    document.getElementById('modalClose').focus();
}
