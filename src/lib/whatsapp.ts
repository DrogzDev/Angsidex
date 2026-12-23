import { site } from '../config/site';

/** Construye el enlace wa.me con el mensaje prellenado. Devuelve null si no hay número configurado. */
export function buildWhatsAppUrl(phone: string | null, message: string): string | null {
  const digits = (phone ?? '').replace(/\D/g, '');
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

/** Mensajes según el origen del clic. El visitante los revisa y los envía desde WhatsApp; nada se envía solo. */
export const waMessages = {
  hero: 'Hola, vi la web de Angsidex y quiero contarles sobre un proyecto.',
  flotante: 'Hola, estoy en la web de Angsidex y tengo una consulta.',
  pie: 'Hola, quiero más información sobre los servicios de Angsidex.',
  nfc: 'Hola, estuve viendo las tarjetas NFC de Angsidex y me interesa algo similar para mi negocio.',
  proyecto: (nombre: string) => `Hola, estuve viendo ${nombre} en Angsidex y me interesa desarrollar una solución similar para mi negocio.`,
  servicio: (frase: string) => `Hola, me interesa ${frase} y quisiera conocer más detalles.`,
} as const;

/** Enlace al WhatsApp configurado en src/config/site.ts (o PUBLIC_WHATSAPP). */
export const waLink = (message: string) => buildWhatsAppUrl(site.contact.whatsapp, message);
