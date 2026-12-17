export function normalize(value) {
  return String(value || "")
    .toLocaleLowerCase("en-IN")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9: ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function stripFillerWords(value, extra = []) {
  const stop = new Set([
    "i", "want", "to", "book", "an", "a", "the", "at", "in", "with", "for", "on",
    "please", "select", "choose", "pick", "visit", "see", "consult", "my", "is",
    ...extra,
  ]);
  const tokens = normalize(value).split(" ").filter(token => token && !stop.has(token));
  return tokens.join(" ");
}

export function localIsoDate(value) {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

export function parseSpokenDate(text) {
  const value = normalize(text);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (/\bday after tomorrow\b/.test(value)) {
    today.setDate(today.getDate() + 2);
    return localIsoDate(today);
  }
  if (/\btoday\b/.test(value)) return localIsoDate(today);
  if (/\btomorrow\b/.test(value)) {
    today.setDate(today.getDate() + 1);
    return localIsoDate(today);
  }

  let selected = null;
  const iso = String(text).match(/\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/);
  if (iso) selected = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));

  const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  if (!selected) {
    const dayIdx = weekdays.findIndex(day => new RegExp(`\\b${day}\\b`).test(value));
    if (dayIdx >= 0) {
      let diff = (dayIdx - today.getDay() + 7) % 7;
      if (diff === 0 && /\bnext\b/.test(value)) diff = 7;
      selected = new Date(today);
      selected.setDate(today.getDate() + diff);
    }
  }

  const monthNames = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
  if (!selected) {
    const monthIndex = monthNames.findIndex((month, index) => value.includes(month) || value.includes(month.slice(0, 3)));
    if (monthIndex >= 0) {
      const yearMatch = value.match(/\b(20\d{2})\b/);
      const monthPart = value.replace(/\b20\d{2}\b/g, "");
      const dayMatch = monthPart.match(/\b(\d{1,2})(?:st|nd|rd|th)?\b/);
      if (dayMatch) {
        const year = yearMatch ? Number(yearMatch[1]) : today.getFullYear();
        selected = new Date(year, monthIndex, Number(dayMatch[1]));
        if (selected.getMonth() !== monthIndex || selected.getDate() !== Number(dayMatch[1])) return null;
        if (!yearMatch && selected < today) selected.setFullYear(year + 1);
      }
    }
  }

  if (!selected || Number.isNaN(selected.getTime())) return null;
  if (iso && (selected.getFullYear() !== Number(iso[1]) || selected.getMonth() + 1 !== Number(iso[2]) || selected.getDate() !== Number(iso[3]))) return null;
  const latest = new Date(today);
  latest.setDate(latest.getDate() + 7);
  if (selected < today || selected > latest) return null;
  return localIsoDate(selected);
}

export function parseNumberWords(text) {
  const digit = normalize(text).match(/\b\d{1,3}\b/);
  if (digit) return Number(digit[0]);
  const units = {zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19};
  const tens = {twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90};
  let total = 0;
  let current = 0;
  let found = false;
  for (const word of normalize(text).split(" ")) {
    if (word in units) { current += units[word]; found = true; }
    else if (word in tens) { current += tens[word]; found = true; }
    else if (word === "hundred") { current = Math.max(1, current) * 100; found = true; }
    else if (word === "and") continue;
    else if (found) break;
  }
  total += current;
  return found ? total : null;
}

export function parseSpokenSlot(text, slots) {
  let value = normalize(text)
    .replace(/\b(in the morning|morning)\b/g, "am")
    .replace(/\b(in the afternoon|afternoon|in the evening|evening|at night|night)\b/g, "pm")
    .replace(/\bo\s*clock\b/g, "");
  value = value.replace(/\bhalf past (\d{1,2})\b/g, (_, h) => `${h}:30`).replace(/\s+/g, " ").trim();

  const numeric = value.match(/\b(\d{1,2})(?::|\s)(\d{2})\s*(am|pm)?\b/) || value.match(/\b(\d{1,2})\s*(am|pm)\b/);
  if (numeric) {
    let hour = Number(numeric[1]);
    const minute = numeric[2] && numeric[2] !== "am" && numeric[2] !== "pm" ? Number(numeric[2]) : 0;
    const suffix = numeric[3] || (numeric[2] === "am" || numeric[2] === "pm" ? numeric[2] : "");
    if (suffix === "pm" && hour < 12) hour += 12;
    if (suffix === "am" && hour === 12) hour = 0;
    const candidate = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
    if (slots.includes(candidate)) return candidate;
    if (!suffix && hour >= 1 && hour <= 9) {
      const eveningCandidate = `${String(hour + 12).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
      if (slots.includes(eveningCandidate)) return eveningCandidate;
    }
  }

  const hourWords = {ten: 10, eleven: 11, twelve: 12, five: 5, six: 6, seven: 7, eight: 8, nine: 9};
  for (const slot of slots) {
    const [hourText, minute] = slot.split(":");
    const hour24 = Number(hourText);
    const hour12 = hour24 % 12 || 12;
    const spokenHour = Object.entries(hourWords).find(([, number]) => number === hour12)?.[0];
    const spokenMinute = minute === "00" ? "" : minute === "30" ? " thirty" : ` ${Number(minute)}`;
    const suffix = hour24 < 12 ? " am" : " pm";
    const variants = [
      slot,
      `${hour12}:${minute}${suffix}`,
      `${hour12}${suffix}`,
      spokenHour ? `${spokenHour}${spokenMinute}${suffix}` : "",
      spokenHour ? `${spokenHour}${spokenMinute}` : "",
    ].filter(Boolean).map(normalize);
    if (variants.some(variant => value === variant || value.includes(variant))) return slot;
  }
  return null;
}

export function spokenDateLabel(iso) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", {weekday: "long", day: "numeric", month: "long", year: "numeric"});
}

export function getHospitalLabel(hospital) {
  return [hospital?.name, hospital?.city].filter(Boolean).join(", ");
}

export function getDoctorLabel(doctor) {
  const name = `Dr. ${doctor?.first_name || ""} ${doctor?.last_name || ""}`.trim();
  return [name, doctor?.specialization].filter(Boolean).join(" — ");
}
