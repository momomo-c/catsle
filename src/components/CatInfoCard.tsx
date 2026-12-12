import type { CatInfoCardData } from '../game/cat/catTypes';
import { PixelCatIcon, PixelCloseIcon, PixelScenicIcon } from './PixelIcons';

interface CatInfoCardProps {
  cat: CatInfoCardData | null;
  following: boolean;
  onToggleFollow: () => void;
  onClose: () => void;
}

export function CatInfoCard({
  cat,
  following,
  onToggleFollow,
  onClose,
}: CatInfoCardProps) {
  if (!cat) return null;

  return (
    <aside
      aria-label={`${cat.name} 정보 카드`}
      className="retro-panel pointer-events-auto fixed bottom-20 left-3 right-3 sm:left-5 sm:right-auto sm:w-[292px] z-20 rounded-xl p-3.5"
    >
      <div className="flex items-start justify-between gap-2 border-b border-[#967657]/30 pb-2.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#9A7A5C] bg-[#F5E6CB]">
            <PixelCatIcon className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-[#422E1E] leading-tight">{cat.name}</h2>
            <p className="mt-0.5 text-[11px] font-medium text-[#7D5E43]">{cat.personalityTitle}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          title="닫기"
          aria-label="고양이 정보 닫기"
          className="retro-btn flex h-7 w-7 items-center justify-center rounded-md"
        >
          <PixelCloseIcon className="h-3.5 w-3.5" />
        </button>
      </div>

      <dl className="mt-2.5 space-y-1.5 text-xs">
        <div className="flex items-baseline justify-between gap-3">
          <dt className="shrink-0 text-[#7A5E44]">현재 하는 일</dt>
          <dd className="text-right font-medium text-[#463322]">{cat.activityLabel}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <dt className="shrink-0 text-[#7A5E44]">기분</dt>
          <dd className="text-right font-medium text-[#463322]">{cat.moodLabel}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <dt className="shrink-0 text-[#7A5E44]">좋아하는 것</dt>
          <dd className="text-right font-medium text-[#463322]">{cat.favorites}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <dt className="shrink-0 text-[#7A5E44]">함께한 날</dt>
          <dd className="text-right font-semibold tabular-nums text-[#463322]">
            {cat.daysTogether}일
          </dd>
        </div>
      </dl>

      <button
        type="button"
        onClick={onToggleFollow}
        aria-pressed={following}
        className={`retro-btn mt-3 flex h-9 w-full items-center justify-center gap-1.5 rounded-lg text-xs font-semibold focus-visible:outline-2 focus-visible:outline-[#825534] ${
          following ? 'retro-btn-active' : ''
        }`}
      >
        <PixelScenicIcon className="h-4 w-4" />
        <span>{following ? '관찰 중 (해제하기)' : '관찰하기'}</span>
      </button>
    </aside>
  );
}
