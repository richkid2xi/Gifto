/** WhatsApp sharing helpers for gift links. */

export function normalizeGhanaWhatsAppNumber(input: string): string {
  const digits = input.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("233") && digits.length >= 12) return digits.slice(0, 12);
  if (digits.startsWith("0") && digits.length === 10) return `233${digits.slice(1)}`;
  if (!digits.startsWith("0") && digits.length === 9) return `233${digits}`;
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
  const trimmed = message?.trim();
  if (trimmed) {
    return `${trimmed}\n\nClaim your Staavlo gift here: ${link}`;
  }
  const who = sender?.trim() ? `${sender.trim()} → ${recipient}` : recipient;
  return `A Staavlo gift for ${who}: ${link}`;
}

export function shareOnWhatsApp(text: string, phone?: string | null) {
  const normalized = phone ? normalizeGhanaWhatsAppNumber(phone) : "";
  const base = normalized ? `https://wa.me/${normalized}` : "https://wa.me/";
  window.open(`${base}?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
}
