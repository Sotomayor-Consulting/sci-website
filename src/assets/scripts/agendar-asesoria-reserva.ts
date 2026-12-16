const fieldClass =
  "w-full min-w-0 rounded-lg border border-[#dedbd3] bg-white px-3 py-2 text-sm text-[#1f2329] focus:border-[#bfa054] focus:ring-[#bfa054]";
const choiceClass =
  "size-4 border-[#dedbd3] text-[#77591e] focus:ring-[#bfa054]";

type BookingSelection = {
  startAt: string;
  timeZone: string;
  dateLabel: string;
  timeLabel: string;
};

type Question = {
  id: string;
  label: string;
  type: string;
  required: boolean;
  position: number;
  options: string[];
};

function normalizeQuestions(items: unknown[]): Question[] {
  return items
    .map((item, index) => {
      if (!item || typeof item !== "object")
        throw new Error("Pregunta inválida.");
      const raw = item as Record<string, unknown>;
      const id = typeof raw.id === "string" ? raw.id : "";
      const label = typeof raw.label === "string" ? raw.label.trim() : "";
      const type =
        typeof raw.type === "string" ? raw.type.toLowerCase() : "text";
      const options = Array.isArray(raw.options)
        ? raw.options.filter(
            (option): option is string =>
              typeof option === "string" && option.trim() !== "",
          )
        : [];
      if (
        !id ||
        !label ||
        ((type === "select" || type === "radio") && !options.length)
      ) {
        throw new Error("Pregunta inválida.");
      }
      return {
        id,
        label,
        type,
        required: raw.required === true,
        position: typeof raw.position === "number" ? raw.position : index,
        options,
      };
    })
    .sort((a, b) => a.position - b.position);
}

function createQuestion(question: Question, id: string): HTMLElement {
  const title = `${question.label}${question.required ? " *" : ""}`;
  const labelClass = "text-sm font-medium text-[#50555e]";

  if (question.type === "radio" || question.type === "checkbox") {
    const makeChoice = (text: string, value: string) => {
      const label = document.createElement("label");
      label.className = "flex cursor-pointer items-center gap-2 text-sm";
      const input = document.createElement("input");
      input.name = `question-${question.id}`;
      input.type = question.type;
      input.value = value;
      input.required = question.required;
      input.className = choiceClass;
      label.append(input, text);
      return label;
    };
    if (question.type === "checkbox") return makeChoice(title, "yes");

    const group = document.createElement("fieldset");
    group.className = "space-y-2";
    const legend = document.createElement("legend");
    legend.className = labelClass;
    legend.textContent = title;
    group.append(
      legend,
      ...question.options.map((option) => makeChoice(option, option)),
    );
    return group;
  }

  const field = document.createElement("div");
  field.className = "grid gap-1.5";
  const label = document.createElement("label");
  label.className = labelClass;
  label.htmlFor = id;
  label.textContent = title;

  const control = document.createElement(
    question.type === "select"
      ? "select"
      : question.type === "textarea"
        ? "textarea"
        : "input",
  );
  control.id = id;
  control.name = `question-${question.id}`;
  control.required = question.required;
  control.className = fieldClass;
  if (control instanceof HTMLSelectElement) {
    control.append(new Option("Elige una opción", "", true, true));
    for (const option of question.options)
      control.append(new Option(option, option));
  } else if (control instanceof HTMLTextAreaElement) {
    control.rows = 3;
    control.maxLength = 5_000;
  } else {
    control.type = "text";
    control.maxLength = 5_000;
  }
  field.append(label, control);
  return field;
}

export function setupBooking(calendar: HTMLElement) {
  const part = <T extends HTMLElement = HTMLElement>(name: string) =>
    calendar.querySelector<T>(`#${calendar.id}-${name}`)!;
  const form = part<HTMLFormElement>("booking-questions");
  const questionsStatus = part("booking-questions-status");
  const questionsRetry = part<HTMLButtonElement>("booking-questions-retry");
  const fields = part("booking-question-fields");
  const slug = calendar.dataset.eventTypeSlug!;
  const calendarView = [
    "calendar-header",
    "scheduler-layout",
    "calendar-footer",
  ].map((name) => part(name));
  const contactFields = part<HTMLFieldSetElement>("booking-fields");
  const formTitle = part("booking-questions-title");
  const back = part<HTMLButtonElement>("booking-back");
  const submit = part<HTMLButtonElement>("booking-submit");
  const phone = part<HTMLInputElement>("booking-phone");
  const phoneLabel = part("booking-phone-label");
  const phoneCountry = part<HTMLDetailsElement>("phone-country");
  const countryToggle = phoneCountry.querySelector("summary")!;
  const phoneCountries = Array.from(
    phoneCountry.querySelectorAll<HTMLInputElement>("input[data-dial]"),
  );
  const success = part("booking-success");
  const successTime = part("booking-success-time");

  let bookingQuestions: Question[] | undefined;
  let selection: BookingSelection | undefined;
  let loading = false;
  let submitting = false;
  const bookingKeys = new Map<number, string>();

  async function loadQuestions() {
    if (loading || bookingQuestions) return;
    loading = true;
    questionsStatus.textContent = "Cargando preguntas…";
    questionsRetry.hidden = true;

    try {
      const params = new URLSearchParams({ slug });
      const response = await fetch(`/api/questions?${params}`, {
        headers: { Accept: "application/json" },
      });
      if (!response.ok) throw new Error("No fue posible cargar las preguntas.");
      const payload = await response.json();
      if (!Array.isArray(payload?.items))
        throw new Error("Respuesta de preguntas inválida.");
      const questions = normalizeQuestions(payload.items);
      fields.replaceChildren(
        ...questions.map((question, index) =>
          createQuestion(question, `${calendar.id}-booking-question-${index}`),
        ),
      );
      fields.hidden = questions.length === 0;
      bookingQuestions = questions;
      questionsStatus.textContent = "";
      submit.disabled = false;
    } catch {
      questionsStatus.textContent =
        "No pudimos cargar las preguntas. Vuelve a intentarlo.";
      questionsRetry.hidden = false;
    } finally {
      loading = false;
    }
  }

  questionsRetry.addEventListener("click", () => void loadQuestions());

  function setBookingPhoneRequired(required: boolean) {
    phone.required = required;
    phoneLabel.textContent = required
      ? "Teléfono / WhatsApp *"
      : "Teléfono / WhatsApp (opcional)";
  }

  function showBookingForm(slot: BookingSelection) {
    selection = slot;
    for (const view of calendarView) view.hidden = true;
    form.hidden = false;
    if (bookingQuestions) questionsStatus.textContent = "";
    formTitle.focus();
    if (!bookingQuestions && questionsRetry.hidden) void loadQuestions();
  }

  function returnToCalendar(refresh: boolean) {
    const startAt = selection?.startAt;
    form.hidden = true;
    phoneCountry.open = false;
    selection = undefined;
    for (const view of calendarView) view.hidden = false;
    calendar.dispatchEvent(
      new CustomEvent("calendar:booking-back", {
        detail: { refresh, startAt },
      }),
    );
  }

  back.addEventListener("click", () => returnToCalendar(false));

  phoneCountry.addEventListener("change", (event) => {
    if (!(event.target instanceof HTMLInputElement) || !event.target.checked)
      return;
    phoneCountry.dataset.country = event.target.value;
    phoneCountry.open = false;
    countryToggle.focus();
  });
  phoneCountry.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !phoneCountry.open) return;
    phoneCountry.open = false;
    countryToggle.focus();
  });
  document.addEventListener("click", (event) => {
    if (event.target instanceof Node && !phoneCountry.contains(event.target)) {
      phoneCountry.open = false;
    }
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!selection || !bookingQuestions || submitting) return;

    const data = new FormData(form);
    const name = String(data.get("name") ?? "").trim();
    const email = String(data.get("email") ?? "").trim();
    const rawPhone = phone.value.trim();
    const selectedCountry = phoneCountries.find((country) => country.checked)!;
    const phoneDigits = rawPhone.replace(/[\s().-]/g, "").replace(/^00/, "+");
    const nationalNumber =
      selectedCountry.value === "EC"
        ? phoneDigits.replace(/^0/, "")
        : phoneDigits;
    const attendeePhone =
      !phoneDigits || phoneDigits.startsWith("+")
        ? phoneDigits
        : `${selectedCountry.dataset.dial}${nationalNumber}`;
    const attendeePhoneCountry = phoneCountries.find((country) =>
      attendeePhone.startsWith(country.dataset.dial!),
    )?.value;
    if (name.length < 2) {
      questionsStatus.textContent = "Ingresa tu nombre completo.";
      return;
    }
    if (
      (rawPhone || phone.required) &&
      !/^\+[1-9]\d{6,14}$/.test(attendeePhone)
    ) {
      questionsStatus.textContent =
        "Revisa el código de país y el número de WhatsApp.";
      phone.focus();
      return;
    }

    const questions = bookingQuestions;
    const answers = questions.map((question) => {
      const answer = data.get(`question-${question.id}`);
      return {
        question_id: question.id,
        value:
          question.type === "checkbox"
            ? answer
              ? "yes"
              : "no"
            : String(answer ?? "").trim(),
      };
    });
    if (
      answers.some(({ value }, index) => questions[index].required && !value)
    ) {
      questionsStatus.textContent =
        "Completa todas las preguntas obligatorias.";
      return;
    }

    const slot = selection;
    const instant = Date.parse(slot.startAt);
    let idempotencyKey = bookingKeys.get(instant);
    if (!idempotencyKey) {
      idempotencyKey =
        globalThis.crypto?.randomUUID?.() ??
        `booking-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      bookingKeys.set(instant, idempotencyKey);
    }
    submitting = true;
    back.disabled = submit.disabled = contactFields.disabled = true;
    submit.textContent = "Confirmando agenda…";
    questionsStatus.textContent = "";
    try {
      const response = await fetch("/api/booking", {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          slug,
          start_at: slot.startAt,
          timezone: slot.timeZone,
          language: "es",
          name,
          email,
          ...(attendeePhone ? { attendee_phone: attendeePhone } : {}),
          ...(attendeePhoneCountry
            ? { attendee_phone_country: attendeePhoneCountry }
            : {}),
          idempotencyKey,
          answers,
        }),
      });
      if (response.status === 409) {
        returnToCalendar(true);
        return;
      }
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload) {
        throw new Error(
          typeof payload?.error === "string"
            ? payload.error
            : "No fue posible confirmar la reserva. Intenta nuevamente.",
        );
      }
      form.hidden = true;
      successTime.textContent = `${slot.dateLabel} · ${slot.timeLabel} (${slot.timeZone})`;
      success.hidden = false;
      success.focus();
      form.reset();
      selection = undefined;
      calendar.dispatchEvent(
        new CustomEvent("calendar:booked", { bubbles: true, detail: payload }),
      );
    } catch (error) {
      questionsStatus.textContent =
        error instanceof Error && !(error instanceof TypeError)
          ? error.message
          : "No pudimos conectar con la agenda. Intenta nuevamente.";
    } finally {
      submitting = false;
      back.disabled = submit.disabled = contactFields.disabled = false;
      submit.textContent = "Confirmar agenda";
    }
  });

  return { setBookingPhoneRequired, showBookingForm };
}
