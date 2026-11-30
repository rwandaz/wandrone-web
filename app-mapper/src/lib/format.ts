export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters)) return "—";
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
  return `${meters.toFixed(0)} m`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "—";
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}j ${m}m`;
  if (m > 0) return `${m}m ${s}d`;
  return `${s} dtk`;
}

export function formatArea(hectares: number): string {
  if (!Number.isFinite(hectares)) return "—";
  if (hectares >= 100) return `${hectares.toFixed(1)} ha`;
  if (hectares >= 1) return `${hectares.toFixed(2)} ha`;
  return `${(hectares * 10000).toFixed(0)} m²`;
}

export function formatCoord(value: number, digits = 6): string {
  if (!Number.isFinite(value)) return "—";
  return value.toFixed(digits);
}

export function tpl(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    key in vars ? String(vars[key]) : `{${key}}`,
  );
}

export function formatDateTimeDMY(dateInput: Date | number | string | null | undefined): string {
  if (dateInput === null || dateInput === undefined || dateInput === "" || dateInput === "never") {
    return "—";
  }
  const d =
    dateInput instanceof Date
      ? dateInput
      : typeof dateInput === "number"
        ? new Date(dateInput < 1e11 ? dateInput * 1000 : dateInput)
        : new Date(String(dateInput));
  if (Number.isNaN(d.getTime())) return String(dateInput);

  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  const hours = String(d.getHours()).padStart(2, "0");
  const minutes = String(d.getMinutes()).padStart(2, "0");
  return `${day}/${month}/${year} ${hours}:${minutes}`;
}
