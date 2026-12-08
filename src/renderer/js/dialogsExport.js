(function () {
  const TALKER_EXIT = 'sites:tools/talker/talker_exit';
  const TALKER_RENDER = 'sites:tools/talker/talker_render';
  const TALKER_MP3 = 'sites:tools/talker/talker_mp3_start';
  const BMA_PLAY = 'sites:tools/bma/bma_play';

  function snbtString(value) {
    const text = String(value == null ? '' : value);
    return `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  }

  function jsonComponentSnbt(component) {
    return snbtString(JSON.stringify(component));
  }

  function emit(lines, condition, command, macro) {
    const prefix = macro ? '$' : '';
    lines.push(condition
      ? `${prefix}execute if ${condition} run ${command}`
      : `${prefix}${command}`);
  }

  function emitWith(lines, condition, extra, command, macro) {
    const combined = [condition, extra].filter(Boolean).join(' ');
    emit(lines, combined, command, macro);
  }

  function emitStoreScore(lines, condition, objective, command) {
    if (condition) {
      lines.push(`execute if ${condition} store result score @s ${objective} run ${command}`);
    } else {
      lines.push(`execute store result score @s ${objective} run ${command}`);
    }
  }

  function renderValue(node, model) {
    const labels = [1, 2, 3, 4].map((n) => {
      if (model.noOptions) return '';
      const option = (node.options || []).find((item) => item.n === n);
      return option ? (option.label || '') : '';
    });
    const component = { text: node.text || '', color: model.msgColor || 'yellow' };
    return `{line:${jsonComponentSnbt(component)},o1:${snbtString(labels[0])},o2:${snbtString(labels[1])},o3:${snbtString(labels[2])},o4:${snbtString(labels[3])}}`;
  }

  function emitRender(lines, node, model, condition) {
    emit(lines, condition, `data modify storage sites:talker render set value ${renderValue(node, model)}`, false);
  }

  function withCustomName(item, component) {
    const name = `custom_name=${snbtString(JSON.stringify(component))}`;
    const index = item.indexOf('[');
    if (index < 0) return `${item}[${name}]`;
    return `${item.slice(0, index + 1)}${name},${item.slice(index + 1)}`;
  }

  function giveCommand(action) {
    let item = window.DialogTypes.itemSpec(action.alias);
    if (action.customName != null) {
      const component = { text: String(action.customName), italic: false };
      if (action.customColor) component.color = action.customColor;
      item = withCustomName(item, component);
    }
    const count = Number(action.count || 1);
    return count > 1 ? `give @s ${item} ${count}` : `give @s ${item}`;
  }

  function takeCommands(lines, action, condition) {
    const item = window.DialogTypes.itemPredicate(action.alias);
    const count = Number(action.count || 1);
    emit(lines, condition, 'scoreboard players set @s talker_take 0', false);
    emitStoreScore(lines, condition, 'talker_take', `clear @s ${item} 0`);
    emitWith(lines, condition, `if score @s talker_take matches ${count}..`, `clear @s ${item} ${count}`, false);
  }

  function emitAction(lines, action, condition) {
    switch (action.type) {
      case 'play': {
        emit(lines, condition, 'data modify storage sites:talker audio set from storage sites:talker registry."$(uid)"', true);
        emit(lines, condition, `data modify storage sites:talker audio.file set value ${snbtString(action.file)}`, false);
        emit(lines, condition, `function ${TALKER_MP3} with storage sites:talker audio`, false);
        return false;
      }
      case 'animation': {
        const tag = `talker_${action.object}_model`;
        emit(lines, condition, `function ${BMA_PLAY} {tag:${snbtString(tag)},animation:${snbtString(action.animation)}}`, false);
        return false;
      }
      case 'gramophone_play': {
        emit(lines, condition, `function sites:tools/gramophone/gramophone_play_file {file:${snbtString(action.file)}}`, false);
        return false;
      }
      case 'gramophone_stop': {
        emit(lines, condition, 'function sites:tools/gramophone/gramophone_stop_nearest', false);
        return false;
      }
      case 'give': {
        emit(lines, condition, giveCommand(action), false);
        return false;
      }
      case 'take': {
        takeCommands(lines, action, condition);
        return false;
      }
      case 'tag_add':
      case 'tag_remove': {
        const op = action.type === 'tag_add' ? 'add' : 'remove';
        emit(
          lines,
          condition,
          `tag @e[type=interaction,tag=talker_talk,scores={talker_uid=$(uid)}] ${op} ${action.tag}`,
          true
        );
        return false;
      }
      case 'close_options': {
        emit(lines, condition, 'kill @e[type=interaction,tag=talker_dev_$(uid),tag=talker_opt]', true);
        emit(lines, condition, 'kill @e[type=text_display,tag=talker_dev_$(uid),tag=talker_opt_txt]', true);
        return false;
      }
      case 'schedule': {
        emit(lines, condition, `schedule function ${action.function} ${action.delay} replace`, false);
        return false;
      }
      case 'call': {
        const storage = action.storage ? ` with storage ${action.storage}` : '';
        emit(lines, condition, `function ${action.function}${storage}`, false);
        return false;
      }
      case 'exit': {
        emit(lines, condition, `function ${TALKER_EXIT} {uid:$(uid)}`, true);
        emit(lines, condition, 'return 0', false);
        return true;
      }
      default:
        throw new Error(`неизвестное действие: ${action.type}`);
    }
  }

  function emitActions(lines, actions, condition) {
    for (const action of actions || []) {
      if (window.DialogTypes.isCheckAction(action)) throw new Error('check не может быть обычным действием');
      if (emitAction(lines, action, condition)) return true;
    }
    return false;
  }

  function emitTransition(lines, targetId, model, condition) {
    const target = model.nodes.find((node) => node.id === targetId);
    if (!target) throw new Error(`нет узла @${targetId}`);
    emit(lines, condition, `scoreboard players set @e[type=interaction,tag=talker_talk,scores={talker_uid=$(uid)}] talker_stage ${targetId}`, true);
    const exited = emitActions(lines, target.enter, condition);
    if (!exited) emitRender(lines, target, model, condition);
  }

  function emitBranch(lines, branch, condition, currentNode, model) {
    if (!branch) return;
    const exited = emitActions(lines, branch.actions, condition);
    if (exited) return;
    if (branch.target != null) {
      emitTransition(lines, branch.target, model, condition);
    } else {
      emitRender(lines, currentNode, model, condition);
    }
  }

  function checkCompute(lines, check, base) {
    if (check.type === 'check_variant') {
      lines.push(`$execute if ${base} store result score #norton_variant beach run data get storage sites:talker registry."$(uid)".variant`);
      return;
    }
    const item = window.DialogTypes.itemPredicate(check.alias);
    emit(lines, base, 'scoreboard players set @s talker_tmp 0', false);
    emitStoreScore(lines, base, 'talker_tmp', `clear @s ${item} 0`);
  }

  function checkPositive(check, base, optionN) {
    if (check.type === 'check_variant') {
      return `${base} if score #norton_variant beach matches ${optionN}`;
    }
    const count = Number(check.count);
    if (check.exact) return `${base} if score @s talker_tmp matches ${count}`;
    return `${base} if score @s talker_tmp matches ${count}..`;
  }

  function checkNegative(check, base, optionN) {
    if (check.type === 'check_variant') {
      return `${base} unless score #norton_variant beach matches ${optionN}`;
    }
    const count = Number(check.count);
    if (check.exact) return `${base} unless score @s talker_tmp matches ${count}`;
    if (count <= 0) return null;
    return `${base} if score @s talker_tmp matches ..${count - 1}`;
  }

  function buildDialogueFunction(model) {
    const lines = [
      '# Сгенерировано Prepare_class (Dialogs)',
      `# dialogue_${model.name}`,
      'data remove storage sites:talker render'
    ];

    if (model.noOptions) {
      lines.push('$kill @e[type=interaction,tag=talker_dev_$(uid),tag=talker_opt]');
      lines.push('$kill @e[type=text_display,tag=talker_dev_$(uid),tag=talker_opt_txt]');
    }

    for (const node of model.nodes) {
      const openBase = `data storage sites:talker ctx{stage:${node.id},opt:0}`;
      const openExited = emitActions(lines, node.enter, openBase);
      if (!openExited) emitRender(lines, node, model, openBase);

      if (model.noOptions) continue;

      for (const option of node.options || []) {
        const hasAction = (option.actions || []).length > 0;
        const hasCheck = Boolean(option.check);
        const hasTarget = option.target != null;
        const hasLabelOnly = !hasAction && !hasCheck && !hasTarget;
        if (hasLabelOnly) continue;

        const base = `data storage sites:talker ctx{stage:${node.id},opt:${option.n}}`;
        const exitedBefore = emitActions(lines, option.actions, base);
        if (exitedBefore) continue;

        if (hasCheck) {
          checkCompute(lines, option.check, base);
          emitBranch(lines, option.yes, checkPositive(option.check, base, option.n), node, model);
          const negative = checkNegative(option.check, base, option.n);
          if (negative) emitBranch(lines, option.no, negative, node, model);
          continue;
        }

        if (hasTarget) {
          emitTransition(lines, option.target, model, base);
        } else {
          emitRender(lines, node, model, base);
        }
      }

      // клик по опции без действий/перехода — оставить текущий узел на экране.
      // Важно: только для «пустых» опций, иначе fallback перетирает render
      // перехода (ctx.stage ещё старый в этом же вызове).
      for (const option of node.options || []) {
        const hasAction = (option.actions || []).length > 0;
        const hasCheck = Boolean(option.check);
        const hasTarget = option.target != null;
        if (hasAction || hasCheck || hasTarget) continue;
        emitRender(lines, node, model, `data storage sites:talker ctx{stage:${node.id},opt:${option.n}}`);
      }
    }

    lines.push('execute if data storage sites:talker render.line run data modify storage sites:talker render.uid set from storage sites:talker ctx.uid');
    lines.push('execute if data storage sites:talker render.line run data modify storage sites:talker render.name set from storage sites:talker ctx.name');
    lines.push(`execute if data storage sites:talker render.line run data modify storage sites:talker render.opt_color set value ${snbtString(model.color || 'aqua')}`);
    lines.push('$execute if data storage sites:talker render.line if data storage sites:talker registry."$(uid)".opt_color run data modify storage sites:talker render.opt_color set from storage sites:talker registry."$(uid)".opt_color');
    lines.push(`execute if data storage sites:talker render.line run function ${TALKER_RENDER} with storage sites:talker render`);

    return `${lines.join('\n')}\n`;
  }

  async function loadAndParse(item) {
    const raw = await window.electronAPI.readTextFile(item.path);
    const parsed = window.DialogFormat.parse(raw);
    if (!parsed.ok) {
      throw new Error(`${item.name}: строка ${parsed.error.line}: ${parsed.error.message}`);
    }
    return parsed.model;
  }

  async function exportDialogs(items, { setStatus }) {
    if (!items || items.length === 0) {
      alert('📭 Список диалогов пуст');
      return;
    }

    const result = await runWithSftp(async (cfg) => {
      if (!cfg.dialogsPath) throw new Error('Нет dialogsPath в config.json (sftp)');

      const seen = new Set();
      const generated = [];

      for (const item of items) {
        setStatus(`📝 ${item.name}: разбор...`, true);
        const model = await loadAndParse(item);
        if (!model.name) throw new Error(`${item.name}: нет @dialog <name>`);
        if (!model.nodes || model.nodes.length === 0) throw new Error(`${item.name}: нет узлов`);
        if (seen.has(model.name)) throw new Error(`диалог @${model.name} уже есть в списке`);
        seen.add(model.name);

        const content = buildDialogueFunction(model);
        const fileName = `dialogue_${model.name}.mcfunction`;
        setStatus(`📝 ${fileName}: сохранение...`, true);
        const localPath = await window.electronAPI.saveDialogFunction(content, fileName);
        generated.push({ localPath, fileName });
      }

      const base = String(cfg.dialogsPath).replace(/\/+$/, '');
      await window.electronAPI.sftpMkdir(base);

      for (const item of generated) {
        setStatus(`📤 ${item.fileName}`, true);
        await window.electronAPI.sftpUpload(item.localPath, `${base}/${item.fileName}`);
      }

      return generated.length;
    }, setStatus);

    if (result != null) {
      setStatus(`✅ Отправлено диалогов: ${result}`, true);
    }
  }

  window.DialogsExport = {
    buildDialogueFunction,
    exportDialogs
  };
})();
