/** Normalise a Sri Lankan mobile number to 07XXXXXXXX. Returns null if it is not one. */
export function normalizePhone(raw: string): string | null {
  let d = String(raw || "").replace(/\D/g, "");
  if (d.startsWith("0094")) d = d.slice(4);
  if (d.startsWith("94") && d.length === 11) d = d.slice(2);
  if (d.length === 9 && d.startsWith("7")) d = `0${d}`;
  return /^07\d{8}$/.test(d) ? d : null;
}

export function formatPhone(p: string): string {
  return p.length === 10 ? `${p.slice(0, 3)} ${p.slice(3, 6)} ${p.slice(6)}` : p;
}
