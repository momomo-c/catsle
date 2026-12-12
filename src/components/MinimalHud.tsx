import type { TimeSpeed, WorldHudInfo } from '../game/IslandScene';
import {
  PixelFullscreenIcon,
  PixelGearIcon,
  PixelPauseIcon,
  PixelPawIcon,
  PixelResetIcon,
  PixelScenicIcon,
  PixelSoundIcon,
  PixelWeatherIcon,
} from './PixelIcons';

interface MinimalHudProps {
  islandName: string;
  worldInfo: WorldHudInfo;
  timeSpeed: TimeSpeed;
  muted: boolean;
  isFullscreen: boolean;
  appreciationMode: boolean;
  hudVisible: boolean;
  onSelectSpeed: (speed: TimeSpeed) => void;
  onToggleMute: () => void;
  onOpenSettings: () => void;
  onToggleFullscreen: () => void;
  onResetCamera: () => void;
  onEnterAppreciationMode: () => void;
  onExitAppreciationMode: () => void;
}

const SPEED_OPTIONS: TimeSpeed[] = [1, 2, 5, 10];

export function MinimalHud({
  islandName,
  worldInfo,
  timeSpeed,
  muted,
  isFullscreen,
  appreciationMode,
  hudVisible,
  onSelectSpeed,
  onToggleMute,
  onOpenSettings,
  onToggleFullscreen,
  onResetCamera,
  onEnterAppreciationMode,
  onExitAppreciationMode,
}: MinimalHudProps) {
  if (appreciationMode) {
    return (
      <div
        role="button"
        tabIndex={0}
        aria-label="감상 모드 종료 (화면 클릭 또는 ESC)"
        onClick={onExitAppreciationMode}
        onKeyDown={(e) => {
          if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
            onExitAppreciationMode();
          }
        }}
        className="fixed inset-0 z-30 cursor-pointer bg-transparent"
      />
    );
  }

  return (
    <div
      className={`pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-5 transition-opacity duration-200 ${
        hudVisible ? 'opacity-100' : 'opacity-0'
      }`}
    >
      {/* Top Row: Left Island Plaque + Right Quick Controls */}
      <header className="flex items-start justify-between gap-2">
        {/* Top-Left: Paw Icon, Island Name, Day/Time, Season, Cat Count */}
        <div
          className={`retro-panel select-none rounded-xl px-3 py-2 sm:px-3.5 sm:py-2.5 ${
            hudVisible ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          <div className="flex items-center gap-2">
            <PixelPawIcon className="h-5 w-5 shrink-0" />
            <h1 className="text-sm sm:text-base font-bold tracking-tight text-[#422E1E] leading-none">
              {islandName}
            </h1>
          </div>
          <p className="mt-1.5 text-[11px] sm:text-xs font-medium text-[#6C5037] tabular-nums leading-snug">
            Day {worldInfo.day} · {worldInfo.timeStr}
          </p>
          <p className="mt-0.5 text-[11px] sm:text-xs text-[#7F6248] leading-snug">
            {worldInfo.seasonLabel} · 고양이 {worldInfo.catCount}마리
          </p>
        </div>

        {/* Top-Right: Weather Icon, Sound, Settings, Fullscreen */}
        <div
          className={`retro-panel flex items-center gap-1 rounded-xl px-2 py-1.5 sm:gap-1.5 sm:px-2.5 ${
            hudVisible ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          <div
            className="flex items-center gap-1.5 px-1.5 py-1 text-xs font-medium text-[#5A422D]"
            title={`날씨: ${worldInfo.weatherLabel}`}
            aria-label={`현재 날씨 ${worldInfo.weatherLabel}`}
          >
            <PixelWeatherIcon weather={worldInfo.weather} className="h-5 w-5 shrink-0" />
            <span className="hidden md:inline whitespace-nowrap">{worldInfo.weatherLabel}</span>
          </div>

          <div className="h-5 w-px bg-[#967657]/35" aria-hidden="true" />

          <button
            type="button"
            onClick={onToggleMute}
            title={muted ? '소리 켜기' : '음소거'}
            aria-label={muted ? '소리 켜기' : '음소거'}
            className="retro-btn flex h-9 w-9 items-center justify-center rounded-lg focus-visible:outline-2 focus-visible:outline-[#825534]"
          >
            <PixelSoundIcon muted={muted} className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            title="설정"
            aria-label="설정 열기"
            className="retro-btn flex h-9 w-9 items-center justify-center rounded-lg focus-visible:outline-2 focus-visible:outline-[#825534]"
          >
            <PixelGearIcon className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onToggleFullscreen}
            title={isFullscreen ? '전체 화면 종료' : '전체 화면'}
            aria-label={isFullscreen ? '전체 화면 종료' : '전체 화면'}
            className="retro-btn flex h-9 w-9 items-center justify-center rounded-lg focus-visible:outline-2 focus-visible:outline-[#825534]"
          >
            <PixelFullscreenIcon active={isFullscreen} className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Bottom-Center Dock: Pause, 1x/2x/5x/10x, Camera Reset, Appreciation Mode */}
      <div className="flex items-end justify-center pb-0.5 sm:pb-1">
        <div
          role="toolbar"
          aria-label="시간 배속 및 시점 조작"
          className={`retro-panel flex flex-wrap items-center justify-center gap-1 rounded-xl px-2 py-1.5 sm:gap-1.5 sm:px-2.5 ${
            hudVisible ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          <button
            type="button"
            onClick={() => onSelectSpeed(timeSpeed === 0 ? 1 : 0)}
            title={timeSpeed === 0 ? '재생' : '일시정지'}
            aria-label={timeSpeed === 0 ? '재생' : '일시정지'}
            aria-pressed={timeSpeed === 0}
            className={`retro-btn flex h-9 w-9 items-center justify-center rounded-lg focus-visible:outline-2 focus-visible:outline-[#825534] ${
              timeSpeed === 0 ? 'retro-btn-active' : ''
            }`}
          >
            <PixelPauseIcon className="h-4 w-4" />
          </button>

          {SPEED_OPTIONS.map((spd) => {
            const active = timeSpeed === spd;
            return (
              <button
                key={spd}
                type="button"
                onClick={() => onSelectSpeed(spd)}
                aria-label={`${spd}배속`}
                aria-pressed={active}
                className={`retro-btn flex h-9 items-center justify-center rounded-lg px-2 sm:px-2.5 text-[11px] sm:text-xs font-semibold tabular-nums whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#825534] ${
                  active ? 'retro-btn-active' : ''
                }`}
              >
                <span className="sm:hidden">{spd}배</span>
                <span className="hidden sm:inline">{spd}배속</span>
              </button>
            );
          })}

          <div className="mx-0.5 h-5 w-px bg-[#967657]/35" aria-hidden="true" />

          <button
            type="button"
            onClick={onResetCamera}
            title="카메라 초기화 (R)"
            aria-label="카메라 초기화"
            className="retro-btn flex h-9 items-center gap-1.5 rounded-lg px-2 sm:px-2.5 text-[11px] sm:text-xs font-medium whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#825534]"
          >
            <PixelResetIcon className="h-4 w-4 shrink-0" />
            <span className="hidden md:inline">카메라 초기화</span>
          </button>

          <button
            type="button"
            onClick={onEnterAppreciationMode}
            title="감상 모드 (화면 클릭 또는 ESC로 종료)"
            aria-label="감상 모드"
            className="retro-btn flex h-9 items-center gap-1.5 rounded-lg px-2 sm:px-2.5 text-[11px] sm:text-xs font-medium whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#825534]"
          >
            <PixelScenicIcon className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">감상 모드</span>
          </button>
        </div>
      </div>
    </div>
  );
}
