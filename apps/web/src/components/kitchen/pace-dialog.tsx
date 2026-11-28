"use client";

import { useEffect, useState } from "react";

import type { components } from "@/lib/core-api";

type StorePace = components["schemas"]["StorePace"];
type Pace = StorePace["pace"];

const clock = new Intl.DateTimeFormat("pt-BR", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/Sao_Paulo",
});

/** "10:57" in the restaurant's timezone. */
const hhmm = (at: number | string) => clock.format(typeof at === "string" ? Date.parse(at) : at);

const DOT = { NORMAL: "bg-leaf", BUSY: "bg-detail", PAUSED: "bg-danger" } as const;

/** The header button (prototype K1): "Ritmo normal ~8 min", "Pausado até 10:57". */
export function PaceButton({ pace, onPress }: { pace: StorePace | null; onPress: () => void }) {
  const label = !pace
    ? "Ritmo"
    : pace.pace === "PAUSED"
      ? "Pausado"
      : pace.pace === "BUSY"
        ? "Movimentado"
        : "Normal";
  const hint = !pace
    ? null
    : pace.pace === "PAUSED"
      ? pace.pausedUntil && `até ${hhmm(pace.pausedUntil)}`
      : `~${pace.waitMinutes[pace.pace]} min`;
  return (
    <button
      onClick={onPress}
      className={`flex h-[60px] items-center gap-2.5 rounded-[15px] px-4 text-[24px] font-bold transition-transform active:scale-[.97] ${
        pace?.pace === "PAUSED" ? "bg-danger text-on-dark" : "bg-surface text-ink"
      }`}
    >
      <span className={`size-[13px] rounded-full ${pace?.pace === "PAUSED" ? "bg-surface" : pace ? DOT[pace.pace] : "bg-line"}`} />
      {label}
      {hint && <span className={`font-normal ${pace?.pace === "PAUSED" ? "" : "text-muted"}`}>{hint}</span>}
    </button>
  );
}

/**
 * "Ritmo da cozinha" (prototype K4, plan G-K5): Normal, Movimentado, or pause
 * the kiosk for 15 or 30 minutes (contract: no open-ended pause; Go resumes by
 * itself). One store-level pace, also on the back office's Início.
 */
export function PaceDialog({
  pace,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  pace: StorePace;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: (pace: Pace, pauseMinutes?: 15 | 30) => void;
}) {
  const [picked, setPicked] = useState<Pace>(pace.pace);
  const [minutes, setMinutes] = useState<15 | 30>(15);
  // The resume time moves with the clock while the dialog is open.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  const options: { value: Pace; title: string; desc: string; badge: string; tone: string }[] = [
    {
      value: "NORMAL",
      title: "Normal",
      desc: `Pedido pronto em cerca de ${pace.waitMinutes.NORMAL} min.`,
      badge: `~${pace.waitMinutes.NORMAL} min`,
      tone: "bg-leaf text-on-dark",
    },
    {
      value: "BUSY",
      title: "Movimentado",
      desc: "O totem avisa que vai demorar um pouco mais.",
      badge: `~${pace.waitMinutes.BUSY} min`,
      tone: "bg-accent text-on-accent",
    },
    {
      value: "PAUSED",
      title: "Pausar pedidos no totem",
      desc: "O totem mostra “Estamos com muitos pedidos” e indica o balcão.",
      badge: "Pausado",
      tone: "bg-danger text-on-dark",
    },
  ];
  const paused = picked === "PAUSED";
  const until = pace.pace === "PAUSED" && pace.pausedUntil ? hhmm(pace.pausedUntil) : null;
  const confirmLabel = paused
    ? `Pausar por ${minutes} min`
    : picked === pace.pace
      ? "Manter"
      : picked === "BUSY"
        ? "Mudar para movimentado"
        : pace.pace === "PAUSED"
          ? "Retomar agora"
          : "Voltar ao normal";

  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center bg-[rgba(20,18,16,.6)] px-4 pt-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pace-title"
        className="flex max-h-[calc(100dvh-32px)] w-[920px] max-w-full animate-fade-in flex-col gap-4 overflow-y-auto rounded-[22px] bg-surface px-9 pt-7 pb-6 text-ink"
      >
        <div className="flex flex-col gap-1.5">
          <h2 id="pace-title" className="text-[38px] font-bold">
            Ritmo da cozinha
          </h2>
          <p className="text-[23px] leading-[1.4] text-muted">
            O totem mostra ao cliente quanto vai demorar. Vale para a loja toda e aparece também no
            Início do back office.
          </p>
        </div>

        <div role="radiogroup" aria-label="Ritmo" className="flex flex-col gap-2.5">
          {options.map((option) => {
            const on = option.value === picked;
            const current = option.value === pace.pace;
            return (
              <button
                key={option.value}
                role="radio"
                aria-checked={on}
                onClick={() => setPicked(option.value)}
                className={`flex min-h-[96px] items-center gap-[18px] rounded-2xl px-5 py-3 text-left transition-transform active:scale-[.99] ${
                  on ? "border-4 border-ink bg-butter" : "border-[3px] border-line bg-surface"
                }`}
              >
                <span
                  className={`flex size-[38px] shrink-0 items-center justify-center rounded-full border-4 ${
                    on ? "border-ink" : "border-[#8c877f]"
                  }`}
                >
                  <span className={`size-[18px] rounded-full ${on ? "bg-ink" : ""}`} />
                </span>
                <span className="flex grow flex-col gap-1">
                  <span className="text-[29px] font-bold">
                    {option.title}
                    {current && (option.value === "PAUSED" && until ? ` · até ${until}` : " · agora")}
                  </span>
                  <span className="text-[22px] text-muted">{option.desc}</span>
                </span>
                <span
                  className={`flex h-11 items-center rounded-[22px] px-[18px] text-[24px] font-bold whitespace-nowrap ${option.tone}`}
                >
                  {option.badge}
                </span>
              </button>
            );
          })}
        </div>

        {paused && (
          <div className="flex flex-col gap-2.5 rounded-2xl bg-chip px-[18px] py-3.5">
            <span className="text-[25px] font-bold">Por quanto tempo?</span>
            <div role="radiogroup" aria-label="Duração da pausa" className="flex gap-2">
              {([15, 30] as const).map((m) => (
                <button
                  key={m}
                  role="radio"
                  aria-checked={m === minutes}
                  onClick={() => setMinutes(m)}
                  className={`h-[64px] rounded-[14px] px-6 text-[24px] font-bold transition-transform active:scale-[.97] ${
                    m === minutes
                      ? "bg-ink text-on-dark"
                      : "border-[3px] border-line bg-surface text-ink"
                  }`}
                >
                  {m} min
                </button>
              ))}
            </div>
            <span className="text-[22px] text-muted">
              Volta sozinho para Normal às {hhmm(now + minutes * 60_000)}. Dá para retomar antes,
              aqui ou no Início.
            </span>
          </div>
        )}

        {error && (
          <p role="alert" className="text-[22px] font-bold text-danger">
            {error}
          </p>
        )}

        <div className="flex gap-3 pt-1">
          <button
            onClick={onCancel}
            className="h-[76px] flex-1 rounded-2xl border-[3px] border-ink bg-surface text-[27px] font-bold transition-transform active:scale-[.97]"
          >
            Cancelar
          </button>
          <button
            onClick={() =>
              picked === pace.pace && !paused ? onCancel() : onConfirm(picked, paused ? minutes : undefined)
            }
            disabled={busy}
            className="h-[76px] flex-[1.6_1_0] rounded-2xl bg-accent text-[28px] font-bold text-on-accent transition-transform active:scale-[.97] disabled:opacity-60"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
