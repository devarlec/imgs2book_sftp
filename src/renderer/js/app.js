// ============================================================
// app.js — файловый менеджер с книгой (переиспользуемая фабрика)
// ============================================================
//
// Логика файлового менеджера вынесена в фабрику createFileManager(),
// чтобы одна и та же функциональность работала на двух вкладках:
//
//   • Images — выбор изображений (JPG/JPEG/PNG) для Minecraft-книг;
//   • Clips  — выбор видеоклипов (MP4) для экспорта клипов.
//
// Каждая вкладка создаёт свой экземпляр: у каждого собственные
// currentPath, selectedItems, bookList и serverFolder. Общими остаются
// только контекстное меню, модальные окна и клавиша Delete — они
// работают с "активным" экземпляром (activeManager), который меняется
// при переключении вкладок.
// ------------------------------------------------------------

// ---------------------- ОБЩИЕ УТИЛИТЫ ----------------------

// Форматирование размера файла в читаемый вид (B / KB / MB)
function formatSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

// На Windows 11 после нативных alert/confirm окно теряет фокус ввода
// (поле в модалке перестаёт принимать текст до сворачивания окна).
// Оборачиваем alert/confirm и возвращаем фокус окну после их закрытия.
(function wrapNativeDialogs() {
  const nativeAlert = window.alert.bind(window);
  const nativeConfirm = window.confirm.bind(window);

  function refocus() {
    if (window.electronAPI && window.electronAPI.focusWindow) {
      window.electronAPI.focusWindow();
    }
  }

  window.alert = (message) => {
    nativeAlert(message);
    refocus();
  };

  window.confirm = (message) => {
    const answer = nativeConfirm(message);
    refocus();
    return answer;
  };
})();

// ===================== МОДАЛЬНОЕ ОКНО (текст) =====================
let inputModalInstance = null;
let inputModalHiddenHandler = null;

function showInputModal(title, placeholder, defaultValue = '') {
  return new Promise((resolve) => {
    const modalElement = document.getElementById('inputModal');
    const inputField = document.getElementById('inputModalField');
    const confirmBtn = document.getElementById('inputModalConfirm');
    const modalLabel = document.getElementById('inputModalLabel');
    const closeBtn = modalElement.querySelector('.btn-close');
    const cancelBtn = modalElement.querySelector('.btn-secondary');

    // Убираем обработчик скрытия от предыдущего вызова, чтобы старые
    // resolveValue(null) не срабатывали при открытии/закрытии новых окон
    if (inputModalHiddenHandler) {
      modalElement.removeEventListener('hidden.bs.modal', inputModalHiddenHandler);
      inputModalHiddenHandler = null;
    }

    modalLabel.textContent = title;
    inputField.placeholder = placeholder || 'Введите текст...';
    inputField.value = defaultValue || '';

    if (!inputModalInstance) {
      inputModalInstance = new bootstrap.Modal(modalElement);
    }

    // Клонируем кнопки, чтобы старые обработчики не срабатывали повторно
    const newConfirmBtn = confirmBtn.cloneNode(true);
    confirmBtn.parentNode.replaceChild(newConfirmBtn, confirmBtn);

    const newCloseBtn = closeBtn.cloneNode(true);
    closeBtn.parentNode.replaceChild(newCloseBtn, closeBtn);

    const newCancelBtn = cancelBtn.cloneNode(true);
    cancelBtn.parentNode.replaceChild(newCancelBtn, cancelBtn);

    let resolved = false;

    function resolveValue(value) {
      if (!resolved) {
        resolved = true;
        inputModalInstance.hide();
        resolve(value);
      }
    }

    newConfirmBtn.addEventListener('click', () => {
      resolveValue(inputField.value.trim() || null);
    });

    newCloseBtn.addEventListener('click', () => {
      resolveValue(null);
    });

    newCancelBtn.addEventListener('click', () => {
      resolveValue(null);
    });

    inputModalHiddenHandler = () => {
      if (!resolved) {
        resolveValue(null);
      }
    };
    modalElement.addEventListener('hidden.bs.modal', inputModalHiddenHandler);

    // Фокусируем поле ПОСЛЕ показа модалки: Bootstrap в shown.bs.modal
    // переводит фокус на сам диалог и перебивал setTimeout-фокус, из-за чего
    // поле ввода переставало принимать текст (особенно на Windows)
    modalElement.addEventListener('shown.bs.modal', () => {
      inputField.focus();
      inputField.select();
    }, { once: true });

    inputModalInstance.show();
  });
}

// ===================== МОДАЛЬНОЕ ОКНО (число) =====================
let numberModalInstance = null;
let numberModalHiddenHandler = null;

function showNumberModal(title, defaultValue = '') {
  return new Promise((resolve) => {
    const modalElement = document.getElementById('numberModal');
    const inputField = document.getElementById('numberModalField');
    const confirmBtn = document.getElementById('numberModalConfirm');
    const modalLabel = document.getElementById('numberModalLabel');
    const closeBtn = modalElement.querySelector('.btn-close');
    const cancelBtn = modalElement.querySelector('.btn-secondary');

    if (numberModalHiddenHandler) {
      modalElement.removeEventListener('hidden.bs.modal', numberModalHiddenHandler);
      numberModalHiddenHandler = null;
    }

    modalLabel.textContent = title;
    inputField.value = defaultValue || '';
    inputField.min = 10;
    inputField.max = 500;

    if (!numberModalInstance) {
      numberModalInstance = new bootstrap.Modal(modalElement);
    }

    const newConfirmBtn = confirmBtn.cloneNode(true);
    confirmBtn.parentNode.replaceChild(newConfirmBtn, confirmBtn);

    const newCloseBtn = closeBtn.cloneNode(true);
    closeBtn.parentNode.replaceChild(newCloseBtn, closeBtn);

    const newCancelBtn = cancelBtn.cloneNode(true);
    cancelBtn.parentNode.replaceChild(newCancelBtn, cancelBtn);

    let resolved = false;

    function resolveValue(value) {
      if (!resolved) {
        resolved = true;
        numberModalInstance.hide();
        resolve(value);
      }
    }

    newConfirmBtn.addEventListener('click', () => {
      const val = parseInt(inputField.value);
      if (isNaN(val) || val < 10 || val > 500) {
        alert('❌ Число должно быть от 10 до 500');
        return;
      }
      resolveValue(val);
    });

    newCloseBtn.addEventListener('click', () => {
      resolveValue(null);
    });

    newCancelBtn.addEventListener('click', () => {
      resolveValue(null);
    });

    numberModalHiddenHandler = () => {
      if (!resolved) {
        resolveValue(null);
      }
    };
    modalElement.addEventListener('hidden.bs.modal', numberModalHiddenHandler);

    modalElement.addEventListener('shown.bs.modal', () => {
      inputField.focus();
      inputField.select();
    }, { once: true });

    numberModalInstance.show();
  });
}

// ============================================================
// ВЫБОР ПАПКИ НА СЕРВЕРЕ (вкладка Clips)
// ============================================================
// Модальное окно со списком папок: выбор папки, удаление папки,
// создание новой папки с авто-номером. Все операции SFTP короткие:
// подключение → действие → отключение.

// Общая обвязка: подключаемся по SFTP, выполняем действие, отключаемся.
// При любой ошибке возвращает null и пишет статус в инфо-панель.
async function runWithSftp(action, setStatus) {
  const sftpConfig = await window.electronAPI.getSftpConfig();
  if (!sftpConfig || !sftpConfig.host) {
    alert('❌ SFTP настройки не загружены (config.json)');
    return null;
  }

  try {
    setStatus(`🔄 Подключение к ${sftpConfig.host}...`, true);
    const connectResult = await window.electronAPI.sftpConnect(sftpConfig);
    if (!connectResult.success) {
      setStatus(`❌ Не удалось подключиться: ${connectResult.message}`, false);
      return null;
    }
    return await action(sftpConfig);
  } catch (error) {
    setStatus(`❌ Ошибка: ${error.message}`, false);
    return null;
  } finally {
    await window.electronAPI.sftpDisconnect();
  }
}

// Загружает список папок с подписями из data.json ({ value, label }).
// Возвращает null при ошибке.
async function fetchServerFolders(setStatus) {
  const dirs = await runWithSftp(async (cfg) => {
    setStatus(`📂 Загрузка папок из "${cfg.clipPath}"...`, true);
    return await window.electronAPI.sftpListDirs(cfg.clipPath);
  }, setStatus);

  if (!dirs) return null;
  setStatus(`✅ Клипов на сервере: ${dirs.length}`, true);
  return dirs;
}

// Первый свободный слот в диапазоне 1001..1000+maxClips.
// Возвращает имя папки ("1001", "1002", ...) или null, если все слоты заняты.
function findFreeSlot(items, maxClips) {
  const taken = new Set((items || []).map(item => typeof item === 'object' ? item.value : item));
  const maxClip = 1000 + Number(maxClips || 0);
  for (let n = 1001; n <= maxClip; n++) {
    if (!taken.has(String(n))) return String(n);
  }
  return null; // свободных слотов нет
}

// Модальное окно со списком папок на сервере.
// Возвращает выбранное имя папки (value) или null при отмене.
// context = { setStatus, clipPath }
// hint — необязательная подсказка, показывается вверху списка.
let folderModalInstance = null;
let folderModalHiddenHandler = null;

function showFolderModal(title, items, context, hint) {
  return new Promise((resolve) => {
    const modalElement = document.getElementById('folderModal');
    const folderListEl = document.getElementById('folderList');
    const folderHintEl = document.getElementById('folderHint');
    const addBtn = document.getElementById('folderAddBtn');
    const selectBtn = document.getElementById('folderSelectBtn');
    const modalLabel = document.getElementById('folderModalLabel');
    const statusEl = document.getElementById('folderStatus');
    const closeBtn = modalElement.querySelector('.btn-close');
    const cancelBtn = modalElement.querySelector('.btn-secondary');

    let currentItems = items || [];
    let selectedValue = null;

    if (folderModalHiddenHandler) {
      modalElement.removeEventListener('hidden.bs.modal', folderModalHiddenHandler);
      folderModalHiddenHandler = null;
    }

    modalLabel.textContent = title;
    statusEl.textContent = '';

    // Подсказка (например, про перезапись первого клипа) — только если задана
    if (hint) {
      folderHintEl.textContent = hint;
      folderHintEl.classList.remove('d-none');
    } else {
      folderHintEl.textContent = '';
      folderHintEl.classList.add('d-none');
    }

    // Проверка, что имя папки безопасно (без "/", ".." и пробелов)
    function isSafeFolderName(name) {
      return /^[a-zA-Z0-9_\-]+$/.test(name);
    }

    // Отрисовка списка папок (строки пересоздаются каждый раз,
    // поэтому старые обработчики не накапливаются)
    function renderList() {
      folderListEl.innerHTML = '';
      if (!currentItems || currentItems.length === 0) {
        folderListEl.innerHTML = '<div class="text-muted text-center p-3">Папок нет</div>';
        return;
      }

      currentItems.forEach(item => {
        const value = typeof item === 'object' ? item.value : item;
        const label = typeof item === 'object' ? item.label : item;
        const activate = typeof item === 'object' ? item.activate !== false : true;

        const row = document.createElement('div');
        row.className = 'folder-item' + (selectedValue === value ? ' selected' : '');
        row.dataset.value = value;
        row.innerHTML = `<span class="folder-name" title="${value}">📁 ${label}</span>
          <button class="folder-activate ${activate ? 'on' : 'off'}" title="activate в data.json">${activate ? 'ON' : 'OFF'}</button>
          <button class="folder-del" title="Удалить">✕</button>`;

        // Клик по строке — выбор папки
        row.addEventListener('click', (e) => {
          if (e.target.classList.contains('folder-del')) return;
          if (e.target.classList.contains('folder-activate')) return;
          selectedValue = value;
          folderListEl.querySelectorAll('.folder-item').forEach(r => r.classList.remove('selected'));
          row.classList.add('selected');
        });

        // Переключатель activate в data.json
        row.querySelector('.folder-activate').addEventListener('click', async (e) => {
          e.stopPropagation();
          await toggleActivate(value, item, row.querySelector('.folder-activate'));
        });

        // Кнопка удаления папки
        row.querySelector('.folder-del').addEventListener('click', async (e) => {
          e.stopPropagation();
          await deleteFolder(value);
        });

        folderListEl.appendChild(row);
      });
    }

    // Переключение activate в data.json папки
    async function toggleActivate(value, item, button) {
      if (!isSafeFolderName(value)) {
        alert('❌ Некорректное имя папки');
        return;
      }

      const current = typeof item === 'object' ? item.activate !== false : true;
      const next = !current;

      statusEl.textContent = `🔄 ${value}: меняем активность...`;

      const done = await runWithSftp(async (cfg) => {
        await window.electronAPI.sftpSetActivate(`${cfg.clipPath}/${value}`, next);
        return true;
      }, context.setStatus);

      if (!done) {
        statusEl.textContent = '';
        return;
      }

      if (item && typeof item === 'object') item.activate = next;
      button.textContent = next ? 'ON' : 'OFF';
      button.classList.toggle('on', next);
      button.classList.toggle('off', !next);
      context.setStatus(`✅ ${value}: activate=${next} (после рестарта сервера)`, true);
      statusEl.textContent = `✅ ${value}: activate=${next}`;
    }

    // Удаление папки на сервере (с подтверждением и перерисовкой списка)
    async function deleteFolder(value) {
      if (!isSafeFolderName(value)) {
        alert('❌ Некорректное имя папки');
        return;
      }
      if (!confirm(`Удалить папку "${value}" на сервере?\n\n${context.clipPath}/${value}\n\nЭто действие необратимо!`)) {
        return;
      }

      statusEl.textContent = `🔄 Удаление "${value}"...`;

      // Обновляем список, чтобы взять актуальное имя клипа из data.json
      const freshItems = await fetchServerFolders(context.setStatus);
      const item = (freshItems || currentItems).find(i => i.value === value);
      const clipName = item && item.name;

      const done = await runWithSftp(async (cfg) => {
        let folderError = null;
        try {
          await window.electronAPI.sftpRmdir(`${cfg.clipPath}/${value}`);
        } catch (e) {
          folderError = e;
        }

        // mp3 удаляем независимо от результата удаления папки
        if (clipName && cfg.clipsAudioPath && /^[a-zA-Z0-9_\-]+$/.test(clipName)) {
          try {
            await window.electronAPI.sftpUnlink(`${cfg.clipsAudioPath}/${clipName}.mp3`);
          } catch (e) {
            // Файла может не быть (клип без звука) — не считаем ошибкой
            console.log(`mp3 не удалён (нет файла?): ${e.message}`);
          }
        }

        if (folderError) throw folderError;
        return true;
      }, context.setStatus);

      if (!done) {
        statusEl.textContent = '';
        return;
      }

      context.setStatus(`✅ Папка "${value}" удалена`, true);
      statusEl.textContent = `✅ Папка "${value}" удалена`;
      if (selectedValue === value) selectedValue = null;

      const fresh = await fetchServerFolders(context.setStatus);
      if (fresh) {
        currentItems = fresh;
        renderList();
      } else {
        statusEl.textContent = '❌ Не удалось обновить список';
      }
    }

    // Создание новой папки: первый свободный слот в диапазоне 1001..1000+maxClips
    async function addFolder() {
      const maxClip = 1000 + Number(context.maxClips || 0);
      const nextName = findFreeSlot(currentItems, context.maxClips);

      if (!nextName) {
        const msg = `❌ Лимит слотов достигнут (1001–${maxClip})`;
        context.setStatus(msg, false);
        statusEl.textContent = msg;
        return;
      }

      statusEl.textContent = `🔄 Создание "${nextName}"...`;

      const created = await runWithSftp(async (cfg) => {
        await window.electronAPI.sftpMkdir(`${cfg.clipPath}/${nextName}`);
        return true;
      }, context.setStatus);

      if (!created) {
        statusEl.textContent = '';
        return;
      }

      context.setStatus(`✅ Папка "${nextName}" создана`, true);
      statusEl.textContent = `✅ Папка "${nextName}" создана`;
      selectedValue = nextName;

      const fresh = await fetchServerFolders(context.setStatus);
      if (fresh) {
        currentItems = fresh;
        renderList();
      } else {
        statusEl.textContent = '❌ Не удалось обновить список';
      }
    }

    if (!folderModalInstance) {
      folderModalInstance = new bootstrap.Modal(modalElement);
    }

    // Клонируем кнопки, чтобы старые обработчики не срабатывали повторно
    const newSelectBtn = selectBtn.cloneNode(true);
    selectBtn.parentNode.replaceChild(newSelectBtn, selectBtn);

    const newAddBtn = addBtn.cloneNode(true);
    addBtn.parentNode.replaceChild(newAddBtn, addBtn);

    const newCloseBtn = closeBtn.cloneNode(true);
    closeBtn.parentNode.replaceChild(newCloseBtn, closeBtn);

    const newCancelBtn = cancelBtn.cloneNode(true);
    cancelBtn.parentNode.replaceChild(newCancelBtn, cancelBtn);

    let resolved = false;

    function resolveValue(value) {
      if (!resolved) {
        resolved = true;
        folderModalInstance.hide();
        resolve(value);
      }
    }

    newSelectBtn.addEventListener('click', () => {
      if (!selectedValue) {
        alert('Сначала выберите папку');
        return;
      }
      resolveValue(selectedValue);
    });

    newAddBtn.addEventListener('click', () => addFolder());
    newCloseBtn.addEventListener('click', () => resolveValue(null));
    newCancelBtn.addEventListener('click', () => resolveValue(null));

    folderModalHiddenHandler = () => {
      if (!resolved) {
        resolveValue(null);
      }
    };
    modalElement.addEventListener('hidden.bs.modal', folderModalHiddenHandler);

    renderList();
    modalElement.addEventListener('shown.bs.modal', () => {
      folderListEl.focus();
    }, { once: true });
    folderModalInstance.show();
  });
}

// ===================== КОНТЕКСТНОЕ МЕНЮ (общее для двух вкладок) =====================

const contextMenu = document.getElementById('contextMenu');

// Показ меню в позиции курсора с коррекцией выхода за границы окна
function showContextMenu(x, y) {
  contextMenu.style.display = 'block';
  contextMenu.style.left = x + 'px';
  contextMenu.style.top = y + 'px';

  requestAnimationFrame(() => {
    const rect = contextMenu.getBoundingClientRect();
    const windowWidth = window.innerWidth;
    const windowHeight = window.innerHeight;

    let left = parseInt(contextMenu.style.left);
    let top = parseInt(contextMenu.style.top);

    if (rect.right > windowWidth) {
      left = windowWidth - rect.width - 10;
    }
    if (rect.bottom > windowHeight) {
      top = windowHeight - rect.height - 10;
    }

    contextMenu.style.left = Math.max(10, left) + 'px';
    contextMenu.style.top = Math.max(10, top) + 'px';
  });
}

// Клик в любом месте — скрыть контекстное меню
document.addEventListener('click', () => {
  contextMenu.style.display = 'none';
});

// ============================================================
// ФАБРИКА ФАЙЛОВОГО МЕНЕДЖЕРА
// ============================================================

/**
 * Создаёт экземпляр файлового менеджера для одной вкладки.
 * Все переданные ID должны быть уникальными для каждой вкладки:
 *
 *   fileListId, browseBtnId, backBtnId, refreshBtnId, selectAllBtnId,
 *   addToBookBtnId, clearBookBtnId, bookListId, bookCountId,
 *   createBookBtnId, serverFolderBadgeId, fileInfoPanelId.
 *
 * Настройки поведения:
 *   allowedExtensions — допустимые расширения для "книги"
 *       (['jpg','jpeg','png'] для Images, ['mp4'] для Clips);
 *   hasDimensions    — показывать ли размеры и коэффициент (только Images);
 *   hasFps           — показывать ли выбор кадров/с (только Clips);
 *   addLabel         — текст пункта контекстного меню "добавить в книгу/клипы";
 *   onCreate         — колбэк создания книги: (serverFolder, bookList, setStatus).
 */
function createFileManager(options) {
  // ----- Локальное состояние этого экземпляра -----
  let currentPath = '/';
  let selectedItems = [];
  let bookList = [];
  let serverFolder = null;

  // ----- Ссылки на DOM-элементы этой вкладки -----
  const $ = (id) => document.getElementById(id);
  const fileList = $(options.fileListId);
  const browseBtn = $(options.browseBtnId);
  const backBtn = $(options.backBtnId);
  const refreshBtn = $(options.refreshBtnId);
  const selectAllBtn = $(options.selectAllBtnId);
  const addToBookBtn = $(options.addToBookBtnId);
  const clearBookBtn = $(options.clearBookBtnId);
  const bookListEl = $(options.bookListId);
  const bookCountEl = $(options.bookCountId);
  const createBookBtn = $(options.createBookBtnId);
  const serverFolderBadge = $(options.serverFolderBadgeId);
  const fileInfoPanel = $(options.fileInfoPanelId);

  // ===================== СТАТУС =====================
  // Строка состояния внизу правой колонки (своя для каждой вкладки)
  function setStatus(text, isSuccess = true) {
    const color = isSuccess ? '#28a745' : '#dc3545';
    fileInfoPanel.innerHTML = `<p class="text-muted small mb-0" style="color: ${color};">${text}</p>`;
  }

  // ===================== ПАПКА НА СЕРВЕРЕ =====================
  // Имя папки, в которую будет идти загрузка на сервер.
  // Для вкладки Images — ввод имени вручную; для Clips — выбор из списка
  // папок на сервере (options.selectServerFolder).
  async function selectServerFolder() {
    let folderName;

    if (typeof options.selectServerFolder === 'function') {
      // Своя логика выбора (вкладка Clips): подключаемся по SFTP,
      // получаем список папок и показываем выпадающий список
      const hint = options.serverFolderHint
        ? options.serverFolderHint(bookList.length)
        : null;
      folderName = await options.selectServerFolder(setStatus, hint);
    } else {
      // Стандартная логика (вкладка Images): ввод имени вручную
      folderName = await showInputModal(
        '📁 Папка на сервере',
        'Введите имя папки (только латиница, без пробелов):',
        serverFolder || ''
      );

      if (folderName === null) return;

      const validName = /^[a-zA-Z0-9_\-]+$/.test(folderName);
      if (!validName) {
        alert('❌ Имя папки должно содержать только латиницу, цифры, _ и - (без пробелов)');
        return;
      }

      if (folderName.length > 30) {
        alert('❌ Имя папки не должно быть длиннее 30 символов');
        return;
      }

      if (folderName.trim() === '') {
        alert('❌ Имя папки не может быть пустым');
        return;
      }
    }

    if (folderName === null || folderName.trim() === '') return;

    serverFolder = folderName.trim();
    updateServerFolderDisplay();
  }

  function updateServerFolderDisplay() {
    if (!serverFolderBadge) return;
    if (serverFolder) {
      serverFolderBadge.textContent = serverFolder;
      serverFolderBadge.className = 'badge bg-success';
    } else {
      serverFolderBadge.textContent = options.serverFolderBadgeText || 'имя папки на сервере';
      serverFolderBadge.className = 'badge bg-primary';
    }
    serverFolderBadge.style.cursor = options.serverFolderEnabled === false ? 'default' : 'pointer';
    serverFolderBadge.style.padding = '6px 14px';
    serverFolderBadge.style.fontSize = '13px';
  }

  // ===================== КНИГА =====================

  // Добавить файлы в "книгу" (с фильтром по допустимым расширениям)
  async function addToBook(paths) {
    if (!paths || paths.length === 0) {
      alert('Нет элементов для добавления');
      return;
    }

    const allowed = options.allowedExtensions;
    const validPaths = [];
    const skippedPaths = [];
    const tooLongPaths = [];

    for (const path of paths) {
      const ext = path.split('.').pop().toLowerCase();
      if (!allowed.includes(ext)) {
        skippedPaths.push(path);
        continue;
      }

      // Имя, которое будет показано в книге (для проверки длины строки)
      const fileName = path.split('/').pop();
      const nameNoExt = fileName.replace(/\.[^.]+$/, '');
      const formattedName = window.VdsExport.transliterate(nameNoExt);
      const displayName = options.useFormattedName ? formattedName : nameNoExt;

      if (displayName.length > options.nameLimitChars) {
        tooLongPaths.push(path);
      } else {
        validPaths.push(path);
      }
    }

    if (tooLongPaths.length > 0) {
      const names = tooLongPaths.map(p => p.split('/').pop()).join('\n• ');
      alert(`❌ Имя длиннее ${options.nameLimitChars} символов — не влезет в строку книги.\nПереименуйте файлы:\n\n• ${names}`);
      return;
    }

    if (validPaths.length === 0) {
      alert(`❌ Нет подходящих файлов\n\nДопустимые форматы: ${allowed.join(', ').toUpperCase()}`);
      return;
    }

    // Проверка длительности клипов (mp4): длиннее maxtimeClip — не добавляем
    if (options.checkClipDuration && validPaths.length > 0) {
      const sftpConfig = await window.electronAPI.getSftpConfig();
      const maxMinutes = Number(sftpConfig?.maxtimeClip || 0);
      const maxSeconds = maxMinutes * 60;

      const filtered = [];
      const tooLongDurations = [];
      for (const path of validPaths) {
        try {
          const info = await window.electronAPI.clipDuration(path);
          if (info && maxSeconds > 0 && info.seconds > maxSeconds) {
            tooLongDurations.push({ name: path.split('/').pop(), seconds: info.seconds });
          } else {
            filtered.push(path);
          }
        } catch (e) {
          // Не удалось определить длительность — пускаем в книгу
          filtered.push(path);
        }
      }

      validPaths.length = 0;
      validPaths.push(...filtered);

      if (tooLongDurations.length > 0) {
        const names = tooLongDurations.map(x => `${x.name} (${(x.seconds / 60).toFixed(1)} мин)`).join('\n• ');
        alert(`❌ Не добавлены: длительность больше ${maxMinutes} мин:\n\n• ${names}`);
      }
      if (validPaths.length === 0) return;
    }

    if (skippedPaths.length > 0) {
      const skippedNames = skippedPaths.map(p => p.split('/').pop()).join('\n• ');
      if (!confirm(`⚠️ Следующие файлы будут пропущены:\n\n• ${skippedNames}\n\nПродолжить?`)) {
        return;
      }
    }

    let added = 0;
    const blocked = [];
    for (const path of validPaths) {
      if (bookList.some(item => item.path === path)) continue;

      // Для изображений запрашиваем размеры, чтобы показать кол-во страниц-книг
      let dims = null;
      if (options.hasDimensions) {
        try {
          const info = await window.electronAPI.getImageDimensions(path);
          dims = {
            dimensions: info ? `${info.a}×${info.b}` : null,
            dimensionsRaw: info ? { width: info.width, height: info.height } : null
          };
        } catch (e) {
          console.error('Ошибка получения размеров для:', path, e);
        }
      }

      // Имя файла и конвертированное имя (для загрузки на сервер и команд)
      const fileName = path.split('/').pop();
      const nameNoExt = fileName.replace(/\.[^.]+$/, '');
      const ext = fileName.split('.').pop().toLowerCase();
      const formattedName = window.VdsExport.transliterate(nameNoExt) || 'file';
      const formattedFile = `${formattedName}.${ext}`;

      let extra = {};
      if (typeof options.prepareItem === 'function') {
        try {
          extra = await options.prepareItem({
            path,
            name: fileName,
            nameNoExt,
            ext,
            formattedName,
            formattedFile
          }) || {};
        } catch (error) {
          blocked.push(`${fileName}: ${error.message}`);
          continue;
        }
      }

      bookList.push({
        path: path,
        name: fileName,
        nameNoExt: nameNoExt,
        formattedName: formattedName,
        formattedFile: formattedFile,
        dimensions: dims ? dims.dimensions : null,
        dimensionsRaw: dims ? dims.dimensionsRaw : null,
        coefficient: null,
        fps: 2.5,
        ...extra
      });
      added++;
    }

    if (blocked.length > 0) {
      alert(`❌ Не добавлены:\n\n• ${blocked.join('\n• ')}`);
    }

    if (added === 0) {
      if (blocked.length === 0) alert('Все выбранные файлы уже в книге');
    } else {
      renderBookList();
      updateBookCount();
    }
  }

  function removeFromBook(pathToRemove) {
    bookList = bookList.filter(item => item.path !== pathToRemove);
    renderBookList();
    updateBookCount();
  }

  function clearBook() {
    if (bookList.length === 0) return;
    if (confirm('Очистить всю книгу?')) {
      bookList = [];
      renderBookList();
      updateBookCount();
    }
  }

  // Отрисовка списка "книги" в правой колонке вкладки
  function renderBookList() {
    if (bookList.length === 0) {
      bookListEl.innerHTML = '<div class="book-empty">📭 Список пуст</div>';
      return;
    }

    bookListEl.innerHTML = bookList.map((item, index) => {
      const name = item.path.split('/').pop() || item.path;
      // Размеры и коэффициент показываем только там, где они нужны (Images)
      const dims = options.hasDimensions && item.dimensions
        ? `<span class="book-dimensions">${item.dimensions}</span>`
        : '';
      const valueHtml = options.hasDimensions
        ? `<span class="book-value" data-index="${index}">${item.coefficient != null ? item.coefficient : '—'}</span>`
        : '';
      const fps = item.fps === 5 ? 5 : 2.5;
      const fpsHtml = options.hasFps
        ? `<select class="book-fps" data-index="${index}" title="Кадров в секунду">
             <option value="2.5"${fps === 2.5 ? ' selected' : ''}>2.5 к/с</option>
             <option value="5"${fps === 5 ? ' selected' : ''}>5 к/с</option>
           </select>`
        : '';
      const previewHtml = options.hasPreview
        ? `<button class="book-preview-btn" data-index="${index}" title="Превью">view</button>`
        : '';
      const editHtml = options.hasEdit
        ? `<button class="book-edit-btn" data-index="${index}" title="Редактировать">edit</button>`
        : '';
      const cmdBlkHtml = options.hasCmdBlk
        ? `<button class="book-cmdblk-btn" data-index="${index}" title="Объект и командный блок">▣</button>`
        : '';
      return `
        <div class="book-item" data-path="${item.path}" data-index="${index}">
          <span class="path" title="${item.path}">${name}</span>
          ${dims}
          ${valueHtml}
          ${fpsHtml}
          ${cmdBlkHtml}
          ${previewHtml}
          ${editHtml}
          <button class="remove-btn" data-path="${item.path}">✕</button>
        </div>
      `;
    }).join('');

    // Кнопка удаления элемента из книги
    bookListEl.querySelectorAll('.book-item .remove-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        removeFromBook(btn.dataset.path);
      });
    });

    if (options.hasPreview) {
      bookListEl.querySelectorAll('.book-preview-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const item = bookList[parseInt(btn.dataset.index)];
          if (item && typeof options.onPreview === 'function') {
            options.onPreview(item);
          }
        });
      });
    }

    if (options.hasEdit) {
      bookListEl.querySelectorAll('.book-edit-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const item = bookList[parseInt(btn.dataset.index)];
          if (item && typeof options.onEdit === 'function') {
            options.onEdit(item);
          }
        });
      });
    }

    if (options.hasCmdBlk) {
      bookListEl.querySelectorAll('.book-cmdblk-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const item = bookList[parseInt(btn.dataset.index)];
          if (item && typeof options.onCmdBlk === 'function') {
            options.onCmdBlk(item);
          }
        });
      });
    }

    // Клик по коэффициенту — ввод нового значения (только для Images)
    if (options.hasDimensions) {
      bookListEl.querySelectorAll('.book-value').forEach(el => {
        el.addEventListener('click', async (e) => {
          e.stopPropagation();
          const item = bookList[parseInt(el.dataset.index)];
          if (!item) return;

          const newValue = await showNumberModal(
            `Коэффициент для ${item.path.split('/').pop()}`,
            item.coefficient || ''
          );

          if (newValue === null) return;

          item.coefficient = newValue;

          if (item.dimensionsRaw) {
            const scale = newValue / 100;
            const newWidth = Math.floor(item.dimensionsRaw.width * scale);
            const newHeight = Math.floor(item.dimensionsRaw.height * scale);
            item.dimensions = `${Math.floor(newWidth / 128)}×${Math.floor(newHeight / 128)}`;
          }

          renderBookList();
        });
      });
    }

    // Выбор кадров/с для клипа (только Clips)
    if (options.hasFps) {
      bookListEl.querySelectorAll('.book-fps').forEach(el => {
        el.addEventListener('click', (e) => e.stopPropagation());
        el.addEventListener('change', () => {
          const item = bookList[parseInt(el.dataset.index)];
          if (item) item.fps = parseFloat(el.value) === 5 ? 5 : 2.5;
        });
      });
    }

    // Двойной клик по пути — переход внутрь папки (одинаково для обеих вкладок)
    bookListEl.querySelectorAll('.book-item .path').forEach(el => {
      el.addEventListener('dblclick', async () => {
        const path = el.closest('.book-item').dataset.path;
        try {
          const info = await window.electronAPI.readFileInfo(path);
          if (info.isDirectory) {
            loadDirectory(path);
          }
        } catch (error) {
          console.error('Ошибка:', error);
        }
      });
    });
  }

  function updateBookCount() {
    bookCountEl.textContent = bookList.length;
  }

  // ===================== ИНФОРМАЦИЯ О ФАЙЛЕ =====================

  async function showFileInfo(path) {
    try {
      const info = await window.electronAPI.readFileInfo(path);
      const size = info.isDirectory ? '—' : formatSize(info.size);
      fileInfoPanel.innerHTML = `<p class="text-muted small mb-0">${info.name} ${size}</p>`;
    } catch (error) {
      fileInfoPanel.innerHTML = `<p class="text-muted small mb-0">❌ Ошибка: ${error.message}</p>`;
    }
  }

  // ===================== ОСНОВНАЯ ЛОГИКА =====================

  async function loadDirectory(path) {
    try {
      const items = await window.electronAPI.readDirectory(path);
      currentPath = path;
      renderItems(items);
      clearSelection();
    } catch (error) {
      alert('Ошибка: ' + error.message);
    }
  }

  function renderItems(items) {
    if (!items || items.length === 0) {
      fileList.innerHTML = '<div class="text-center text-muted p-4">Папка пуста</div>';
      return;
    }

    fileList.innerHTML = items.map(item => `
      <div class="file-item"
           data-path="${item.path}"
           data-isdir="${item.isDirectory}"
           data-name="${item.name}">
        <span class="name">
          ${item.isDirectory ? '📁' : '📄'} ${item.name}
        </span>
        <span class="size">${item.isDirectory ? '' : formatSize(item.size)}</span>
      </div>
    `).join('');

    // Двойной клик по папке — вход в неё
    fileList.querySelectorAll('.file-item[data-isdir="true"]').forEach(el => {
      el.addEventListener('dblclick', () => {
        loadDirectory(el.dataset.path);
      });
    });

    // Клик — выделение (Ctrl+клик — множественный выбор)
    fileList.querySelectorAll('.file-item').forEach(el => {
      el.addEventListener('click', (e) => {
        if (e.ctrlKey || e.metaKey) {
          el.classList.toggle('selected');
        } else {
          fileList.querySelectorAll('.file-item.selected').forEach(item => {
            item.classList.remove('selected');
          });
          el.classList.add('selected');
        }

        updateSelectedItems();

        if (selectedItems.length === 1) {
          showFileInfo(selectedItems[0].path);
        } else if (selectedItems.length > 1) {
          fileInfoPanel.innerHTML = `<p class="text-muted small mb-0">✅ Выбрано ${selectedItems.length} элементов</p>`;
        } else {
          fileInfoPanel.innerHTML = '<p class="text-muted small mb-0">Выберите файл для просмотра</p>';
        }
      });

      // Правый клик — контекстное меню
      el.addEventListener('contextmenu', (e) => {
        e.preventDefault();

        if (!el.classList.contains('selected')) {
          fileList.querySelectorAll('.file-item.selected').forEach(item => {
            item.classList.remove('selected');
          });
          el.classList.add('selected');
          updateSelectedItems();
        }

        showContextMenu(e.clientX, e.clientY);
      });
    });
  }

  function updateSelectedItems() {
    selectedItems = Array.from(fileList.querySelectorAll('.file-item.selected')).map(el => ({
      path: el.dataset.path,
      name: el.dataset.name,
      isDirectory: el.dataset.isdir === 'true'
    }));
  }

  function clearSelection() {
    fileList.querySelectorAll('.file-item.selected').forEach(el => {
      el.classList.remove('selected');
    });
    selectedItems = [];
    fileInfoPanel.innerHTML = '<p class="text-muted small mb-0">Выберите файл для просмотра</p>';
  }

  // ===================== КНОПКИ =====================

  browseBtn.addEventListener('click', async () => {
    alert('ВЫБОР ПАПКИ!');
    try {
      const folderPath = await window.electronAPI.browseFolder('ВЫБОР ПАПКИ!');
      if (folderPath) {
        loadDirectory(folderPath);
      }
    } catch (error) {
      alert('Ошибка: ' + error.message);
    }
  });

  backBtn.addEventListener('click', () => {
    if (currentPath === '/' || /^[a-zA-Z]:\/?$/.test(currentPath)) {
      alert('Вы уже в корневой папке');
      return;
    }
    const parts = currentPath.split('/');
    parts.pop();
    let parent = parts.join('/') || '/';
    if (/^[a-zA-Z]:$/.test(parent)) parent += '/';
    loadDirectory(parent);
  });

  refreshBtn.addEventListener('click', () => {
    loadDirectory(currentPath);
  });

  // Выделить/снять выделение всех файлов в списке (переключатель)
  selectAllBtn.addEventListener('click', () => {
    const items = fileList.querySelectorAll('.file-item');
    const allSelected = items.length > 0 &&
      fileList.querySelectorAll('.file-item.selected').length === items.length;
    items.forEach(el => el.classList.toggle('selected', !allSelected));
    updateSelectedItems();
    if (selectedItems.length > 1) {
      fileInfoPanel.innerHTML = `<p class="text-muted small mb-0">✅ Выбрано ${selectedItems.length} элементов</p>`;
    } else if (selectedItems.length === 1) {
      showFileInfo(selectedItems[0].path);
    } else {
      fileInfoPanel.innerHTML = '<p class="text-muted small mb-0">Выберите файл для просмотра</p>';
    }
  });

  addToBookBtn.addEventListener('click', () => {
    if (selectedItems.length === 0) {
      alert('Сначала выберите файлы/папки (клик или Ctrl+клик)');
      return;
    }
    addToBook(selectedItems.map(item => item.path));
  });

  clearBookBtn.addEventListener('click', clearBook);

  // Создание "книги" — экспорт на сервер через options.onCreate
  createBookBtn.addEventListener('click', async () => {
    // Вкладка Books пока без функциональности экспорта
    if (typeof options.onCreate !== 'function') return;

    if (bookList.length === 0) {
      alert('📭 Книга пуста');
      return;
    }
    // Для Images нужна выбранная папка на сервере; для Clips — тоже,
    // но текст предупреждения свой (см. options.serverFolderAlert)
    if (options.requiresServerFolder !== false && !serverFolder) {
      alert(options.serverFolderAlert || '❌ Укажите папку на сервере');
      return;
    }
    alert('Дождитесь отправки на сервер!');
    try {
      // Передаём колбэк, который убирает из книги успешно загруженные элементы
      await options.onCreate(serverFolder, bookList, setStatus, (path) => removeFromBook(path));
    } catch (error) {
      setStatus(`❌ Ошибка: ${error.message}`, false);
    }
  });

  if (options.serverFolderEnabled !== false) {
    serverFolderBadge.addEventListener('click', selectServerFolder);
  }

  // ===================== ДЕЙСТВИЯ КОНТЕКСТНОГО МЕНЮ =====================
  // Эти методы вызываются глобальными обработчиками меню для "активного" экземпляра

  // Добавить выбранные файлы в книгу
  function addSelectedToBook() {
    if (selectedItems.length === 0) {
      alert('Сначала выберите файлы/папки');
      return;
    }
    addToBook(selectedItems.map(item => item.path));
  }

  // Переименовать выбранный файл (работает только с одним)
  async function renameSelected() {
    if (selectedItems.length === 0) {
      alert('Сначала выберите файл');
      return;
    }
    if (selectedItems.length > 1) {
      alert('Переименование работает только для одного файла');
      return;
    }

    const item = selectedItems[0];
    const newName = await showInputModal('Переименовать', 'Новое имя', item.name);
    if (newName && newName !== item.name) {
      try {
        await window.electronAPI.renameItem(item.path, newName);
        loadDirectory(currentPath);
      } catch (error) {
        alert('Ошибка: ' + error.message);
      }
    }
  }

  // Удалить выбранные элементы (с подтверждением)
  async function deleteSelected() {
    if (selectedItems.length === 0) {
      alert('Сначала выберите файлы/папки');
      return;
    }

    const names = selectedItems.map(item => item.name).join('\n');
    if (!confirm(`Удалить выбранные элементы?\n\n${names}`)) return;

    let success = 0;
    let errors = 0;
    for (const item of selectedItems) {
      try {
        await window.electronAPI.deleteItem(item.path);
        success++;
      } catch (error) {
        errors++;
        console.error('Ошибка удаления:', error);
      }
    }
    alert(`Удалено: ${success}${errors > 0 ? `, ошибок: ${errors}` : ''}`);
    loadDirectory(currentPath);
  }

  // Создать папку в текущем каталоге
  async function createFolder() {
    const folderName = await showInputModal('Создать папку', 'Название папки');
    if (folderName) {
      try {
        await window.electronAPI.createFolder(currentPath, folderName);
        loadDirectory(currentPath);
      } catch (error) {
        alert('Ошибка: ' + error.message);
      }
    }
  }

  // ===================== ПУБЛИЧНЫЙ ИНТЕРФЕЙС =====================

  return {
    loadDirectory,
    addSelectedToBook,
    renameSelected,
    deleteSelected,
    createFolder,
    addLabel: options.addLabel,
    // Геттер нужен глобальному обработчику клавиши Delete
    get selectedItems() { return selectedItems; },
    // Инициализация: первичная отрисовка списка книги и счётчика
    init() {
      renderBookList();
      updateBookCount();
      updateServerFolderDisplay();
    }
  };
}

// ============================================================
// СОЗДАНИЕ ЭКЗЕМПЛЯРОВ ДЛЯ ВКЛАДОК
// ============================================================

// Вкладка Images — экспорт изображений в Minecraft-книги
const imagesManager = createFileManager({
  fileListId: 'fileList',
  browseBtnId: 'browseBtn',
  backBtnId: 'backBtn',
  refreshBtnId: 'refreshBtn',
  selectAllBtnId: 'selectAllBtn',
  addToBookBtnId: 'addToBookBtn',
  clearBookBtnId: 'clearBookBtn',
  bookListId: 'bookList',
  bookCountId: 'bookCount',
  createBookBtnId: 'createBookBtn',
  serverFolderBadgeId: 'serverFolderBadge',
  fileInfoPanelId: 'fileInfoPanel',

  allowedExtensions: ['jpg', 'jpeg', 'png'],
  hasDimensions: true,
  addLabel: '📚 Добавить в книгу',
  // В книге картинок показываем оригинальное имя без расширения
  nameLimitChars: 19,
  useFormattedName: false,

  // Экспорт книги на сервер по SFTP (логика в imgsExport.js)
  onCreate: async (serverFolder, bookList, setStatus) => {
    setStatus('🔄 Подключение к серверу...', true);

    const fullConfig = await window.electronAPI.getConfig();
    console.log('📁 Полный конфиг:', fullConfig);

    const sftpConfig = fullConfig?.sftp;
    if (!sftpConfig) {
      setStatus('❌ Не удалось загрузить config.json', false);
      return;
    }

    await window.ImgsExport.exportBook(
      serverFolder,
      bookList,
      sftpConfig,
      fullConfig,
      (message) => setStatus(message, true)
    );
    setStatus(`✅ Книга "${serverFolder}" успешно экспортирована! (${bookList.length} файлов)`, true);
  }
});

// ============================================================
// ВЫБОР ПАПКИ НА СЕРВЕРЕ ДЛЯ ВКЛАДКИ CLIPS
// ============================================================
// Подключаемся по SFTP, получаем список подпапок по пути clipPath
// и показываем их в модальном окне со списком (можно выбрать, удалить
// или создать папку). Соединение открывается на время каждой операции.
// Возвращает выбранное имя папки (или null при отмене/ошибке).
async function selectServerFolderFromServer(setStatus, hint) {
  const dirs = await fetchServerFolders(setStatus);
  if (!dirs) return null; // ошибка подключения/чтения — статус уже выведен

  const sftpConfig = await window.electronAPI.getSftpConfig();
  const context = {
    setStatus,
    clipPath: sftpConfig?.clipPath || '/',
    maxClips: sftpConfig?.maxClips
  };
  return await showFolderModal('📁 Папка на сервере', dirs, context, hint);
}

// Вкладка Clips — выбор видеоклипов (MP4). Логика экспорта в vdsExport.js
const clipsManager = createFileManager({
  fileListId: 'clipFileList',
  browseBtnId: 'clipBrowseBtn',
  backBtnId: 'clipBackBtn',
  refreshBtnId: 'clipRefreshBtn',
  selectAllBtnId: 'clipSelectAllBtn',
  addToBookBtnId: 'clipAddToBookBtn',
  clearBookBtnId: 'clipClearBookBtn',
  bookListId: 'clipBookList',
  bookCountId: 'clipBookCount',
  createBookBtnId: 'clipCreateBookBtn',
  serverFolderBadgeId: 'clipServerFolderBadge',
  fileInfoPanelId: 'clipFileInfoPanel',

  allowedExtensions: ['mp4'],
  hasDimensions: false,
  hasFps: true,
  addLabel: '🎬 Добавить в клипы',
  // В книге клипов имя латиницей (как в data.json)
  nameLimitChars: 19,
  useFormattedName: true,
  // mp4 длиннее maxtimeClip мин не добавляем
  checkClipDuration: true,
  // Папка обязательна — в неё идёт первый клип списка
  serverFolderAlert: '❌ Выберите папку для первого клипа в списке',

  // Выбор папки на сервере из списка (SFTP), а не вводом имени вручную
  selectServerFolder: selectServerFolderFromServer,
  // Подсказка в модалке выбора папки: показываем, если в книге больше одного клипа
  serverFolderHint: (bookCount) => bookCount > 1
    ? 'Если вы выберете папку с уже существующим клипом - первый клип из книги перезапишет ее. Для остальных будут созданы новые папки.'
    : null,

  // Подготовка клипов к загрузке на сервер (логика в vdsExport.js)
  onCreate: async (serverFolder, clipList, setStatus, removeClip) => {
    await window.VdsExport.prepareClips(clipList, { setStatus, serverFolder, onUploaded: removeClip });
  }
});

// Вкладка Books — книги/талмуды. Экспорт кодекса в booksExport.js
const booksManager = createFileManager({
  fileListId: 'bookFileList',
  browseBtnId: 'bookBrowseBtn',
  backBtnId: 'bookBackBtn',
  refreshBtnId: 'bookRefreshBtn',
  selectAllBtnId: 'bookSelectAllBtn',
  addToBookBtnId: 'bookAddToBookBtn',
  clearBookBtnId: 'bookClearBookBtn',
  bookListId: 'bookBookList',
  bookCountId: 'bookBookCount',
  createBookBtnId: 'bookCreateBookBtn',
  serverFolderBadgeId: 'bookServerFolderBadge',
  fileInfoPanelId: 'bookFileInfoPanel',

  allowedExtensions: ['txt'],
  hasDimensions: false,
  addLabel: '📚 На полку',
  nameLimitChars: 60,
  useFormattedName: false,
  serverFolderAlert: '❌ Укажите папку на сервере',
  serverFolderBadgeText: 'имя кодекса',
  hasEdit: true,
  onEdit: (item) => window.BooksEditor.open(item),

  prepareItem: async ({ path, nameNoExt }) => {
    return await window.BooksExport.prepareBook(path, nameNoExt);
  },

  onCreate: async (serverFolder, bookItems, setStatus) => {
    await window.BooksExport.exportCodex(bookItems, { serverFolder, setStatus });
  }
});

// Вкладка Dialogs — txt-диалоги. Парсер и реестр действий в dialogFormat.js / dialogTypes.js
const dialogsManager = createFileManager({
  fileListId: 'dialogFileList',
  browseBtnId: 'dialogBrowseBtn',
  backBtnId: 'dialogBackBtn',
  refreshBtnId: 'dialogRefreshBtn',
  selectAllBtnId: 'dialogSelectAllBtn',
  addToBookBtnId: 'dialogAddToBookBtn',
  clearBookBtnId: 'dialogClearBookBtn',
  bookListId: 'dialogBookList',
  bookCountId: 'dialogBookCount',
  createBookBtnId: 'dialogCreateBookBtn',
  fileInfoPanelId: 'dialogFileInfoPanel',

  allowedExtensions: ['txt'],
  hasDimensions: false,
  addLabel: '🎭 В постановку',
  nameLimitChars: 60,
  useFormattedName: false,
  serverFolderEnabled: false,
  requiresServerFolder: false,
  hasEdit: true,
  hasPreview: true,
  hasCmdBlk: true,

  prepareItem: async ({ path, nameNoExt }) => {
    const raw = await window.electronAPI.readTextFile(path);
    const parsed = window.DialogFormat.parse(raw);
    if (!parsed.ok) {
      throw new Error(`строка ${parsed.error.line}: ${parsed.error.message}`);
    }

    const model = parsed.model;
    if (model.name && model.name !== nameNoExt) {
      alert(`⚠️ В файле ${nameNoExt}.txt указан @dialog ${model.name}.\nЭкспорт будет в dialogue_${model.name}.mcfunction.`);
    }

    return { dialog: model };
  },

  onPreview: (item) => {
    if (window.DialogsPreview && typeof window.DialogsPreview.open === 'function') {
      window.DialogsPreview.open(item);
      return;
    }
    alert('Превью диалогов ещё не подключено');
  },

  onEdit: (item) => {
    if (window.DialogsEditor && typeof window.DialogsEditor.open === 'function') {
      window.DialogsEditor.open(item);
      return;
    }
    alert('Редактор диалогов ещё не подключён');
  },

  onCmdBlk: (item) => {
    if (window.CmdBlkEditor && typeof window.CmdBlkEditor.open === 'function') {
      window.CmdBlkEditor.open(item);
      return;
    }
    alert('Редактор командного блока ещё не подключён');
  },

  onCreate: async (serverFolder, items, setStatus) => {
    if (window.DialogsExport && typeof window.DialogsExport.exportDialogs === 'function') {
      await window.DialogsExport.exportDialogs(items, { setStatus });
      return;
    }
    setStatus('❌ Экспорт диалогов ещё не реализован', false);
  }
});

// ============================================================
// ОБЩИЕ ОБРАБОТЧИКИ (работают с "активным" экземпляром)
// ============================================================

// "Активный" экземпляр — тот, чья вкладка сейчас открыта.
// Контекстное меню и клавиша Delete действуют только на него.
let activeManager = imagesManager;

// При переключении вкладки меняем активный экземпляр и текст пункта меню
const managersByTab = {
  '#images': imagesManager,
  '#clips': clipsManager,
  '#books': booksManager,
  '#dialogs': dialogsManager
};

document.querySelectorAll('a[data-bs-toggle="tab"]').forEach(tab => {
  tab.addEventListener('shown.bs.tab', (e) => {
    activeManager = managersByTab[e.target.getAttribute('href')] || imagesManager;
    document.getElementById('ctxAddToBook').textContent = activeManager.addLabel;
  });
});

// Пункты контекстного меню делегируют вызов активному экземпляру
document.getElementById('ctxAddToBook').addEventListener('click', () => {
  activeManager.addSelectedToBook();
  contextMenu.style.display = 'none';
});

document.getElementById('ctxRename').addEventListener('click', async () => {
  await activeManager.renameSelected();
  contextMenu.style.display = 'none';
});

document.getElementById('ctxDelete').addEventListener('click', async () => {
  await activeManager.deleteSelected();
  contextMenu.style.display = 'none';
});

document.getElementById('ctxCreateFolder').addEventListener('click', async () => {
  await activeManager.createFolder();
  contextMenu.style.display = 'none';
});

// Клавиша Delete — удаление выбранных файлов активной вкладки
document.addEventListener('keydown', (e) => {
  if (e.key === 'Delete' && activeManager.selectedItems && activeManager.selectedItems.length > 0) {
    activeManager.deleteSelected();
  }
});

// ===================== СТАРТ =====================

async function loadItemAliases(dir) {
  try {
    const raw = await window.electronAPI.readTextFile(`${dir}/dialogs/items/item_aliases.json`);
    window.ItemAliases = JSON.parse(raw);
  } catch (error) {
    console.warn('Не удалось загрузить dialogs/items/item_aliases.json:', error);
    window.ItemAliases = null;
  }
}

// Все вкладки открываются в корневой папке приложения
window.electronAPI.getAppDir().then(async dir => {
  await loadItemAliases(dir);
  imagesManager.loadDirectory(dir);
  clipsManager.loadDirectory(dir);
  booksManager.loadDirectory(dir);
  dialogsManager.loadDirectory(dir);
});

// Первичная инициализация списков и счётчиков
imagesManager.init();
clipsManager.init();
booksManager.init();
dialogsManager.init();

// Текст пункта контекстного меню для стартовой (активной) вкладки Images
document.getElementById('ctxAddToBook').textContent = imagesManager.addLabel;
