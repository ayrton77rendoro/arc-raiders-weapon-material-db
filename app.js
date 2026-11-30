const $ = (selector) => document.querySelector(selector);
const state = { weapons: [], materials: [], names: {}, weaponById: new Map(), materialById: new Map(), selectedWeapon: null };

const rarityLabels = {
  common: 'Common', uncommon: 'Uncommon', rare: 'Rare', epic: 'Epic', legendary: 'Legendary',
};
const tierNames = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV' };
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));
const qty = (value) => Number.isInteger(value) ? String(value) : Number(value).toLocaleString('en-US', { maximumFractionDigits: 2 });
const translatedName = (group, id) => state.names[group]?.[id] || '';
const iconMarkup = (url, className = 'item-icon') => url?.startsWith('https://static.metaforge.app/')
  ? `<img class="${className}" src="${escapeHtml(url)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
  : `<span class="${className} item-icon-placeholder" aria-hidden="true"></span>`;
const materialLabelMarkup = (id) => `<span class="material-label">${iconMarkup(state.materialById.get(id)?.iconUrl)}<span>${escapeHtml(displayName(id))}</span></span>`;
const displayName = (id) => {
  const english = state.materialById.get(id)?.name || id;
  const japanese = translatedName('materials', id);
  return japanese && japanese !== english ? `${japanese} (${english})` : english;
};
const weaponDisplayName = (weapon) => {
  const japanese = translatedName('weapons', weapon.id);
  return japanese && japanese !== weapon.name ? `${japanese} (${weapon.name})` : japanese || weapon.name;
};

async function loadDatabase() {
  const [weaponData, materialData, namesData] = await Promise.all([
    fetch('weapons.json').then((response) => {
      if (!response.ok) throw new Error(`weapons.json: ${response.status}`);
      return response.json();
    }),
    fetch('materials.json').then((response) => {
      if (!response.ok) throw new Error(`materials.json: ${response.status}`);
      return response.json();
    }),
    fetch('names-ja.json').then((response) => {
      if (!response.ok) throw new Error(`names-ja.json: ${response.status}`);
      return response.json();
    }),
  ]);
  state.weapons = weaponData.weapons;
  state.materials = materialData.materials;
  state.names = namesData.datasetVersion === weaponData.datasetVersion ? namesData : {};
  state.weaponById = new Map(state.weapons.map((weapon) => [weapon.id, weapon]));
  state.materialById = new Map(state.materials.map((material) => [material.id, material]));
  const mappedCount = Object.keys(state.names.weapons || {}).length + Object.keys(state.names.materials || {}).length;
  const translatableCount = state.weapons.length + state.materials.length;
  const translationStatus = namesData.datasetVersion === weaponData.datasetVersion
    ? `日本語名 ${mappedCount}/${translatableCount}`
    : '日本語名データの版不一致';
  $('#snapshot').textContent = `データ ${weaponData.datasetVersion} · パッチ ${weaponData.gamePatch} · ${translationStatus}`;
  populateFilters();
  wireControls();
  updateWeaponList();
}

function populateFilters() {
  const raritySelect = $('#rarity-filter');
  [...new Set(state.weapons.map((weapon) => weapon.rarity).filter(Boolean))]
    .sort((a, b) => ['common', 'uncommon', 'rare', 'epic', 'legendary'].indexOf(a) - ['common', 'uncommon', 'rare', 'epic', 'legendary'].indexOf(b))
    .forEach((rarity) => raritySelect.add(new Option(translatedName('rarities', rarity) || rarityLabels[rarity] || rarity, rarity)));
}

function wireControls() {
  $('#rarity-filter').addEventListener('change', updateWeaponList);
  $('#weapon-select').addEventListener('change', () => selectWeapon($('#weapon-select').value));
  $('#start-level').addEventListener('change', () => {
    const min = Number($('#start-level').value) || 1;
    const target = $('#target-level');
    for (const option of target.options) option.disabled = Number(option.value) < min;
    if (Number(target.value) < min) target.value = String(min);
    updateCalculation();
  });
  $('#target-level').addEventListener('change', updateCalculation);
  $('#csv-button').addEventListener('click', exportCsv);
  $('#direct-total').addEventListener('click', (event) => {
    const button = event.target.closest('[data-material]');
    if (!button) return;
    const detail = document.querySelector(`[data-detail="${CSS.escape(button.dataset.material)}"]`);
    if (detail) {
      detail.open = true;
      detail.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });
}

function updateWeaponList() {
  const rarity = $('#rarity-filter').value;
  const filtered = state.weapons.filter((weapon) => !rarity || weapon.rarity === rarity);
  $('#weapon-count').textContent = `${filtered.length} / ${state.weapons.length}`;
  const select = $('#weapon-select');
  const current = select.value;
  select.replaceChildren();
  if (!filtered.length) {
    select.add(new Option('該当する武器がありません', ''));
    state.selectedWeapon = null;
    renderEmptySelection();
    return;
  }
  filtered.forEach((weapon) => select.add(new Option(weaponDisplayName(weapon), weapon.id)));
  const nextId = filtered.some((weapon) => weapon.id === current) ? current : filtered[0].id;
  select.value = nextId;
  selectWeapon(nextId);
}

function selectWeapon(id) {
  const weapon = state.weaponById.get(id);
  if (!weapon) return;
  state.selectedWeapon = weapon;
  configureLevels(weapon);
  renderWeaponDetails(weapon);
  renderStages(weapon);
  updateCalculation();
  $('#csv-button').disabled = false;
}

function renderEmptySelection() {
  $('#weapon-details').textContent = '該当する武器がありません。検索条件を変更してください。';
  $('#stage-list').textContent = '表示できる武器がありません。';
  $('#start-level').disabled = true;
  $('#target-level').disabled = true;
  $('#csv-button').disabled = true;
  $('#direct-total').textContent = '武器を選ぶと集計します。';
  $('#base-total').textContent = '中間素材のレシピがある項目だけ分解します。';
  $('#material-breakdown').textContent = '必要な素材を選択するとレシピが表示されます。';
}

function configureLevels(weapon) {
  const start = $('#start-level');
  const target = $('#target-level');
  const maxTier = Math.max(...weapon.stages.map((stage) => stage.tier));
  const priorStart = Number(start.value || 0);
  start.replaceChildren(new Option('未作成', '0'));
  for (let tier = 1; tier < maxTier; tier += 1) start.add(new Option(`レベル ${tierNames[tier]}`, String(tier)));
  start.disabled = maxTier === 1;
  target.replaceChildren();
  for (let tier = 1; tier <= maxTier; tier += 1) target.add(new Option(`レベル ${tierNames[tier]}`, String(tier)));
  const validStart = [...start.options].some((option) => Number(option.value) === priorStart);
  start.value = validStart ? String(priorStart) : '0';
  target.disabled = false;
  const minTarget = Number(start.value) || 1;
  target.value = String(Math.max(minTarget, maxTier));
  for (const option of target.options) option.disabled = Number(option.value) < minTarget;
  $('#level-hint').textContent = maxTier === 1
    ? 'この武器は通常強化段階がなく、作成レシピのみ表示します。'
    : '開始状態に応じて必要な工程だけを合算します。';
}

function renderWeaponDetails(weapon) {
  const tiers = weapon.stages.map((stage) => tierNames[stage.tier]).join(' → ');
  const blueprint = weapon.blueprintRequired === true ? '設計図が必要' : weapon.blueprintRequired === false ? '設計図不要' : '設計図要件未記録';
  const japanese = translatedName('weapons', weapon.id);
  const title = japanese ? `<span>${escapeHtml(japanese)}</span><small class="english-secondary">${escapeHtml(weapon.name)}</small>` : escapeHtml(weapon.name);
  const weaponIcon = iconMarkup(weapon.stages[0]?.iconUrl, 'weapon-icon');
  $('#weapon-details').innerHTML = `
    <h3 class="weapon-name">${weaponIcon}<span>${title}</span></h3>
    <span class="badge badge-neutral">${escapeHtml(translatedName('weaponTypes', weapon.weaponType) || weapon.weaponType)}</span>
    <span class="badge badge-neutral">${escapeHtml(translatedName('rarities', weapon.rarity) || rarityLabels[weapon.rarity] || weapon.rarity || 'レアリティ未記録')}</span>
    <span class="badge ${weapon.blueprintRequired ? 'badge-warn' : ''}">${escapeHtml(blueprint)}</span>
    <p class="detail-note">通常段階: ${escapeHtml(tiers)} · 日本語名の登録分を表示し、未登録名は英語名を表示します。</p>`;
}

function selectedStages(weapon = state.selectedWeapon) {
  if (!weapon) return [];
  const start = Number($('#start-level').value || 0);
  const target = Number($('#target-level').value || 0);
  return weapon.stages.filter((stage) => stage.tier > start && stage.tier <= target);
}

function renderStages(weapon) {
  const start = Number($('#start-level').value || 0);
  const target = Number($('#target-level').value || Math.max(...weapon.stages.map((stage) => stage.tier)));
  $('#stage-list').innerHTML = weapon.stages.map((stage) => {
    const included = stage.tier > start && stage.tier <= target;
    const heading = stage.tier === 1 ? 'クラフト' : `レベル ${tierNames[stage.tier - 1]} → ${tierNames[stage.tier]}`;
    const status = included ? '今回の対象' : stage.tier <= start ? '所持済み' : '目標より先';
    if (!stage.recipeId || !stage.ingredients) {
      return `<article class="stage-card ${included ? 'current-range' : ''}"><div class="stage-top"><div class="stage-topline">${iconMarkup(stage.iconUrl, 'stage-icon')}<h3>${escapeHtml(heading)}</h3><span class="stage-status">${escapeHtml(status)}</span></div></div><div class="missing-note">この段階のレシピはデータに記録されていません。計算には加算していません。</div></article>`;
    }
    const bench = stage.workbenchName ? `${escapeHtml(stage.workbenchName)}${stage.workbenchLevel ? ` Lv.${stage.workbenchLevel}` : ''}` : '設備情報未記録';
    const sourceName = { wiki: 'Wiki', community: 'コミュニティデータ', metaforge: 'MetaForge' }[stage.source] || stage.source;
    const source = sourceName ? ` · 出典: ${escapeHtml(sourceName)}` : ' · 出典未記録';
    const ingredients = stage.ingredients.length
      ? `<ul class="ingredient-list">${stage.ingredients.map((entry) => `<li><span class="ingredient-name">${materialLabelMarkup(entry.itemId)}</span><span class="quantity">×${qty(entry.quantity)}</span></li>`).join('')}</ul>`
      : '<p class="missing-note">必要素材の記録はありません。</p>';
    return `<article class="stage-card ${included ? 'current-range' : ''}"><div class="stage-top"><div class="stage-topline">${iconMarkup(stage.iconUrl, 'stage-icon')}<h3>${escapeHtml(heading)}</h3><span class="stage-status">${escapeHtml(status)}</span></div><p class="stage-requirement">${bench}${stage.blueprintRequired ? ' · Blueprint' : ''}${source}</p></div>${ingredients}</article>`;
  }).join('');
}

function sumDirectMaterials(stages) {
  const totals = new Map();
  for (const stage of stages) {
    if (!stage.ingredients) continue;
    for (const ingredient of stage.ingredients) {
      totals.set(ingredient.itemId, (totals.get(ingredient.itemId) || 0) + ingredient.quantity);
    }
  }
  return totals;
}

function recipeFor(material) {
  return material?.craftRecipes?.[0] || null;
}

function materialDepth(id, visiting = new Set(), memo = new Map()) {
  if (memo.has(id)) return memo.get(id);
  if (visiting.has(id)) throw new Error(`クラフトレシピの循環参照: ${id}`);
  const recipe = recipeFor(state.materialById.get(id));
  if (!recipe) { memo.set(id, 0); return 0; }
  visiting.add(id);
  const depth = 1 + Math.max(0, ...recipe.ingredients.map((ingredient) => materialDepth(ingredient.itemId, visiting, memo)));
  visiting.delete(id);
  memo.set(id, depth);
  return depth;
}

function calculateBaseTotals(directTotals) {
  const demands = new Map(directTotals);
  const depthMemo = new Map();
  const ordered = state.materials.map((material) => material.id)
    .sort((a, b) => materialDepth(b, new Set(), depthMemo) - materialDepth(a, new Set(), depthMemo));
  const plans = [];
  for (const id of ordered) {
    const required = demands.get(id) || 0;
    const recipe = recipeFor(state.materialById.get(id));
    if (!recipe || required <= 0) continue;
    const batches = Math.ceil(required / recipe.outputQuantity);
    const produced = batches * recipe.outputQuantity;
    plans.push({ id, required, recipe, batches, produced, surplus: produced - required });
    for (const input of recipe.ingredients) {
      demands.set(input.itemId, (demands.get(input.itemId) || 0) + batches * input.quantity);
    }
  }
  const leaves = [...demands.entries()]
    .filter(([id, amount]) => amount > 0 && !recipeFor(state.materialById.get(id)))
    .sort((a, b) => displayName(a[0]).localeCompare(displayName(b[0])));
  return { plans, leaves };
}

function renderMaterialTree(id, required, path = new Set()) {
  const material = state.materialById.get(id);
  const recipe = recipeFor(material);
  const name = escapeHtml(material?.name || id);
  const label = `<span class="tree-entry">${iconMarkup(material?.iconUrl)}<span>${name}</span></span>`;
  if (path.has(id)) return `<li class="tree-warning">${label}: 循環参照を検出</li>`;
  if (!recipe) return `<li class="tree-leaf"><span class="tree-entry">${iconMarkup(material?.iconUrl)}<span>${name} ×${qty(required)}</span></span> <span class="tree-meta">レシピ記録なし・ここで分解終了</span></li>`;
  const batches = Math.ceil(required / recipe.outputQuantity);
  const produced = batches * recipe.outputQuantity;
  const nextPath = new Set(path).add(id);
  const station = recipe.workbenchName ? ` · ${escapeHtml(recipe.workbenchName)}${recipe.workbenchLevel ? ` Lv.${recipe.workbenchLevel}` : ''}` : '';
  const children = recipe.ingredients.map((entry) => renderMaterialTree(entry.itemId, batches * entry.quantity, nextPath)).join('');
  return `<li><span class="tree-entry">${iconMarkup(material?.iconUrl)}<span>${name} ×${qty(required)}</span></span> <span class="tree-meta">→ ${batches}回作成（${qty(produced)}個${produced > required ? `、余り${qty(produced - required)}` : ''}${station}）</span><ul>${children}</ul></li>`;
}

function renderTable(totals, { linkable = false } = {}) {
  if (!totals.size) return '<p class="empty-state">対象工程の直接素材はありません。</p>';
  const rows = [...totals.entries()].sort((a, b) => displayName(a[0]).localeCompare(displayName(b[0])));
  return `<table class="material-table"><tbody>${rows.map(([id, amount]) => `<tr><td>${linkable ? `<button class="material-link" type="button" data-material="${escapeHtml(id)}">${materialLabelMarkup(id)}</button>` : materialLabelMarkup(id)}</td><td>×${qty(amount)}</td></tr>`).join('')}</tbody></table>`;
}

function updateCalculation() {
  const weapon = state.selectedWeapon;
  if (!weapon) return;
  const stages = selectedStages(weapon);
  renderStages(weapon);
  const directTotals = sumDirectMaterials(stages);
  const { plans, leaves } = calculateBaseTotals(directTotals);
  $('#direct-total').innerHTML = renderTable(directTotals, { linkable: true });
  $('#base-total').innerHTML = leaves.length
    ? renderTable(new Map(leaves))
    : '<p class="empty-state">基礎素材として集計する項目はありません。</p>';
  $('#material-breakdown').innerHTML = directTotals.size
    ? `<div class="breakdown-list">${[...directTotals.entries()].sort((a, b) => displayName(a[0]).localeCompare(displayName(b[0]))).map(([id, amount]) => `<details class="material-detail" data-detail="${escapeHtml(id)}"><summary>${escapeHtml(displayName(id))}<span>×${qty(amount)}</span></summary><ul class="tree-list">${renderMaterialTree(id, amount)}</ul></details>`).join('')}</div>`
    : '<p class="empty-state">この範囲の必要工程はありません。</p>';
  $('#csv-button').disabled = false;
  state.currentCalculation = { stages, directTotals, plans, leaves };
}

function csvCell(value) {
  return `"${String(value ?? '').replaceAll('"', '""')}"`;
}

function exportCsv() {
  const weapon = state.selectedWeapon;
  const result = state.currentCalculation;
  if (!weapon || !result) return;
  const rows = [['区分', '工程', '素材ID', '素材名', '数量', '設備', '設備レベル', '出典']];
  for (const stage of result.stages) {
    const heading = stage.tier === 1 ? 'クラフト' : `レベル ${tierNames[stage.tier - 1]} → ${tierNames[stage.tier]}`;
    for (const entry of stage.ingredients || []) {
      rows.push(['段階別', heading, entry.itemId, displayName(entry.itemId), entry.quantity, stage.workbenchName || '', stage.workbenchLevel || '', stage.source || '']);
    }
  }
  for (const [id, amount] of result.directTotals) rows.push(['累計直接素材', '選択範囲合計', id, displayName(id), amount, '', '', '']);
  for (const plan of result.plans) rows.push(['中間素材クラフト', plan.recipe.id, plan.id, displayName(plan.id), plan.required, plan.recipe.workbenchName || '', plan.recipe.workbenchLevel || '', plan.recipe.source || '']);
  for (const [id, amount] of result.leaves) rows.push(['基礎素材換算', '作成レシピを全使用', id, displayName(id), amount, '', '', '']);
  const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${weapon.id}-materials.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}

loadDatabase().catch((error) => {
  console.error(error);
  $('#snapshot').textContent = 'データを読み込めません';
  $('#weapon-details').innerHTML = `<div class="error-panel">JSONを読み込めませんでした。GitHub PagesまたはローカルWebサーバー経由で開いてください。<br>${escapeHtml(error.message)}</div>`;
});
