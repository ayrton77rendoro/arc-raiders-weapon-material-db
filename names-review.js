const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

const groupLabels = {
  weapons: '武器',
  materials: '素材',
  weaponTypes: '武器種',
  rarities: 'レアリティ',
};

const rarityEnglish = {
  common: 'Common', uncommon: 'Uncommon', rare: 'Rare', epic: 'Epic', legendary: 'Legendary',
};

function sourceFor(sources, group, id) {
  const groupSource = sources?.[group];
  if (typeof groupSource === 'string') return groupSource;
  return groupSource?.[id] || groupSource?.default || '';
}

function rowsFor(group, mapping, sourceMap, englishNames = {}, iconUrls = {}) {
  return Object.entries(mapping || {}).map(([id, japanese]) => ({
    id,
    english: englishNames[id] || (group === 'rarities' ? rarityEnglish[id] : id),
    japanese,
    icon: iconUrls[id] || '',
    source: sourceFor(sourceMap, group, id),
  }));
}

function renderGroup(group, entries) {
  const rows = entries.map((entry) => `
    <tr data-search-row data-search="${escapeHtml(`${entry.english} ${entry.japanese} ${entry.id}`.toLocaleLowerCase())}">
      <th scope="row"><span class="name-ja">${entry.icon ? `<img class="review-icon" src="${escapeHtml(entry.icon)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : ''}${escapeHtml(entry.japanese)}</span><span class="name-en">${escapeHtml(entry.english)}</span></th>
      <td class="name-id">${escapeHtml(entry.id)}</td>
      <td>${entry.source ? `<a class="source-link" href="${escapeHtml(entry.source)}" target="_blank" rel="noopener noreferrer">参照元</a>` : '<span class="field-hint">未登録</span>'}</td>
    </tr>`).join('');

  return `<section class="panel name-group" data-name-group="${group}">
    <div class="section-heading">
      <div><p class="section-index">名称マッピング</p><h2>${groupLabels[group]}</h2></div>
      <span class="count-pill" data-group-count>${entries.length}件</span>
    </div>
    <div class="name-table-wrap"><table class="name-table"><thead><tr><th scope="col">日本語名 / 英語名</th><th scope="col">データID</th><th scope="col">出典</th></tr></thead><tbody>${rows}</tbody></table></div>
  </section>`;
}

async function loadNamesReview() {
  try {
    const [namesResponse, weaponsResponse, materialsResponse] = await Promise.all([
      fetch('names-ja.json', { cache: 'no-store' }), fetch('weapons.json', { cache: 'no-store' }), fetch('materials.json', { cache: 'no-store' }),
    ]);
    if (![namesResponse, weaponsResponse, materialsResponse].every((response) => response.ok)) throw new Error('Data file unavailable');
    const [names, weaponsData, materialsData] = await Promise.all([
      namesResponse.json(), weaponsResponse.json(), materialsResponse.json(),
    ]);
    const weaponEnglish = Object.fromEntries(weaponsData.weapons.map((item) => [item.id, item.name]));
    const materialEnglish = Object.fromEntries(materialsData.materials.map((item) => [item.id, item.name]));
    const weaponIcons = Object.fromEntries(weaponsData.weapons.map((item) => [item.id, item.stages[0]?.iconUrl]));
    const materialIcons = Object.fromEntries(materialsData.materials.map((item) => [item.id, item.iconUrl]));
    const groups = {
      weapons: rowsFor('weapons', names.weapons, names.sources, weaponEnglish, weaponIcons),
      materials: rowsFor('materials', names.materials, names.sources, materialEnglish, materialIcons),
      weaponTypes: rowsFor('weaponTypes', names.weaponTypes, names.sources),
      rarities: rowsFor('rarities', names.rarities, names.sources),
    };
    document.querySelector('#name-groups').innerHTML = Object.entries(groups)
      .map(([group, entries]) => renderGroup(group, entries)).join('');

    const notes = names.sourceNotes || [];
    if (notes.length) {
      const noteElement = document.querySelector('#name-notes');
      noteElement.innerHTML = `<strong>表記に関するメモ</strong><ul>${notes.slice(1).map((note) => `<li>${escapeHtml(note)}</li>`).join('')}</ul>`;
      noteElement.hidden = false;
    }
    updateFilter();
  } catch (error) {
    document.querySelector('#name-error').hidden = false;
    document.querySelector('#names-count').textContent = '読み込みエラー';
  }
}

function updateFilter() {
  const query = document.querySelector('#names-search').value.trim().toLocaleLowerCase();
  let visible = 0;
  document.querySelectorAll('[data-name-group]').forEach((group) => {
    const rows = [...group.querySelectorAll('[data-search-row]')];
    let groupVisible = 0;
    rows.forEach((row) => {
      const show = !query || row.dataset.search.includes(query);
      row.hidden = !show;
      if (show) groupVisible += 1;
    });
    group.hidden = groupVisible === 0;
    group.querySelector('[data-group-count]').textContent = query ? `${groupVisible}/${rows.length}件` : `${rows.length}件`;
    visible += groupVisible;
  });
  document.querySelector('#names-count').textContent = `${visible}件表示`;
}

document.querySelector('#names-search').addEventListener('input', updateFilter);
loadNamesReview();
