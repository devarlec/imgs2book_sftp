(function () {
  const COLORS = [
    'black', 'dark_blue', 'dark_green', 'dark_aqua', 'dark_red', 'dark_purple',
    'gold', 'gray', 'dark_gray', 'blue', 'green', 'aqua', 'red', 'light_purple',
    'yellow', 'white'
  ];
  const COLOR_SET = new Set(COLORS);

  const NAME_RE = /^[a-zA-Z0-9_]+$/;
  const FILE_RE = /^[^\s]+$/;
  const FUNC_RE = /^[a-z0-9_.:/-]+$/;
  const DELAY_RE = /^\d+[st]?$/;

  function isCheckAction(action) {
    return Boolean(action) && (action.type === 'check' || action.type === 'check_variant');
  }

  const ACTION_DEFS = {
    play: {
      label: 'Звук',
      usage: '<play, file.mp3>',
      params: ['file']
    },
    animation: {
      label: 'Анимация',
      usage: '<animation, object, animation>',
      params: ['object', 'animation']
    },
    gramophone_play: {
      label: 'Граммофон: включить',
      usage: '<gramophone_play, file>',
      params: ['file']
    },
    gramophone_stop: {
      label: 'Граммофон: остановить',
      usage: '<gramophone_stop>',
      params: []
    },
    give: {
      label: 'Выдать предмет',
      usage: '<give, alias[, count[, "custom_name"[, custom_color]]]>',
      params: ['alias', 'count?', 'custom_name?', 'custom_color?']
    },
    take: {
      label: 'Забрать предмет',
      usage: '<take, alias[, count]>',
      params: ['alias', 'count?']
    },
    check: {
      label: 'Проверка предмета',
      usage: '<check, alias[, count[!]]>',
      params: ['alias', 'count!?']
    },
    check_variant: {
      label: 'Проверка варианта (Norton)',
      usage: '<check_variant>',
      params: []
    },
    close_options: {
      label: 'Убрать плашки опций',
      usage: '<close_options>',
      params: []
    },
    schedule: {
      label: 'Запланировать функцию',
      usage: '<schedule, function, delay>',
      params: ['function', 'delay']
    },
    call: {
      label: 'Вызвать функцию',
      usage: '<call, function[, storage]>',
      params: ['function', 'storage?']
    },
    tag_add: {
      label: 'Добавить тег на кнопку',
      usage: '<tag_add, tag>',
      params: ['tag']
    },
    tag_remove: {
      label: 'Снять тег с кнопки',
      usage: '<tag_remove, tag>',
      params: ['tag']
    },
    exit: {
      label: 'Выход',
      usage: '<exit>',
      params: []
    }
  };

  function normalizeName(value, what) {
    const name = String(value || '').trim();
    if (!name) throw new Error(`пустой ${what}`);
    if (!NAME_RE.test(name)) throw new Error(`некорректный ${what}: ${name}`);
    return name;
  }

  function resolveAlias(value) {
    const alias = String(value == null ? '' : value).trim();
    if (!alias) throw new Error('пустой алиас');
    const data = window.ItemAliases;
    if (!data || !data.items) {
      throw new Error('словарь алиасов не загружен (dialogs/items/item_aliases.json)');
    }
    for (const record of Object.values(data.items)) {
      const aliases = record && Array.isArray(record.aliases) ? record.aliases : [];
      if (aliases.some((item) => String(item).trim() === alias)) {
        return record;
      }
    }
    throw new Error(`неизвестный алиас: ${alias}`);
  }

  function itemSpec(value) {
    const record = resolveAlias(value);
    const spec = String(record.item == null ? '' : record.item).trim();
    if (!spec) throw new Error(`алиас ${value}: пустой item`);
    return spec;
  }

  function itemPredicate(value) {
    return itemSpec(value);
  }

  function parseCount(value, { allowZero = false } = {}) {
    const raw = String(value == null ? '' : value).trim();
    if (!/^\d+$/.test(raw)) throw new Error(`некорректное количество: ${raw}`);
    const count = Number(raw);
    if (!Number.isSafeInteger(count) || count < (allowZero ? 0 : 1)) {
      throw new Error(`некорректное количество: ${raw}`);
    }
    return count;
  }

  function parseCheckCount(value) {
    const raw = String(value == null ? '' : value).trim();
    const exact = raw.endsWith('!');
    const numeric = exact ? raw.slice(0, -1) : raw;
    const count = parseCount(numeric, { allowZero: true });
    return { count, exact };
  }

  function quoteParam(value) {
    const text = String(value == null ? '' : value);
    if (text && !/[,"\s]/.test(text)) return text;
    return `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  }

  function parseTag(tag, params) {
    const name = String(tag || '').trim().toLowerCase();
    const args = (params || []).map((value) => String(value == null ? '' : value));

    try {
      switch (name) {
        case 'play': {
          if (args.length !== 1) throw new Error('ожидается <play, file>');
          const file = args[0].trim();
          if (!FILE_RE.test(file) || file.includes('..')) throw new Error(`некорректный файл: ${file}`);
          return { ok: true, action: { type: 'play', file } };
        }
        case 'animation': {
          if (args.length !== 2) throw new Error('ожидается <animation, object, animation>');
          return {
            ok: true,
            action: {
              type: 'animation',
              object: normalizeName(args[0], 'object'),
              animation: normalizeName(args[1], 'animation')
            }
          };
        }
        case 'gramophone_play': {
          if (args.length !== 1) throw new Error('ожидается <gramophone_play, file>');
          const file = args[0].trim();
          if (!FILE_RE.test(file) || file.includes('..')) throw new Error(`некорректный файл: ${file}`);
          return { ok: true, action: { type: 'gramophone_play', file } };
        }
        case 'gramophone_stop': {
          if (args.length !== 0) throw new Error('у <gramophone_stop> нет параметров');
          return { ok: true, action: { type: 'gramophone_stop' } };
        }
        case 'give': {
          if (args.length < 1 || args.length > 4) {
            throw new Error('ожидается <give, alias[, count[, "custom_name"[, custom_color]]]>');
          }
          const alias = args[0].trim();
          itemSpec(alias);
          let count = 1;
          let nameIndex = 1;
          if (args.length >= 2 && /^\d+$/.test(args[1].trim())) {
            count = parseCount(args[1]);
            nameIndex = 2;
          }
          const rawName = args.length > nameIndex ? args[nameIndex] : null;
          const customName = rawName == null || rawName === '' ? null : rawName;
          const customColor = args.length > nameIndex + 1
            ? args[nameIndex + 1].trim().toLowerCase()
            : null;
          if (customColor && !customName) throw new Error('custom_color без custom_name');
          if (customColor && !COLOR_SET.has(customColor)) {
            throw new Error(`некорректный custom_color: ${customColor}`);
          }
          return {
            ok: true,
            action: { type: 'give', alias, count, customName, customColor }
          };
        }
        case 'take': {
          if (args.length < 1 || args.length > 2) throw new Error('ожидается <take, alias[, count]>');
          const alias = args[0].trim();
          itemSpec(alias);
          return {
            ok: true,
            action: {
              type: 'take',
              alias,
              count: args.length >= 2 ? parseCount(args[1]) : 1
            }
          };
        }
        case 'check': {
          if (args.length < 1 || args.length > 2) throw new Error('ожидается <check, alias[, count[!]]>');
          const alias = args[0].trim();
          itemSpec(alias);
          const parsed = parseCheckCount(args.length >= 2 ? args[1] : '1');
          return {
            ok: true,
            action: {
              type: 'check',
              alias,
              count: parsed.count,
              exact: parsed.exact
            }
          };
        }
        case 'check_variant': {
          if (args.length !== 0) throw new Error('у <check_variant> нет параметров');
          return { ok: true, action: { type: 'check_variant' } };
        }
        case 'close_options': {
          if (args.length !== 0) throw new Error('у <close_options> нет параметров');
          return { ok: true, action: { type: 'close_options' } };
        }
        case 'schedule': {
          if (args.length !== 2) throw new Error('ожидается <schedule, function, delay>');
          const fn = args[0].trim();
          const delay = args[1].trim();
          if (!FUNC_RE.test(fn)) throw new Error(`некорректная функция: ${fn}`);
          if (!DELAY_RE.test(delay)) throw new Error(`некорректная задержка: ${delay}`);
          return { ok: true, action: { type: 'schedule', function: fn, delay } };
        }
        case 'call': {
          if (args.length < 1 || args.length > 2) throw new Error('ожидается <call, function[, storage]>');
          const fn = args[0].trim();
          if (!FUNC_RE.test(fn)) throw new Error(`некорректная функция: ${fn}`);
          const storage = args.length === 2 ? args[1].trim() : '';
          if (args.length === 2 && !storage) throw new Error('пустой storage для call');
          return { ok: true, action: { type: 'call', function: fn, storage } };
        }
        case 'tag_add':
        case 'tag_remove': {
          if (args.length !== 1) throw new Error(`ожидается <${name}, tag>`);
          return {
            ok: true,
            action: { type: name, tag: normalizeName(args[0], 'tag') }
          };
        }
        case 'exit': {
          if (args.length !== 0) throw new Error('у <exit> нет параметров');
          return { ok: true, action: { type: 'exit' } };
        }
        default:
          throw new Error(`неизвестный тег <${name}>`);
      }
    } catch (error) {
      return { ok: false, error: error.message };
    }
  }

  function toTag(action) {
    if (!action || !action.type) throw new Error('некорректное действие');
    switch (action.type) {
      case 'play':
        return `<play, ${action.file}>`;
      case 'animation':
        return `<animation, ${action.object}, ${action.animation}>`;
      case 'gramophone_play':
        return `<gramophone_play, ${action.file}>`;
      case 'gramophone_stop':
        return '<gramophone_stop>';
      case 'give': {
        const parts = ['give', quoteParam(action.alias)];
        const count = action.count == null ? 1 : Number(action.count);
        const hasName = action.customName != null;
        const hasColor = action.customColor != null;
        if (count !== 1) parts.push(String(count));
        if (hasName) parts.push(quoteParam(action.customName));
        if (hasColor) parts.push(String(action.customColor));
        return `<${parts.join(', ')}>`;
      }
      case 'take': {
        const count = action.count == null ? 1 : Number(action.count);
        return count === 1
          ? `<take, ${quoteParam(action.alias)}>`
          : `<take, ${quoteParam(action.alias)}, ${count}>`;
      }
      case 'check': {
        const count = action.count == null ? 1 : Number(action.count);
        const exact = Boolean(action.exact);
        if (count === 1 && !exact) return `<check, ${quoteParam(action.alias)}>`;
        return `<check, ${quoteParam(action.alias)}, ${count}${exact ? '!' : ''}>`;
      }
      case 'check_variant':
        return '<check_variant>';
      case 'close_options':
        return '<close_options>';
      case 'schedule':
        return `<schedule, ${action.function}, ${action.delay}>`;
      case 'call':
        return action.storage
          ? `<call, ${action.function}, ${action.storage}>`
          : `<call, ${action.function}>`;
      case 'tag_add':
        return `<tag_add, ${action.tag}>`;
      case 'tag_remove':
        return `<tag_remove, ${action.tag}>`;
      case 'exit':
        return '<exit>';
      default:
        throw new Error(`неизвестное действие: ${action.type}`);
    }
  }

  window.DialogTypes = {
    COLORS,
    ACTION_DEFS,
    isColor: (value) => COLOR_SET.has(String(value || '').toLowerCase()),
    isCheckAction,
    resolveAlias,
    itemSpec,
    itemPredicate,
    parseTag,
    toTag,
    quoteParam
  };
})();
