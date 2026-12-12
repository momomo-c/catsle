import type { OfflineGrowthSummary } from '../game/save/saveSystem';
import { PixelLetterIcon } from './PixelIcons';

interface OfflineLetterModalProps {
  summary: OfflineGrowthSummary | null;
  onClose: () => void;
}

export function OfflineLetterModal({ summary, onClose }: OfflineLetterModalProps) {
  if (!summary) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="섬에서 온 작은 편지"
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#3A2B1D]/30 p-4 backdrop-blur-[1px]"
    >
      <div className="retro-panel w-full max-w-sm rounded-2xl p-5">
        <div className="flex items-center gap-2 border-b border-[#967657]/30 pb-3">
          <PixelLetterIcon className="h-5 w-5 shrink-0" />
          <span className="text-xs font-semibold text-[#7A5E44]">작은 편지</span>
        </div>

        <h2 className="mt-3.5 text-base font-bold text-[#422E1E]">다시 만나서 반가워요.</h2>
        <p className="mt-2 text-xs font-medium text-[#6E533A]">자리를 비운 사이</p>

        <ul className="mt-2 space-y-1.5 rounded-xl border border-[#967657]/35 bg-[#F4E7CE]/75 px-3.5 py-3 text-xs leading-relaxed text-[#463322]">
          {summary.lines.map((line, idx) => (
            <li key={idx} className="flex items-start gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 bg-[#B37C4C]" aria-hidden="true" />
              <span>{line}</span>
            </li>
          ))}
        </ul>

        <button
          type="button"
          onClick={onClose}
          className="retro-btn retro-btn-active mt-4 flex h-10 w-full items-center justify-center rounded-xl text-xs font-bold focus-visible:outline-2 focus-visible:outline-[#825534]"
        >
          섬으로 돌아가기
        </button>
      </div>
    </div>
  );
}
