#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Редактор словаря алиасов предметов для диалогов Prepare_class.

Запуск:
    python3 dialogs/items/alias_editor.py [путь_к_json]

Данные: {"version": 1, "items": {"<алиас 1>": {"item": "...", "aliases": ["...", "..."]}}}
"""

import json
import math
import os
import sys
import tkinter as tk
from tkinter import filedialog, messagebox, ttk

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_PATH = os.path.join(HERE, "item_aliases.json")
PAGE_SIZE = 5


def empty_data():
    return {"version": 1, "items": {}}


def empty_record():
    return {"item": "", "alias1": "", "alias2": ""}


def load_data(path):
    with open(path, "r", encoding="utf-8") as handle:
        data = json.load(handle)
    if not isinstance(data, dict):
        raise ValueError("корень JSON должен быть объектом")
    if not isinstance(data.get("items"), dict):
        raise ValueError('в JSON нет объекта "items"')
    return data


class AliasEditor:
    def __init__(self, root, path):
        self.root = root
        self.path = path
        self.records = []
        self.filtered = []
        self.page = 0
        self.page_rows = []
        self._suspend_search = False

        root.title("Алиасы предметов - Prepare_class")
        root.geometry("1150x430")
        root.minsize(900, 340)

        self._build_ui()
        self.load(path)

    # ---------- UI ----------

    def _build_ui(self):
        toolbar = ttk.Frame(self.root, padding=(8, 6))
        toolbar.pack(fill="x")

        ttk.Button(toolbar, text="Открыть...", command=self.choose_file).pack(side="left")
        ttk.Button(toolbar, text="Сохранить", command=self.save).pack(side="left", padx=(6, 0))
        ttk.Button(toolbar, text="Добавить строку", command=self.add_empty_row).pack(
            side="left", padx=(18, 0)
        )

        self.path_var = tk.StringVar(value=self.path)
        ttk.Label(toolbar, textvariable=self.path_var, foreground="#555").pack(side="right")

        searchbar = ttk.Frame(self.root, padding=(8, 0, 8, 4))
        searchbar.pack(fill="x")
        ttk.Label(searchbar, text="Поиск по алиасам:").pack(side="left")
        self.search_var = tk.StringVar(value="")
        self.search_entry = ttk.Entry(searchbar, textvariable=self.search_var)
        self.search_entry.pack(side="left", fill="x", expand=True, padx=(6, 6))
        ttk.Button(searchbar, text="Очистить", command=self.clear_search).pack(side="left")
        self.search_var.trace_add("write", self._on_search_changed)

        header = ttk.Frame(self.root, padding=(8, 0))
        header.pack(fill="x")
        header.columnconfigure(0, weight=6)
        header.columnconfigure(1, weight=3)
        header.columnconfigure(2, weight=3)
        header.columnconfigure(3, weight=0)
        ttk.Label(header, text="item с NBT").grid(row=0, column=0, sticky="w")
        ttk.Label(header, text="Алиас 1 (латиница)").grid(
            row=0, column=1, sticky="w", padx=(6, 0)
        )
        ttk.Label(header, text="Алиас 2 (русский)").grid(
            row=0, column=2, sticky="w", padx=(6, 0)
        )

        self.rows_frame = ttk.Frame(self.root, padding=(8, 4))
        self.rows_frame.pack(fill="both", expand=True)
        self._bind_wheel(self.rows_frame)

        pager = ttk.Frame(self.root, padding=(8, 0, 8, 2))
        pager.pack(fill="x")
        self.prev_btn = ttk.Button(pager, text="◀", width=3, command=self.prev_page)
        self.prev_btn.pack(side="left")
        self.page_var = tk.StringVar(value="")
        ttk.Label(pager, textvariable=self.page_var).pack(side="left", padx=(8, 8))
        self.next_btn = ttk.Button(pager, text="▶", width=3, command=self.next_page)
        self.next_btn.pack(side="left")

        self.status_var = tk.StringVar(value="")
        ttk.Label(
            self.root, textvariable=self.status_var, padding=(8, 4), foreground="#555"
        ).pack(fill="x")

    def _bind_wheel(self, widget):
        widget.bind("<MouseWheel>", self._on_mousewheel, add="+")
        widget.bind("<Button-4>", self._on_mousewheel, add="+")
        widget.bind("<Button-5>", self._on_mousewheel, add="+")

    def _on_mousewheel(self, event):
        if event.num == 4:
            self.prev_page()
        elif event.num == 5:
            self.next_page()
        elif getattr(event, "delta", 0):
            if event.delta > 0:
                self.prev_page()
            else:
                self.next_page()
        return "break"

    # ---------- search / paging ----------

    def _normalize_search(self, value):
        return str(value or "").strip().lower().replace("ё", "е")

    def _on_search_changed(self, *_args):
        if getattr(self, '_suspend_search', False):
            return
        self.apply_filter()

    def clear_search(self):
        self.search_var.set("")
        self.search_entry.focus_set()

    def _page_count(self):
        return max(1, math.ceil(len(self.filtered) / PAGE_SIZE))

    def rebuild_filter(self):
        query = self._normalize_search(self.search_var.get())
        if not query:
            self.filtered = list(range(len(self.records)))
        else:
            self.filtered = [
                index
                for index, record in enumerate(self.records)
                if query in self._normalize_search(record["alias1"])
                or query in self._normalize_search(record["alias2"])
            ]
        self.page = max(0, min(self.page, self._page_count() - 1))

    def apply_filter(self):
        self.commit_page()
        self.page = 0
        self.rebuild_filter()
        self.render_page()

    def prev_page(self):
        self.commit_page()
        if self.page > 0:
            self.page -= 1
        self.render_page()

    def next_page(self):
        self.commit_page()
        if self.page < self._page_count() - 1:
            self.page += 1
        self.render_page()

    # ---------- rows ----------

    def clear_rows(self):
        for child in self.rows_frame.winfo_children():
            child.destroy()
        self.page_rows = []

    def add_row_widget(self, record_index):
        record = self.records[record_index]
        frame = ttk.Frame(self.rows_frame)
        frame.pack(fill="x", pady=1)
        frame.columnconfigure(0, weight=6)
        frame.columnconfigure(1, weight=3)
        frame.columnconfigure(2, weight=3)
        frame.columnconfigure(3, weight=0)

        item_var = tk.StringVar(value=record["item"])
        alias1_var = tk.StringVar(value=record["alias1"])
        alias2_var = tk.StringVar(value=record["alias2"])

        item_entry = ttk.Entry(frame, textvariable=item_var)
        alias1_entry = ttk.Entry(frame, textvariable=alias1_var)
        alias2_entry = ttk.Entry(frame, textvariable=alias2_var)

        item_entry.grid(row=0, column=0, sticky="ew")
        alias1_entry.grid(row=0, column=1, sticky="ew", padx=(6, 0))
        alias2_entry.grid(row=0, column=2, sticky="ew", padx=(6, 0))

        delete_btn = ttk.Button(
            frame, text="x", width=3,
            command=lambda index=record_index: self.delete_record(index)
        )
        delete_btn.grid(row=0, column=3, padx=(6, 0))

        for widget in (frame, item_entry, alias1_entry, alias2_entry):
            self._bind_wheel(widget)

        self.page_rows.append({
            "index": record_index,
            "frame": frame,
            "item": item_var,
            "a1": alias1_var,
            "a2": alias2_var
        })

    def commit_page(self):
        for row in self.page_rows:
            index = row["index"]
            if 0 <= index < len(self.records):
                self.records[index] = {
                    "item": row["item"].get().strip(),
                    "alias1": row["a1"].get().strip(),
                    "alias2": row["a2"].get().strip()
                }

    def render_page(self):
        self.clear_rows()
        start = self.page * PAGE_SIZE
        indices = self.filtered[start:start + PAGE_SIZE]

        if not indices:
            ttk.Label(
                self.rows_frame, text="Нет записей по фильтру",
                foreground="#777"
            ).pack(anchor="w", pady=8)
        else:
            for index in indices:
                self.add_row_widget(index)

        total = self._page_count()
        self.page_var.set(f"Страница {self.page + 1} / {total}   (записей: {len(self.filtered)})")
        self.prev_btn.state(["disabled"] if self.page <= 0 else ["!disabled"])
        self.next_btn.state(["disabled"] if self.page >= total - 1 else ["!disabled"])

    def add_empty_row(self):
        self.commit_page()
        if self.search_var.get():
            self.search_var.set("")
        self.records.append(empty_record())
        self.rebuild_filter()
        self.page = self._page_count() - 1
        self.render_page()

    def delete_record(self, record_index):
        self.commit_page()
        if 0 <= record_index < len(self.records):
            del self.records[record_index]
        if not self.records:
            self.records = [empty_record() for _ in range(PAGE_SIZE)]
        self.rebuild_filter()
        self.render_page()

    # ---------- load / save ----------

    def choose_file(self):
        path = filedialog.askopenfilename(
            title="Файл словаря алиасов",
            initialdir=os.path.dirname(self.path) or HERE,
            filetypes=[("JSON", "*.json"), ("Все файлы", "*.*")],
        )
        if path:
            self.load(path)

    def load(self, path):
        self.path = path
        self.path_var.set(path)

        data = empty_data()
        if os.path.exists(path):
            try:
                data = load_data(path)
            except Exception as error:  # noqa: BLE001
                messagebox.showerror("Ошибка", f"Не удалось прочитать файл:\n{error}")
                data = empty_data()

        records = []
        for key, record in data["items"].items():
            record = record if isinstance(record, dict) else {}
            aliases = record.get("aliases") or []
            if not isinstance(aliases, list):
                aliases = []
            alias1 = str(aliases[0]) if len(aliases) > 0 else str(key)
            alias2 = str(aliases[1]) if len(aliases) > 1 else ""
            records.append({
                "item": str(record.get("item", "")),
                "alias1": alias1,
                "alias2": alias2
            })

        if not records:
            records = [empty_record() for _ in range(PAGE_SIZE)]

        self.clear_rows()
        self.records = records
        self._suspend_search = True
        self.search_var.set("")
        self._suspend_search = False
        self.page = 0
        self.rebuild_filter()
        self.render_page()
        self.status_var.set(f"Загружено записей: {len(data['items'])}")

    def collect(self):
        self.commit_page()
        items = {}
        for index, record in enumerate(self.records, 1):
            item = record["item"].strip()
            alias1 = record["alias1"].strip()
            alias2 = record["alias2"].strip()
            if not item and not alias1 and not alias2:
                continue
            if not item:
                raise ValueError(f"строка {index}: пустой item")
            if not alias1:
                raise ValueError(f"строка {index}: пустой алиас 1")
            if alias1 in items:
                raise ValueError(f"строка {index}: алиас 1 повторяется: {alias1}")
            aliases = [alias1]
            if alias2:
                aliases.append(alias2)
            items[alias1] = {"item": item, "aliases": aliases}
        return {"version": 1, "items": items}

    def save(self):
        try:
            data = self.collect()
        except ValueError as error:
            messagebox.showerror("Ошибка", str(error))
            return

        try:
            with open(self.path, "w", encoding="utf-8") as handle:
                json.dump(data, handle, ensure_ascii=False, indent=2)
                handle.write("\n")
        except OSError as error:
            messagebox.showerror("Ошибка", f"Не удалось сохранить файл:\n{error}")
            return

        self.status_var.set(f"Сохранено записей: {len(data['items'])} -> {self.path}")
        messagebox.showinfo("Готово", f"Сохранено записей: {len(data['items'])}")


def main():
    path = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_PATH
    root = tk.Tk()
    AliasEditor(root, path)
    root.mainloop()


if __name__ == "__main__":
    main()
