(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (value) => String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  const COLOR_CSS = {
    black: '#000000', dark_blue: '#0000AA', dark_green: '#00AA00', dark_aqua: '#00AAAA',
    dark_red: '#AA0000', dark_purple: '#AA00AA', gold: '#FFAA00', gray: '#AAAAAA',
    dark_gray: '#555555', blue: '#5555FF', green: '#55FF55', aqua: '#55FFFF',
    red: '#FF5555', light_purple: '#FF55FF', yellow: '#FFFF55', white: '#FFFFFF'
  };

  let modal = null;
  let state = null;
  let initialized = false;

  function colorCss(name) {
    return COLOR_CSS[String(name || '').toLowerCase()] || '#FFFFFF';
  }

  function actionText(action) {
    if (!action) return '';
    switch (action.type) {
      case 'play':
        return `🔊 ${action.file}`;
      case 'animation':
        return `🎞 ${action.object}: ${action.animation}`;
      case 'gramophone_play':
        return `🎵 ${action.file}`;
      case 'gramophone_stop':
        return '⏹ граммофон';
      case 'give': {
        let text = `🎁 ${action.alias} ×${action.count || 1}`;
        if (action.customName != null) {
          text += ` «${action.customName}»`;
          if (action.customColor) text += ` (${action.customColor})`;
        }
        return text;
      }
      case 'take':
        return `🗑 ${action.alias} ×${action.count || 1}`;
      case 'check':
        return `✔ ${action.alias} ${action.exact ? '=' : '≥'}${action.count}`;
      case 'check_variant':
        return '✔ вариант Norton';
      case 'close_options':
        return '✖ плашки опций';
      case 'schedule':
        return `⏱ ${action.function} ${action.delay}`;
      case 'call':
        return `→ ${action.function}${action.storage ? ' with ' + action.storage : ''}`;
      case 'tag_add':
        return `🏷 +${action.tag}`;
      case 'tag_remove':
        return `🏷 -${action.tag}`;
      case 'exit':
        return '🚪 выход';
      default:
        return action.type;
    }
  }

  function branchText(branch) {
    if (!branch) return '—';
    const parts = (branch.actions || []).map(actionText).filter(Boolean);
    if (branch.target != null) parts.push(`→ @${branch.target}`);
    return parts.length ? parts.join(' · ') : '—';
  }

  function showError(message) {
    const el = $('dialogsPreviewError');
    el.textContent = message || '';
    el.classList.toggle('d-none', !message);
  }

  function currentNode() {
    return state.model.nodes.find((node) => node.id === state.selectedId);
  }

  function renderNodeList() {
    const list = $('dialogsPreviewNodeList');
    const nodes = state.model.nodes.slice().sort((a, b) => a.id - b.id);
    if (!nodes.length) {
      list.innerHTML = '<div class="text-muted small p-2">Нет узлов</div>';
      return;
    }
    list.innerHTML = nodes.map((node) => {
      const first = String(node.text || '').split('\n')[0] || '(пусто)';
      const active = node.id === state.selectedId ? ' active' : '';
      return `<button type="button" class="list-group-item list-group-item-action py-1${active}" data-id="${node.id}">
        <span class="badge bg-secondary me-1">@${node.id}</span><span class="dialog-node-text">${esc(first.slice(0, 42))}</span>
      </button>`;
    }).join('');

    list.querySelectorAll('[data-id]').forEach((button) => {
      button.addEventListener('click', () => selectNode(Number(button.dataset.id)));
    });
  }

  function optionCard(option, model) {
    const label = option.label || '(пусто)';
    const isCheck = Boolean(option.check);
    const target = option.target != null ? `→ @${option.target}` : (isCheck ? 'ветки @yes/@no' : '— без перехода');
    const actions = (option.actions || []).map((action) => esc(actionText(action))).join('<br>');
    const checkLine = option.check ? `<div style="color:#DCDCAA; font-size:12px;">${esc(actionText(option.check))}</div>` : '';
    const yesLine = isCheck ? `<div style="color:#C586C0; font-size:12px;">@yes: ${esc(branchText(option.yes))}</div>` : '';
    const noLine = isCheck ? `<div style="color:#C586C0; font-size:12px;">@no: ${esc(branchText(option.no))}</div>` : '';
    const actionsLine = actions ? `<div style="color:#9CDCFE; font-size:12px; font-family:monospace;">${actions}</div>` : '';
    const clickable = option.target != null && !isCheck;
    const cursor = clickable ? 'cursor:pointer;' : '';

    return `<div class="dialogs-preview-option border rounded p-2 mb-2"
      data-target="${option.target != null ? option.target : ''}" data-check="${isCheck ? '1' : '0'}"
      style="background:#1b1b1b; border-color:#3a3a3a !important; color:#ddd; ${cursor}">
      <div class="d-flex justify-content-between align-items-start gap-2">
        <span style="color:${colorCss(model.color)}; font-weight:600;">${option.n}. ${esc(label)}</span>
        <span style="color:#888; font-size:12px; white-space:nowrap;">${esc(target)}</span>
      </div>
      ${actionsLine}
      ${checkLine}
      ${yesLine}
      ${noLine}
    </div>`;
  }

  function render() {
    clearErrorSafe();
    const model = state.model;
    const node = currentNode();

    if (!node) {
      $('dialogsPreviewMessage').textContent = model.nodes.length ? 'Выберите узел' : 'Диалог пуст';
      $('dialogsPreviewMessage').style.color = '#888';
      $('dialogsPreviewOptions').innerHTML = '';
      renderNodeList();
      return;
    }

    const enter = (node.enter || []).map((action) => actionText(action)).join(' · ');
    const message = $('dialogsPreviewMessage');
    message.innerHTML = esc(node.text || '(пусто)') +
      (enter ? `<div style="margin-top:8px; opacity:.9;">${esc(enter)}</div>` : '');
    message.style.color = colorCss(model.msgColor);

    const note = model.noOptions
      ? '<div class="text-warning small mb-2">⚠ @no_options: плашки опций в игре не показываются</div>'
      : '';

    const container = $('dialogsPreviewOptions');
    container.innerHTML = note + node.options
      .slice()
      .sort((a, b) => a.n - b.n)
      .map((option) => optionCard(option, model))
      .join('');

    if (model.noOptions) {
      container.querySelectorAll('.dialogs-preview-option').forEach((card) => {
        card.style.opacity = '0.55';
      });
    }

    renderNodeList();
  }

  function clearErrorSafe() {
    showError('');
  }

  function selectNode(id) {
    state.selectedId = id;
    render();
  }

  function init() {
    if (initialized) return;
    initialized = true;
    modal = new bootstrap.Modal($('dialogsPreviewModal'));

    $('dialogsPreviewOptions').addEventListener('click', (event) => {
      const card = event.target.closest('.dialogs-preview-option');
      if (!card) return;
      if (card.dataset.check === '1') return;
      if (card.dataset.target !== '') selectNode(Number(card.dataset.target));
    });
  }

  async function open(item) {
    let raw;
    try {
      raw = await window.electronAPI.readTextFile(item.path);
    } catch (error) {
      alert(`Не удалось прочитать файл: ${error.message}`);
      return;
    }

    const parsed = window.DialogFormat.parse(raw);
    if (!parsed.ok) {
      alert(`Ошибка парсера\nстрока ${parsed.error.line}: ${parsed.error.message}`);
      return;
    }

    init();
    state = {
      item,
      model: parsed.model,
      selectedId: parsed.model.nodes.length ? parsed.model.nodes[0].id : null
    };

    $('dialogsPreviewTitle').textContent = `Превью: ${parsed.model.name || item.nameNoExt || ''}`;
    render();
    modal.show();
  }

  window.DialogsPreview = { open };
})();
