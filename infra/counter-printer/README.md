# Counter printer: order tickets on the counter PC (COM-223)

A small Windows program that prints each environment's order ticket (Cozinha, Bar, ...) on the
printer chosen for it. It signs in to the Core API as a `KITCHEN` device, asks for tickets every
3 seconds, prints them and only then confirms them. A ticket that was not confirmed stays waiting
in the API, the waiter app warns about it, and it prints when the printer is back.

Python 3.13 standard library only (`ctypes`, `tkinter`); PyInstaller is used to build the `.exe`.

## Set up the counter PC

Windows 10 x64. Do the steps in order.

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
- Leave the printer's "Keep printed documents" option off (the default): with it on, no job ever
  leaves the queue, so no ticket is ever confirmed.

### 2. Build the program

On a Windows x64 PC (this one or any other), with internet:

1. Install Python 3.13 (64-bit) from python.org, keeping "tcl/tk and IDLE" and the `py` launcher.
2. Copy this folder to the PC.
3. Run `build.cmd`. The result is `dist\ComandaImpressao.exe`.

Copy the `.exe` to a folder where it will stay, such as
`%LOCALAPPDATA%\Programs\ComandaImpressao\`: it registers that path to start with Windows. The
counter PC needs neither Python nor this folder afterwards.

If Windows Defender removes the file, change `--onefile` to `--onedir` in `build.cmd` and copy the
whole `dist\ComandaImpressao\` folder instead.

### 3. Create the device

In the back office, "Aparelhos", create a `KITCHEN` device of its own (for example "Impressão do
balcão"), so it can be disabled alone. Keep its id and secret at hand.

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
- Leave the window open or minimised. Closing it stops the printing.
- In the waiter app, keep "Imprimir comandas da cozinha" (browser printing) off, or every order
  prints twice.

To stop it from starting with Windows:
`reg delete HKCU\Software\Microsoft\Windows\CurrentVersion\Run /v ComandaImpressao /f`

## What the window says

| On each environment | Meaning |
| --- | --- |
| Pronta | A printer is chosen and nothing failed |
| Escolha a impressora | No printer chosen: its tickets wait |
| Impressora não encontrada | Windows no longer has the chosen printer |
| Impressão desligada no painel | "Imprimir comandas" is off in the back office; "Testar" still works |
| Erro: impressora desligada ou desconectada | The USB printer is not there |
| Erro: há uma impressão parada na fila do Windows | Open the printer's queue and cancel the job |
| Erro: a impressora não respondeu | The job did not leave the queue in 15 s; it was cancelled |
| Erro: o Windows recusou a impressão / falha no serviço de impressão | See the log |

An error stays until a ticket or a test page prints on that printer. The top line says
"Conectado", "Sem conexão", "Credenciais recusadas" or "Aparelho desativado".

**No paper is not detected.** The BT58 takes the job with the roll out, the ticket counts as
printed and is lost; reprint it from the waiter app.

## Log

`%LOCALAPPDATA%\ComandaImpressao\program.log` (rotated, 1 MB, 3 old files). One line per change,
with order number, environment id and printer; never the secret or what a ticket says.

| Question | Look for |
| --- | --- |
| Is it printing? | `event=ticket outcome=printed` followed by `outcome=confirmed` |
| Did something fail? | `outcome=failure` |
| Why? | the same line: `event=print ... reason=printer_off`, `event=api ... step=next reason=unreachable detail=...`, `event=program ... reason=<error> at=<function>:<line>` |

```powershell
Select-String -Path $env:LOCALAPPDATA\ComandaImpressao\program.log -Pattern "outcome=failure"
```

## Check the Windows side from a command line

With Python on the PC, in this folder (also over SSH, without the window):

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
- [ ] No paper, and cover open: write down what happens. A ticket counted as printed here is lost.
- [ ] Restart Windows and sign in: the program opens by itself.
- [ ] Open it twice: the second one says it is already open.

## Tests

On any computer with Python 3.13 (the Windows calls, the window and the build are not covered):

```bash
python3 -m unittest discover -s infra/counter-printer -p 'test_*.py'
```
