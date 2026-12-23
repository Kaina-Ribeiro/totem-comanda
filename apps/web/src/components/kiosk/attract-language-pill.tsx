import { Globe } from "./icons";

/** The language pill over the opening screen's top right corner; its tap does not start the journey. */
export function AttractLanguagePill({ label, onPress }: { label: string; onPress?: () => void }) {
  return (
    <div className="absolute top-[72px] right-[84px]" onClick={(e) => e.stopPropagation()}>
      <button
        // The preview draws it inside Loja's form, where it must not be the submit button.
        type="button"
        onClick={onPress}
        className="flex h-[84px] items-center gap-4 rounded-full bg-surface/90 pr-9 pl-6 text-[32px] font-bold text-ink"
      >
        <Globe size={36} />
        {label}
      </button>
    </div>
  );
}
