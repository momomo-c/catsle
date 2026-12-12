import { useState } from 'react';
import { Check, Copy, RotateCcw, X } from 'lucide-react';
import { DEFAULT_GRAPHICS_SETTINGS, type GraphicsSettings } from '../game/palette';

interface DevGraphicsPanelProps {
  isOpen: boolean;
  settings: GraphicsSettings;
  lowResSize: { width: number; height: number };
  onChange: (next: GraphicsSettings) => void;
  onClose: () => void;
}

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  displayValue: string;
  onChange: (v: number) => void;
}

function SliderRow({ label, value, min, max, step, displayValue, onChange }: SliderRowProps) {
  return (
    <label className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-xs text-[#264149]">
        <span className="font-medium">{label}</span>
        <span className="font-mono tabular-nums text-[#476b75]">{displayValue}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="h-1.5 w-full cursor-pointer accent-[#52999b]"
      />
    </label>
  );
}

export function DevGraphicsPanel({
  isOpen,
  settings,
  lowResSize,
  onChange,
  onClose,
}: DevGraphicsPanelProps) {
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const update = <K extends keyof GraphicsSettings>(key: K, val: GraphicsSettings[K]) => {
    onChange({ ...settings, [key]: val });
  };

  const handleCopyJson = async () => {
    const json = JSON.stringify(settings, null, 2);
    try {
      await navigator.clipboard.writeText(json);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback if clipboard API is restricted
      const area = document.createElement('textarea');
      area.value = json;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      document.body.removeChild(area);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const resolutionPresets = [
    { label: '1280×720', scale: 0.67 },
    { label: '960×540 (기본)', scale: 0.5 },
    { label: '640×360', scale: 0.33 },
  ];

  return (
    <aside
      className="fixed right-4 top-4 z-30 flex max-h-[calc(100vh-2rem)] w-80 flex-col overflow-hidden rounded-xl border border-[#b8d4cf] bg-[#f6fbfa]/95 shadow-[0_12px_32px_rgba(30,68,82,0.16)]"
      aria-label="개발자 그래픽 설정 패널"
    >
      <div className="flex items-center justify-between border-b border-[#d9ebe7] px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-[#1e343b]">그래픽 디버그 설정</h2>
          <p className="text-[11px] text-[#557780] tabular-nums">
            내부 해상도 {lowResSize.width} × {lowResSize.height} · G키로 닫기
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="패널 닫기"
          className="flex h-7 w-7 items-center justify-center rounded-lg text-[#3a5964] hover:bg-[#e1f0ed]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-3.5 overflow-y-auto px-4 py-3">
        {/* Resolution Presets */}
        <div className="space-y-1.5">
          <div className="text-xs font-medium text-[#264149]">해상도 프리셋 (1080p 기준)</div>
          <div className="grid grid-cols-3 gap-1.5">
            {resolutionPresets.map((preset) => {
              const active = Math.abs(settings.resolutionScale - preset.scale) < 0.015;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => update('resolutionScale', preset.scale)}
                  className={`rounded-lg px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#52999b] text-white'
                      : 'bg-[#e6f2ef] text-[#2c4a52] hover:bg-[#d7eae6]'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        <SliderRow
          label="내부 렌더링 해상도 배율"
          value={settings.resolutionScale}
          min={0.25}
          max={1.0}
          step={0.01}
          displayValue={`${settings.resolutionScale.toFixed(2)}×`}
          onChange={(v) => update('resolutionScale', v)}
        />

        {/* Toggles */}
        <div className="grid grid-cols-2 gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => update('antialiasing', !settings.antialiasing)}
            className={`flex items-center justify-between rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
              settings.antialiasing
                ? 'border-[#52999b] bg-[#e4f3f1] text-[#1e4047]'
                : 'border-[#d3e5e1] bg-white/70 text-[#4c6c75]'
            }`}
          >
            <span>안티앨리어싱</span>
            <span>{settings.antialiasing ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            onClick={() => update('ditheringEnabled', !settings.ditheringEnabled)}
            className={`flex items-center justify-between rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
              settings.ditheringEnabled
                ? 'border-[#52999b] bg-[#e4f3f1] text-[#1e4047]'
                : 'border-[#d3e5e1] bg-white/70 text-[#4c6c75]'
            }`}
          >
            <span>디더링</span>
            <span>{settings.ditheringEnabled ? 'ON' : 'OFF'}</span>
          </button>
        </div>

        <SliderRow
          label="디더링 강도"
          value={settings.ditherStrength}
          min={0.0}
          max={1.5}
          step={0.02}
          displayValue={settings.ditherStrength.toFixed(2)}
          onChange={(v) => update('ditherStrength', v)}
        />

        <SliderRow
          label="색상 양자화 단계"
          value={settings.quantizeSteps}
          min={8}
          max={128}
          step={4}
          displayValue={`${settings.quantizeSteps} 단계`}
          onChange={(v) => update('quantizeSteps', v)}
        />

        <div className="border-t border-[#e1efec] pt-2.5 space-y-3">
          <SliderRow
            label="채도"
            value={settings.saturation}
            min={0.5}
            max={1.5}
            step={0.01}
            displayValue={settings.saturation.toFixed(2)}
            onChange={(v) => update('saturation', v)}
          />

          <SliderRow
            label="밝기"
            value={settings.brightness}
            min={0.7}
            max={1.3}
            step={0.01}
            displayValue={settings.brightness.toFixed(2)}
            onChange={(v) => update('brightness', v)}
          />

          <SliderRow
            label="대비"
            value={settings.contrast}
            min={0.7}
            max={1.4}
            step={0.01}
            displayValue={settings.contrast.toFixed(2)}
            onChange={(v) => update('contrast', v)}
          />
        </div>

        <div className="border-t border-[#e1efec] pt-2.5 space-y-3">
          <SliderRow
            label="그림자 강도"
            value={settings.shadowIntensity}
            min={0.0}
            max={1.5}
            step={0.02}
            displayValue={settings.shadowIntensity.toFixed(2)}
            onChange={(v) => update('shadowIntensity', v)}
          />

          <SliderRow
            label="안개 농도"
            value={settings.fogDensity}
            min={0.0}
            max={0.025}
            step={0.0005}
            displayValue={settings.fogDensity.toFixed(4)}
            onChange={(v) => update('fogDensity', v)}
          />

          <SliderRow
            label="카메라 각도"
            value={settings.cameraPitchDeg}
            min={15}
            max={65}
            step={1}
            displayValue={`${Math.round(settings.cameraPitchDeg)}°`}
            onChange={(v) => update('cameraPitchDeg', v)}
          />
        </div>
      </div>

      <div className="flex items-center gap-2 border-t border-[#d9ebe7] bg-[#eff7f5] px-4 py-2.5">
        <button
          type="button"
          onClick={() => onChange({ ...DEFAULT_GRAPHICS_SETTINGS })}
          className="flex items-center gap-1.5 rounded-lg border border-[#c8dfda] bg-white px-2.5 py-1.5 text-xs font-medium text-[#2c4a52] hover:bg-[#e9f4f2] whitespace-nowrap"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>기본값</span>
        </button>

        <button
          type="button"
          onClick={handleCopyJson}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#478d8f] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#3c7b7d] whitespace-nowrap"
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          <span>{copied ? 'JSON 복사됨' : 'JSON 복사'}</span>
        </button>
      </div>
    </aside>
  );
}
