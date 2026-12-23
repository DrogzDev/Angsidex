/**
 * Preguntas frecuentes: alimentan la sección visible y el JSON-LD FAQPage.
 * Solo recogen condiciones que ya están en pricing.ts y commercial.ts. Lo que no está definido se remite a la propuesta.
 */
import { baseById, billingRange, hostingById, maintenance } from './pricing';
import { defaultCommercialConfig } from './commercial';

export interface Faq {
  q: string;
  a: string;
}

const from = (id: string) => `$${baseById(id)!.price} USD`;
const cash = Number(defaultCommercialConfig.cashDiscount.percent);
const months = defaultCommercialConfig.plans.filter((p) => p.enabled).map((p) => p.termMonths);
const monthList = `${months.slice(0, -1).join(', ')} o ${months.at(-1)}`;

export const faqs: readonly Faq[] = [
  {
    q: '¿Cuánto cuesta desarrollar mi proyecto?',
    a: `Depende de lo que necesites. Una landing page parte desde ${from('landing')}, una web corporativa desde ${from('corporativa')}, una tienda online desde ${from('tienda')} y un sistema empresarial desde ${from('sistema')}. En la calculadora eliges las funcionalidades y ves el estimado al instante; el precio final se confirma en la propuesta.`,
  },
  {
    q: '¿Cuánto tiempo tarda el desarrollo?',
    a: 'Depende del alcance: una página de una sección no lleva lo mismo que un sistema con varios módulos. El plazo de tu proyecto queda por escrito en la propuesta, antes de empezar.',
  },
  {
    q: '¿Cómo funcionan los pagos?',
    a: `El desarrollo se paga en dos partes: una para arrancar y otra al culminar, cuando ya ves todo funcionando. También puedes pagar de contado, con ${cash} % de descuento sobre el desarrollo, o solicitar un plan a ${monthList} meses, sujeto a evaluación y aprobación. Los costos mensuales y de terceros van aparte.`,
  },
  {
    q: '¿Puedo solicitar cambios?',
    a: 'Sí. Revisas el diseño antes de que empiece el desarrollo y ves avances durante el proceso. Los ajustes incluidos se definen en la propuesta; una funcionalidad nueva, que no estaba en el alcance, se cotiza por separado.',
  },
  {
    q: '¿Qué sucede después de la entrega?',
    a: 'Publicamos el proyecto y te damos los accesos acordados. Con el pago completo tienes licencia de uso permanente y tus datos son tuyos: puedes exportarlos cuando quieras. Las correcciones que quedan cubiertas se detallan en la propuesta. A partir de ahí, el mantenimiento es opcional.',
  },
  {
    q: '¿El mantenimiento está incluido?',
    a: `No, es un servicio mensual aparte y opcional. El ${maintenance.name.toLowerCase()} parte desde $${maintenance.monthly} al mes y cubre revisiones y ajustes menores. No incluye hosting, dominio, servicios de terceros ni funcionalidades nuevas.`,
  },
  {
    q: '¿El código fuente está incluido?',
    a: 'No de forma automática. Lo que recibes es una licencia de uso permanente para tu negocio. La entrega del código fuente se puede acordar por separado y queda en la propuesta o el contrato.',
  },
  {
    q: '¿Puedo utilizar mi propio servidor?',
    a: `Sí. Puedes usar tu propio proveedor, sin costo mensual con nosotros, y coordinamos el despliegue. Si prefieres que lo administremos, el hosting parte desde $${hostingById('vps-basico')!.monthly} al mes. El dominio se paga aparte.`,
  },
  {
    q: '¿Qué sucede si cambia una integración externa?',
    a: 'Servicios como WhatsApp, Meta o los proveedores de pago cambian sus reglas y precios por su cuenta, y sus costos se rigen por sus condiciones. Si un cambio externo obliga a modificar tu sistema, revisamos el impacto y te lo cotizamos antes de tocar nada.',
  },
  {
    q: '¿Pueden mejorar un sistema existente?',
    a: `Sí. Podemos automatizar una tarea desde ${from('automatizacion')} o agregar un chatbot a tu página sin rehacer lo que ya tienes. Para cambios más profundos, primero revisamos cómo está hecho y luego te enviamos una propuesta.`,
  },
  {
    q: '¿Pueden integrar WhatsApp, facturación digital o la tasa del BCV?',
    a: `Sí. Configuramos WhatsApp automatizado, facturación digital con planes de $${billingRange.min} a $${billingRange.max} al mes y la actualización automática de la tasa BCV y USDT en tus precios.`,
  },
];
