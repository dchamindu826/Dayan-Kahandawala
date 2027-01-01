/** Editable fields of a registration, in the order the inbox shows them. */
export const REG_FIELDS = [
  { key: "name", label: "Name with initials", main: true },
  { key: "fullName", label: "Full name", main: true },
  { key: "classDay", label: "Class day asked for", main: true },
  { key: "grade", label: "Grade / year", main: true },
  { key: "whatsapp", label: "WhatsApp", main: true },
  { key: "parentName", label: "Parent (for SMS)", main: true },
  { key: "parentPhone", label: "Parent mobile (SMS)", main: true },
  { key: "phone", label: "Student tele / mobile" },
  { key: "email", label: "E-mail" },
  { key: "address", label: "Home address" },
  { key: "birthday", label: "Birthday and age" },
  { key: "occupation", label: "Occupation" },
  { key: "school", label: "School / workplace" },
  { key: "district", label: "Applying district" },
  { key: "priorTraining", label: "Prior dance training?" },
  { key: "priorInstitutes", label: "Where they trained before" },
  { key: "followingClasses", label: "Following dance classes now?" },
  { key: "fatherName", label: "Father's name" },
  { key: "fatherJob", label: "Father's occupation" },
  { key: "fatherPhone", label: "Father's tele / mobile" },
  { key: "fatherWork", label: "Father's workplace" },
  { key: "motherName", label: "Mother's name" },
  { key: "motherJob", label: "Mother's occupation" },
  { key: "motherPhone", label: "Mother's tele / mobile" },
  { key: "motherWork", label: "Mother's workplace" },
  { key: "message", label: "Message" },
  { key: "submitted", label: "Submitted on" },
] as const;
export type RegKey = (typeof REG_FIELDS)[number]["key"];
export const REG_KEYS = new Set<string>(REG_FIELDS.map((f) => f.key));
export const REG_LABEL = Object.fromEntries(REG_FIELDS.map((f) => [f.key, f.label])) as Record<RegKey, string>;

const clean = (v: unknown) =>
  String(v ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 500);
export const digits = (v: string) => v.replace(/\D/g, "");

/**
 * Match one spreadsheet / form row to the fields above by its column headers.
 * The form repeats OCCUPATION, TELE/MOBILE NO. and WORKPLACE for the student, the father and the mother,
 * so each of those goes to whoever's name column came last before it.
 */
export function mapRow(headers: string[], values: unknown[]): { raw: Record<string, string>; data: Record<string, string> } {
  const raw: Record<string, string> = {};
  const data: Record<string, string> = {};
  let who: "student" | "father" | "mother" = "student";
  const set = (k: RegKey, v: string) => {
    if (v && !data[k]) data[k] = v;
  };
  headers.forEach((h0, i) => {
    const h = clean(h0);
    const v = clean(values[i]);
    if (!h) return;
    // Keep every answer as it came; a repeated question gets (2), (3)
    let rk = h.slice(0, 200);
    for (let n = 2; rk in raw; n++) rk = `${h.slice(0, 190)} (${n})`;
    raw[rk] = v;
    const l = h.toLowerCase();
    if (/father'?s name/.test(l)) {
      who = "father";
      return set("fatherName", v);
    }
    if (/mother'?s name/.test(l)) {
      who = "mother";
      return set("motherName", v);
    }
    if (/^score$|whatsapp link/.test(l)) return;
    if (/in+it+ials/.test(l)) return set("name", v);
    if (/full name/.test(l)) return set("fullName", v);
    if (/class (date|day)/.test(l)) return set("classDay", v);
    if (/grade/.test(l)) return set("grade", v);
    if (/whats ?app/.test(l)) return set("whatsapp", v);
    if (/e-?mail/.test(l)) return set("email", v);
    if (/school|work ?place/.test(l)) return set(who === "father" ? "fatherWork" : who === "mother" ? "motherWork" : "school", v);
    if (/tele|mobile|phone/.test(l)) return set(who === "father" ? "fatherPhone" : who === "mother" ? "motherPhone" : "phone", v);
    if (/occupation/.test(l)) return set(who === "father" ? "fatherJob" : who === "mother" ? "motherJob" : "occupation", v);
    if (/address|adress/.test(l)) return set("address", v);
    if (/birth|\bage\b/.test(l)) return set("birthday", v);
    if (/submit|timestamp/.test(l)) return set("submitted", v);
    if (/institution/.test(l)) return set("priorInstitutes", v);
    if (/prior dance|previous training|dance training/.test(l)) return set("priorTraining", v);
    if (/following any|attending|currently/.test(l)) return set("followingClasses", v);
    if (/distr|destric/.test(l)) return set("district", v);
    if (/mess?e?ge|message|note/.test(l)) return set("message", v);
  });
  // Who gets the SMS: the mother, then the father, then the student's own WhatsApp or phone
  if (!data.parentPhone) {
    const pick = [
      [data.motherPhone, data.motherName],
      [data.fatherPhone, data.fatherName],
      [data.whatsapp, data.name || data.fullName],
      [data.phone, data.name || data.fullName],
    ].find(([p]) => p && digits(p).length >= 9);
    if (pick) {
      data.parentPhone = pick[0]!;
      if (!data.parentName && pick[1]) data.parentName = pick[1];
    }
  }
  if (!data.name && data.fullName) data.name = data.fullName;
  return { raw, data };
}

/** A row that carries at least a name or a phone number (skips blank spreadsheet lines). */
export const usable = (data: Record<string, string>) => Boolean(data.name || data.fullName || data.whatsapp || data.phone);
