import Image from "next/image";

import { type Attract, attractContent } from "@/lib/kiosk/attract";
import type { Language } from "@/lib/kiosk/strings";

import hero from "../../../public/kiosk/hero.jpg";

// Prototype 01-Main at 1080x1920 (canvas sizes x1.5). A Server Component: the
// journey renders it once per language and starts on a tap anywhere. The photo
// and phrases are the owner's when set in Loja (`attract`), else the kiosk's.
export function AttractScreen({
  brand,
  logo,
  attract,
  language,
  embedded = false,
}: {
  brand: string;
  logo: string | null;
  attract: Attract | undefined;
  language: Language;
  /** Drawn inside another page (Loja's preview), which has its own `main` and `h1`. */
  embedded?: boolean;
}) {
  const t = attractContent(attract, language);
  const Screen = embedded ? "div" : "main";
  const Title = embedded ? "p" : "h1";
  return (
    <Screen className="relative flex flex-1 flex-col justify-end overflow-hidden bg-night text-on-dark">
      <Image
        src={t.image ?? hero}
        alt=""
        fill
        priority
        sizes="1080px"
        placeholder={t.image ? "empty" : "blur"}
        className={`object-cover ${t.image ? "object-center" : "object-[42%_50%]"}`}
      />
      <div className="absolute inset-0 bg-[linear-gradient(to_top,rgba(20,20,20,0.95)_0%,rgba(20,20,20,0.75)_30%,rgba(20,20,20,0.12)_58%,rgba(20,20,20,0)_75%)]" />
      <div className="absolute inset-x-0 top-0 h-[330px] bg-[linear-gradient(to_bottom,rgba(20,20,20,0.55),rgba(20,20,20,0))]" />

      <div className="absolute top-[84px] left-[84px] flex flex-col gap-2">
        {logo ? (
          <div className="relative h-[108px] w-[360px]">
            <Image
              src={logo}
              alt={brand}
              fill
              sizes="360px"
              className="object-contain object-left"
            />
          </div>
        ) : (
          <div className="font-display text-[51px] font-medium tracking-[-0.01em]">
            {brand}
          </div>
        )}
        <div className="text-[29.5px] font-semibold text-on-dark/80">
          {t.tagline}
        </div>
      </div>

      <div className="relative flex flex-col gap-[54px] px-[84px] pb-[84px]">
        <div className="flex flex-col gap-[27px]">
          <Title className="font-display text-[150px] font-semibold leading-[0.94] tracking-[-0.03em] whitespace-pre-line text-balance">
            {t.title}
          </Title>
          <p className="max-w-[810px] text-[43px] leading-[1.4] text-on-dark/80">
            {t.body}
          </p>
        </div>
        <div className="flex h-[180px] items-center justify-between rounded-full bg-accent pr-6 pl-[66px] text-on-accent">
          <span className="text-[48px] font-bold tracking-[-0.01em]">{t.cta}</span>
          <span className="flex size-[132px] items-center justify-center rounded-full bg-ink text-on-dark">
            <svg
              width="57"
              height="57"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V11" />
              <path d="M12 10.5V9a1.5 1.5 0 0 1 3 0v2" />
              <path d="M15 10.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-2.7l-1.6-2.5a1.5 1.5 0 0 1 2.4-1.8L9 15.5" />
            </svg>
          </span>
        </div>
      </div>
    </Screen>
  );
}
