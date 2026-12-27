/**
 * Builds a WhatsApp deep-link (wa.me) with a pre-filled polite parent follow-up message.
 * Normalizes 10-digit Indian phone numbers with country code 91.
 */
export function buildParentWhatsAppUrl(params: {
  phone?: string;
  studentName: string;
  className?: string;
  date?: string;
}): string | null {
  const digits = (params.phone || '').replace(/\D/g, '');
  if (!digits || digits.length < 10) return null;

  const normalized = digits.length === 10 ? `91${digits}` : digits;
  const classPart = params.className ? ` for ${params.className}` : '';
  const datePart = params.date ? ` on ${params.date}` : ' today';
  const text = `Hello, ${params.studentName} was marked absent${classPart}${datePart}. Please let us know if everything is okay. - New Career Point`;

  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}
