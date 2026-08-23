/**
 * Interpreta duraciones en lenguaje natural: "30 min", "1 hora",
 * "hora y media", "2h 30". Devuelve minutos o null si no hay nada claro.
 */
export function parseDurationText(text: string): number | null {
  const clean = text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");

  const quarter = /(?:cuarto(?:\s*de\s*hora)?|15\s*min)/.test(clean) && !/\d+\s*h/.test(clean);
  if (/media hora|1\/2 hora/.test(clean)) return 30;
  if (quarter) return 15;

  const hoursAndMedia = clean.match(/(\d*)\s*(?:h|horas?)\s*y\s*media/);
  if (hoursAndMedia) {
    return Number(hoursAndMedia[1] || 1) * 60 + 30;
  }

  const bareCompound = clean.match(/(\d+)\s*(?:h|horas?)\s+(\d{1,2})\b/);
  if (bareCompound) {
    return Number(bareCompound[1]) * 60 + Math.min(Number(bareCompound[2]), 59);
  }

  const compound = clean.match(/(\d+)\s*(?:h|horas?)\s*(\d+)\s*(?:m|min|minutos?)/);
  if (compound) {
    return Number(compound[1]) * 60 + Number(compound[2]);
  }

  const minutes = clean.match(/(\d+)\s*(?:m\b|min\b|mins?\b|minutos?)/);
  if (minutes) {
    return Number(minutes[1]);
  }

  const hours = clean.match(/(\d+)\s*(?:h\b|horas?)/);
  if (hours) {
    return Number(hours[1]) * 60;
  }

  return null;
}
