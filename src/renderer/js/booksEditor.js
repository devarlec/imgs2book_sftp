(function () {
  const MC_COLORS = {
    black: '#000000',
    dark_blue: '#0000AA',
    dark_green: '#00AA00',
    dark_aqua: '#00AAAA',
    dark_red: '#AA0000',
    dark_purple: '#AA00AA',
    gold: '#FFAA00',
    gray: '#AAAAAA',
    dark_gray: '#555555',
    blue: '#5555FF',
    green: '#55FF55',
    aqua: '#55FFFF',
    red: '#FF5555',
    light_purple: '#FF55FF',
    yellow: '#FFFF55',
    white: '#FFFFFF'
  };

  let modalInstance = null;
  let state = null;
  let bound = false;

  function colorToCss(name) {
    return MC_COLORS[name] || name || '#000000';
  }

  function getLineFromNode(node) {
    if (!node) return null;
    if (node.nodeType === Node.ELEMENT_NODE) {
      return node.closest('.editor-line');
    }
    return node.parentElement ? node.parentElement.closest('.editor-line') : null;
  }

  function getLineFromSelection() {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return null;
    return getLineFromNode(selection.getRangeAt(0).startContainer);
  }

  function lineLength(items) {
    let total = 0;
    for (const item of items) {
      total += item.type === 'text' ? item.text.length : item.label.length;
    }
    return total;
  }

  function trimTrailingSpaceItems(items) {
    const result = items.slice();
    while (result.length > 0) {
      const last = result[result.length - 1];
      if (last.type !== 'text') break;
      const trimmed = last.text.replace(/ +$/, '');
      if (trimmed) {
        result[result.length - 1] = { ...last, text: trimmed };
        break;
      }
      result.pop();
    }
    return result;
  }

  function itemsWidth(items) {
    let total = 0;
    for (const item of trimTrailingSpaceItems(items)) {
      total += window.BookLayout.textWidth(item.type === 'text' ? item.text : item.label);
    }
    return total;
  }

  function atomsToLines(atomLines) {
    return atomLines.map(line => {
      const items = [];
      let text = '';
      const flush = () => {
        if (text) {
          items.push({ type: 'text', text });
          text = '';
        }
      };
      for (const atom of line) {
        if (atom.type === 'text' || atom.type === 'space') {
          text += atom.ch;
        } else if (atom.type === 'cmd') {
          flush();
          items.push(atom.token);
        }
      }
      flush();
      return items;
    });
  }

  function cmdIdsFromLines(lines) {
    const ids = [];
    for (const line of lines) {
      for (const item of line) {
        if (item.type !== 'text') ids.push(item.id);
      }
    }
    return ids;
  }

  function sameOrder(first, second) {
    if (first.length !== second.length) return false;
    for (let i = 0; i < first.length; i++) {
      if (first[i] !== second[i]) return false;
    }
    return true;
  }

  function replaceLine(lines, index, replacement) {
    const before = lines.slice(0, index);
    while (before.length < index) before.push([]);
    const after = lines.slice(index + 1);
    return [...before, ...replacement, ...after];
  }

  function pageSignature(lines) {
    return window.BookLayout.paginateLines(lines, { strict: false })
      .map(page => page.length)
      .join(',');
  }

  function updateCmdMap(lines) {
    for (const line of lines) {
      for (const item of line) {
        if (item.type !== 'text') {
          state.cmdMap.set(item.id, item);
        }
      }
    }
  }

  function hasEmptyLabel(lines) {
    for (const line of lines) {
      for (const item of line) {
        if (item.type !== 'text' && !String(item.label || '').trim()) {
          return true;
        }
      }
    }
    return false;
  }

  function selectionIntersectsChip(range) {
    const chips = document.querySelectorAll('#booksEditorModal .cmd-chip');
    for (const chip of chips) {
      if (range.intersectsNode(chip)) return true;
    }
    return false;
  }

  function chipFromSelection() {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return null;
    const node = selection.getRangeAt(0).startContainer;
    if (node.nodeType === Node.ELEMENT_NODE) {
      return node.closest('.cmd-chip');
    }
    return node.parentElement ? node.parentElement.closest('.cmd-chip') : null;
  }

  function extractLine(lineEl) {
    const items = [];
    let text = '';

    const flush = () => {
      if (text) {
        items.push({ type: 'text', text });
        text = '';
      }
    };

    function walk(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        text += node.nodeValue.replace(/\u00a0/g, ' ');
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;

      if (node.classList && node.classList.contains('cmd-chip')) {
        flush();
        const id = node.dataset.cmdId;
        const base = state.cmdMap.get(id);
        if (base) {
          const label = node.textContent.replace(/[\r\n]+/g, ' ').replace(/\u00a0/g, ' ');
          items.push({ ...base, label });
        }
        return;
      }

      if (node.tagName === 'BR') {
        text += '\n';
        return;
      }

      if ((node.tagName === 'DIV' || node.tagName === 'P') && node !== lineEl.firstElementChild) {
        text += '\n';
      }

      for (const child of node.childNodes) walk(child);
    }

    for (const child of lineEl.childNodes) walk(child);
    flush();

    const lines = [];
    let current = [];
    for (const item of items) {
      if (item.type === 'text') {
        const parts = item.text.split('\n');
        parts.forEach((part, index) => {
          if (part) current.push({ type: 'text', text: part });
          if (index < parts.length - 1) {
            lines.push(current);
            current = [];
          }
        });
      } else {
        current.push(item);
      }
    }
    lines.push(current);
    return lines;
  }

  function normalizeLine(lineEl) {
    let node = lineEl.lastChild;
    while (node) {
      const previous = node.previousSibling;
      if (node.nodeType === Node.TEXT_NODE && node.nodeValue.length === 0) {
        lineEl.removeChild(node);
      } else if (node.nodeType === Node.ELEMENT_NODE && node.tagName === 'BR') {
        lineEl.removeChild(node);
      } else {
        break;
      }
      node = previous;
    }
  }

  function localCaretOffset(lineEl) {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return lineEl.textContent.length;
    const range = selection.getRangeAt(0);
    if (!lineEl.contains(range.startContainer)) return lineEl.textContent.length;

    const container = range.startContainer;
    let offset = range.startOffset;
    if (container.nodeType === Node.TEXT_NODE) {
      offset = Math.min(offset, container.nodeValue.length);
    } else {
      offset = Math.min(offset, container.childNodes.length);
    }

    let count = 0;
    let found = false;

    function countAll(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        count += node.nodeValue.length;
        return;
      }
      if (node.nodeType === Node.ELEMENT_NODE && node.tagName !== 'BR') {
        for (const child of node.childNodes) countAll(child);
      }
    }

    function walk(node) {
      if (found) return;
      if (node === container) {
        if (node.nodeType === Node.TEXT_NODE) {
          count += offset;
        } else {
          for (let i = 0; i < offset && i < node.childNodes.length; i++) {
            countAll(node.childNodes[i]);
          }
        }
        found = true;
        return;
      }
      if (node.nodeType === Node.TEXT_NODE) {
        count += node.nodeValue.length;
        return;
      }
      if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.tagName === 'BR') return;
        for (const child of node.childNodes) {
          walk(child);
          if (found) return;
        }
      }
    }

    walk(lineEl);
    return count;
  }

  function captureCaretOffset() {
    const lineEl = getLineFromSelection();
    if (!lineEl) return null;
    const lineIndex = Number(lineEl.dataset.lineIndex);
    const local = localCaretOffset(lineEl);
    let offset = 0;
    for (let i = 0; i < lineIndex; i++) {
      offset += lineLength(state.lines[i] || []);
    }
    return offset + local;
  }

  function setCaretInLine(lineEl, offset) {
    lineEl.focus({ preventScroll: true });

    const walker = document.createTreeWalker(lineEl, NodeFilter.SHOW_TEXT);
    let remaining = offset;
    let node;
    while ((node = walker.nextNode())) {
      const length = node.nodeValue.length;
      if (remaining <= length) {
        const range = document.createRange();
        range.setStart(node, remaining);
        range.collapse(true);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        return;
      }
      remaining -= length;
    }

    const range = document.createRange();
    range.selectNodeContents(lineEl);
    range.collapse(false);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }

  function restoreCaret(offset) {
    if (offset == null) return;
    let lineIndex = 0;
    let local = offset;
    for (let i = 0; i < state.lines.length; i++) {
      const length = lineLength(state.lines[i]);
      if (local <= length) {
        lineIndex = i;
        break;
      }
      local -= length;
      lineIndex = i + 1;
    }

    const pageIndex = Math.floor(lineIndex / window.BookLayout.MAX_LINES);
    const desiredSpread = Math.floor(pageIndex / 2) * 2;
    if (desiredSpread !== state.spreadStart) {
      state.spreadStart = desiredSpread;
      render();
    }

    const lineEl = document.querySelector(`#booksEditorModal .editor-line[data-line-index="${lineIndex}"]`);
    if (lineEl) {
      setCaretInLine(lineEl, local);
    }
  }

  function renderChip(token) {
    const definition = window.CmdTypes[token.type];
    const colorKey = definition ? definition.colorKey : 'fontCreateImg';
    const editable = !definition || definition.editable !== false;
    const chip = document.createElement('span');
    chip.className = 'cmd-chip' + (editable ? '' : ' cmd-chip--locked');
    chip.contentEditable = editable ? 'true' : 'false';
    chip.spellcheck = false;
    chip.dataset.cmdId = token.id;
    chip.textContent = token.label;
    chip.style.color = colorToCss(state.colors[colorKey]);
    return chip;
  }

  function renderLine(lineEl, items) {
    lineEl.innerHTML = '';
    if (!items || items.length === 0) {
      lineEl.dataset.empty = 'true';
      return;
    }
    lineEl.dataset.empty = 'false';
    for (const item of items) {
      if (item.type === 'text') {
        if (item.text) lineEl.appendChild(document.createTextNode(item.text));
      } else if (item.type !== 'text') {
        lineEl.appendChild(renderChip(item));
      }
    }
  }

  function renderPage(container, pageIndex) {
    container.innerHTML = '';
    container.style.color = colorToCss(state.colors.fontCmd);
    const startLine = pageIndex * window.BookLayout.MAX_LINES;
    for (let i = 0; i < window.BookLayout.MAX_LINES; i++) {
      const lineIndex = startLine + i;
      const line = state.lines[lineIndex] || [];
      const lineEl = document.createElement('div');
      lineEl.className = 'editor-line';
      lineEl.contentEditable = 'true';
      lineEl.spellcheck = false;
      lineEl.dataset.lineIndex = String(lineIndex);
      renderLine(lineEl, line);
      container.appendChild(lineEl);
    }
  }

  function validateState() {
    const errors = [];
    const seen = new Set();
    const addError = (message) => {
      if (!seen.has(message)) {
        seen.add(message);
        errors.push(message);
      }
    };

    for (const line of state.lines) {
      for (const item of line) {
        if (item.type === 'text') continue;
        if (!String(item.label || '').trim()) {
          addError('Подпись команды не может быть пустой');
        } else if (window.BookLayout.textWidth(item.label) > window.BookLayout.PAGE_WIDTH) {
          addError(`Команда «${item.label}» шире строки`);
        }
      }
    }

    const pages = window.BookLayout.paginateLines(state.lines, { strict: false });
    if (pages.length > window.BookLayout.MAX_PAGES) {
      addError(`Книга больше ${window.BookLayout.MAX_PAGES} страниц`);
    }

    if (state.forceError) addError(state.forceError);

    state.errors = errors;
    const errorEl = document.getElementById('booksEditorError');
    const saveBtn = document.getElementById('booksEditorSave');
    if (errorEl) {
      errorEl.textContent = errors[0] || '';
      errorEl.classList.toggle('d-none', errors.length === 0);
    }
    if (saveBtn) saveBtn.disabled = errors.length > 0;

    document.querySelectorAll('#booksEditorModal .cmd-chip').forEach(chip => {
      const token = state.cmdMap.get(chip.dataset.cmdId);
      const invalid = !token ||
        !String(token.label || '').trim() ||
        window.BookLayout.textWidth(token.label) > window.BookLayout.PAGE_WIDTH;
      chip.classList.toggle('cmd-chip--error', invalid);
    });

    return errors.length === 0;
  }

  function render() {
    if (!state) return;
    const pages = window.BookLayout.paginateLines(state.lines, { strict: false });
    state.pages = pages;
    const total = Math.max(pages.length, 1);

    if (state.spreadStart >= total) {
      state.spreadStart = Math.max(0, Math.floor((total - 1) / 2) * 2);
    }
    if (state.spreadStart % 2 !== 0) state.spreadStart -= 1;
    if (state.spreadStart < 0) state.spreadStart = 0;

    renderPage(document.getElementById('booksEditorPage1'), state.spreadStart);
    renderPage(document.getElementById('booksEditorPage2'), state.spreadStart + 1);

    const counter = document.getElementById('booksEditorCounter');
    if (counter) {
      const last = Math.min(state.spreadStart + 2, total);
      counter.textContent = `${state.spreadStart + 1}–${last} из ${total}`;
    }
    const prev = document.getElementById('booksEditorPrev');
    const next = document.getElementById('booksEditorNext');
    if (prev) prev.disabled = state.spreadStart === 0;
    if (next) next.disabled = state.spreadStart + 2 >= total;

    validateState();
  }

  function revert(oldLines, oldMap, oldCaret) {
    state.lines = oldLines;
    state.cmdMap = oldMap;
    render();
    restoreCaret(oldCaret);
  }

  function handleInput(event) {
    if (!state || state.composing) return;
    const lineEl = getLineFromNode(event.target) || getLineFromSelection();
    if (!lineEl) return;

    state.forceError = '';
    normalizeLine(lineEl);
    const lineIndex = Number(lineEl.dataset.lineIndex);
    let caret = captureCaretOffset();
    if (caret == null) {
      let prefix = 0;
      for (let i = 0; i < lineIndex; i++) prefix += lineLength(state.lines[i] || []);
      caret = prefix + lineEl.textContent.length;
    }
    const oldLines = state.lines;
    const oldMap = new Map(state.cmdMap);
    const extracted = extractLine(lineEl);
    let newLines = replaceLine(oldLines, lineIndex, extracted);

    if (!sameOrder(cmdIdsFromLines(newLines), state.cmdOrder)) {
      state.forceError = 'Команды нельзя удалять, добавлять или переставлять';
      revert(oldLines, oldMap, caret);
      return;
    }

    if (hasEmptyLabel(newLines)) {
      state.forceError = 'Подпись команды не может быть пустой';
      revert(oldLines, oldMap, caret);
      return;
    }

    const single = extracted.length === 1;
    const width = single ? itemsWidth(extracted[0]) : Infinity;
    const lineCountChanged = newLines.length !== oldLines.length;
    const pageChanged = pageSignature(newLines) !== pageSignature(oldLines);

    if (single && width <= window.BookLayout.PAGE_WIDTH && !lineCountChanged && !pageChanged) {
      state.lines = newLines;
      updateCmdMap(newLines);
      validateState();
      return;
    }

    const tokens = window.BookLayout.linesToTokens(newLines);
    const reflowed = atomsToLines(window.BookLayout.buildLines(tokens));

    if (!sameOrder(cmdIdsFromLines(reflowed), state.cmdOrder)) {
      state.forceError = 'Команды нельзя удалять, добавлять или переставлять';
      revert(oldLines, oldMap, caret);
      return;
    }

    if (hasEmptyLabel(reflowed)) {
      state.forceError = 'Подпись команды не может быть пустой';
      revert(oldLines, oldMap, caret);
      return;
    }

    state.lines = reflowed;
    updateCmdMap(reflowed);
    render();
    restoreCaret(caret);
  }

  function splitItemsAtOffset(items, offset) {
    const left = [];
    const right = [];
    let acc = 0;
    let inRight = false;

    for (const item of items) {
      if (inRight) {
        right.push(item);
        continue;
      }
      const length = item.type === 'text' ? item.text.length : item.label.length;
      if (acc + length <= offset) {
        left.push(item);
        acc += length;
      } else if (acc >= offset) {
        inRight = true;
        right.push(item);
      } else {
        if (item.type === 'text') {
          const local = offset - acc;
          const head = item.text.slice(0, local);
          const tail = item.text.slice(local);
          if (head) left.push({ type: 'text', text: head });
          if (tail) right.push({ type: 'text', text: tail });
        } else {
          left.push(item);
        }
        inRight = true;
        acc += length;
      }
    }

    return [left, right];
  }

  function caretInsideChip() {
    return Boolean(chipFromSelection());
  }

  function splitLineAtCaret(lineEl) {
    state.forceError = '';
    normalizeLine(lineEl);
    const lineIndex = Number(lineEl.dataset.lineIndex);
    const offset = localCaretOffset(lineEl);
    const extracted = extractLine(lineEl);
    const items = extracted.length > 0 ? extracted[0] : [];
    const [left, right] = splitItemsAtOffset(items, offset);

    const oldLines = state.lines;
    const newLines = replaceLine(oldLines, lineIndex, [left, right]);
    state.lines = newLines;
    updateCmdMap(newLines);
    render();
    setCaretAtLineStart(lineIndex + 1);
  }

  function setCaretAtLineStart(lineIndex) {
    const pageIndex = Math.floor(lineIndex / window.BookLayout.MAX_LINES);
    const desiredSpread = Math.floor(pageIndex / 2) * 2;
    if (desiredSpread !== state.spreadStart) {
      state.spreadStart = desiredSpread;
      render();
    }
    const lineEl = document.querySelector(`#booksEditorModal .editor-line[data-line-index="${lineIndex}"]`);
    if (lineEl) setCaretInLine(lineEl, 0);
  }

  function deletionTouchesChip(key, lineEl) {
    const chip = chipFromSelection();
    if (chip && chip.textContent.length <= 1) return true;

    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return false;
    const range = selection.getRangeAt(0);
    if (!range.collapsed || range.startContainer !== lineEl) return false;

    const index = range.startOffset;
    if (key === 'Backspace' && index > 0) {
      const previous = lineEl.childNodes[index - 1];
      if (previous && previous.classList && previous.classList.contains('cmd-chip') && previous.textContent.length <= 1) {
        return true;
      }
    }
    if (key === 'Delete' && index < lineEl.childNodes.length) {
      const next = lineEl.childNodes[index];
      if (next && next.classList && next.classList.contains('cmd-chip') && next.textContent.length <= 1) {
        return true;
      }
    }
    return false;
  }

  function offsetForLocalX(lineEl, localX) {
    const rect = lineEl.getBoundingClientRect();
    const total = lineEl.textContent.length;
    if (!rect.width || total === 0) return 0;
    const ratio = Math.max(0, Math.min(localX, rect.width)) / rect.width;
    return Math.round(ratio * total);
  }

  function moveCaretVertically(direction) {
    const lineEl = getLineFromSelection();
    if (!lineEl) return false;

    const currentIndex = Number(lineEl.dataset.lineIndex);
    const targetIndex = currentIndex + (direction === 'ArrowUp' ? -1 : 1);
    if (targetIndex < 0 || targetIndex >= state.lines.length) {
      return false;
    }

    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return false;
    const range = selection.getRangeAt(0).cloneRange();
    range.collapse(true);

    let caretRect = range.getBoundingClientRect();
    if (!caretRect || (caretRect.width === 0 && caretRect.height === 0)) {
      const rects = range.getClientRects();
      caretRect = rects.length ? rects[0] : null;
    }

    const lineRect = lineEl.getBoundingClientRect();
    const localX = caretRect ? Math.max(0, caretRect.left - lineRect.left) : 0;

    const targetPage = Math.floor(targetIndex / window.BookLayout.MAX_LINES);
    const desiredSpread = Math.floor(targetPage / 2) * 2;
    if (desiredSpread !== state.spreadStart) {
      state.spreadStart = desiredSpread;
      render();
    }

    const targetEl = document.querySelector(`#booksEditorModal .editor-line[data-line-index="${targetIndex}"]`);
    if (!targetEl) return false;

    const targetRect = targetEl.getBoundingClientRect();
    const pointX = targetRect.left + Math.max(0, Math.min(localX, targetRect.width));
    const pointY = targetRect.top + targetRect.height / 2;

    targetEl.focus({ preventScroll: true });

    if (typeof document.caretRangeFromPoint === 'function') {
      const targetRange = document.caretRangeFromPoint(pointX, pointY);
      if (targetRange && targetEl.contains(targetRange.startContainer)) {
        const currentSelection = window.getSelection();
        currentSelection.removeAllRanges();
        currentSelection.addRange(targetRange);
        return true;
      }
    }

    setCaretInLine(targetEl, offsetForLocalX(targetEl, localX));
    return true;
  }

  function mergeWithPreviousLine(lineEl) {
    const lineIndex = Number(lineEl.dataset.lineIndex);
    if (lineIndex <= 0) return;

    const previous = state.lines[lineIndex - 1] || [];
    const current = state.lines[lineIndex] || [];

    let joinOffset = 0;
    for (let i = 0; i < lineIndex - 1; i++) {
      joinOffset += lineLength(state.lines[i] || []);
    }
    joinOffset += lineLength(previous);

    const oldLines = state.lines;
    const oldMap = new Map(state.cmdMap);
    const merged = [...previous, ...current];
    const newLines = state.lines.slice();
    newLines.splice(lineIndex - 1, 2, merged);

    const tokens = window.BookLayout.linesToTokens(newLines);
    const reflowed = atomsToLines(window.BookLayout.buildLines(tokens));

    if (!sameOrder(cmdIdsFromLines(reflowed), state.cmdOrder)) {
      state.forceError = 'Команды нельзя удалять, добавлять или переставлять';
      revert(oldLines, oldMap, joinOffset);
      return;
    }
    if (hasEmptyLabel(reflowed)) {
      state.forceError = 'Подпись команды не может быть пустой';
      revert(oldLines, oldMap, joinOffset);
      return;
    }

    state.forceError = '';
    state.lines = reflowed;
    updateCmdMap(reflowed);
    render();
    restoreCaret(joinOffset);
  }

  function handleKeydown(event) {
    if (!state) return;
    const lineEl = getLineFromNode(event.target) || getLineFromSelection();
    if (!lineEl) return;

    if ((event.key === 'ArrowUp' || event.key === 'ArrowDown') &&
        !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey) {
      if (moveCaretVertically(event.key)) {
        event.preventDefault();
      }
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      if (!caretInsideChip()) splitLineAtCaret(lineEl);
      return;
    }

    if (event.key === 'Backspace') {
      const selection = window.getSelection();
      if (selection && selection.rangeCount > 0 && selection.isCollapsed) {
        const local = localCaretOffset(lineEl);
        if (local === 0 && Number(lineEl.dataset.lineIndex) > 0) {
          event.preventDefault();
          mergeWithPreviousLine(lineEl);
          return;
        }
      }
    }

    if (event.key === 'Backspace' || event.key === 'Delete') {
      const selection = window.getSelection();
      if (selection && selection.rangeCount > 0 && !selection.isCollapsed) {
        if (selectionIntersectsChip(selection.getRangeAt(0))) {
          event.preventDefault();
        }
        return;
      }
      if (deletionTouchesChip(event.key, lineEl)) {
        event.preventDefault();
      }
    }
  }

  function handleBeforeInput(event) {
    if (!state) return;
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;
    const range = selection.getRangeAt(0);

    if (!range.collapsed && selectionIntersectsChip(range)) {
      event.preventDefault();
      return;
    }

    if (event.inputType && event.inputType.startsWith('delete') && range.collapsed) {
      const chip = chipFromSelection();
      if (chip && chip.textContent.length <= 1) {
        event.preventDefault();
      }
    }
  }

  function handleCopyCut(event) {
    if (!state) return;
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;
    if (!selection.isCollapsed && selectionIntersectsChip(selection.getRangeAt(0))) {
      event.preventDefault();
    }
  }

  function handlePaste(event) {
    if (!state) return;
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0 && !selection.isCollapsed &&
        selectionIntersectsChip(selection.getRangeAt(0))) {
      event.preventDefault();
      return;
    }
    event.preventDefault();
    const text = (event.clipboardData || window.clipboardData).getData('text/plain');
    const normalized = String(text).replace(/\r\n?/g, '\n');
    document.execCommand('insertText', false, normalized);
  }

  function handlePrev() {
    if (!state) return;
    state.spreadStart = Math.max(0, state.spreadStart - 2);
    render();
  }

  function handleNext() {
    if (!state) return;
    const total = Math.max(state.pages.length, 1);
    if (state.spreadStart + 2 < total) {
      state.spreadStart += 2;
      render();
    }
  }

  function handleSave() {
    if (!state) return;
    state.forceError = '';
    if (!validateState()) return;

    const tokens = window.BookLayout.linesToTokens(state.lines);
    const byId = new Map();
    for (const token of tokens) {
      if (token.type !== 'text') byId.set(token.id, token);
    }
    for (const image of state.item.book.images) {
      const token = byId.get(image.id);
      if (token) image.label = token.label;
    }
    state.item.book.tokens = tokens;
    modalInstance.hide();
  }

  function bind() {
    if (bound) return;
    bound = true;

    const modalEl = document.getElementById('booksEditorModal');
    const body = modalEl.querySelector('.modal-body');

    document.getElementById('booksEditorPrev').addEventListener('click', handlePrev);
    document.getElementById('booksEditorNext').addEventListener('click', handleNext);
    document.getElementById('booksEditorSave').addEventListener('click', handleSave);

    body.addEventListener('input', handleInput);
    body.addEventListener('keydown', handleKeydown);
    body.addEventListener('beforeinput', handleBeforeInput);
    body.addEventListener('paste', handlePaste);
    modalEl.addEventListener('copy', handleCopyCut);
    modalEl.addEventListener('cut', handleCopyCut);
    body.addEventListener('compositionstart', () => { if (state) state.composing = true; });
    body.addEventListener('compositionend', () => { if (state) state.composing = false; });

    modalEl.addEventListener('hidden.bs.modal', () => { state = null; });
  }

  async function open(item) {
    if (!item || !item.book) {
      alert('Нет данных книги');
      return;
    }

    const fullConfig = await window.electronAPI.getConfig();
    const colors = fullConfig?.color || {};

    for (const token of item.book.tokens) {
      if (token.type !== 'text' && !token.id) {
        token.id = window.BooksExport.nextCmdId();
      }
    }

    const atomLines = window.BookLayout.buildLines(item.book.tokens);
    const lines = atomsToLines(atomLines);
    const cmdMap = new Map();
    const cmdOrder = [];
    for (const token of item.book.tokens) {
      if (token.type !== 'text') {
        cmdMap.set(token.id, token);
        cmdOrder.push(token.id);
      }
    }

    state = {
      item,
      colors,
      lines,
      cmdMap,
      cmdOrder,
      spreadStart: 0,
      pages: [],
      errors: [],
      forceError: '',
      composing: false
    };

    bind();

    const modalEl = document.getElementById('booksEditorModal');
    if (!modalInstance) {
      modalInstance = new bootstrap.Modal(modalEl);
    }
    document.getElementById('booksEditorTitle').textContent =
      `Редактор: ${item.name || item.book.title || ''}`;

    render();
    modalInstance.show();
  }

  window.BooksEditor = { open };
})();
