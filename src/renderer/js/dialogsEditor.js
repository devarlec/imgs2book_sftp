(function () {
  const $ = (id) => document.getElementById(id);
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const esc = (value) => String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  let modal = null;
  let state = null;
  let initialized = false;

  function linesFromActions(actions) {
    return (actions || []).map((action) => window.DialogTypes.toTag(action)).join('\n');
  }

  function parseActionLines(text, label) {
    const lines = String(text || '').split('\n').map((line) => line.trim()).filter(Boolean);
    const actions = [];
    for (const line of lines) {
      let action;
      try {
        action = window.DialogFormat.parseTagText(line);
      } catch (error) {
        throw new Error(`${label}: ${error.message}`);
      }
      if (window.DialogTypes.isCheckAction(action)) throw new Error(`${label}: <check> только в поле проверки`);
      actions.push(action);
    }
    return actions;
  }

  function parseCheck(text) {
    const value = String(text || '').trim();
    if (!value) return null;
    let action;
    try {
      action = window.DialogFormat.parseTagText(value);
    } catch (error) {
      throw new Error(`проверка: ${error.message}`);
    }
    if (!window.DialogTypes.isCheckAction(action)) throw new Error('проверка: ожидается <check, ...>');
    return action;
  }

  function ensureOption(node, n) {
    let option = (node.options || []).find((item) => item.n === n);
    if (!option) {
      option = window.DialogFormat.emptyOption(n);
      node.options = node.options || [];
      node.options.push(option);
    }
    return option;
  }

  function ensureNodeShape(node) {
    if (!Array.isArray(node.enter)) node.enter = [];
    node.options = node.options || [];
    for (let n = 1; n <= 4; n += 1) ensureOption(node, n);
    node.options.sort((a, b) => a.n - b.n);
  }

  function showError(message) {
    const el = $('dialogsEditorError');
    el.textContent = message || '';
    el.classList.toggle('d-none', !message);
  }

  function clearError() {
    showError('');
  }

  function currentNodes() {
    return state.model.nodes.slice().sort((a, b) => a.id - b.id);
  }

  function targetOptions(selected) {
    const opts = ['<option value="">—</option>'];
    for (const node of currentNodes()) {
      const value = String(node.id);
      opts.push(`<option value="${value}"${String(selected) === value ? ' selected' : ''}>@${node.id}</option>`);
    }
    return opts.join('');
  }

  const COLOR_CSS = {
    black: '#000000', dark_blue: '#0000AA', dark_green: '#00AA00', dark_aqua: '#00AAAA',
    dark_red: '#AA0000', dark_purple: '#AA00AA', gold: '#FFAA00', gray: '#AAAAAA',
    dark_gray: '#555555', blue: '#5555FF', green: '#55FF55', aqua: '#55FFFF',
    red: '#FF5555', light_purple: '#FF55FF', yellow: '#FFFF55', white: '#FFFFFF'
  };

  function isLightHex(hex) {
    const value = String(hex || '').replace('#', '');
    if (value.length !== 6) return false;
    const r = parseInt(value.slice(0, 2), 16) / 255;
    const g = parseInt(value.slice(2, 4), 16) / 255;
    const b = parseInt(value.slice(4, 6), 16) / 255;
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) > 0.6;
  }

  function paintColorChip(select) {
    if (!select) return;
    const hex = COLOR_CSS[select.value] || '#3b82f6';
    select.style.backgroundColor = hex;
    select.style.color = isLightHex(hex) ? '#111' : '#fff';
    const label = select.id === 'dialogsEditorMsgColor' ? '@msg_color' : '@color';
    select.title = `${label}: ${select.value}`;
  }

  function updateNoOptionsChip() {
    const button = $('dialogsEditorNoOptions');
    if (!button || !state) return;
    button.textContent = state.model.noOptions ? 'true' : 'false';
  }

  function tagListValues(text) {
    return String(text || '').split('\n').map((line) => line.trim()).filter(Boolean);
  }

  function tagRowHtml(value, placeholder) {
    return `<div class="input-group input-group-sm mb-1">
      <input type="text" class="form-control form-control-sm tag-input" value="${esc(value)}" placeholder="${esc(placeholder)}">
      <button type="button" class="btn btn-outline-danger tag-remove" title="Удалить">×</button>
    </div>`;
  }

  function tagListHtml(kind, text, { max = 0, placeholder = '' } = {}) {
    const values = tagListValues(text);

    if (kind === 'check') {
      return `<div class="tag-list" data-kind="check" data-max="1">
        <div class="tag-list-rows">${tagRowHtml(values[0] || '', placeholder)}</div>
      </div>`;
    }

    const visible = values.length ? values : [''];
    const rows = visible.map((value) => tagRowHtml(value, placeholder)).join('');
    const disabled = max > 0 && visible.length >= max ? ' disabled' : '';
    return `<div class="tag-list" data-kind="${kind}" data-max="${max}">
      <div class="tag-list-rows">${rows}</div>
      <button type="button" class="btn btn-sm btn-outline-success tag-add"${disabled}>+</button>
    </div>`;
  }

  function updateTagAddState(list) {
    if (!list) return;
    const add = list.querySelector('.tag-add');
    if (!add) return;
    const max = Number(list.dataset.max || 0);
    const count = list.querySelectorAll('.tag-input').length;
    add.disabled = max > 0 && count >= max;
  }

  function updateBranchesVisibility(card) {
    if (!card) return;
    const list = card.querySelector('.tag-list[data-kind="check"]');
    const has = list && Array.from(list.querySelectorAll('.tag-input')).some((input) => input.value.trim());
    const branches = card.querySelector('.opt-branches');
    if (branches) branches.classList.toggle('d-none', !has);
  }

  function addTagRow(list) {
    if (!list) return;
    const rows = list.querySelector('.tag-list-rows');
    const max = Number(list.dataset.max || 0);
    if (max > 0 && rows.children.length >= max) return;
    const placeholder = list.dataset.kind === 'check' ? '<check, clock>' : '';
    rows.insertAdjacentHTML('beforeend', tagRowHtml('', placeholder));
    const input = rows.lastElementChild.querySelector('.tag-input');
    if (input) input.focus();
    updateTagAddState(list);
    const card = list.closest('.dialogs-option');
    if (card && list.dataset.kind === 'check') updateBranchesVisibility(card);
  }

  function removeTagRow(button) {
    const list = button.closest('.tag-list');
    if (!list) return;

    if (list.dataset.kind === 'check') {
      const input = list.querySelector('.tag-input');
      if (input) input.value = '';
      const card = list.closest('.dialogs-option');
      if (card) updateBranchesVisibility(card);
      return;
    }

    const row = button.closest('.input-group');
    if (row) row.remove();
    updateTagAddState(list);
  }

  function renderNodeList() {
    const list = $('dialogsEditorNodeList');
    const nodes = currentNodes();
    if (!nodes.length) {
      list.innerHTML = '<div class="text-muted small p-2">Нет узлов</div>';
      return;
    }
    list.innerHTML = nodes.map((node) => {
      const firstLine = String(node.text || '').split('\n')[0] || '(пусто)';
      const active = state.selectedId === node.id ? ' active' : '';
      return `<button type="button" class="list-group-item list-group-item-action py-1${active}" data-id="${node.id}">
        <span class="badge bg-secondary me-1">@${node.id}</span><span class="dialog-node-text">${esc(firstLine.slice(0, 48))}</span>
      </button>`;
    }).join('');

    list.querySelectorAll('[data-id]').forEach((button) => {
      button.addEventListener('click', () => {
        commitCurrentNode();
        state.selectedId = Number(button.dataset.id);
        renderNodeList();
        renderNodePane();
      });
    });
  }

  function optionCard(node, option) {
    const key = `${node.id}:${option.n}`;
    const checkValue = state.checkRaw.has(key)
      ? state.checkRaw.get(key)
      : (option.check ? window.DialogTypes.toTag(option.check) : '');
    const actionsValue = state.actionsRaw.has(key)
      ? state.actionsRaw.get(key)
      : linesFromActions(option.actions);
    const yesTarget = option.yes && option.yes.target != null ? option.yes.target : '';
    const noTarget = option.no && option.no.target != null ? option.no.target : '';
    const yesValue = state.yesRaw.has(key)
      ? state.yesRaw.get(key)
      : linesFromActions(option.yes && option.yes.actions);
    const noValue = state.noRaw.has(key)
      ? state.noRaw.get(key)
      : linesFromActions(option.no && option.no.actions);
    const branchesHidden = tagListValues(checkValue).length ? '' : ' d-none';

    return `<div class="border rounded p-2 mb-2 dialogs-option" data-n="${option.n}">
      <div class="d-flex align-items-center gap-1 mb-1">
        <span class="fw-bold me-1 dialog-option-label">Опция ${option.n}</span>
        <input type="text" class="form-control form-control-sm opt-label" style="flex:1; min-width:80px;"
          value="${esc(option.label || '')}" placeholder="Текст опции">
        <select class="form-select form-select-sm opt-target" style="width:10ch; min-width:90px;" title="Цель">
          ${targetOptions(option.target)}
        </select>
      </div>
      <div class="row g-2">
        <div class="col-md-6" title="Проверка">
          ${tagListHtml('check', checkValue, { max: 1, placeholder: '<check, clock>' })}
        </div>
        <div class="col-md-6" title="Действия">
          ${tagListHtml('actions', actionsValue, { placeholder: '<play, file.mp3>' })}
        </div>
      </div>
      <div class="opt-branches mt-2${branchesHidden}">
        <div class="row g-2">
          <div class="col-md-6">
            <div class="d-flex align-items-center gap-1 mb-1">
              <span class="small text-muted">@yes →</span>
              <select class="form-select form-select-sm opt-yes-target" style="width:10ch; min-width:90px;">
                ${targetOptions(yesTarget)}
              </select>
            </div>
            ${tagListHtml('yes', yesValue, { placeholder: '<exit>' })}
          </div>
          <div class="col-md-6">
            <div class="d-flex align-items-center gap-1 mb-1">
              <span class="small text-muted">@no →</span>
              <select class="form-select form-select-sm opt-no-target" style="width:10ch; min-width:90px;">
                ${targetOptions(noTarget)}
              </select>
            </div>
            ${tagListHtml('no', noValue, { placeholder: '<exit>' })}
          </div>
        </div>
      </div>
    </div>`;
  }

  function renderNodePane() {
    const node = state.model.nodes.find((item) => item.id === state.selectedId);
    const pane = $('dialogsEditorNodePane');
    const empty = $('dialogsEditorEmpty');
    if (!node) {
      pane.classList.add('d-none');
      empty.classList.remove('d-none');
      return;
    }
    ensureNodeShape(node);
    pane.classList.remove('d-none');
    empty.classList.add('d-none');
    $('dialogsEditorNodeId').textContent = `@${node.id}`;
    $('dialogsEditorText').value = node.text || '';
    $('dialogsEditorEnter').value = state.enterRaw.has(node.id)
      ? state.enterRaw.get(node.id)
      : linesFromActions(node.enter);

    const container = $('dialogsEditorOptions');
    container.innerHTML = node.options.map((option) => optionCard(node, option)).join('');

    container.querySelectorAll('.tag-list').forEach(updateTagAddState);

    container.querySelectorAll('.dialogs-option').forEach((card) => {
      const n = Number(card.dataset.n);
      const option = ensureOption(node, n);
      updateBranchesVisibility(card);

      card.querySelector('.opt-target').addEventListener('change', (event) => {
        option.target = event.target.value === '' ? null : Number(event.target.value);
      });
      card.querySelector('.opt-yes-target').addEventListener('change', (event) => {
        option.yes = option.yes || { actions: [], target: null };
        option.yes.target = event.target.value === '' ? null : Number(event.target.value);
      });
      card.querySelector('.opt-no-target').addEventListener('change', (event) => {
        option.no = option.no || { actions: [], target: null };
        option.no.target = event.target.value === '' ? null : Number(event.target.value);
      });
    });
  }

  function commitCurrentNode() {
    if (!state) return;
    const node = state.model.nodes.find((item) => item.id === state.selectedId);
    if (!node) return;

    let text = String($('dialogsEditorText').value || '').replace(/\r\n?/g, '\n');
    text = text.replace(/\n+$/, '');
    node.text = text;
    state.enterRaw.set(node.id, $('dialogsEditorEnter').value || '');

    const container = $('dialogsEditorOptions');
    container.querySelectorAll('.dialogs-option').forEach((card) => {
      const n = Number(card.dataset.n);
      const option = ensureOption(node, n);
      const key = `${node.id}:${n}`;
      option.label = card.querySelector('.opt-label').value;
      const target = card.querySelector('.opt-target').value;
      option.target = target === '' ? null : Number(target);

      const listText = (kind) => Array.from(card.querySelectorAll(`.tag-list[data-kind="${kind}"] .tag-input`))
        .map((input) => input.value.trim())
        .filter(Boolean)
        .join('\n');

      state.checkRaw.set(key, listText('check'));
      state.actionsRaw.set(key, listText('actions'));
      state.yesRaw.set(key, listText('yes'));
      state.noRaw.set(key, listText('no'));
    });
  }

  function readHeader() {
    state.model.name = $('dialogsEditorName').value.trim();
    state.model.group = $('dialogsEditorGroup').value.trim();
    state.model.color = $('dialogsEditorColor').value;
    state.model.msgColor = $('dialogsEditorMsgColor').value;
  }

  function fillHeader() {
    $('dialogsEditorName').value = state.model.name || '';
    $('dialogsEditorGroup').value = state.model.group || '';
    $('dialogsEditorColor').value = state.model.color || window.DialogFormat.DEFAULT_COLOR;
    $('dialogsEditorMsgColor').value = state.model.msgColor || window.DialogFormat.DEFAULT_MSG_COLOR;
    paintColorChip($('dialogsEditorColor'));
    paintColorChip($('dialogsEditorMsgColor'));
    updateNoOptionsChip();
  }

  function populateColors() {
    const colors = window.DialogTypes.COLORS;
    for (const id of ['dialogsEditorColor', 'dialogsEditorMsgColor']) {
      const select = $(id);
      select.innerHTML = colors.map((color) => `<option value="${color}">${color}</option>`).join('');
    }
  }

  function buildModelForSave() {
    commitCurrentNode();
    readHeader();

    for (const node of state.model.nodes) {
      const enterRaw = state.enterRaw.has(node.id)
        ? state.enterRaw.get(node.id)
        : linesFromActions(node.enter);
      node.enter = parseActionLines(enterRaw, `узел @${node.id}, действия при входе`);

      if (node.text && String(node.text).split('\n').some((line) => line.trim() === '')) {
        throw new Error(`узел @${node.id}: пустые строки в сообщении не поддерживаются`);
      }

      for (const option of node.options) {
        const key = `${node.id}:${option.n}`;
        const label = `узел @${node.id}, @opt${option.n}`;
        const actionsRaw = state.actionsRaw.has(key)
          ? state.actionsRaw.get(key)
          : linesFromActions(option.actions);
        option.actions = parseActionLines(actionsRaw, `${label}, действия`);

        const checkRaw = state.checkRaw.has(key)
          ? state.checkRaw.get(key)
          : (option.check ? window.DialogTypes.toTag(option.check) : '');
        option.check = parseCheck(checkRaw);

        if (!option.check) {
          option.yes = null;
          option.no = null;
          continue;
        }

        const yesActionsRaw = state.yesRaw.has(key)
          ? state.yesRaw.get(key)
          : linesFromActions(option.yes && option.yes.actions);
        const noActionsRaw = state.noRaw.has(key)
          ? state.noRaw.get(key)
          : linesFromActions(option.no && option.no.actions);
        option.yes = option.yes || { actions: [], target: null };
        option.no = option.no || { actions: [], target: null };
        option.yes.actions = parseActionLines(yesActionsRaw, `${label}, @yes`);
        option.no.actions = parseActionLines(noActionsRaw, `${label}, @no`);
      }
    }

    return state.model;
  }

  async function save() {
    if (!state) return;
    clearError();
    try {
      const model = buildModelForSave();
      const text = window.DialogFormat.serialize(model);
      const parsed = window.DialogFormat.parse(text);
      if (!parsed.ok) {
        throw new Error(`строка ${parsed.error.line}: ${parsed.error.message}`);
      }

      await window.electronAPI.writeTextFile(state.item.path, text);
      state.item.dialog = parsed.model;
      modal.hide();
      alert('✅ Диалог сохранён в txt');
    } catch (error) {
      showError(error.message);
    }
  }

  function addNode() {
    commitCurrentNode();
    const ids = state.model.nodes.map((node) => node.id);
    const nextId = ids.length ? Math.max(...ids) + 1 : 0;
    const node = window.DialogFormat.emptyNode(nextId);
    ensureNodeShape(node);
    state.model.nodes.push(node);
    state.selectedId = nextId;
    renderNodeList();
    renderNodePane();
    clearError();
  }

  function clearReferences(id) {
    for (const node of state.model.nodes) {
      for (const option of node.options || []) {
        if (option.target === id) option.target = null;
        for (const branch of [option.yes, option.no]) {
          if (branch && branch.target === id) branch.target = null;
        }
      }
    }
  }

  function deleteNode() {
    const node = state.model.nodes.find((item) => item.id === state.selectedId);
    if (!node) return;
    if (!confirm(`Удалить узел @${node.id}?`)) return;
    state.model.nodes = state.model.nodes.filter((item) => item.id !== state.selectedId);
    clearReferences(node.id);
    const nodes = currentNodes();
    state.selectedId = nodes.length ? nodes[0].id : null;
    renderNodeList();
    renderNodePane();
    clearError();
  }

  function renderHelpMenu() {
    const menu = $('dialogsEditorHelpMenu');
    if (!menu) return;

    const header = [
      ['@dialog <name>', 'имя диалога'],
      ['@group <group>', 'группа/сайт'],
      ['@color <color>', 'цвет опций'],
      ['@msg_color <color>', 'цвет сообщения'],
      ['@no_options true|false', 'без плашек опций']
    ];
    const actions = Object.values(window.DialogTypes.ACTION_DEFS)
      .map((def) => [def.usage, def.label]);

    const html = ['<li><h6 class="dropdown-header">Шапка</h6></li>'];
    for (const [usage, label] of header) {
      html.push(`<li><span class="dropdown-item-text"><code>${esc(usage)}</code><br><small class="text-muted">${esc(label)}</small></span></li>`);
    }
    html.push('<li><hr class="dropdown-divider"></li>');
    html.push('<li><h6 class="dropdown-header">Теги действий и проверок</h6></li>');
    for (const [usage, label] of actions) {
      html.push(`<li><span class="dropdown-item-text"><code>${esc(usage)}</code><br><small class="text-muted">${esc(label)}</small></span></li>`);
    }
    html.push('<li><hr class="dropdown-divider"></li>');
    html.push('<li><span class="dropdown-item-text small text-muted">Проверка — одна на опцию; нужны обе ветки @yes/@no.</span></li>');
    menu.innerHTML = html.join('');
  }

  function init() {
    if (initialized) return;
    initialized = true;
    populateColors();
    renderHelpMenu();

    modal = new bootstrap.Modal($('dialogsEditorModal'));
    $('dialogsEditorSave').addEventListener('click', save);
    $('dialogsEditorAddNode').addEventListener('click', addNode);
    $('dialogsEditorDeleteNode').addEventListener('click', deleteNode);

    $('dialogsEditorNoOptions').addEventListener('click', () => {
      if (!state) return;
      state.model.noOptions = !state.model.noOptions;
      updateNoOptionsChip();
    });

    for (const id of ['dialogsEditorColor', 'dialogsEditorMsgColor']) {
      $(id).addEventListener('change', () => paintColorChip($(id)));
    }

    const options = $('dialogsEditorOptions');
    options.addEventListener('click', (event) => {
      const add = event.target.closest('.tag-add');
      if (add) {
        addTagRow(add.closest('.tag-list'));
        return;
      }
      const remove = event.target.closest('.tag-remove');
      if (remove) removeTagRow(remove);
    });
    options.addEventListener('input', (event) => {
      if (event.target.matches('.tag-list[data-kind="check"] .tag-input')) {
        updateBranchesVisibility(event.target.closest('.dialogs-option'));
      }
    });
  }

  async function open(item) {
    init();
    clearError();

    let model = item.dialog;
    if (!model) {
      try {
        const raw = await window.electronAPI.readTextFile(item.path);
        const parsed = window.DialogFormat.parse(raw);
        if (!parsed.ok) throw new Error(`строка ${parsed.error.line}: ${parsed.error.message}`);
        model = parsed.model;
      } catch (error) {
        alert(`Не удалось открыть диалог: ${error.message}`);
        return;
      }
    }

    state = {
      item,
      model: clone(model),
      selectedId: null,
      enterRaw: new Map(),
      actionsRaw: new Map(),
      yesRaw: new Map(),
      noRaw: new Map(),
      checkRaw: new Map()
    };

    for (const node of state.model.nodes) ensureNodeShape(node);
    state.model.nodes.sort((a, b) => a.id - b.id);
    state.selectedId = state.model.nodes.length ? state.model.nodes[0].id : null;

    $('dialogsEditorTitle').textContent = `Редактор диалога: ${state.model.name || item.nameNoExt || ''}`;
    fillHeader();
    renderNodeList();
    renderNodePane();
    modal.show();
  }

  window.DialogsEditor = { open };
})();
