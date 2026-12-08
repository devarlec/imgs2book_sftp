(function () {
  const $ = (id) => document.getElementById(id);

  let modal = null;
  let state = null;
  let initialized = false;
  let pendingRollback = null;

  function renderHelpMenu() {
    const menu = $('cmdBlkEditorHelpMenu');
    if (!menu) return;

    const header = [
      ['@repeat true|false', 'repeating/impulse'],
      ['@auto true|false', 'always active/needs redstone'],
      ['@place <строка>', 'установка объекта'],
      ['@cb x y z', 'координаты командного блока'],
      ['@request request_*', 'тег-триггер для tick'],
      ['@desc <текст>', 'описание'],
      ['@site beach', 'сайт'],
      ['@object <name>', 'имя объекта'],
      ['@title <текст>', 'надпись над объектом'],
      ['@facing NORTH|SOUTH|EAST|WEST', 'разворот'],
      ['@opt_color <color>', 'цвет опций'],
      ['@block <blockstate>', 'декор: блок'],
      ['@entity <id>', 'декор: сущность'],
      ['@item <id>', 'декор: предмет'],
      ['@bm_model <name>', 'декор: BetterModel'],
      ['@nbt <snbt>', 'доп. NBT для entity'],
      ['@scale <число>', 'масштаб BM'],
      ['@bm_who <player>', 'онлайн-игрок для BM'],
      ['@load_tag <tag>', 'чистить тег в load'],
      ['@load_score <target> <obj>', 'чистить скор в load']
    ];
    const actions = Object.values(window.CmdBlkTypes.ACTIONS)
      .map((def) => [def.usage, def.label]);

    const html = ['<li><h6 class="dropdown-header">Шапка</h6></li>'];
    for (const [usage, label] of header) {
      html.push(`<li><span class="dropdown-item-text"><code>${esc(usage)}</code><br><small class="text-muted">${esc(label)}</small></span></li>`);
    }
    html.push('<li><hr class="dropdown-divider"></li>');
    html.push('<li><h6 class="dropdown-header">Команда КБ</h6></li>');
    html.push('<li><span class="dropdown-item-text"><code>&lt;function, ns:path&gt;</code><br><small class="text-muted">одна команда командного блока</small></span></li>');
    html.push('<li><hr class="dropdown-divider"></li>');
    html.push('<li><h6 class="dropdown-header">Теги действий сценария</h6></li>');
    for (const [usage, label] of actions) {
      html.push(`<li><span class="dropdown-item-text"><code>${esc(usage)}</code><br><small class="text-muted">${esc(label)}</small></span></li>`);
    }
    html.push('<li><hr class="dropdown-divider"></li>');
    html.push('<li><span class="dropdown-item-text small text-muted">Условия (if score/data/entity) остаются в сценарии-функции, не в тегах.</span></li>');
    menu.innerHTML = html.join('');
  }

  function init() {
    if (initialized) return;
    initialized = true;
    modal = new bootstrap.Modal($('cmdBlkEditorModal'));
    renderHelpMenu();

    $('cmdBlkEditorSave').addEventListener('click', save);
    $('cmdBlkEditorExport').addEventListener('click', exportToServer);
    $('cmdBlkEditorRollback').addEventListener('click', rollback);
    $('cmdBlkRollbackConfirmBtn').addEventListener('click', executeRollback);
    $('cmdBlkRollbackCancelBtn').addEventListener('click', cancelRollback);
    $('cmdBlkEditorPreviewBtn').addEventListener('click', updatePreview);
    $('cmdBlkEditorHasBlock').addEventListener('change', () => {
      syncEnabled();
      updateInstall();
    });
    $('cmdBlkEditorDecorKind').addEventListener('change', () => {
      updateDecorHint();
      updateInstall();
    });
    $('cmdBlkEditorDecorPreset').addEventListener('change', () => {
      const value = $('cmdBlkEditorDecorPreset').value;
      if (!value) return;
      $('cmdBlkEditorDecorKind').value = 'entity';
      $('cmdBlkEditorDecorValue').value = value;
      $('cmdBlkEditorDecorPreset').value = '';
      clearError();
      updateDecorHint();
      updateInstall();
      updateTitles();
    });

    for (const id of ['cmdBlkEditorRepeat', 'cmdBlkEditorAuto', 'cmdBlkEditorCommand', 'cmdBlkEditorPlace', 'cmdBlkEditorCb', 'cmdBlkEditorRequest', 'cmdBlkEditorDesc', 'cmdBlkEditorSite', 'cmdBlkEditorObject', 'cmdBlkEditorObjTitle', 'cmdBlkEditorFacing', 'cmdBlkEditorOptColor', 'cmdBlkEditorDecorValue', 'cmdBlkEditorNbt', 'cmdBlkEditorScale', 'cmdBlkEditorBmWho', 'cmdBlkEditorLoadTags', 'cmdBlkEditorLoadScores']) {
      $(id).addEventListener('input', () => {
        clearError();
        updateInstall();
        updateTitles();
      });
      $(id).addEventListener('change', updateInstall);
    }
  }

  function clearError() {
    const el = $('cmdBlkEditorError');
    el.textContent = '';
    el.classList.add('d-none');
  }

  function showError(message) {
    const el = $('cmdBlkEditorError');
    el.textContent = message;
    el.classList.remove('d-none');
  }

  function syncEnabled() {
    const on = $('cmdBlkEditorHasBlock').checked;
    for (const id of ['cmdBlkEditorRepeat', 'cmdBlkEditorAuto', 'cmdBlkEditorCommand', 'cmdBlkEditorActions']) {
      $(id).disabled = !on;
    }
  }

  function scenarioFileName() {
    const command = $('cmdBlkEditorCommand').value.trim();
    if (!command) return '—';
    try {
      const parsed = window.CmdBlkTypes.parseTagText(command);
      if (parsed.type === 'function') return `${parsed.name.split('/').pop()}.mcfunction`;
    } catch (error) {
      // невалидный тег — показываем прочерк
    }
    return '—';
  }

  function updateTitles() {
    $('cmdBlkEditorFileTitle').textContent = `Предпросмотр cmdblk_${state ? state.name : ''}`;
    $('cmdBlkEditorScenarioTitle').textContent = `Предпросмотр сценария:${scenarioFileName()}`;
  }

  function linesFromTextarea(id) {
    return String($(id).value || '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
  }

  function updateDecorHint() {
    const kind = $('cmdBlkEditorDecorKind').value;
    const hints = {
      none: '',
      block: 'minecraft:campfire[lit=false]',
      entity: 'minecraft:skeleton',
      item: 'minecraft:minecart',
      bm: 'muzzy_l'
    };
    const value = $('cmdBlkEditorDecorValue');
    value.placeholder = hints[kind] || 'blockstate / entity / item / bm_model';
    value.disabled = kind === 'none';
    $('cmdBlkEditorNbt').disabled = kind !== 'entity';
    $('cmdBlkEditorScale').disabled = kind !== 'bm';
    $('cmdBlkEditorBmWho').disabled = kind !== 'bm';
  }

  function modelFromFields() {
    const hasBlock = $('cmdBlkEditorHasBlock').checked;
    const decorKind = $('cmdBlkEditorDecorKind').value;
    const decorValue = $('cmdBlkEditorDecorValue').value.trim();
    const decor = {
      block: decorKind === 'block' ? decorValue : '',
      entity: decorKind === 'entity' ? decorValue : '',
      item: decorKind === 'item' ? decorValue : '',
      bm: decorKind === 'bm' ? decorValue : '',
      nbt: decorKind === 'entity' ? $('cmdBlkEditorNbt').value.trim() : '',
      scale: decorKind === 'bm' ? ($('cmdBlkEditorScale').value.trim() || '1.0') : '1.0',
      who: decorKind === 'bm' ? $('cmdBlkEditorBmWho').value.trim() : ''
    };
    const model = {
      repeat: hasBlock ? $('cmdBlkEditorRepeat').checked : null,
      auto: hasBlock ? $('cmdBlkEditorAuto').checked : null,
      place: $('cmdBlkEditorPlace').value.trim(),
      cb: $('cmdBlkEditorCb').value.trim(),
      request: $('cmdBlkEditorRequest').value.trim(),
      desc: $('cmdBlkEditorDesc').value.trim(),
      site: $('cmdBlkEditorSite').value.trim(),
      object: $('cmdBlkEditorObject').value.trim(),
      title: $('cmdBlkEditorObjTitle').value.trim(),
      facing: $('cmdBlkEditorFacing').value,
      optColor: $('cmdBlkEditorOptColor').value.trim() || 'aqua',
      decor,
      loadTags: linesFromTextarea('cmdBlkEditorLoadTags'),
      loadScores: linesFromTextarea('cmdBlkEditorLoadScores'),
      command: null,
      actions: []
    };

    if (hasBlock) {
      const commandText = $('cmdBlkEditorCommand').value.trim();
      if (!commandText) throw new Error('для командного блока нужна команда <function, ...>');
      const command = window.CmdBlkTypes.parseTagText(commandText);
      if (command.type !== 'function') throw new Error('ожидается <function, ns:path>');
      model.command = command;
    }

    if (hasBlock) {
      const actionLines = $('cmdBlkEditorActions').value
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      for (const line of actionLines) {
        const action = window.CmdBlkTypes.parseTagText(line);
        if (action.type !== 'action') throw new Error('в сценарии ожидается <action, ...>');
        model.actions.push(action);
      }
    }

    return model;
  }

  function validateModel(model) {
    const text = window.CmdBlkTypes.serialize(model);
    const parsed = window.CmdBlkTypes.parse(text);
    if (!parsed.ok) {
      throw new Error(`строка ${parsed.error.line}: ${parsed.error.message}`);
    }
    return text;
  }

  const esc = (value) => String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  function buildInstall(model) {
    let html = '';
    const place = model.place || window.CmdBlkTypes.buildPlaceCommand(model);
    if (place) {
      html += '<div class="cmdblk-install-title">Установка объекта:</div>';
      html += `<div class="cmdblk-install-object">${esc(place)}</div>`;
    }
    if (!model.command) {
      html += '<div class="cmdblk-install-empty">Командный блок не предусмотрен.</div>';
      return html;
    }

    const blockId = model.repeat ? 'minecraft:repeating_command_block' : 'minecraft:command_block';
    const auto = model.auto ? '1b' : '0b';
    const pos = model.cb || '<x> <y-2> <z>';
    const command = model.request
      ? `function sites:tools/actions/tick {request:"${model.request}",action:"${model.command.name}"}`
      : `function ${model.command.name}`;
    html += '<div class="cmdblk-install-title">Установка командного блока (консоль):</div>';
    html += `<div class="cmdblk-install-cb">${esc(`setblock ${pos} ${blockId}{auto:${auto},Command:'${command}'}`)}</div>`;
    html += '<div class="cmdblk-install-title">если блок уже стоит — обновить команду:</div>';
    html += `<div class="cmdblk-install-cb">${esc(`data modify block ${pos} Command set value '${command}'` + '\n' + `data get block ${pos} Command`)}</div>`;
    return html;
  }

  function updateInstall() {
    const el = $('cmdBlkEditorInstall');
    try {
      const model = modelFromFields();
      el.innerHTML = buildInstall(model);
    } catch (error) {
      el.textContent = '—';
    }
  }

  function updatePreview() {
    clearError();
    try {
      const model = modelFromFields();
      const text = validateModel(model);
      $('cmdBlkEditorFilePreview').textContent = text;
      $('cmdBlkEditorScenarioPreview').textContent =
        window.CmdBlkTypes.buildScenarioFunction(model) || '— сценарий не задан —';
      updateInstall();
      updateTitles();
    } catch (error) {
      showError(error.message);
    }
  }

  function trimSlash(value) {
    return String(value || '').replace(/\/+$/, '');
  }

  async function buildLoadObjectsFile() {
    const appDir = await window.electronAPI.getAppDir();
    const dir = `${appDir}/dialogs/cmdblk`;
    let entries = [];
    try {
      entries = await window.electronAPI.readDirectory(dir);
    } catch (error) {
      entries = [];
    }
    const objects = [];
    for (const entry of entries) {
      if (entry.isDirectory) continue;
      const match = /^cmdblk_(.+)\.txt$/.exec(entry.name);
      if (!match) continue;
      let parsedModel = null;
      try {
        const raw = await window.electronAPI.readTextFile(entry.path);
        const parsed = window.CmdBlkTypes.parse(raw);
        if (parsed.ok) parsedModel = parsed.model;
      } catch (error) {
        parsedModel = null;
      }
      if (!parsedModel) continue;
      const hasLoad = (parsedModel.loadTags || []).length > 0
        || (parsedModel.loadScores || []).length > 0;
      if (!hasLoad) continue;
      objects.push(parsedModel.object || match[1]);
    }
    return window.CmdBlkTypes.buildLoadObjectsFunction(objects);
  }

  function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function derivePlaceTarget(place) {
    const match = /function\s+sites:([a-z0-9_]+)\/([a-z0-9_]+)_place\b/.exec(String(place || ''));
    return match ? { site: match[1], object: match[2] } : null;
  }

  async function resolveDialogModel() {
    let dialogModel = state && state.item && state.item.dialog;
    if (dialogModel) return dialogModel;
    if (!state || !state.item || !state.item.path) return null;
    try {
      const raw = await window.electronAPI.readTextFile(state.item.path);
      const parsed = window.DialogFormat.parse(raw);
      return parsed.ok ? parsed.model : null;
    } catch (error) {
      return null;
    }
  }

  function buildRollbackPlan(model, cfg, appDir, dialogModel) {
    let site = String(model.site || '').trim();
    let object = String(model.object || '').trim();
    if (!site || !object) {
      const target = derivePlaceTarget(model.place);
      if (target) {
        site = site || target.site;
        object = object || target.object;
      }
    }
    if (!site || !object) {
      throw new Error('Для отката нужны @site и @object (или @place вида function sites:<site>/<object>_place)');
    }
    if (!/^[a-z0-9_]+$/.test(site) || !/^[a-z0-9_]+$/.test(object)) {
      throw new Error('Для отката @site и @object должны быть строчной латиницей/цифрами/_');
    }

    const functionsPath = trimSlash((cfg && cfg.functionsPath) || '');
    const localFiles = [];
    const remoteFiles = [];

    for (const suffix of ['place', 'build', 'remove']) {
      const fileName = `${object}_${suffix}.mcfunction`;
      localFiles.push(`${appDir}/dialogs/generated/objects/${site}/${fileName}`);
      if (functionsPath) remoteFiles.push(`${functionsPath}/${site}/${fileName}`);
    }

    if (model.command) {
      const scenarioFile = `${model.command.name.split('/').pop()}.mcfunction`;
      localFiles.push(`${appDir}/dialogs/mcfunction/${scenarioFile}`);
      if (functionsPath) remoteFiles.push(`${functionsPath}/tools/actions/scenarios/${scenarioFile}`);
    }

    localFiles.push(`${appDir}/dialogs/generated/load/load_${object}.mcfunction`);
    if (functionsPath) remoteFiles.push(`${functionsPath}/tools/load/load_${object}.mcfunction`);

    if (dialogModel && dialogModel.name) {
      const dialogFile = `dialogue_${dialogModel.name}.mcfunction`;
      localFiles.push(`${appDir}/dialogs/${dialogFile}`);
      const dialogsPath = trimSlash((cfg && cfg.dialogsPath) || '');
      if (dialogsPath) remoteFiles.push(`${dialogsPath}/${dialogFile}`);
    }

    return { site, object, localFiles, remoteFiles };
  }

  async function deleteLocalFile(filePath) {
    try {
      await window.electronAPI.readFileInfo(filePath);
    } catch (error) {
      return { path: filePath, status: 'нет' };
    }
    try {
      await window.electronAPI.deleteItem(filePath);
      return { path: filePath, status: 'удалён' };
    } catch (error) {
      return { path: filePath, status: `ошибка: ${error.message}` };
    }
  }

  async function rollback() {
    clearError();
    let model;
    try {
      model = modelFromFields();
    } catch (error) {
      showError(error.message);
      return;
    }

    if (typeof runWithSftp !== 'function') {
      showError('runWithSftp недоступен');
      return;
    }

    let cfg = null;
    let appDir = '';
    let dialogModel = null;
    let plan = null;
    try {
      cfg = await window.electronAPI.getSftpConfig();
      appDir = await window.electronAPI.getAppDir();
      dialogModel = await resolveDialogModel();
      plan = buildRollbackPlan(model, cfg || {}, appDir, dialogModel);
    } catch (error) {
      showError(error.message);
      return;
    }

    const commandBlockPos = model.cb || '<x> <y-2> <z>';
    const functionsPath = trimSlash((cfg && cfg.functionsPath) || '');
    const loadObjectsRemote = functionsPath
      ? `${functionsPath}/tools/load/load_objects.mcfunction`
      : '';
    const lines = [
      `Откатить объект "${plan.site}/${plan.object}"?`,
      '',
      'Будут удалены (если существуют):',
      ...plan.localFiles.map((filePath) => `локально: ${filePath}`),
      ...plan.remoteFiles.map((filePath) => `сервер: ${filePath}`),
      ...(loadObjectsRemote ? [`сервер (обновится): ${loadObjectsRemote}`] : []),
      '',
      `Строки load_${plan.object} будут убраны из load_objects.mcfunction.`,
      '',
      'Удаление командного блока в мире (консоль):',
      `setblock ${commandBlockPos} air`
    ];
    pendingRollback = { model, cfg, plan, commandBlockPos };
    $('cmdBlkRollbackPlan').textContent = lines.join('\n');
    $('cmdBlkRollbackConfirm').classList.remove('d-none');
    $('cmdBlkEditorRollback').disabled = true;
    $('cmdBlkEditorStatus').textContent = 'Проверь список и подтверди откат.';
    $('cmdBlkRollbackConfirm').scrollIntoView({ block: 'nearest' });
    $('cmdBlkRollbackConfirmBtn').focus();
  }

  function cancelRollback() {
    pendingRollback = null;
    $('cmdBlkRollbackConfirm').classList.add('d-none');
    $('cmdBlkEditorRollback').disabled = false;
    $('cmdBlkEditorStatus').textContent = '';
  }

  async function executeRollback() {
    if (!pendingRollback) return;
    const { model, cfg, plan, commandBlockPos } = pendingRollback;
    pendingRollback = null;
    $('cmdBlkRollbackConfirm').classList.add('d-none');
    $('cmdBlkEditorRollback').disabled = true;

    const report = [];
    $('cmdBlkEditorStatus').textContent = 'Откат: очищаю load-поля...';
    try {
      model.loadTags = [];
      model.loadScores = [];
      const text = validateModel(model);
      await window.electronAPI.writeTextFile(state.path, text);
      $('cmdBlkEditorLoadTags').value = '';
      $('cmdBlkEditorLoadScores').value = '';
      report.push(`load-поля очищены: ${state.path}`);
    } catch (error) {
      showError(error.message);
      $('cmdBlkEditorRollback').disabled = false;
      return;
    }

    $('cmdBlkEditorStatus').textContent = 'Откат: удаляю локальные файлы...';
    for (const filePath of plan.localFiles) {
      const result = await deleteLocalFile(filePath);
      report.push(`${result.status}: ${filePath}`);
    }

    $('cmdBlkEditorStatus').textContent = 'Откат: обновляю load_objects...';
    let loadObjectsLocal = '';
    try {
      let loadObjects = await buildLoadObjectsFile();
      const loadLine = `function sites:tools/load/load_${plan.object}`;
      const loadRe = new RegExp(`^\\s*${escapeRegExp(loadLine)}\\s*$`);
      loadObjects = loadObjects
        .split('\n')
        .filter((row) => !loadRe.test(row))
        .join('\n');
      loadObjectsLocal = await window.electronAPI.saveGeneratedFunction(
        'load', 'load_objects.mcfunction', loadObjects
      );
      report.push(`обновлён локально: ${loadObjectsLocal}`);
    } catch (error) {
      report.push(`ошибка сборки load_objects: ${error.message}`);
    }

    if (!cfg || !cfg.host) {
      report.push('');
      report.push('Удаление командного блока в мире (консоль):');
      report.push(`setblock ${commandBlockPos} air`);
      $('cmdBlkEditorStatus').textContent = report.join('\n');
      showError('SFTP настройки не загружены (config.json)');
      $('cmdBlkEditorRollback').disabled = false;
      return;
    }

    $('cmdBlkEditorStatus').textContent = 'Откат: удаляю файлы на сервере...';
    const done = await runWithSftp(async (liveCfg) => {
      const liveFunctionsPath = trimSlash(liveCfg.functionsPath || functionsPath);

      for (const remotePath of plan.remoteFiles) {
        let exists = false;
        try {
          const stat = await window.electronAPI.sftpStat(remotePath);
          exists = Boolean(stat && stat.exists);
        } catch (error) {
          report.push(`ошибка проверки: ${remotePath} (${error.message})`);
          continue;
        }
        if (!exists) {
          report.push(`нет: ${remotePath}`);
          continue;
        }
        try {
          await window.electronAPI.sftpUnlink(remotePath);
          report.push(`удалён: ${remotePath}`);
        } catch (error) {
          report.push(`ошибка удаления: ${remotePath} (${error.message})`);
        }
      }

      if (loadObjectsLocal && liveFunctionsPath) {
        const loadPath = `${liveFunctionsPath}/tools/load`;
        try {
          await window.electronAPI.sftpMkdir(loadPath);
          await window.electronAPI.sftpUpload(loadObjectsLocal, `${loadPath}/load_objects.mcfunction`);
          report.push(`обновлён: ${loadPath}/load_objects.mcfunction`);
        } catch (error) {
          report.push(`ошибка загрузки load_objects: ${error.message}`);
        }
      }

      return true;
    }, (message) => {
      $('cmdBlkEditorStatus').textContent = message;
    });

    report.push('');
    report.push('Удаление командного блока в мире (консоль):');
    report.push(`setblock ${commandBlockPos} air`);
    $('cmdBlkEditorStatus').textContent = report.join('\n');
    if (done) {
      updateInstall();
      updateTitles();
    }
    $('cmdBlkEditorRollback').disabled = false;
  }

  async function saveLocalFiles(model, text, scenario) {
    const saved = [state.path];
    await window.electronAPI.writeTextFile(state.path, text);

    if (scenario && model.command) {
      const fileName = `${model.command.name.split('/').pop()}.mcfunction`;
      saved.push(await window.electronAPI.saveScenarioFunction(scenario, fileName));
    }

    const site = String(model.site || '').trim();
    const object = String(model.object || '').trim();
    const objectFns = window.CmdBlkTypes.buildObjectFunctions(model);
    if (objectFns && site && object) {
      for (const suffix of ['place', 'build', 'remove']) {
        const fileName = `${object}_${suffix}.mcfunction`;
        const local = await window.electronAPI.saveGeneratedFunction(
          `objects/${site}`, fileName, objectFns[suffix]
        );
        saved.push(local);
      }
    }

    const loadFn = window.CmdBlkTypes.buildLoadFunction(model);
    if (loadFn && object) {
      const local = await window.electronAPI.saveGeneratedFunction(
        'load', `load_${object}.mcfunction`, loadFn
      );
      saved.push(local);
    }

    const loadObjects = await buildLoadObjectsFile();
    saved.push(await window.electronAPI.saveGeneratedFunction(
      'load', 'load_objects.mcfunction', loadObjects
    ));

    return saved;
  }

  async function save() {
    clearError();
    let model;
    let text;
    let scenario = '';
    try {
      model = modelFromFields();
      text = validateModel(model);
      scenario = window.CmdBlkTypes.buildScenarioFunction(model);
    } catch (error) {
      showError(error.message);
      return;
    }

    try {
      const saved = await saveLocalFiles(model, text, scenario);
      $('cmdBlkEditorStatus').textContent = `Сохранено:\n${saved.join('\n')}`;
    } catch (error) {
      showError(error.message);
    }
  }

  async function exportToServer() {
    clearError();
    let model;
    let text;
    let scenario = '';
    try {
      model = modelFromFields();
      text = validateModel(model);
      scenario = window.CmdBlkTypes.buildScenarioFunction(model);
    } catch (error) {
      showError(error.message);
      return;
    }

    if (typeof runWithSftp !== 'function') {
      showError('runWithSftp недоступен');
      return;
    }

    try {
      await window.electronAPI.writeTextFile(state.path, text);
      const result = await runWithSftp(async (cfg) => {
        const functionsPath = trimSlash(cfg.functionsPath);
        if (!functionsPath) throw new Error('Нет sftp.functionsPath в config.json');
        const site = String(model.site || '').trim();
        const object = String(model.object || '').trim();
        const scenariosPath = `${functionsPath}/tools/actions/scenarios`;
        const loadPath = `${functionsPath}/tools/load`;
        await window.electronAPI.sftpMkdir(scenariosPath);
        await window.electronAPI.sftpMkdir(loadPath);

        if (scenario && model.command) {
          const fileName = `${model.command.name.split('/').pop()}.mcfunction`;
          const local = await window.electronAPI.saveScenarioFunction(scenario, fileName);
          await window.electronAPI.sftpUpload(local, `${scenariosPath}/${fileName}`);
        }

        const objectFns = window.CmdBlkTypes.buildObjectFunctions(model);
        if (objectFns && site && object) {
          const sitePath = `${functionsPath}/${site}`;
          await window.electronAPI.sftpMkdir(sitePath);
          for (const suffix of ['place', 'build', 'remove']) {
            const fileName = `${object}_${suffix}.mcfunction`;
            const local = await window.electronAPI.saveGeneratedFunction(
              `objects/${site}`, fileName, objectFns[suffix]
            );
            await window.electronAPI.sftpUpload(local, `${sitePath}/${fileName}`);
          }
        }

        const loadFn = window.CmdBlkTypes.buildLoadFunction(model);
        if (loadFn && object) {
          const fileName = `load_${object}.mcfunction`;
          const local = await window.electronAPI.saveGeneratedFunction('load', fileName, loadFn);
          await window.electronAPI.sftpUpload(local, `${loadPath}/${fileName}`);
        }

        const loadObjects = await buildLoadObjectsFile();
        const loadObjectsLocal = await window.electronAPI.saveGeneratedFunction(
          'load', 'load_objects.mcfunction', loadObjects
        );
        await window.electronAPI.sftpUpload(loadObjectsLocal, `${loadPath}/load_objects.mcfunction`);

        let dialogModel = state.item && state.item.dialog;
        if (!dialogModel) {
          try {
            const raw = await window.electronAPI.readTextFile(state.item.path);
            const parsed = window.DialogFormat.parse(raw);
            if (parsed.ok) dialogModel = parsed.model;
          } catch (error) {
            dialogModel = null;
          }
        }
        if (dialogModel && cfg.dialogsPath) {
          const dialogName = `dialogue_${dialogModel.name}.mcfunction`;
          const dialogFn = window.DialogsExport.buildDialogueFunction(dialogModel);
          const local = await window.electronAPI.saveDialogFunction(dialogFn, dialogName);
          const dialogsPath = trimSlash(cfg.dialogsPath);
          await window.electronAPI.sftpMkdir(dialogsPath);
          await window.electronAPI.sftpUpload(local, `${dialogsPath}/${dialogName}`);
        }
        return true;
      }, (message) => {
        $('cmdBlkEditorStatus').textContent = message;
      });

      if (result) {
        $('cmdBlkEditorStatus').textContent = 'Экспорт на сервер выполнен';
      }
    } catch (error) {
      showError(error.message);
    }
  }

  async function open(item) {
    init();
    clearError();
    pendingRollback = null;
    $('cmdBlkRollbackConfirm').classList.add('d-none');
    $('cmdBlkEditorRollback').disabled = false;
    $('cmdBlkEditorStatus').textContent = '';
    $('cmdBlkEditorFilePreview').textContent = '';
    $('cmdBlkEditorScenarioPreview').textContent = '';

    const name = (item.dialog && item.dialog.name) || item.nameNoExt ||
      (item.path.split('/').pop() || '').replace(/\.txt$/, '');
    const slash = item.path.lastIndexOf('/');
    const dir = slash >= 0 ? item.path.slice(0, slash) : '';
    const path = `${dir}/cmdblk/cmdblk_${name}.txt`;

    let model = window.CmdBlkTypes.emptyModel();
    let raw = null;
    try {
      raw = await window.electronAPI.readTextFile(path);
    } catch (error) {
      // файла ещё нет — начинаем с пустого шаблона
    }
    if (raw != null) {
      const parsed = window.CmdBlkTypes.parse(raw);
      if (!parsed.ok) {
        alert(`Ошибка в ${path}:\nстрока ${parsed.error.line}: ${parsed.error.message}`);
        return;
      }
      model = parsed.model;
    }

    state = { item, name, path };

    const hasBlock = model.repeat != null || Boolean(model.command);
    $('cmdBlkEditorTitle').textContent = `Объект и командный блок: ${name}`;
    $('cmdBlkEditorHasBlock').checked = hasBlock;
    $('cmdBlkEditorRepeat').checked = model.repeat === true;
    $('cmdBlkEditorAuto').checked = model.auto === true;
    $('cmdBlkEditorPlace').value = model.place || '';
    $('cmdBlkEditorCb').value = model.cb || '';
    $('cmdBlkEditorRequest').value = model.request || '';
    $('cmdBlkEditorDesc').value = model.desc || '';
    $('cmdBlkEditorSite').value = model.site || (item.dialog && item.dialog.group) || '';
    $('cmdBlkEditorObject').value = model.object || (item.dialog && item.dialog.name) || name;
    $('cmdBlkEditorObjTitle').value = model.title || '';
    $('cmdBlkEditorFacing').value = model.facing || 'NORTH';
    $('cmdBlkEditorOptColor').value = model.optColor || (item.dialog && item.dialog.color) || 'aqua';

    const decor = model.decor || {};
    let decorKind = 'none';
    let decorValue = '';
    if (decor.block) { decorKind = 'block'; decorValue = decor.block; }
    else if (decor.entity) { decorKind = 'entity'; decorValue = decor.entity; }
    else if (decor.item) { decorKind = 'item'; decorValue = decor.item; }
    else if (decor.bm) { decorKind = 'bm'; decorValue = decor.bm; }
    $('cmdBlkEditorDecorKind').value = decorKind;
    $('cmdBlkEditorDecorValue').value = decorValue;
    const presetValues = Array.from($('cmdBlkEditorDecorPreset').options)
      .map((option) => option.value)
      .filter(Boolean);
    $('cmdBlkEditorDecorPreset').value = presetValues.includes(decorValue) ? decorValue : '';
    $('cmdBlkEditorNbt').value = decor.nbt || '';
    $('cmdBlkEditorScale').value = decor.scale || '1.0';
    $('cmdBlkEditorBmWho').value = decor.who || '';
    $('cmdBlkEditorLoadTags').value = (model.loadTags || []).join('\n');
    $('cmdBlkEditorLoadScores').value = (model.loadScores || []).join('\n');

    $('cmdBlkEditorCommand').value = model.command ? window.CmdBlkTypes.toTag(model.command) : '';
    $('cmdBlkEditorActions').value = (model.actions || []).map(window.CmdBlkTypes.toTag).join('\n');

    updateDecorHint();
    syncEnabled();
    updateInstall();
    updateTitles();
    modal.show();
  }

  window.CmdBlkEditor = { open };
})();
