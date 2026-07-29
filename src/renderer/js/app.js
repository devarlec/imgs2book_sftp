// ============================================================
// app.js — файловый менеджер с книгой
// ============================================================

let currentPath = '/';
let selectedItems = [];
let bookList = []; // массив объектов { path, dimensions }

const fileList = document.getElementById('fileList');
const browseBtn = document.getElementById('browseBtn');
const backBtn = document.getElementById('backBtn');
const refreshBtn = document.getElementById('refreshBtn');
const addToBookBtn = document.getElementById('addToBookBtn');
const clearBookBtn = document.getElementById('clearBookBtn');
const contextMenu = document.getElementById('contextMenu');
const fileInfoPanel = document.getElementById('fileInfoPanel');

const serverFolderBadge = document.getElementById('serverFolderBadge');
let serverFolder = null; // Хранит имя папки на сервере

const createBookBtn = document.getElementById('createBookBtn');

// ===================== СТАТУС =====================
function setStatus(text, isSuccess = true) {
  const color = isSuccess ? '#28a745' : '#dc3545';
  fileInfoPanel.innerHTML = `<p class="text-muted small mb-0" style="color: ${color};">${text}</p>`;
}

// ===================== МОДАЛЬНОЕ ОКНО =====================
let inputModalInstance = null;

function showInputModal(title, placeholder, defaultValue = '') {
  return new Promise((resolve) => {
    const modalElement = document.getElementById('inputModal');
    const inputField = document.getElementById('inputModalField');
    const confirmBtn = document.getElementById('inputModalConfirm');
    const modalLabel = document.getElementById('inputModalLabel');
    const closeBtn = modalElement.querySelector('.btn-close');
    const cancelBtn = modalElement.querySelector('.btn-secondary');

    modalElement.removeAttribute('inert');

    modalLabel.textContent = title;
    inputField.placeholder = placeholder || 'Введите текст...';
    inputField.value = defaultValue || '';

    if (!inputModalInstance) {
      inputModalInstance = new bootstrap.Modal(modalElement);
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

    modalElement.addEventListener('hidden.bs.modal', () => {
      modalElement.setAttribute('inert', '');
      if (!resolved) {
        resolveValue(null);
      }
    });

    inputModalInstance.show();
    setTimeout(() => {
      inputField.focus();
      inputField.select();
    }, 100);
  });
}

// ===================== МОДАЛЬНОЕ ОКНО ДЛЯ ЧИСЛА =====================
let numberModalInstance = null;

function showNumberModal(title, defaultValue = '') {
  return new Promise((resolve) => {
    const modalElement = document.getElementById('numberModal');
    const inputField = document.getElementById('numberModalField');
    const confirmBtn = document.getElementById('numberModalConfirm');
    const modalLabel = document.getElementById('numberModalLabel');
    const closeBtn = modalElement.querySelector('.btn-close');
    const cancelBtn = modalElement.querySelector('.btn-secondary');

    modalElement.removeAttribute('inert');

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

    modalElement.addEventListener('hidden.bs.modal', () => {
      modalElement.setAttribute('inert', '');
      if (!resolved) {
        resolveValue(null);
      }
    });

    numberModalInstance.show();
    setTimeout(() => {
      inputField.focus();
      inputField.select();
    }, 100);
  });
}

// ===================== ПАПКА НА СЕРВЕРЕ =====================
async function selectServerFolder() {
  const folderName = await showInputModal(
    '📁 Папка на сервере',
    'Введите имя папки (только латиница, без пробелов):',
    serverFolder || ''
  );

  if (folderName === null) return; // Отмена

  const validName = /^[a-zA-Z0-9_\-]+$/.test(folderName);
  if (!validName) {
    alert('❌ Имя папки должно содержать только латиницу, цифры, _ и -');
    return;
  }

  if (folderName.trim() === '') {
    alert('❌ Имя папки не может быть пустым');
    return;
  }

  serverFolder = folderName.trim();
  updateServerFolderDisplay();
}

function updateServerFolderDisplay() {
  if (serverFolder) {
    serverFolderBadge.textContent = serverFolder;
    serverFolderBadge.className = 'badge bg-success';
    serverFolderBadge.style.cursor = 'pointer';
    serverFolderBadge.style.padding = '6px 14px';
    serverFolderBadge.style.fontSize = '13px';
  } else {
    serverFolderBadge.textContent = 'не выбрана';
    serverFolderBadge.className = 'badge bg-primary';
    serverFolderBadge.style.cursor = 'pointer';
    serverFolderBadge.style.padding = '6px 14px';
    serverFolderBadge.style.fontSize = '13px';
  }
}

// ===================== КНИГА =====================

async function addToBook(paths) {
  if (!paths || paths.length === 0) {
    alert('Нет элементов для добавления');
    return;
  }

  const allowedExtensions = ['jpg', 'jpeg', 'png'];
  const validPaths = [];
  const skippedPaths = [];

  for (const path of paths) {
    const ext = path.split('.').pop().toLowerCase();
    if (allowedExtensions.includes(ext)) {
      validPaths.push(path);
    } else {
      skippedPaths.push(path);
    }
  }

  if (validPaths.length === 0) {
    alert('❌ Нет подходящих изображений\n\nДопустимые форматы: JPG, JPEG, PNG');
    return;
  }

  if (skippedPaths.length > 0) {
    const skippedNames = skippedPaths.map(p => p.split(/[/\\]/).pop()).join('\n• ');
    if (!confirm(`⚠️ Следующие файлы будут пропущены (не JPG/PNG):\n\n• ${skippedNames}\n\nПродолжить добавление изображений?`)) {
      return;
    }
  }

  let added = 0;
  for (const path of validPaths) {
    const exists = bookList.some(item => item.path === path);
    if (!exists) {
      try {
        const info = await window.electronAPI.getImageDimensions(path);
        bookList.push({
          path: path,
          dimensions: info ? `${info.a}×${info.b}` : null,
          dimensionsRaw: info ? { width: info.width, height: info.height } : null,
          coefficient: null
        });
        added++;
      } catch (e) {
        console.error('Ошибка получения размеров для:', path, e);
      }
    }
  }

  if (added === 0) {
    alert('Все выбранные изображения уже в книге');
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

function renderBookList() {
  const container = document.getElementById('bookList');

  if (bookList.length === 0) {
    container.innerHTML = '<div class="book-empty">📭 Список пуст</div>';
    return;
  }

  container.innerHTML = bookList.map((item, index) => {
    const name = item.path.split(/[/\\]/).pop() || item.path;
    const dims = item.dimensions ? `<span class="book-dimensions">${item.dimensions}</span>` : '';
    const value = item.coefficient !== undefined && item.coefficient !== null ? item.coefficient : '';
    return `
      <div class="book-item" data-path="${item.path}" data-index="${index}">
        <span class="path" title="${item.path}">${name}</span>
        ${dims}
        <span class="book-value" data-index="${index}">${value || '—'}</span>
        <button class="remove-btn" data-path="${item.path}">✕</button>
      </div>
    `;
  }).join('');

  document.querySelectorAll('.book-item .remove-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      removeFromBook(btn.dataset.path);
    });
  });

  document.querySelectorAll('.book-value').forEach(el => {
    el.addEventListener('click', async (e) => {
      e.stopPropagation();
      const index = parseInt(el.dataset.index);
      const item = bookList[index];
      if (!item) return;

      const currentValue = item.coefficient || '';
      const newValue = await showNumberModal(
        `Коэффициент для ${item.path.split(/[/\\]/).pop()}`,
        currentValue
      );

      if (newValue === null) return;

      item.coefficient = newValue;

      if (item.dimensionsRaw) {
        const scale = newValue / 100;
        const newWidth = Math.floor(item.dimensionsRaw.width * scale);
        const newHeight = Math.floor(item.dimensionsRaw.height * scale);
        const a = Math.floor(newWidth / 128);
        const b = Math.floor(newHeight / 128);
        item.dimensions = `${a}×${b}`;
      }

      renderBookList();
    });
  });

  document.querySelectorAll('.book-item .path').forEach(el => {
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
  document.getElementById('bookCount').textContent = bookList.length;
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

  document.querySelectorAll('.file-item[data-isdir="true"]').forEach(el => {
    el.addEventListener('dblclick', () => {
      loadDirectory(el.dataset.path);
    });
  });

  document.querySelectorAll('.file-item').forEach(el => {
    el.addEventListener('click', (e) => {
      if (e.ctrlKey || e.metaKey) {
        el.classList.toggle('selected');
      } else {
        document.querySelectorAll('.file-item.selected').forEach(item => {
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

    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();

      if (!el.classList.contains('selected')) {
        document.querySelectorAll('.file-item.selected').forEach(item => {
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
  const selected = document.querySelectorAll('.file-item.selected');
  selectedItems = Array.from(selected).map(el => ({
    path: el.dataset.path,
    name: el.dataset.name,
    isDirectory: el.dataset.isdir === 'true'
  }));
}

function clearSelection() {
  document.querySelectorAll('.file-item.selected').forEach(el => {
    el.classList.remove('selected');
  });
  selectedItems = [];
  fileInfoPanel.innerHTML = '<p class="text-muted small mb-0">Выберите файл для просмотра</p>';
}

// ===================== КНОПКИ =====================

browseBtn.addEventListener('click', async () => {
  try {
    const folderPath = await window.electronAPI.browseFolder();
    if (folderPath) {
      loadDirectory(folderPath);
    }
  } catch (error) {
    alert('Ошибка: ' + error.message);
  }
});

backBtn.addEventListener('click', () => {
  const sep = currentPath.includes('\\') ? '\\' : '/';
  if (currentPath === sep || currentPath.match(/^[a-zA-Z]:\\?$/) || currentPath === '/') {
    alert('Вы уже в корневой папке');
    return;
  }
  const parent = currentPath.replace(/[/\\][^/\\]*$/, '') || '/';
  loadDirectory(parent);
});

refreshBtn.addEventListener('click', () => {
  loadDirectory(currentPath);
});

addToBookBtn.addEventListener('click', () => {
  if (selectedItems.length === 0) {
    alert('Сначала выберите файлы/папки (клик или Ctrl+клик)');
    return;
  }
  const paths = selectedItems.map(item => item.path);
  addToBook(paths);
});

clearBookBtn.addEventListener('click', clearBook);

// ===================== ФОРМАТИРОВАНИЕ =====================

function formatSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

// ===================== КОНТЕКСТНОЕ МЕНЮ =====================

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

document.addEventListener('click', () => {
  contextMenu.style.display = 'none';
});

// ===================== ОБРАБОТЧИКИ КОНТЕКСТНОГО МЕНЮ =====================

document.getElementById('ctxAddToBook').addEventListener('click', () => {
  if (selectedItems.length === 0) {
    alert('Сначала выберите файлы/папки');
    contextMenu.style.display = 'none';
    return;
  }
  const paths = selectedItems.map(item => item.path);
  addToBook(paths);
  contextMenu.style.display = 'none';
});

document.getElementById('ctxRename').addEventListener('click', async () => {
  if (selectedItems.length === 0) {
    alert('Сначала выберите файл');
    contextMenu.style.display = 'none';
    return;
  }

  if (selectedItems.length > 1) {
    alert('Переименование работает только для одного файла');
    contextMenu.style.display = 'none';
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
  contextMenu.style.display = 'none';
});

document.getElementById('ctxDelete').addEventListener('click', async () => {
  if (selectedItems.length === 0) {
    alert('Сначала выберите файлы/папки');
    contextMenu.style.display = 'none';
    return;
  }

  const names = selectedItems.map(item => item.name).join('\n');
  if (confirm(`Удалить выбранные элементы?\n\n${names}`)) {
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
    const msg = `Удалено: ${success}${errors > 0 ? `, ошибок: ${errors}` : ''}`;
    alert(msg);
    loadDirectory(currentPath);
  }
  contextMenu.style.display = 'none';
});

document.getElementById('ctxCreateFolder').addEventListener('click', async () => {
  const folderName = await showInputModal('Создать папку', 'Название папки');
  if (folderName) {
    try {
      await window.electronAPI.createFolder(currentPath, folderName);
      loadDirectory(currentPath);
    } catch (error) {
      alert('Ошибка: ' + error.message);
    }
  }
  contextMenu.style.display = 'none';
});

serverFolderBadge.addEventListener('click', selectServerFolder);

// ===================== СОЗДАТЬ КНИГУ =====================

// ===================== СОЗДАТЬ КНИГУ =====================

createBookBtn.addEventListener('click', async () => {
  if (bookList.length === 0) {
    alert('📭 Книга пуста');
    return;
  }

  if (!serverFolder) {
    alert('❌ Укажите папку на сервере');
    return;
  }

  setStatus('🔄 Подключение к серверу...', true);

  const fullConfig = await window.electronAPI.getConfig();
  console.log('📁 Полный конфиг:', fullConfig);

  const sftpConfig = fullConfig?.sftp;
  if (!sftpConfig) {
    setStatus('❌ Не удалось загрузить config.json', false);
    return;
  }

  try {
    await window.BookExport.exportBook(
      serverFolder,
      bookList,
      sftpConfig,
      fullConfig,
      (message) => setStatus(message, true)
    );
    setStatus(`✅ Книга "${serverFolder}" успешно экспортирована! (${bookList.length} файлов)`, true);
  } catch (error) {
    setStatus(`❌ Ошибка: ${error.message}`, false);
  }
});

// ===================== ДОПОЛНИТЕЛЬНО =====================

document.addEventListener('keydown', (e) => {
  if (e.key === 'Delete' && selectedItems.length > 0) {
    document.getElementById('ctxDelete').click();
  }
});

// ===================== СТАРТ =====================

window.electronAPI.getAppDir().then(dir => loadDirectory(dir));
updateBookCount();
updateServerFolderDisplay();