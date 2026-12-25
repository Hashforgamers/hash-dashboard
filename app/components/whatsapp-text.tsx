/** WhatsApp shows *text* in bold. */
export function WhatsAppText({ text }: { text: string }) {
  return <>{text.split(/(\*[^*\n]+\*)/).map((part, i) => (/^\*[^*\n]+\*$/.test(part) ? <strong key={i}>{part.slice(1, -1)}</strong> : part))}</>;
}
