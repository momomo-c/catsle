import type { WeatherKind } from '../game/world/weatherSystem';

interface IconProps {
  className?: string;
}

export function PixelPawIcon({ className = 'w-5 h-5' }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
      <rect x="3" y="3" width="2" height="3" fill="#8C6245" />
      <rect x="6" y="2" width="2" height="3" fill="#8C6245" />
      <rect x="9" y="2" width="2" height="3" fill="#8C6245" />
      <rect x="12" y="4" width="2" height="3" fill="#8C6245" />
      <rect x="5" y="7" width="6" height="5" fill="#8C6245" />
      <rect x="4" y="8" width="8" height="4" fill="#8C6245" />
      <rect x="6" y="12" width="4" height="1" fill="#8C6245" />
      <rect x="6" y="8" width="4" height="3" fill="#E9A38E" />
    </svg>
  );
}

export function PixelCatIcon({ className = 'w-5 h-5' }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
      <rect x="2" y="2" width="2" height="3" fill="#D78B48" />
      <rect x="12" y="2" width="2" height="3" fill="#D78B48" />
      <rect x="3" y="4" width="10" height="8" fill="#F2B875" />
      <rect x="2" y="6" width="12" height="5" fill="#F2B875" />
      <rect x="4" y="12" width="8" height="2" fill="#F2B875" />
      <rect x="5" y="9" width="6" height="4" fill="#FFF0D5" />
      <rect x="7" y="4" width="2" height="2" fill="#D78B48" />
      <rect x="4" y="7" width="2" height="2" fill="#41362F" />
      <rect x="10" y="7" width="2" height="2" fill="#41362F" />
      <rect x="7" y="9" width="2" height="1" fill="#E99D94" />
    </svg>
  );
}

export function PixelWeatherIcon({
  weather,
  className = 'w-5 h-5',
}: {
  weather: WeatherKind;
  className?: string;
}) {
  if (weather === 'sunny') {
    return (
      <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
        <rect x="7" y="1" width="2" height="2" fill="#E8A248" />
        <rect x="7" y="13" width="2" height="2" fill="#E8A248" />
        <rect x="1" y="7" width="2" height="2" fill="#E8A248" />
        <rect x="13" y="7" width="2" height="2" fill="#E8A248" />
        <rect x="3" y="3" width="2" height="2" fill="#E8A248" />
        <rect x="11" y="3" width="2" height="2" fill="#E8A248" />
        <rect x="3" y="11" width="2" height="2" fill="#E8A248" />
        <rect x="11" y="11" width="2" height="2" fill="#E8A248" />
        <rect x="5" y="5" width="6" height="6" fill="#F5C662" />
        <rect x="6" y="4" width="4" height="8" fill="#F5C662" />
        <rect x="4" y="6" width="8" height="4" fill="#F5C662" />
      </svg>
    );
  }
  if (weather === 'cloudy') {
    return (
      <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
        <rect x="5" y="4" width="5" height="2" fill="#9EB6C2" />
        <rect x="3" y="6" width="9" height="4" fill="#B9CFD9" />
        <rect x="2" y="8" width="12" height="4" fill="#D5E4EB" />
        <rect x="3" y="11" width="10" height="1" fill="#8EA6B2" />
      </svg>
    );
  }
  if (weather === 'rain') {
    return (
      <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
        <rect x="5" y="2" width="5" height="2" fill="#8CA8B8" />
        <rect x="3" y="4" width="9" height="4" fill="#A5BFCE" />
        <rect x="2" y="6" width="12" height="3" fill="#BED3E0" />
        <rect x="4" y="11" width="1" height="3" fill="#5F9EC2" />
        <rect x="8" y="10" width="1" height="3" fill="#5F9EC2" />
        <rect x="11" y="11" width="1" height="3" fill="#5F9EC2" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
      <rect x="2" y="4" width="10" height="2" fill="#A8BDC6" />
      <rect x="4" y="7" width="10" height="2" fill="#92AAB5" />
      <rect x="2" y="10" width="11" height="2" fill="#A8BDC6" />
    </svg>
  );
}

export function PixelSoundIcon({ muted, className = 'w-4 h-4' }: { muted: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
      <rect x="2" y="6" width="3" height="4" fill="#5D4430" />
      <rect x="5" y="4" width="2" height="8" fill="#5D4430" />
      <rect x="7" y="2" width="2" height="12" fill="#5D4430" />
      {muted ? (
        <>
          <rect x="11" y="5" width="1" height="2" fill="#C25949" />
          <rect x="13" y="5" width="1" height="2" fill="#C25949" />
          <rect x="12" y="7" width="1" height="2" fill="#C25949" />
          <rect x="11" y="9" width="1" height="2" fill="#C25949" />
          <rect x="13" y="9" width="1" height="2" fill="#C25949" />
        </>
      ) : (
        <>
          <rect x="11" y="5" width="1" height="6" fill="#5D4430" />
          <rect x="13" y="3" width="1" height="10" fill="#5D4430" />
        </>
      )}
    </svg>
  );
}

export function PixelGearIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
      <rect x="6" y="1" width="4" height="2" fill="#5D4430" />
      <rect x="6" y="13" width="4" height="2" fill="#5D4430" />
      <rect x="1" y="6" width="2" height="4" fill="#5D4430" />
      <rect x="13" y="6" width="2" height="4" fill="#5D4430" />
      <rect x="3" y="3" width="2" height="2" fill="#5D4430" />
      <rect x="11" y="3" width="2" height="2" fill="#5D4430" />
      <rect x="3" y="11" width="2" height="2" fill="#5D4430" />
      <rect x="11" y="11" width="2" height="2" fill="#5D4430" />
      <rect x="4" y="4" width="8" height="8" fill="#7D5E44" />
      <rect x="6" y="6" width="4" height="4" fill="#FBF4E4" />
    </svg>
  );
}

export function PixelFullscreenIcon({ active, className = 'w-4 h-4' }: { active: boolean; className?: string }) {
  return active ? (
    <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
      <rect x="4" y="2" width="2" height="4" fill="#5D4430" />
      <rect x="2" y="4" width="4" height="2" fill="#5D4430" />
      <rect x="10" y="2" width="2" height="4" fill="#5D4430" />
      <rect x="10" y="4" width="4" height="2" fill="#5D4430" />
      <rect x="4" y="10" width="2" height="4" fill="#5D4430" />
      <rect x="2" y="10" width="4" height="2" fill="#5D4430" />
      <rect x="10" y="10" width="2" height="4" fill="#5D4430" />
      <rect x="10" y="10" width="4" height="2" fill="#5D4430" />
    </svg>
  ) : (
    <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
      <rect x="2" y="2" width="4" height="2" fill="#5D4430" />
      <rect x="2" y="2" width="2" height="4" fill="#5D4430" />
      <rect x="10" y="2" width="4" height="2" fill="#5D4430" />
      <rect x="12" y="2" width="2" height="4" fill="#5D4430" />
      <rect x="2" y="12" width="4" height="2" fill="#5D4430" />
      <rect x="2" y="10" width="2" height="4" fill="#5D4430" />
      <rect x="10" y="12" width="4" height="2" fill="#5D4430" />
      <rect x="12" y="10" width="2" height="4" fill="#5D4430" />
    </svg>
  );
}

export function PixelPauseIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
      <rect x="4" y="3" width="3" height="10" fill="#5D4430" />
      <rect x="9" y="3" width="3" height="10" fill="#5D4430" />
    </svg>
  );
}

export function PixelResetIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
      <rect x="5" y="3" width="6" height="2" fill="#5D4430" />
      <rect x="11" y="5" width="2" height="6" fill="#5D4430" />
      <rect x="5" y="11" width="6" height="2" fill="#5D4430" />
      <rect x="3" y="5" width="2" height="3" fill="#5D4430" />
      <rect x="2" y="6" width="4" height="2" fill="#5D4430" />
    </svg>
  );
}

export function PixelScenicIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
      <rect x="4" y="4" width="8" height="2" fill="#5D4430" />
      <rect x="2" y="6" width="12" height="4" fill="#5D4430" />
      <rect x="4" y="10" width="8" height="2" fill="#5D4430" />
      <rect x="5" y="6" width="6" height="4" fill="#FBF4E4" />
      <rect x="7" y="7" width="2" height="2" fill="#5D4430" />
    </svg>
  );
}

export function PixelLetterIcon({ className = 'w-5 h-5' }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
      <rect x="2" y="4" width="12" height="8" fill="#F5DFBA" />
      <rect x="1" y="3" width="14" height="1" fill="#8C6245" />
      <rect x="1" y="12" width="14" height="1" fill="#8C6245" />
      <rect x="1" y="4" width="1" height="8" fill="#8C6245" />
      <rect x="14" y="4" width="1" height="8" fill="#8C6245" />
      <rect x="2" y="4" width="2" height="2" fill="#8C6245" />
      <rect x="12" y="4" width="2" height="2" fill="#8C6245" />
      <rect x="4" y="6" width="2" height="1" fill="#8C6245" />
      <rect x="10" y="6" width="2" height="1" fill="#8C6245" />
      <rect x="6" y="7" width="4" height="2" fill="#DE7E6E" />
    </svg>
  );
}

export function PixelCloseIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
      <rect x="4" y="4" width="2" height="2" fill="#5D4430" />
      <rect x="10" y="4" width="2" height="2" fill="#5D4430" />
      <rect x="6" y="6" width="4" height="4" fill="#5D4430" />
      <rect x="4" y="10" width="2" height="2" fill="#5D4430" />
      <rect x="10" y="10" width="2" height="2" fill="#5D4430" />
    </svg>
  );
}
