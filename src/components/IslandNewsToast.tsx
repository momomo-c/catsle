import { PixelPawIcon } from './PixelIcons';

interface IslandNewsToastProps {
  message: string | null;
}

export function IslandNewsToast({ message }: IslandNewsToastProps) {
  return (
    <div
      aria-live="polite"
      className={`pointer-events-none fixed bottom-16 sm:bottom-[4.5rem] left-1/2 z-[15] -translate-x-1/2 px-3 transition-all duration-300 ${
        message ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0'
      }`}
    >
      {message && (
        <div className="retro-panel flex max-w-[92vw] sm:max-w-md items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium text-[#463322]">
          <PixelPawIcon className="h-4 w-4 shrink-0" />
          <span className="leading-snug">{message}</span>
        </div>
      )}
    </div>
  );
}
