"""The window: the first-run form, then one line per environment."""

import tkinter
from tkinter import messagebox, ttk

from service import CONNECTED, READY

REFRESH_MS = 500
TITLE = "Comanda · Impressão"
GOOD = "#1a7f37"
BAD = "#b3261e"


def ask_settings(root, check):
    """The first-run form. Returns (address, device id, secret) once `check` accepts them,
    None when the window is closed instead. `check` answers the problem to show, or None."""
    form = ttk.Frame(root, padding=16)
    form.grid(sticky="nsew")
    entries = []
    for line, (label, mask) in enumerate(
        (("Endereço da API", ""), ("ID do aparelho", ""), ("Segredo do aparelho", "•"))
    ):
        ttk.Label(form, text=label).grid(row=line, column=0, sticky="w", padx=(0, 8), pady=2)
        entry = ttk.Entry(form, width=48, show=mask)
        entry.grid(row=line, column=1, sticky="ew", pady=2)
        entries.append(entry)
    problem = ttk.Label(form, foreground=BAD)
    problem.grid(row=3, column=0, columnspan=2, sticky="w", pady=4)

    answers = []
    closed = tkinter.BooleanVar(root)

    def submit():
        values = [entry.get().strip() for entry in entries]
        problem.configure(text="Conectando...")
        root.update_idletasks()
        refusal = check(*values)
        if refusal:
            problem.configure(text=refusal)
            return
        answers.extend(values)
        closed.set(True)

    ttk.Button(form, text="Conectar", command=submit).grid(row=4, column=1, sticky="e")
    root.protocol("WM_DELETE_WINDOW", lambda: closed.set(True))
    root.wait_variable(closed)
    if not answers:
        return None
    form.destroy()
    return tuple(answers)


class EnvironmentLine:
    """Name, paper width, printer choice, test button and state of one environment."""

    def __init__(self, parent, line, environment_id, service):
        self.name = ttk.Label(parent)
        self.width = ttk.Label(parent)
        self.printer = ttk.Combobox(parent, state="readonly", width=32)
        self.printer.bind(
            "<<ComboboxSelected>>",
            lambda _: service.choose_printer(environment_id, self.printer.get()),
        )
        self.test = ttk.Button(
            parent, text="Testar", command=lambda: service.request_test(environment_id)
        )
        self.state = ttk.Label(parent, width=48)
        widgets = (self.name, self.width, self.printer, self.test, self.state)
        for column, widget in enumerate(widgets):
            widget.grid(row=line, column=column, sticky="w", padx=4, pady=4)

    def show(self, row, printers):
        self.name.configure(text=row.name)
        self.width.configure(text=row.width)
        self.printer.configure(values=printers)
        if self.printer.get() != row.printer:
            self.printer.set(row.printer)
        self.test.state(["!disabled" if row.printer else "disabled"])
        self.state.configure(text=row.state, foreground=GOOD if row.state == READY else BAD)


class Window:
    def __init__(self, root, service):
        self.root = root
        self.service = service
        self.lines = {}  # environment id -> EnvironmentLine
        header = ttk.Frame(root, padding=(12, 8))
        header.grid(row=0, column=0, sticky="ew")
        header.columnconfigure(0, weight=1)
        ttk.Label(header, text=TITLE).grid(row=0, column=0, sticky="w")
        self.connection = ttk.Label(header)
        self.connection.grid(row=0, column=1, sticky="e")
        ttk.Separator(root).grid(row=1, column=0, sticky="ew")
        self.table = ttk.Frame(root, padding=8)
        self.table.grid(row=2, column=0, sticky="nsew")
        root.protocol("WM_DELETE_WINDOW", self.close)
        self.refresh()

    def refresh(self):
        self.root.after(REFRESH_MS, self.refresh)
        snapshot = self.service.snapshot()
        connected = snapshot.connection == CONNECTED
        self.connection.configure(
            text=f"● {snapshot.connection}", foreground=GOOD if connected else BAD
        )
        if [row.environment_id for row in snapshot.rows] != list(self.lines):
            self.rebuild(snapshot.rows)
        for row in snapshot.rows:
            self.lines[row.environment_id].show(row, snapshot.printers)

    def rebuild(self, rows):
        for widget in self.table.winfo_children():
            widget.destroy()
        self.lines = {
            row.environment_id: EnvironmentLine(self.table, line, row.environment_id, self.service)
            for line, row in enumerate(rows)
        }

    def close(self):
        question = "Fechar o programa para de imprimir as comandas. Fechar mesmo?"
        if messagebox.askyesno(TITLE, question):
            self.root.destroy()
