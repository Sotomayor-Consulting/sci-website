import { normalizeSlots, type CalendarSlot } from "@/utils/calendarSlots";
import { setupBooking } from "./agendar-asesoria-reserva";

function setupCalendar(calendar: HTMLElement) {
  const part = <T extends HTMLElement = HTMLElement>(name: string) =>
    calendar.querySelector<T>(`#${calendar.id}-${name}`)!;
  const { setBookingPhoneRequired, showBookingForm } = setupBooking(calendar);
  const slug = calendar.dataset.eventTypeSlug!;
  const grid = part("calendar-days-grid");
  const skeleton = Array.from(grid.children, (cell) => cell.cloneNode(true));
  const monthLabel = part("calendar-month-label");
  const previous = part<HTMLButtonElement>("prev-month-btn");
  const next = part<HTMLButtonElement>("next-month-btn");
  const status = part("calendar-status");
  const retry = part<HTMLButtonElement>("calendar-retry");
  const schedulerLayout = part("scheduler-grid");
  const slotsColumn = part("slots-column");
  const dateHeading = part("selected-date-heading");
  const slotsList = part("time-slots-list");
  const durationLabel = part("session-duration");
  const formatToggle = part("format-toggle-btn");
  const formatThumb = part("format-toggle-thumb");
  const labelAmpm = part("label-ampm");
  const label24h = part("label-24h");
  const timezoneButton = part("timezone-btn");
  const timezoneName = part("timezone-name");
  const timezoneClock = part("timezone-clock");
  const timezoneMenu = part("timezone-menu");
  const timezoneOptions =
    timezoneMenu.querySelectorAll<HTMLButtonElement>("[data-tz]");

  const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const monthFormatter = new Intl.DateTimeFormat("es", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  });
  const dateFormatter = new Intl.DateTimeFormat("es", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "short",
  });
  const monthStart = (date: Date, offset = 0) =>
    new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset, 1));
  const dateFromKey = (key: string) => new Date(`${key}T00:00:00Z`);
  const utcKey = (date: Date) => date.toISOString().slice(0, 10);
  const makeDateKeyFormatter = (timeZone: string) =>
    new Intl.DateTimeFormat("en", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });

  let timeZone = localZone;
  let dateKeyFormatter = makeDateKeyFormatter(timeZone);
  let is24h = true;
  let visibleMonth = monthStart(dateFromKey(dateKey(new Date())));
  let slotsByDate = new Map<string, CalendarSlot[]>();
  let selectedDay: string | undefined;
  let durationMinutes = 60;
  let maxFutureDays = 60;
  let activeRequest: AbortController | undefined;

  function dateKey(date: Date) {
    const parts = dateKeyFormatter.formatToParts(date);
    const part = (name: string) =>
      parts.find(({ type }) => type === name)?.value;
    return `${part("year")}-${part("month")}-${part("day")}`;
  }

  function formatTime(date: Date, zone = timeZone) {
    return new Intl.DateTimeFormat(is24h ? "es" : "es-EC", {
      timeZone: zone,
      hour: is24h ? "2-digit" : "numeric",
      minute: "2-digit",
      hourCycle: is24h ? "h23" : "h12",
    }).format(date);
  }

  function dayLabel(key: string) {
    const label = dateFormatter.format(dateFromKey(key));
    return label.charAt(0).toUpperCase() + label.slice(1);
  }

  function updateNavigation() {
    const today = dateFromKey(dateKey(new Date()));
    const lastDay = new Date(today);
    lastDay.setUTCDate(lastDay.getUTCDate() + maxFutureDays);
    previous.disabled =
      Boolean(activeRequest) || visibleMonth <= monthStart(today);
    next.disabled =
      Boolean(activeRequest) || monthStart(visibleMonth, 1) > lastDay;
  }

  function renderDays() {
    const todayKey = dateKey(new Date());
    const firstWeekday = (visibleMonth.getUTCDay() + 6) % 7;
    const nextMonth = monthStart(visibleMonth, 1);
    const lastDay = new Date(nextMonth.getTime() - 86_400_000).getUTCDate();
    const days = Array.from({ length: 42 }, (_, index) => {
      const day = index - firstWeekday + 1;
      if (day < 1 || day > lastDay) {
        const spacer = document.createElement("span");
        spacer.className = "aspect-square w-full max-w-[38px]";
        spacer.setAttribute("aria-hidden", "true");
        return spacer;
      }

      const key = `${utcKey(visibleMonth).slice(0, 7)}-${String(day).padStart(2, "0")}`;
      const available = slotsByDate.has(key);
      const selected = selectedDay === key;
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = String(day);
      button.dataset.date = key;
      button.disabled = !available;
      button.setAttribute("aria-label", dayLabel(key));
      button.setAttribute("aria-pressed", String(selected));
      if (available) button.setAttribute("aria-controls", slotsColumn.id);
      if (key === todayKey) button.setAttribute("aria-current", "date");

      button.className = [
        "mx-auto flex aspect-square w-full max-w-[38px] items-center justify-center rounded-full text-[0.98rem]/[1.5] transition-colors duration-150 ease-[ease-in-out] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#bfa054]",
        selected
          ? "bg-[#c5a565] font-semibold text-white"
          : available
            ? "bg-[#f8f0dd] font-semibold text-[#77591e] hover:border hover:border-[#a78235]"
            : "cursor-default font-normal",
        available && key === todayKey && !selected
          ? "border border-[#a78235]"
          : "",
      ].join(" ");

      button.addEventListener("click", () => {
        selectedDay = selectedDay === key ? undefined : key;
        renderDays();
        renderSlots();
        grid
          .querySelector<HTMLElement>(`[data-date="${key}"]`)
          ?.focus({ preventScroll: true });
      });
      return button;
    });
    grid.replaceChildren(...days);
  }

  function renderSlots() {
    const slots = selectedDay ? (slotsByDate.get(selectedDay) ?? []) : [];
    schedulerLayout.toggleAttribute("data-show-slots", Boolean(selectedDay));
    slotsColumn.inert = !selectedDay;
    dateHeading.textContent = selectedDay
      ? dayLabel(selectedDay)
      : "Horarios disponibles";

    slotsList.replaceChildren(
      ...slots.map((slot) => {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.startAt = slot.startAt;
        button.className =
          "w-full rounded-xl border border-[#bfa054] bg-white px-3 py-2.5 text-center font-[family-name:Red_Hat_Mono,ui-monospace,monospace] text-sm/[1.4] text-[#77591e] tabular-nums transition-colors duration-150 ease-[ease-in-out] hover:bg-[#f8f0dd] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#bfa054]";
        button.textContent = formatTime(slot.date);
        button.addEventListener("click", () => {
          const selection = {
            startAt: slot.startAt,
            dateLabel: dateHeading.textContent ?? "",
            timeLabel: formatTime(slot.date),
            timeZone,
          };
          showBookingForm(selection);
          calendar.dispatchEvent(
            new CustomEvent("calendar:select", {
              bubbles: true,
              detail: {
                ...selection,
                endAt: slot.endAt,
                durationMinutes: slot.durationMinutes || durationMinutes,
                eventTypeSlug: slug,
              },
            }),
          );
        });
        return button;
      }),
    );
  }

  function setStatus(message: string) {
    status.textContent = message;
  }

  async function loadMonth(notice?: string) {
    activeRequest?.abort();
    const request = new AbortController();
    activeRequest = request;
    const from = utcKey(visibleMonth);
    const to = utcKey(
      new Date(monthStart(visibleMonth, 1).getTime() - 86_400_000),
    );

    monthLabel.textContent = monthFormatter.format(visibleMonth);
    selectedDay = undefined;
    slotsByDate = new Map();
    renderSlots();
    updateNavigation();
    grid.setAttribute("aria-busy", "true");
    grid.replaceChildren(...skeleton.map((cell) => cell.cloneNode(true)));
    retry.hidden = true;
    setStatus("Consultando disponibilidad…");

    try {
      const params = new URLSearchParams({ from, to, tz: timeZone, slug });
      const response = await fetch(`/api/slots?${params}`, {
        headers: { Accept: "application/json" },
        signal: request.signal,
      });
      if (!response.ok)
        throw new Error("No fue posible consultar los horarios.");
      const payload = await response.json();
      if (request.signal.aborted) return;
      if (
        !Array.isArray(payload?.slots) &&
        !Array.isArray(payload?.data?.slots)
      ) {
        throw new Error("El calendario devolvió una respuesta inválida.");
      }

      const now = Date.now();
      for (const slot of normalizeSlots(payload)) {
        const day = dateKey(slot.date);
        if (slot.date.getTime() <= now || day < from || day > to) continue;
        const daySlots = slotsByDate.get(day) ?? [];
        daySlots.push(slot);
        slotsByDate.set(day, daySlots);
      }
      setStatus(
        notice ??
          (payload.degraded === true
            ? "La disponibilidad puede no estar actualizada."
            : slotsByDate.size
              ? ""
              : "No hay horarios disponibles este mes."),
      );
    } catch {
      if (request.signal.aborted) return;
      setStatus("No pudimos cargar los horarios. Vuelve a intentarlo.");
      retry.hidden = false;
    } finally {
      if (activeRequest === request) {
        activeRequest = undefined;
        grid.setAttribute("aria-busy", "false");
        renderDays();
        renderSlots();
        updateNavigation();
      }
    }
  }

  async function loadEventType() {
    try {
      const params = new URLSearchParams({ slug, lang: "es" });
      const response = await fetch(`/api/event-type?${params}`, {
        headers: { Accept: "application/json" },
      });
      if (!response.ok) return;
      const config = await response.json();
      if (
        Number.isFinite(config?.duration_minutes) &&
        config.duration_minutes > 0
      ) {
        durationMinutes = config.duration_minutes;
        durationLabel.textContent = `${durationMinutes} min`;
      }
      if (
        Number.isFinite(config?.max_future_days) &&
        config.max_future_days >= 0
      ) {
        maxFutureDays = config.max_future_days;
        updateNavigation();
      }
      if (typeof config?.require_attendee_phone === "boolean") {
        setBookingPhoneRequired(config.require_attendee_phone);
      }
    } catch {
      // El calendario puede mostrar la disponibilidad sin esta configuración.
    }
  }

  function updateClocks() {
    const now = new Date();
    timezoneClock.textContent = `(${formatTime(now)})`;
    for (const option of timezoneOptions) {
      const zone = option.dataset.tz || localZone;
      option.textContent = `${option.dataset.tz || "Hora local"} (${formatTime(now, zone)})`;
    }
  }

  function setTimezoneMenu(open: boolean) {
    timezoneButton.setAttribute("aria-expanded", String(open));
    timezoneMenu.classList.toggle("hidden", !open);
    if (open) updateClocks();
  }

  function updateTimezone() {
    timezoneName.textContent = timeZone;
    for (const option of timezoneOptions) {
      option.setAttribute(
        "aria-pressed",
        String((option.dataset.tz || localZone) === timeZone),
      );
    }
    updateClocks();
  }

  previous.addEventListener("click", () => {
    visibleMonth = monthStart(visibleMonth, -1);
    void loadMonth();
  });
  next.addEventListener("click", () => {
    visibleMonth = monthStart(visibleMonth, 1);
    void loadMonth();
  });
  retry.addEventListener("click", () => void loadMonth());
  calendar.addEventListener("calendar:booking-back", (event) => {
    const { refresh, startAt } = (
      event as CustomEvent<{ refresh: boolean; startAt?: string }>
    ).detail;
    if (refresh) {
      void loadMonth(
        "Ese horario ya no está disponible. Elige otro día u horario.",
      );
      monthLabel.focus();
      return;
    }
    Array.from(slotsList.querySelectorAll<HTMLButtonElement>("button"))
      .find((button) => button.dataset.startAt === startAt)
      ?.focus();
  });

  formatToggle.addEventListener("click", () => {
    is24h = !is24h;
    formatToggle.setAttribute("aria-checked", String(is24h));
    formatThumb.classList.toggle("translate-x-4", is24h);
    label24h.classList.toggle("text-[#50555e]", is24h);
    label24h.classList.toggle("text-[#686d76]", !is24h);
    labelAmpm.classList.toggle("text-[#50555e]", !is24h);
    labelAmpm.classList.toggle("text-[#686d76]", is24h);
    updateClocks();
    renderSlots();
  });

  timezoneButton.addEventListener("click", () =>
    setTimezoneMenu(timezoneMenu.classList.contains("hidden")),
  );
  for (const option of timezoneOptions) {
    option.addEventListener("click", () => {
      setTimezoneMenu(false);
      timezoneButton.focus();
      const zone = option.dataset.tz || localZone;
      if (timeZone === zone) return;
      timeZone = zone;
      dateKeyFormatter = makeDateKeyFormatter(timeZone);
      updateTimezone();
      visibleMonth = monthStart(dateFromKey(dateKey(new Date())));
      void loadMonth();
    });
  }
  document.addEventListener("click", (event) => {
    const target = event.target;
    if (
      target instanceof Node &&
      !timezoneButton.contains(target) &&
      !timezoneMenu.contains(target)
    ) {
      setTimezoneMenu(false);
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !timezoneMenu.classList.contains("hidden")) {
      setTimezoneMenu(false);
      timezoneButton.focus();
    }
  });

  updateTimezone();
  window.setInterval(updateClocks, 60_000);
  void loadEventType();
  void loadMonth();
}

document
  .querySelectorAll<HTMLElement>("[data-calendario-agenda]")
  .forEach(setupCalendar);
