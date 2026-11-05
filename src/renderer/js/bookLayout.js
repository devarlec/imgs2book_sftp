window.BookLayout = {
  PAGE_WIDTH: 114,
  PAGE_HEIGHT: 128,
  LINE_HEIGHT: 9,
  MAX_LINES: Math.floor(128 / 9),
  MAX_PAGES: 100,

  charWidth(ch) {
    const widths = window.McFontWidths || {};
    let width = widths[ch];
    if (width === undefined) width = 5;
    if (width < 0) return 0;
    if (width === 0) return 0.5;
    return width + 1;
  },

  textWidth(text) {
    let total = 0;
    for (const ch of String(text)) {
      total += this.charWidth(ch);
    }
    return total;
  },

  atomWidth(atom) {
    if (atom.type === 'cmd') {
      return this.textWidth(atom.token.label);
    }
    if (atom.type === 'space') {
      return this.charWidth(' ');
    }
    return this.charWidth(atom.ch);
  },

  toAtoms(tokens) {
    const atoms = [];
    for (const token of tokens) {
      if (token.type !== 'text') {
        atoms.push({ type: 'cmd', token });
        continue;
      }
      for (const ch of String(token.text || '')) {
        if (ch === '\n') {
          atoms.push({ type: 'newline' });
        } else if (ch === ' ') {
          atoms.push({ type: 'space', ch });
        } else {
          atoms.push({ type: 'text', ch });
        }
      }
    }
    return atoms;
  },

  trimTrailingSpaces(line) {
    let end = line.length;
    while (end > 0 && line[end - 1].type === 'space') end--;
    return line.slice(0, end);
  },

  trimLeadingSpaces(line) {
    let start = 0;
    while (start < line.length && line[start].type === 'space') start++;
    return line.slice(start);
  },

  lineWidth(line) {
    return line.reduce((sum, atom) => sum + this.atomWidth(atom), 0);
  },

  lastSpaceIndex(line) {
    for (let i = line.length - 1; i >= 0; i--) {
      if (line[i].type === 'space') return i;
    }
    return -1;
  },

  buildLines(tokens) {
    const atoms = this.toAtoms(tokens);
    const lines = [];
    let line = [];
    let width = 0;

    const flush = () => {
      lines.push(line);
      line = [];
      width = 0;
    };

    for (const atom of atoms) {
      if (atom.type === 'newline') {
        flush();
        continue;
      }

      const atomWidth = this.atomWidth(atom);

      while (line.length > 0 && width + atomWidth > this.PAGE_WIDTH) {
        const spaceIndex = this.lastSpaceIndex(line);
        if (spaceIndex < 0) {
          lines.push(line);
          line = [];
          width = 0;
          break;
        }

        const before = line.slice(0, spaceIndex + 1);
        const after = line.slice(spaceIndex + 1);
        lines.push(before);
        line = after;
        width = this.lineWidth(line);
      }

      line.push(atom);
      width += atomWidth;
    }

    flush();
    return lines;
  },

  lineChars(line) {
    let total = 0;
    for (const atom of line) {
      total += atom.type === 'cmd' ? atom.token.label.length : 1;
    }
    return total;
  },

  paginateLines(lines, { strict = true } = {}) {
    const pages = [];
    let page = [];

    const pushPage = () => {
      if (page.length > 0) {
        pages.push(page);
        page = [];
      }
    };

    for (const line of lines) {
      if (page.length >= this.MAX_LINES) {
        pushPage();
      }
      page.push(line);
    }

    pushPage();

    if (strict && pages.length > this.MAX_PAGES) {
      throw new Error(`кодекс получился больше ${this.MAX_PAGES} страниц`);
    }
    return pages;
  },

  buildPages(bookItems) {
    const pages = [];
    for (const item of bookItems) {
      const lines = this.buildLines(item.book.tokens);
      const bookPages = this.paginateLines(lines, { strict: false });
      pages.push(...bookPages);
    }
    if (pages.length > this.MAX_PAGES) {
      throw new Error(`кодекс получился больше ${this.MAX_PAGES} страниц`);
    }
    return pages;
  },

  linesToTokens(lines) {
    const tokens = [];
    lines.forEach((line, lineIndex) => {
      for (const item of line) {
        tokens.push(item);
      }
      if (lineIndex < lines.length - 1) {
        tokens.push({ type: 'text', text: '\n' });
      }
    });
    return tokens;
  }
};
