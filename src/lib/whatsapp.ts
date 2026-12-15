/** WhatsApp sharing helpers for gift links. */

export function normalizeGhanaWhatsAppNumber(input: string): string {
  const digits = input.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("233")) return digits;
  if (digits.startsWith("0") && digits.length === 10) return `233${digits.slice(1)}`;
  if (digits.startsWith("233")) return digits;
  // Fallback: treat as-is if already looks like an international number
  return digits.length >= 10 ? digits : "";
}

export function buildWhatsAppShareText({
  recipient,
  sender,
  message,
  link,
}: {
  recipient: string;
  sender?: string | null;
  message?: string | null;
  link: string;
}): string {
  const who = sender ? `${sender} → ${recipient}` : recipient;
  const note = message ? ` “${message}”` : "";
  return `A Gifto gift for ${who}${note}: ${link}`;
}

export function shareOnWhatsApp(text: string) {
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
}
