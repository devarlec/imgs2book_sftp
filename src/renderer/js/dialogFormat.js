(function () {
  const DEFAULT_COLOR = 'aqua';
  const DEFAULT_MSG_COLOR = 'yellow';
  const NAME_RE = /^[a-z0-9_-]+$/;

  function emptyModel(name) {
    return {
      name: name || '',
      group: '',
      color: DEFAULT_COLOR,
      msgColor: DEFAULT_MSG_COLOR,
      noOptions: false,
      nodes: []
    };
  }

  function emptyNode(id) {
    return {
      id,
      text: '',
      enter: [],
      options: []
    };
  }

  function emptyOption(n) {
    return {
      n,
      label: '',
      target: null,
      actions: [],
      check: null,
      yes: null,
      no: null
    };
  }

  function splitParams(inner) {
    const result = [];
    let current = '';
    let quote = false;
    let escaped = false;

    for (let i = 0; i < inner.length; i += 1) {
      const ch = inner[i];
      if (escaped) {
        current += ch;
        escaped = false;
        continue;
      }
      if (ch === '\\' && quote) {
        current += ch;
        escaped = true;
        continue;
      }
      if (ch === '"') {
        quote = !quote;
        current += ch;
        continue;
      }
      if (ch === ',' && !quote) {
        result.push(current.trim());
        current = '';
        continue;
      }
      current += ch;
    }

    if (quote) throw new Error('незакрытая кавычка в теге');
    result.push(current.trim());
    return result;
  }

  function unquote(value) {
    let text = String(value == null ? '' : value).trim();
    if (text.length >= 2 && text[0] === '"' && text[text.length - 1] === '"') {
      text = text.slice(1, -1);
      text = text.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    }
    return text;
  }

  function readTagToken(text, start) {
    let quote = false;
    let escaped = false;
    for (let i = start + 1; i < text.length; i += 1) {
      const ch = text[i];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === '\\' && quote) {
        escaped = true;
        continue;
      }
      if (ch === '"') {
        quote = !quote;
        continue;
      }
      if (ch === '>' && !quote) {
        return { token: text.slice(start, i + 1), next: i + 1 };
      }
    }
    throw new Error('незакрытый тег <...>');
  }

  function parseTagText(text) {
    const trimmed = text.trim();
    if (!trimmed.startsWith('<') || !trimmed.endsWith('>')) {
      throw new Error('тег должен быть вида <tag, ...>');
    }
    const inner = trimmed.slice(1, -1);
    const parts = splitParams(inner);
    const tag = parts.shift();
    if (!tag) throw new Error('пустое имя тега');
    const parsed = window.DialogTypes.parseTag(tag, parts.map(unquote));
    if (!parsed.ok) throw new Error(parsed.error);
    return parsed.action;
  }

  function parseBranch(text) {
    const actions = [];
    let target = null;
    let i = 0;

    while (i < text.length) {
      while (i < text.length && /\s/.test(text[i])) i += 1;
      if (i >= text.length) break;

      if (text[i] === '<') {
        const token = readTagToken(text, i);
        const action = parseTagText(token.token);
        if (window.DialogTypes.isCheckAction(action)) throw new Error('проверка внутри @yes/@no не поддерживается');
        actions.push(action);
        i = token.next;
        continue;
      }

      if (text.startsWith('->', i)) {
        const match = /^->\s*@(\d+)/.exec(text.slice(i));
        if (!match) throw new Error('ожидается -> @N');
        if (target != null) throw new Error('в ветке можно указать только одну цель');
        target = Number(match[1]);
        i += match[0].length;
        continue;
      }

      throw new Error(`лишний текст в ветке: ${text.slice(i)}`);
    }

    return { actions, target };
  }

  function branchToText(branch) {
    const parts = (branch && branch.actions ? branch.actions : []).map((action) => window.DialogTypes.toTag(action));
    if (branch && branch.target != null) parts.push(`-> @${branch.target}`);
    return parts.join(' ');
  }

  function optionIsEmpty(option) {
    return !option.label &&
      option.target == null &&
      (!option.actions || option.actions.length === 0) &&
      !option.check &&
      !option.yes &&
      !option.no;
  }

  function parse(text) {
    const source = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
    const lines = source.split('\n');
    const hasContent = lines.some((line) => line.trim().length > 0);

    const model = emptyModel('');
    let headerSeen = false;
    let current = null;
    let currentOption = null;
    let nodeStarted = false;
    const nodes = new Map();

    const fail = (line, message) => ({ ok: false, error: { line, message } });

    const finishOption = () => {
      if (!currentOption) return;
      current._options.push(currentOption);
      currentOption = null;
    };

    const finishNode = () => {
      finishOption();
      if (!current) return;
      current.text = current._text.join('\n');
      const byNumber = new Map();
      for (const option of current._options) byNumber.set(option.n, option);
      current.options = [];
      for (let n = 1; n <= 4; n += 1) {
        current.options.push(byNumber.get(n) || emptyOption(n));
      }
      delete current._text;
      delete current._options;
      model.nodes.push(current);
      current = null;
    };

    for (let index = 0; index < lines.length; index += 1) {
      const lineNo = index + 1;
      const line = lines[index].trim();
      if (!line) continue;

      const nodeMatch = /^@(\d+)$/.exec(line);
      if (nodeMatch) {
        finishNode();
        const id = Number(nodeMatch[1]);
        if (nodes.has(id)) return fail(lineNo, `узел @${id} уже существует`);
        current = emptyNode(id);
        current._text = [];
        current._options = [];
        nodes.set(id, current);
        nodeStarted = true;
        headerSeen = true;
        continue;
      }

      const optionMatch = /^@opt([1-4])(?:\s*->\s*@(\d+))?$/.exec(line);
      if (optionMatch) {
        if (!current) return fail(lineNo, '@opt вне узла');
        finishOption();
        const n = Number(optionMatch[1]);
        if (current._options.some((option) => option.n === n)) {
          return fail(lineNo, `опция @opt${n} уже есть в узле @${current.id}`);
        }
        currentOption = emptyOption(n);
        currentOption._line = lineNo;
        if (optionMatch[2] != null) currentOption.target = Number(optionMatch[2]);
        continue;
      }

      const branchMatch = /^@(yes|no):(.*)$/.exec(line);
      if (branchMatch) {
        if (!currentOption) return fail(lineNo, `@${branchMatch[1]} вне опции`);
        if (!currentOption.check) return fail(lineNo, `@${branchMatch[1]} должен идти после <check, ...>`);
        const key = branchMatch[1];
        if (currentOption[key]) return fail(lineNo, `@${key} уже задан`);
        try {
          currentOption[key] = parseBranch(branchMatch[2].trim());
        } catch (error) {
          return fail(lineNo, error.message);
        }
        continue;
      }

      if (line.startsWith('@')) {
        if (nodeStarted) return fail(lineNo, 'директивы шапки должны быть до узлов');
        const headerMatch = /^@([a-zA-Z_]+)(?:\s+(.*))?$/.exec(line);
        if (!headerMatch) return fail(lineNo, `неизвестная директива: ${line}`);
        const key = headerMatch[1];
        const value = (headerMatch[2] || '').trim();
        if (key === 'dialog') {
          if (!value) return fail(lineNo, '@dialog без имени');
          model.name = value;
        } else if (key === 'group') {
          model.group = value;
        } else if (key === 'color') {
          if (!window.DialogTypes.isColor(value)) return fail(lineNo, `некорректный @color: ${value}`);
          model.color = value.toLowerCase();
        } else if (key === 'msg_color') {
          if (!window.DialogTypes.isColor(value)) return fail(lineNo, `некорректный @msg_color: ${value}`);
          model.msgColor = value.toLowerCase();
        } else if (key === 'no_options') {
          const normalized = value.toLowerCase();
          if (normalized !== 'true' && normalized !== 'false') {
            return fail(lineNo, '@no_options: ожидается true или false');
          }
          model.noOptions = normalized === 'true';
        } else {
          return fail(lineNo, `неизвестная директива: @${key}`);
        }
        headerSeen = true;
        continue;
      }

      if (line.startsWith('<')) {
        let action;
        try {
          action = parseTagText(line);
        } catch (error) {
          return fail(lineNo, error.message);
        }
        if (currentOption) {
          if (window.DialogTypes.isCheckAction(action)) {
            if (currentOption.check) return fail(lineNo, 'у опции может быть только одна проверка');
            currentOption.check = action;
          } else {
            currentOption.actions.push(action);
          }
        } else if (current) {
          if (window.DialogTypes.isCheckAction(action)) return fail(lineNo, '<check, ...> допустим только внутри @opt');
          current.enter.push(action);
        } else {
          return fail(lineNo, 'тег вне узла');
        }
        continue;
      }

      if (line.startsWith('-')) {
        let content = line.slice(1);
        if (content.startsWith(' ')) content = content.slice(1);
        if (!content) return fail(lineNo, 'пустая строка сообщения не поддерживается');
        if (currentOption) {
          if (currentOption.label) return fail(lineNo, 'подпись опции должна быть одной строкой');
          currentOption.label = content;
        } else if (current) {
          current._text.push(content);
        } else {
          return fail(lineNo, 'текст вне узла');
        }
        continue;
      }

      return fail(lineNo, `неизвестная строка: ${line}`);
    }

    finishNode();

    if (!hasContent) return { ok: true, model };

    if (!model.name) return fail(1, 'нет @dialog <name>');
    if (!NAME_RE.test(model.name)) {
      return fail(1, '@dialog: только строчные латиница/цифры/_-');
    }

    for (const node of model.nodes) {
      for (const option of node.options) {
        if (optionIsEmpty(option)) continue;
        if (!option.label && (option.actions.length || option.check || option.target != null)) {
          return fail(option._line || 1, `у @opt${option.n} нет текста`);
        }
        if (option.check && option.target != null) {
          return fail(option._line || 1, 'у опции с проверкой цель задаётся в @yes/@no');
        }
        if (option.check && (!option.yes || !option.no)) {
          return fail(option._line || 1, 'для <check> обязательны обе ветки @yes и @no');
        }
        if (!option.check && (option.yes || option.no)) {
          return fail(option._line || 1, '@yes/@no без <check>');
        }
        if (option.target != null && !nodes.has(option.target)) {
          return fail(option._line || 1, `нет узла @${option.target}`);
        }
        for (const branch of [option.yes, option.no]) {
          if (branch && branch.target != null && !nodes.has(branch.target)) {
            return fail(option._line || 1, `нет узла @${branch.target}`);
          }
        }
      }
    }

    return { ok: true, model };
  }

  function serialize(model) {
    const lines = [];
    lines.push(`@dialog ${model.name}`);
    if (model.group) lines.push(`@group ${model.group}`);
    lines.push(`@color ${model.color || DEFAULT_COLOR}`);
    lines.push(`@msg_color ${model.msgColor || DEFAULT_MSG_COLOR}`);
    lines.push(`@no_options ${model.noOptions ? 'true' : 'false'}`);

    for (const node of model.nodes) {
      lines.push('');
      lines.push(`@${node.id}`);
      if (node.text) {
        for (const line of String(node.text).split('\n')) {
          lines.push(`-${line}`);
        }
      }
      for (const action of node.enter || []) {
        lines.push(window.DialogTypes.toTag(action));
      }
      for (const option of (node.options || []).slice().sort((a, b) => a.n - b.n)) {
        if (optionIsEmpty(option)) continue;
        const target = option.target != null ? ` -> @${option.target}` : '';
        lines.push(`@opt${option.n}${target}`);
        if (option.label) lines.push(`-${option.label}`);
        for (const action of option.actions || []) {
          lines.push(window.DialogTypes.toTag(action));
        }
        if (option.check) lines.push(window.DialogTypes.toTag(option.check));
        if (option.check) {
          const yesText = branchToText(option.yes);
          const noText = branchToText(option.no);
          lines.push(`@yes:${yesText ? ` ${yesText}` : ''}`);
          lines.push(`@no:${noText ? ` ${noText}` : ''}`);
        }
      }
    }

    return `${lines.join('\n')}\n`;
  }

  window.DialogFormat = {
    DEFAULT_COLOR,
    DEFAULT_MSG_COLOR,
    emptyModel,
    emptyNode,
    emptyOption,
    parse,
    serialize,
    splitParams,
    unquote,
    parseTagText,
    parseBranch,
    branchToText
  };
})();
