export type TimeOfDayPhase =
  | 'dawn'
  | 'morning'
  | 'forenoon'
  | 'midday'
  | 'afternoon'
  | 'sunset'
  | 'evening'
  | 'night'
  | 'deep_night';

export type SeasonKind = 'spring' | 'summer' | 'autumn' | 'winter';

export interface WorldTimeSnapshot {
  totalGameMinutes: number;
  day: number; // 1-based
  hour: number; // 0..23
  minute: number; // 0..59
  /** Continuous hour of day 0..24 */
  hourFloat: number;
  /** 0..1 normalized progress through current day */
  dayProgress: number;
  phase: TimeOfDayPhase;
  season: SeasonKind;
  dayInSeason: number; // 1..7
  year: number; // 1-based (28 days/year)
  timeScale: number;
}

export const SEASON_LABELS: Record<SeasonKind, string> = {
  spring: '봄',
  summer: '여름',
  autumn: '가을',
  winter: '겨울',
};

const SEASONS_ORDER: SeasonKind[] = ['spring', 'summer', 'autumn', 'winter'];

/**
 * Single authoritative simulation clock for the entire island.
 * - 1 real second = 1 game minute (`timeScale = 1`)
 * - 1 real minute = 1 game hour
 * - 24 real minutes = 1 game day (1440 game minutes)
 * - Starts on Day 1 at 08:00 AM
 * - 7 days per season, 28 days per year
 */
export class WorldClock {
  private totalGameMinutes: number;
  private timeScale: number;

  constructor(startDay = 1, startHour = 8, startMinute = 0, timeScale = 1.0) {
    this.totalGameMinutes = (startDay - 1) * 1440 + startHour * 60 + startMinute;
    this.timeScale = timeScale;
  }

  public advance(realDeltaSeconds: number) {
    const dt = Math.max(0, Math.min(realDeltaSeconds, 0.25));
    this.totalGameMinutes += dt * this.timeScale;
  }

  public setTimeScale(scale: number) {
    this.timeScale = Math.max(0, scale);
  }

  public setTotalGameMinutes(totalMinutes: number) {
    this.totalGameMinutes = Math.max(480, totalMinutes);
  }

  public getTimeScale(): number {
    return this.timeScale;
  }

  public getSnapshot(): WorldTimeSnapshot {
    const total = this.totalGameMinutes;
    const dayIndex = Math.floor(total / 1440); // 0-based
    const day = dayIndex + 1;
    const minsInDay = total - dayIndex * 1440;
    const hourFloat = minsInDay / 60;
    const hour = Math.floor(hourFloat) % 24;
    const minute = Math.floor(minsInDay % 60);
    const dayProgress = minsInDay / 1440;

    const seasonIndex = Math.floor(dayIndex / 7) % 4;
    const season = SEASONS_ORDER[seasonIndex];
    const dayInSeason = (dayIndex % 7) + 1;
    const year = Math.floor(dayIndex / 28) + 1;

    let phase: TimeOfDayPhase = 'deep_night';
    if (hourFloat >= 5 && hourFloat < 7) phase = 'dawn';
    else if (hourFloat >= 7 && hourFloat < 9) phase = 'morning';
    else if (hourFloat >= 9 && hourFloat < 12) phase = 'forenoon';
    else if (hourFloat >= 12 && hourFloat < 14) phase = 'midday';
    else if (hourFloat >= 14 && hourFloat < 17) phase = 'afternoon';
    else if (hourFloat >= 17 && hourFloat < 19) phase = 'sunset';
    else if (hourFloat >= 19 && hourFloat < 21) phase = 'evening';
    else if (hourFloat >= 21 && hourFloat < 23) phase = 'night';
    else phase = 'deep_night';

    return {
      totalGameMinutes: total,
      day,
      hour,
      minute,
      hourFloat,
      dayProgress,
      phase,
      season,
      dayInSeason,
      year,
      timeScale: this.timeScale,
    };
  }
}
