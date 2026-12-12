import { useEffect, useRef, useState } from 'react';
import type { AudioSettings } from '../game/audio/soundManager';
import type { QualityPreset } from '../game/save/saveSystem';
import { PixelCloseIcon, PixelGearIcon } from './PixelIcons';

interface SettingsModalProps {
  isOpen: boolean;
  islandName: string;
  audio: AudioSettings;
  qualityPreset: QualityPreset;
  pixelStrength: number;
  onClose: () => void;
  onChangeIslandName: (name: string) => void;
  onChangeAudio: (next: AudioSettings) => void;
  onChangeQuality: (preset: QualityPreset) => void;
  onChangePixelStrength: (val: number) => void;
  onViewWholeIsland: () => void;
  onEnterAppreciationMode: () => void;
  onExportSave: () => void;
  onImportSaveText: (jsonText: string) => boolean;
  onResetIsland: () => void;
}

const QUALITY_OPTIONS: Array<{ id: QualityPreset; label: string }> = [
  { id: 'low', label: '낮음' },
  { id: 'medium', label: '보통' },
  { id: 'high', label: '높음' },
];

export function SettingsModal({
  isOpen,
  islandName,
  audio,
  qualityPreset,
  pixelStrength,
  onClose,
  onChangeIslandName,
  onChangeAudio,
  onChangeQuality,
  onChangePixelStrength,
  onViewWholeIsland,
  onEnterAppreciationMode,
  onExportSave,
  onImportSaveText,
  onResetIsland,
}: SettingsModalProps) {
  const [nameDraft, setNameDraft] = useState(islandName);
  const [confirmReset, setConfirmReset] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setNameDraft(islandName);
      setConfirmReset(false);
      setStatusMessage(null);
    }
  }, [isOpen, islandName]);

  if (!isOpen) return null;

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameDraft.trim();
    if (!trimmed) return;
    onChangeIslandName(trimmed.slice(0, 16));
    setStatusMessage('섬 이름이 변경되었어요.');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const ok = onImportSaveText(String(reader.result ?? ''));
      setStatusMessage(
        ok ? '저장 데이터를 불러왔어요.' : '올바른 나작섬 저장 파일이 아니에요.',
      );
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="설정"
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#3A2B1D]/30 p-3 sm:p-4 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="retro-panel max-h-[88vh] w-full max-w-md overflow-y-auto rounded-2xl p-4 sm:p-5">
        <div className="flex items-center justify-between border-b border-[#967657]/30 pb-3">
          <div className="flex items-center gap-2">
            <PixelGearIcon className="h-5 w-5" />
            <h2 className="text-sm sm:text-base font-bold text-[#422E1E]">섬 설정</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="설정 닫기"
            className="retro-btn flex h-8 w-8 items-center justify-center rounded-lg"
          >
            <PixelCloseIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4 text-xs">
          {/* 1. Island Name */}
          <form onSubmit={handleSaveName} className="space-y-1.5">
            <label htmlFor="island-name-input" className="block font-semibold text-[#5C442E]">
              섬 이름 변경
            </label>
            <div className="flex gap-2">
              <input
                id="island-name-input"
                type="text"
                maxLength={16}
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                className="flex-1 rounded-lg border-[1.5px] border-[#9A7A5C] bg-[#FFFDF7] px-3 py-2 text-xs text-[#422E1E] outline-none focus:border-[#825534]"
              />
              <button
                type="submit"
                className="retro-btn rounded-lg px-3 py-2 font-semibold whitespace-nowrap shrink-0"
              >
                적용
              </button>
            </div>
          </form>

          {/* 2. Audio Volume Sliders */}
          <section className="space-y-2.5 border-t border-[#967657]/25 pt-3.5">
            <h3 className="font-semibold text-[#5C442E]">사운드</h3>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label htmlFor="vol-bgm" className="text-[#6E533A]">
                  배경음악
                </label>
                <span className="tabular-nums text-[#5C442E]">
                  {Math.round(audio.bgmVolume * 100)}%
                </span>
              </div>
              <input
                id="vol-bgm"
                type="range"
                min={0}
                max={100}
                value={Math.round(audio.bgmVolume * 100)}
                onChange={(e) =>
                  onChangeAudio({ ...audio, bgmVolume: Number(e.target.value) / 100 })
                }
                className="retro-range w-full"
              />

              <div className="flex items-center justify-between pt-1">
                <label htmlFor="vol-amb" className="text-[#6E533A]">
                  자연환경
                </label>
                <span className="tabular-nums text-[#5C442E]">
                  {Math.round(audio.ambienceVolume * 100)}%
                </span>
              </div>
              <input
                id="vol-amb"
                type="range"
                min={0}
                max={100}
                value={Math.round(audio.ambienceVolume * 100)}
                onChange={(e) =>
                  onChangeAudio({ ...audio, ambienceVolume: Number(e.target.value) / 100 })
                }
                className="retro-range w-full"
              />

              <div className="flex items-center justify-between pt-1">
                <label htmlFor="vol-sfx" className="text-[#6E533A]">
                  효과음
                </label>
                <span className="tabular-nums text-[#5C442E]">
                  {Math.round(audio.sfxVolume * 100)}%
                </span>
              </div>
              <input
                id="vol-sfx"
                type="range"
                min={0}
                max={100}
                value={Math.round(audio.sfxVolume * 100)}
                onChange={(e) =>
                  onChangeAudio({ ...audio, sfxVolume: Number(e.target.value) / 100 })
                }
                className="retro-range w-full"
              />
            </div>
          </section>

          {/* 3. Graphics Quality & Pixel Rendering Strength */}
          <section className="space-y-2.5 border-t border-[#967657]/25 pt-3.5">
            <h3 className="font-semibold text-[#5C442E]">그래픽 품질</h3>
            <div className="grid grid-cols-3 gap-2">
              {QUALITY_OPTIONS.map((opt) => {
                const active = qualityPreset === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeQuality(opt.id)}
                    aria-pressed={active}
                    className={`retro-btn h-9 rounded-lg font-semibold ${
                      active ? 'retro-btn-active' : ''
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="pt-1">
              <div className="flex items-center justify-between">
                <label htmlFor="pixel-strength" className="text-[#6E533A]">
                  픽셀 렌더링 강도
                </label>
                <span className="tabular-nums text-[#5C442E]">{pixelStrength}%</span>
              </div>
              <input
                id="pixel-strength"
                type="range"
                min={0}
                max={100}
                value={pixelStrength}
                onChange={(e) => onChangePixelStrength(Number(e.target.value))}
                className="retro-range mt-1.5 w-full"
              />
            </div>
          </section>

          {/* 4. Camera Shortcuts */}
          <section className="space-y-2 border-t border-[#967657]/25 pt-3.5">
            <h3 className="font-semibold text-[#5C442E]">카메라</h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  onViewWholeIsland();
                  onClose();
                }}
                className="retro-btn h-9 rounded-lg font-semibold"
              >
                전체 섬 보기
              </button>
              <button
                type="button"
                onClick={() => {
                  onEnterAppreciationMode();
                  onClose();
                }}
                className="retro-btn h-9 rounded-lg font-semibold"
              >
                감상 모드
              </button>
            </div>
          </section>

          {/* 5. Save Management */}
          <section className="space-y-2 border-t border-[#967657]/25 pt-3.5">
            <h3 className="font-semibold text-[#5C442E]">저장 데이터</h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  onExportSave();
                  setStatusMessage('저장 데이터를 파일로 내보냈어요.');
                }}
                className="retro-btn h-9 rounded-lg font-semibold"
              >
                데이터 내보내기
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="retro-btn h-9 rounded-lg font-semibold"
              >
                데이터 불러오기
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>

            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="retro-btn h-9 w-full rounded-lg font-semibold text-[#9E4235]"
              >
                섬 초기화
              </button>
            ) : (
              <div className="rounded-xl border border-[#C57161] bg-[#FAE8E2] p-3">
                <p className="font-medium text-[#7B3227]">
                  정말 섬을 처음부터 다시 시작할까요?
                </p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="retro-btn h-8 rounded-lg font-semibold"
                  >
                    취소
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmReset(false);
                      onResetIsland();
                    }}
                    className="h-8 rounded-lg border-[1.5px] border-[#8A3B2F] bg-[#D96D5D] font-semibold text-white hover:bg-[#C95C4C]"
                  >
                    초기화
                  </button>
                </div>
              </div>
            )}
          </section>

          {statusMessage && (
            <p className="rounded-lg bg-[#F2E3C4] px-3 py-2 text-center font-medium text-[#5C442E]">
              {statusMessage}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
