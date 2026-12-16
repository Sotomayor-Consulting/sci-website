export type CalendarSlot = {
  startAt: string;
  endAt?: string;
  date: Date;
  durationMinutes: number;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function normalizeSlots(payload: unknown): CalendarSlot[] {
  const rawSlots =
    isRecord(payload) && Array.isArray(payload.slots)
      ? payload.slots
      : isRecord(payload) && isRecord(payload.data) && Array.isArray(payload.data.slots)
        ? payload.data.slots
        : [];
  const slots: CalendarSlot[] = [];
  const seen = new Set<string>();

  rawSlots.forEach((raw) => {
    if (!isRecord(raw)) return;
    const start = typeof raw.start === "string" ? raw.start
      : typeof raw.start_at === "string" ? raw.start_at : "";
    if (!start || seen.has(start)) return;
    const date = new Date(start);
    if (Number.isNaN(date.getTime())) return;
    const end = typeof raw.end === "string" ? raw.end
      : typeof raw.end_at === "string" ? raw.end_at : "";
    const endDate = end ? new Date(end) : null;
    const durationMinutes = endDate && !Number.isNaN(endDate.getTime())
      ? Math.max(1, Math.round((endDate.getTime() - date.getTime()) / 60_000))
      : 0;

    seen.add(start);
    slots.push({ startAt: start, endAt: end || undefined, date, durationMinutes });
  });

  return slots.sort((a, b) => a.date.getTime() - b.date.getTime());
}
