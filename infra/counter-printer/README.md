# Counter printer: order tickets on the counter PC (COM-223)

A small Windows program that prints each environment's order ticket (Cozinha, Bar, ...) on the
printer chosen for it. It signs in to the Core API as a `KITCHEN` device, asks for tickets every
3 seconds, prints them and only then confirms them. A ticket that was not confirmed stays waiting
in the API, the waiter app warns about it, and it prints when the printer is back.

Python 3.13 standard library only (`ctypes`, `tkinter`); PyInstaller is used to build the `.exe`.

## Set up the counter PC

Windows 10 x64. Do the steps in order.

**One PC only.** Do not run the program on two PCs: both would fetch and print the same tickets.

### 1. Add the printer

Plug the thermal printer into USB and switch it on. Windows adds no printer by itself, so in
PowerShell **as administrator**:

```powershell
Add-PrinterDriver -Name "Generic / Text Only"
Add-Printer -Name "BT58" -DriverName "Generic / Text Only" -PortName USB001
```

`Get-PrinterPort` lists the ports if `USB001` is not the right one.

- **Always use the same USB socket.** Another socket can give the printer another port, and the
  program then says it is off or unplugged.
- Leave the printer's "Keep printed documents" option off (the default). With it on, no job ever
  leaves the queue: each one is cancelled after 15 s and **the same ticket prints again and
  again**.

### 2. Build the program

On a Windows x64 PC (this one or any other), with internet:

1. Install Python 3.13 (64-bit) from python.org, keeping "tcl/tk and IDLE" and the `py` launcher.
2. Copy this folder to the PC.
3. Run `build.cmd` (a double-click is enough; the window stays open at the end). The result is
   `dist\ComandaImpressao.exe`. From a script or over SSH, set `NOPAUSE` so it does not wait for a
   key: `set NOPAUSE=1&& build.cmd` in `cmd`, `$env:NOPAUSE=1; .\build.cmd` in PowerShell.

Copy the `.exe` to a folder where it will stay, such as
`%LOCALAPPDATA%\Programs\ComandaImpressao\`: it registers that path to start with Windows. The
counter PC needs neither Python nor this folder afterwards.

If Windows Defender removes the file, change `--onefile` to `--onedir` in `build.cmd` and copy the
whole `dist\ComandaImpressao\` folder instead.

### 3. Create the device and set the width

In the back office:

1. In "Aparelhos", create a `KITCHEN` device of its own (for example "Impressão do balcão"), so it
   can be disabled alone. Keep its id and secret at hand.
2. In "Ambientes", set the width of Cozinha to **"56/58 mm"** for the BT58: it starts at 80 mm.
   Create the other environments (for example Bar) at the same width. Leave "Imprimir comandas"
   off for now.

### 4. First run

Open `ComandaImpressao.exe` and type the API address (`https://...`), the device id and the
secret. Then choose a printer for each environment and press "Testar": the page shows the
environment's name, accents and a ruler across the whole paper.

The address and the printers are kept in `%APPDATA%\ComandaImpressao\settings.json`, the secret
protected by Windows for that user (DPAPI). To enter the credentials again, close the program and
delete that file.

### 5. Keep the PC ready

- The program runs only while its Windows user is signed in: keep it signed in.
- Turn sleep off (`powercfg /change standby-timeout-ac 0`, as administrator).
- Leave the window open or minimised. Closing it stops the printing (it first waits, up to 25 s,
  for a ticket being printed).
- In the waiter app, keep "Imprimir comandas da cozinha" (browser printing) off, or every order
  prints twice.
- **Do not cancel jobs in the printer's queue by hand** unless the window says one is stuck. A job
  you delete while the printer is on counts as printed, and that ticket is lost.

### 6. Turn printing on

Last, when the test pages print right, the checklist below has passed and the waiter app with the
warning and "Reimprimir" is in use: in the back office, "Ambientes", turn "Imprimir comandas" on
for Cozinha and the other environments.

### Stopping it for good

The program writes its start-with-Windows entry again every time it starts, so removing the entry
alone does not last. Close the program, delete `ComandaImpressao.exe` (and its folder), then
remove the entry:

```powershell
reg delete HKCU\Software\Microsoft\Windows\CurrentVersion\Run /v ComandaImpressao /f
```

## What the window says

| On each environment | Meaning |
| --- | --- |
| Pronta | A printer is chosen and nothing failed |
| Escolha a impressora | No printer chosen: its tickets wait |
| Impressora não encontrada | Windows no longer has the chosen printer |
| Impressão desligada no painel | "Imprimir comandas" is off in the back office; "Testar" still works |
| Erro: impressora desligada ou desconectada | The USB printer is not there |
| Erro: há uma impressão parada na fila do Windows | A job does not leave the queue. Open the printer's queue and cancel it; if it stays, restart the PC |
| Erro: havia uma impressão parada na fila; tentando de novo | A job left from before was deleted; the ticket prints on the next try. Nothing to do |
| Erro: a impressora não respondeu | The job did not leave the queue in 15 s; it was cancelled |
| Erro: o Windows recusou a impressão / falha no serviço de impressão | See the log |

An error stays until a ticket or a test page prints on that printer; an error about the printer's
queue goes away once the queue is clear. The top line says "Conectado", "Sem conexão",
"Credenciais recusadas" or "Aparelho desativado".

Each printer's queue is cleared of jobs left behind by the program before anything is sent, also
after an environment moved to another printer or had printing turned off, and once at start for
the printers nothing is mapped to. That last check runs only once: a job it cannot delete is only
logged, so empty that queue in Windows.

**No paper and an open cover are not detected.** Tested on the BT58: the job leaves the queue as
if printed, so the ticket counts as printed and is lost. Reprint it from the waiter app.

## Log

`%LOCALAPPDATA%\ComandaImpressao\program.log` (rotated, 1 MB, 3 old files). One line per change,
with order number, environment id and printer; never the secret or what a ticket says.

| Question | Look for |
| --- | --- |
| Is it printing? | `event=ticket outcome=printed` followed by `outcome=confirmed` |
| Did something fail? | `outcome=failure` |
| Why? | the same line: `event=print ... reason=printer_off`, `event=api ... step=next reason=unreachable detail=...`, `event=program ... reason=<error> at=<function>:<line>`; a Windows failure adds `winerror=<code>` |

An environment deleted in the back office shows once as `event=environment outcome=gone`. A job
that could not be cancelled after a failed send shows as `event=cancel outcome=failure`; a
leftover job that cannot be deleted shows as `event=print` with `reason=job_stuck` or
`reason=spooler_error`.

```powershell
Select-String -Path $env:LOCALAPPDATA\ComandaImpressao\program.log -Pattern "outcome=failure"
```

## Check the Windows side from a command line

With Python on the PC, in this folder (also over SSH, without the window). Close the program
before `test`, or the two may get in each other's way; `test` never deletes a job already queued.

```powershell
python spooler_check.py list           # printers, ports, USB device present, job of ours queued
python spooler_check.py test "BT58"    # test page through the same rule: confirmed, or why not
```

## Checklist on the real printer

Run it before turning "Imprimir comandas" on in a store (design, sections 8 and 12).

- [ ] "Testar": accents are right and the ruler fills one line.
- [ ] Two tickets in a row come out separate, and the tear bar does not cut the last line.
- [ ] Printer switched off with a ticket waiting: the error shows, nothing is confirmed (the
      waiter app warns), and it prints once when the printer is back.
- [ ] The same with the USB cable unplugged.
- [ ] The same switched off in the middle of a long ticket (a repeat is expected, a loss is not).
- [ ] On battery with the cable out: not confirmed.
- [ ] No paper, and cover open: expected to count as printed and be lost (known on the BT58).
      Another printer model may behave differently: write down what happens.
- [ ] Restart Windows and sign in: the program opens by itself.
- [ ] Open it twice: the second one says it is already open.

## Tests

On any computer with Python 3.13 (the Windows calls, the window and the build are not covered):

```bash
python3 -m unittest discover -s infra/counter-printer -p 'test_*.py'
```
