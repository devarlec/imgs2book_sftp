(function () {
  const BOOL_VALUES = new Set(['true', 'false']);
  const NAME_RE = /^[a-z0-9_]+$/;
  const FUNC_RE = /^[a-z0-9_.:/-]+$/;
  const FIELD_RE = /^[A-Za-z0-9_.-]+$/;
  const TP_COORD_RE = /^[~^]?-?\d+(?:\.\d+)?$/;
  const NUMBER_RE = /^\d+(?:\.\d+)?$/;

  const ACTIONS = {
    store: {
      label: 'Записать в storage',
      usage: '<action, store, field, value>',
      min: 2,
      max: 2,
      params: ['field', 'value']
    },
    random: {
      label: 'Случайное число',
      usage: '<action, random, min, max>',
      min: 2,
      max: 2,
      params: ['min', 'max']
    },
    nearest_player: {
      label: 'Ближайший игрок',
      usage: '<action, nearest_player, radius>',
      min: 1,
      max: 1,
      params: ['radius']
    },
    clip_start: {
      label: 'Запустить клип',
      usage: '<action, clip_start, clip, dur, active_tag>',
      min: 3,
      max: 3,
      params: ['clip', 'dur', 'active_tag']
    },
    clip_stop: {
      label: 'Остановить клип',
      usage: '<action, clip_stop, clip, active_tag>',
      min: 2,
      max: 2,
      params: ['clip', 'active_tag']
    },
    tag_add: {
      label: 'Добавить тег на кнопку',
      usage: '<action, tag_add, tag>',
      min: 1,
      max: 1,
      params: ['tag']
    },
    tag_remove: {
      label: 'Снять тег с кнопки',
      usage: '<action, tag_remove, tag>',
      min: 1,
      max: 1,
      params: ['tag']
    },
    block_set: {
      label: 'Поставить блок',
      usage: '<action, block_set, blockstate>',
      min: 1,
      max: 99,
      params: ['blockstate']
    },
    schedule: {
      label: 'Запланировать функцию',
      usage: '<action, schedule, function, delay>',
      min: 2,
      max: 2,
      params: ['function', 'delay']
    },
    time_set: {
      label: 'Установить время',
      usage: '<action, time_set, time>',
      min: 1,
      max: 1,
      params: ['time']
    },
    weather: {
      label: 'Установить погоду',
      usage: '<action, weather, weather[, duration]>',
      min: 1,
      max: 2,
      params: ['weather', 'duration?']
    },
    gramophone_play: {
      label: 'Граммофон',
      usage: '<action, gramophone_play, file>',
      min: 1,
      max: 1,
      params: ['file']
    },
    call: {
      label: 'Вызвать функцию',
      usage: '<action, call, function>',
      min: 1,
      max: 1,
      params: ['function']
    },
    teleport_player: {
      label: 'Телепорт ближайшего игрока',
      usage: '<action, teleport_player, x, y, z[, radius]>',
      min: 3,
      max: 4,
      params: ['x', 'y', 'z', 'radius?']
    }
  };

  function emptyModel() {
    return {
      repeat: null,
      auto: null,
      place: '',
      cb: '',
      request: '',
      desc: '',
      site: '',
      object: '',
      title: '',
      facing: 'NORTH',
      optColor: 'aqua',
      decor: {
        block: '',
        entity: '',
        item: '',
        bm: '',
        nbt: '',
        scale: '1.0',
        who: ''
      },
      loadTags: [],
      loadScores: [],
      command: null,
      actions: []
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

  function readTagLine(text) {
    const trimmed = String(text || '').trim();
    if (!trimmed.startsWith('<') || !trimmed.endsWith('>')) {
      throw new Error('тег должен быть вида <tag, ...>');
    }
    const inner = trimmed.slice(1, -1);
    const parts = splitParams(inner);
    const tag = (parts.shift() || '').trim().toLowerCase();
    if (!tag) throw new Error('пустое имя тега');
    return { tag, params: parts.map((value) => value.trim()) };
  }

  function parseBool(value, what) {
    const text = String(value == null ? '' : value).trim().toLowerCase();
    if (!BOOL_VALUES.has(text)) throw new Error(`${what}: ожидается true или false`);
    return text === 'true';
  }

  function stripQuotes(value) {
    return String(value == null ? '' : value).trim().replace(/^"|"$/g, '');
  }

  function validateTagName(value, what) {
    const tag = stripQuotes(value);
    if (!NAME_RE.test(tag)) throw new Error(`некорректный ${what}: ${value}`);
    return tag;
  }

  function validateAction(action) {
    const def = ACTIONS[action.name];
    if (!def) throw new Error(`неизвестное действие: ${action.name}`);
    if (action.params.length < def.min || action.params.length > def.max) {
      throw new Error(`ожидается ${def.usage}`);
    }
    if (action.name === 'tag_add' || action.name === 'tag_remove') {
      validateTagName(action.params[0], 'tag');
    }
    if (action.name === 'clip_start') {
      validateTagName(action.params[2], 'active_tag');
    }
    if (action.name === 'clip_stop') {
      validateTagName(action.params[1], 'active_tag');
    }
    if (action.name === 'teleport_player') {
      const coords = action.params.slice(0, 3);
      if (!coords.every((value) => TP_COORD_RE.test(value))) {
        throw new Error(`некорректные координаты: ${coords.join(' ')}`);
      }
      if (action.params[3] && !NUMBER_RE.test(action.params[3])) {
        throw new Error(`некорректный radius: ${action.params[3]}`);
      }
    }
    return action;
  }

  function parseTagText(text) {
    const parsed = readTagLine(text);
    if (parsed.tag === 'function') {
      if (parsed.params.length !== 1) throw new Error('ожидается <function, ns:path>');
      const name = parsed.params[0];
      if (!FUNC_RE.test(name)) throw new Error(`некорректная функция: ${name}`);
      return { type: 'function', name };
    }
    if (parsed.tag === 'action') {
      if (parsed.params.length < 1) throw new Error('ожидается <action, name, ...>');
      const name = parsed.params[0].toLowerCase();
      const params = parsed.params.slice(1);
      return validateAction({ type: 'action', name, params });
    }
    throw new Error(`неизвестный тег <${parsed.tag}>`);
  }

  function toTag(action) {
    if (action.type === 'function') return `<function, ${action.name}>`;
    if (action.type === 'action') {
      return `<action, ${action.name}${action.params.length ? ', ' + action.params.join(', ') : ''}>`;
    }
    throw new Error('некорректный тег');
  }

  function parse(text) {
    const source = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
    const lines = source.split('\n');
    const model = emptyModel();
    let bodyStarted = false;

    for (let index = 0; index < lines.length; index += 1) {
      const lineNo = index + 1;
      const line = lines[index].trim();
      if (!line || line.startsWith('#')) continue;

      if (line.startsWith('@')) {
        if (bodyStarted) return fail(lineNo, 'директивы шапки должны идти до тегов');
        const match = /^@([a-zA-Z_]+)(?:\s+(.*))?$/.exec(line);
        if (!match) return fail(lineNo, `неизвестная директива: ${line}`);
        const key = match[1];
        const value = (match[2] || '').trim();
        if (key === 'repeat' || key === 'auto') {
          try {
            model[key] = parseBool(value, '@' + key);
          } catch (error) {
            return fail(lineNo, error.message);
          }
        } else if (key === 'place') model.place = value;
        else if (key === 'cb') model.cb = value;
        else if (key === 'request') {
          if (!value) return fail(lineNo, '@request без тега');
          if (!NAME_RE.test(value)) return fail(lineNo, '@request: только строчные латиница/цифры/_');
          model.request = value;
        } else if (key === 'desc') model.desc = value;
        else if (key === 'site') {
          if (!NAME_RE.test(value)) return fail(lineNo, '@site: только строчные латиница/цифры/_');
          model.site = value;
        } else if (key === 'object') {
          if (!NAME_RE.test(value)) return fail(lineNo, '@object: только строчные латиница/цифры/_');
          model.object = value;
        } else if (key === 'title') model.title = value;
        else if (key === 'facing') {
          const up = value.toUpperCase();
          if (!['NORTH', 'SOUTH', 'EAST', 'WEST'].includes(up)) return fail(lineNo, '@facing: NORTH/SOUTH/EAST/WEST');
          model.facing = up;
        } else if (key === 'opt_color') {
          if (!NAME_RE.test(value)) return fail(lineNo, '@opt_color: только строчные латиница/цифры/_');
          model.optColor = value;
        } else if (key === 'block') model.decor.block = value;
        else if (key === 'entity') {
          if (!/^[a-z0-9_.:/-]+$/.test(value)) return fail(lineNo, `некорректная entity: ${value}`);
          model.decor.entity = value;
        } else if (key === 'item') {
          if (!/^[a-z0-9_.:/-]+$/.test(value)) return fail(lineNo, `некорректный item: ${value}`);
          model.decor.item = value;
        } else if (key === 'bm_model') {
          if (!NAME_RE.test(value)) return fail(lineNo, '@bm_model: только строчные латиница/цифры/_');
          model.decor.bm = value;
        } else if (key === 'nbt') model.decor.nbt = value;
        else if (key === 'scale') {
          if (!NUMBER_RE.test(value)) return fail(lineNo, `некорректный scale: ${value}`);
          model.decor.scale = value;
        } else if (key === 'bm_who') {
          if (!/^[A-Za-z0-9_]+$/.test(value)) return fail(lineNo, `некорректный bm_who: ${value}`);
          model.decor.who = value;
        } else if (key === 'load_tag') {
          if (!NAME_RE.test(value)) return fail(lineNo, `некорректный load_tag: ${value}`);
          model.loadTags.push(value);
        } else if (key === 'load_score') {
          if (!value) return fail(lineNo, '@load_score без значения');
          model.loadScores.push(value);
        } else return fail(lineNo, `неизвестная директива: @${key}`);
        continue;
      }

      if (line.startsWith('<')) {
        bodyStarted = true;
        let parsed;
        try {
          parsed = parseTagText(line);
        } catch (error) {
          return fail(lineNo, error.message);
        }
        if (parsed.type === 'function') {
          if (model.command) return fail(lineNo, 'команда командного блока уже задана');
          model.command = parsed;
        } else {
          model.actions.push(parsed);
        }
        continue;
      }

      return fail(lineNo, `неизвестная строка: ${line}`);
    }

    const hasCommandBlock = model.repeat != null || model.auto != null || model.command != null;
    if (hasCommandBlock) {
      if (model.repeat == null) return fail(1, 'для командного блока нужен @repeat');
      if (!model.command) return fail(1, 'для командного блока нужна команда <function, ...>');
      if (model.auto == null) model.auto = false;
    } else {
      model.auto = null;
      if (model.actions.length) return fail(1, 'действия <action, ...> без команды командного блока');
    }

    return { ok: true, model };
  }

  function fail(line, message) {
    return { ok: false, error: { line, message } };
  }

  function serialize(model) {
    const lines = [];
    if (model.repeat != null) lines.push(`@repeat ${model.repeat ? 'true' : 'false'}`);
    if (model.auto != null) lines.push(`@auto ${model.auto ? 'true' : 'false'}`);
    const generatedPlace = model.place || buildPlaceCommand(model);
    if (generatedPlace) lines.push(`@place ${generatedPlace}`);
    if (model.cb) lines.push(`@cb ${model.cb}`);
    if (model.request) lines.push(`@request ${model.request}`);
    if (model.desc) lines.push(`@desc ${model.desc}`);
    if (model.site) lines.push(`@site ${model.site}`);
    if (model.object) lines.push(`@object ${model.object}`);
    if (model.title) lines.push(`@title ${model.title}`);
    if (model.facing) lines.push(`@facing ${model.facing}`);
    if (model.optColor) lines.push(`@opt_color ${model.optColor}`);
    if (model.decor && model.decor.block) lines.push(`@block ${model.decor.block}`);
    if (model.decor && model.decor.entity) lines.push(`@entity ${model.decor.entity}`);
    if (model.decor && model.decor.item) lines.push(`@item ${model.decor.item}`);
    if (model.decor && model.decor.bm) lines.push(`@bm_model ${model.decor.bm}`);
    if (model.decor && model.decor.nbt) lines.push(`@nbt ${model.decor.nbt}`);
    if (model.decor && model.decor.scale && model.decor.scale !== '1.0') lines.push(`@scale ${model.decor.scale}`);
    if (model.decor && model.decor.who) lines.push(`@bm_who ${model.decor.who}`);
    for (const tag of model.loadTags || []) lines.push(`@load_tag ${tag}`);
    for (const score of model.loadScores || []) lines.push(`@load_score ${score}`);

    if (model.command) {
      lines.push('');
      lines.push(toTag(model.command));
    }
    if (model.actions && model.actions.length) {
      lines.push('');
      for (const action of model.actions) lines.push(toTag(action));
    }

    return `${lines.join('\n')}\n`;
  }

  function quoteString(value) {
    const text = String(value == null ? '' : value);
    if (!text) return '""';
    if (text.startsWith('"') && text.endsWith('"')) return text;
    return `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  }

  function buildScenarioFunction(model) {
    if (!model.command) return '';
    const lines = [
      '# Сгенерировано Prepare_class (CmdBlk)',
      `# ${model.command.name}`
    ];

    for (const action of model.actions || []) {
      const p = action.params || [];
      switch (action.name) {
        case 'store': {
          const field = p[0].replace(/^"|"$/g, '');
          if (!FIELD_RE.test(field)) throw new Error(`некорректное поле storage: ${p[0]}`);
          lines.push(`$data modify storage sites:scenario."$(uid)" ${field} set value ${p[1]}`);
          break;
        }
        case 'random':
          lines.push(`$execute store result storage sites:scenario."$(uid)" rand int 1 run random value ${p[0]}..${p[1]}`);
          break;
        case 'nearest_player': {
          const radius = p[0];
          lines.push(`$data remove storage sites:scenario."$(uid)" player`);
          lines.push(`$execute as @a[distance=..${radius},sort=nearest,limit=1] run data modify storage sites:scenario."$(uid)" player.uuid set from entity @s UUID`);
          lines.push(`$execute as @a[distance=..${radius},sort=nearest,limit=1] run data modify storage sites:scenario."$(uid)" player.pos set from entity @s Pos`);
          lines.push(`$execute as @a[distance=..${radius},sort=nearest,limit=1] run execute store result storage sites:scenario."$(uid)" player.id int 1 run scoreboard players get @s player_id`);
          break;
        }
        case 'clip_start':
          lines.push(`$function sites:tools/actions/clip_start {clip:${quoteString(p[0])},dur:${p[1]},uid:$(uid),active_tag:${quoteString(p[2])}}`);
          break;
        case 'clip_stop':
          lines.push(`$function sites:tools/actions/clip_stop {clip:${quoteString(p[0])},uid:$(uid),active_tag:${quoteString(p[1])}}`);
          break;
        case 'tag_add':
          lines.push(`$tag @e[type=interaction,tag=talker_talk,scores={talker_uid=$(uid)}] add ${stripQuotes(p[0])}`);
          break;
        case 'tag_remove':
          lines.push(`$tag @e[type=interaction,tag=talker_talk,scores={talker_uid=$(uid)}] remove ${stripQuotes(p[0])}`);
          break;
        case 'block_set':
          lines.push(`$execute at @e[type=interaction,tag=talker_talk,scores={talker_uid=$(uid)},limit=1] run setblock ~ ~ ~ ${p.join(', ')}`);
          break;
        case 'schedule':
          lines.push(`schedule function ${p[0]} ${p[1]} replace`);
          break;
        case 'time_set':
          lines.push(`time set ${p[0]}`);
          break;
        case 'weather':
          lines.push(`weather ${p[0]}${p[1] ? ' ' + p[1] : ''}`);
          break;
        case 'gramophone_play':
          lines.push(`$execute at @e[type=interaction,tag=talker_talk,scores={talker_uid=$(uid)},limit=1] run function sites:tools/gramophone/gramophone_play_file {file:${quoteString(p[0])}}`);
          break;
        case 'call':
          lines.push(`function ${p[0]}`);
          break;
        case 'teleport_player': {
          const radius = p[3] || '5';
          lines.push(`execute as @a[distance=..${radius},sort=nearest,limit=1] run tp @s ${p[0]} ${p[1]} ${p[2]}`);
          break;
        }
        default:
          throw new Error(`неизвестное действие: ${action.name}`);
      }
    }

    return `${lines.join('\n')}\n`;
  }


  function ensureNamespace(value) {
    const text = String(value || '').trim();
    return text.includes(':') ? text : `minecraft:${text}`;
  }

  function decorKind(model) {
    const decor = model.decor || {};
    const found = ['block', 'entity', 'item', 'bm'].filter((key) => String(decor[key] || '').trim());
    if (found.length > 1) throw new Error('декорация: выбери только block/entity/item/bm_model');
    return found[0] || null;
  }

  function mergeNbt(defaultFields, custom) {
    let extra = String(custom || '').trim();
    if (extra.startsWith('{') && extra.endsWith('}')) extra = extra.slice(1, -1).trim();
    if (!extra) return `{${defaultFields}}`;
    return `{${defaultFields},${extra}}`;
  }

  function buildPlaceCommand(model) {
    const site = String(model.site || '').trim();
    const object = String(model.object || '').trim();
    if (!site || !object) return '';
    const kind = decorKind(model);
    const decor = model.decor || {};
    const title = model.title || 'Object';
    const facing = model.facing || 'NORTH';
    const who = kind === 'bm' && decor.who
      ? `,who:${quoteString(decor.who)}`
      : '';
    return `function sites:${site}/${object}_place {x:,y:,z:,ox:,oy:,oz:,name:${quoteString(object)},title:${quoteString(title)},facing:${quoteString(facing)}${who}}`;
  }

  const GEOMETRY = {
    block: { titleY: '1.5', msgY: '2.0', btnW: '1.0', btnH: '1.0' },
    entity: { titleY: '2.2', msgY: '2.8', btnW: '0.9', btnH: '2.0' },
    item: { titleY: '1.5', msgY: '2.0', btnW: '1.2', btnH: '1.0' },
    bm: { titleY: '3.4', msgY: '3.85', btnW: '2.0', btnH: '2.0' }
  };

  function buildObjectFunctions(model) {
    const site = String(model.site || '').trim();
    const object = String(model.object || '').trim();
    if (!site || !object) return null;
    const kind = decorKind(model);
    if (!kind) return null;
    const decor = model.decor || {};
    const geom = GEOMETRY[kind];
    const optColor = model.optColor || 'aqua';
    const whoField = kind === 'bm' ? 'who:"$(who)",' : '';
    const addYaw = [
      `execute if data storage sites:talker build{facing:"WEST"} run data modify storage sites:talker build.yaw set value 90`,
      `execute if data storage sites:talker build{facing:"west"} run data modify storage sites:talker build.yaw set value 90`,
      `execute if data storage sites:talker build{facing:"NORTH"} run data modify storage sites:talker build.yaw set value 180`,
      `execute if data storage sites:talker build{facing:"north"} run data modify storage sites:talker build.yaw set value 180`,
      `execute if data storage sites:talker build{facing:"EAST"} run data modify storage sites:talker build.yaw set value 270`,
      `execute if data storage sites:talker build{facing:"east"} run data modify storage sites:talker build.yaw set value 270`
    ].join('\n');

    const place = [
      '# ============================================================',
      `# sites:${site}/${object}_place (МАКРОС)`,
      `# Сгенерировано Prepare_class (CmdBlk). Декорация: ${kind}.`,
      '# ============================================================',
      '',
      'scoreboard players add #next talker_uid 1',
      '',
      `$data modify storage sites:talker build set value {name:"$(name)",title:"$(title)",x:$(x),y:$(y),z:$(z),ox:$(ox),oy:$(oy),oz:$(oz),facing:"$(facing)",yaw:0,${whoField}title_y:${geom.titleY},msg_y:${geom.msgY},hint:'{"text":"[RMB] talk","color":"gray","italic":true}',opt_color:"${optColor}",btn_x:0.5,btn_y:0.0,btn_z:0.5,btn_w:${geom.btnW},btn_h:${geom.btnH}}`,
      '',
      `$function sites:${site}/${object}_remove {name:"$(name)"}`,
      '',
      'execute store result storage sites:talker build.uid int 1 run scoreboard players get #next talker_uid',
      '',
      addYaw,
      '',
      `function sites:${site}/${object}_build with storage sites:talker build`,
      ''
    ].join('\n');

    let build = '';
    if (kind === 'block') {
      build = [
        '# ============================================================',
        `# sites:${site}/${object}_build (МАКРОС)`,
        `# Сгенерировано Prepare_class (CmdBlk).`,
        '# ============================================================',
        '',
        `$setblock $(x) $(y) $(z) ${decor.block}`,
        '',
        'function sites:tools/talker/talker_build with storage sites:talker build',
        ''
      ].join('\n');
    } else if (kind === 'entity') {
      const entity = ensureNamespace(decor.entity);
      const nbt = mergeNbt(
        'NoAI:1b,Silent:1b,Invulnerable:1b,PersistenceRequired:1b,Rotation:[$(yaw)f,0f],Tags:["talker","talker_$(name)"]',
        decor.nbt
      );
      build = [
        '# ============================================================',
        `# sites:${site}/${object}_build (МАКРОС)`,
        `# Сгенерировано Prepare_class (CmdBlk).`,
        '# ============================================================',
        '',
        `$execute positioned $(x) $(y) $(z) align xyz run summon ${entity} ~0.5 ~ ~0.5 ${nbt}`,
        '',
        'function sites:tools/talker/talker_build with storage sites:talker build',
        ''
      ].join('\n');
    } else if (kind === 'item') {
      const item = ensureNamespace(decor.item);
      build = [
        '# ============================================================',
        `# sites:${site}/${object}_build (МАКРОС)`,
        `# Сгенерировано Prepare_class (CmdBlk).`,
        '# ============================================================',
        '',
        `$execute positioned $(x) $(y) $(z) align xyz run summon minecraft:item_display ~0.5 ~ ~0.5 {Tags:["talker_$(name)"],item:{id:"${item}",count:1},transformation:{translation:[0f,0.5f,0f],left_rotation:[0f,0f,0f,1f],right_rotation:[0f,0f,0f,1f],scale:[1.0f,1.0f,1.0f]}}`,
        '',
        'function sites:tools/talker/talker_build with storage sites:talker build',
        ''
      ].join('\n');
    } else if (kind === 'bm') {
      const modelName = String(decor.bm || '').trim();
      const scale = String(decor.scale || '1.0');
      build = [
        '# ============================================================',
        `# sites:${site}/${object}_build (МАКРОС)`,
        `# Сгенерировано Prepare_class (CmdBlk). BetterModel: ${modelName}, scale ${scale}.`,
        '# ============================================================',
        '',
        'tag @e[tag=talker_spawn_temp] remove talker_spawn_temp',
        `$sudo $(who) /bettermodel spawn ${modelName} armor_stand ${scale} $(x) $(y) $(z)`,
        '$execute positioned $(x) $(y) $(z) run tag @e[type=armor_stand,distance=..1,limit=1,sort=nearest] add talker_spawn_temp',
        '$execute positioned $(x) $(y) $(z) align xyz positioned ~0.5 ~ ~0.5 run tp @e[type=armor_stand,tag=talker_spawn_temp,limit=1] ~ ~ ~',
        '$execute positioned $(x) $(y) $(z) align xyz positioned ~0.5 ~ ~0.5 run data merge entity @e[type=armor_stand,tag=talker_spawn_temp,limit=1] {Marker:1b,NoGravity:1b,Invulnerable:1b,Silent:1b,PersistenceRequired:1b,Rotation:[$(yaw)f,0f]}',
        '$execute positioned $(x) $(y) $(z) align xyz positioned ~0.5 ~ ~0.5 run tag @e[type=armor_stand,tag=talker_spawn_temp,limit=1] add talker_$(name)',
        'tag @e[tag=talker_spawn_temp] remove talker_spawn_temp',
        '',
        'function sites:tools/talker/talker_build with storage sites:talker build',
        ''
      ].join('\n');
    }

    const remove = [
      '# ============================================================',
      `# sites:${site}/${object}_remove (МАКРОС)`,
      `# Сгенерировано Prepare_class (CmdBlk).`,
      '# ============================================================',
      '',
      `$function sites:tools/talker/talker_remove {name:"$(name)"}`,
      ''
    ].join('\n');

    return { place, build, remove };
  }

  function buildLoadFunction(model) {
    const object = String(model.object || '').trim();
    if (!object) return null;
    const lines = [
      `# load_${object} (сгенерировано Prepare_class)`
    ];
    for (const tag of model.loadTags || []) {
      lines.push(`tag @e[tag=${tag}] remove ${tag}`);
    }
    for (const score of model.loadScores || []) {
      lines.push(`scoreboard players reset ${score}`);
    }
    lines.push('');
    return lines.join('\n');
  }

  function buildLoadObjectsFunction(objects) {
    const list = [...new Set((objects || []).map((value) => String(value || '').trim()).filter(Boolean))].sort();
    const lines = ['# load_objects (сгенерировано Prepare_class)'];
    for (const object of list) {
      lines.push(`function sites:tools/load/load_${object}`);
    }
    lines.push('');
    return lines.join('\n');
  }

  window.CmdBlkTypes = {
    ACTIONS,
    emptyModel,
    parse,
    serialize,
    parseTagText,
    toTag,
    buildScenarioFunction,
    buildPlaceCommand,
    buildObjectFunctions,
    buildLoadFunction,
    buildLoadObjectsFunction
  };
})();
