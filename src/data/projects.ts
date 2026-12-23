/**
 * Proyectos de la portada, en el orden en que se muestran. El primero es el que revela el logo 3D.
 *
 * Ninguno es un encargo de un cliente: `kind` lo dice en la ficha. No agregues clientes, cifras ni testimonios sin confirmar.
 * Un proyecto en `draft` no se publica. `missing` anota qué falta para pasarlo a `published`.
 * Capturas: 1440 × 900 en public/media/projects, sin datos personales ni clínicos reales.
 */
import type { BaseId } from './pricing';

export interface Project {
  id: string;
  status: 'published' | 'draft';
  name: string;
  category: string;
  /** Qué tipo de proyecto es, tal cual: producto propio, demostración… */
  kind: string;
  description: string;
  /** El problema que resuelve. */
  problem: string;
  image?: string;
  imageAlt?: string;
  /** Nota sobre la captura, p. ej. que los datos son de demostración. */
  imageNote?: string;
  /** Sin `url` no se muestra el botón. `action` es su texto. */
  url?: string;
  action?: 'Probar demo' | 'Visitar sitio' | 'Ver proyecto';
  /** Servicio que preselecciona «Quiero algo similar». Sin él, el botón abre WhatsApp. */
  service?: BaseId;
  missing?: string[];
}

export const projects: readonly Project[] = [
  {
    id: 'venecambio',
    status: 'published',
    name: 'Venecambio',
    category: 'Finanzas',
    kind: 'Producto propio',
    description: 'Las tasas del dólar, el euro y el USDT en bolívares, con convertidor, gráficos e historial.',
    problem: 'Comparar la tasa oficial y la del mercado sin saltar entre varias páginas.',
    url: 'https://www.venecambio.lat/',
    action: 'Visitar sitio',
    image: '/media/projects/venecambio.webp',
    imageAlt: 'Venecambio en dos pantallas: el convertidor con las tasas del día y el gráfico del mercado',
    service: 'sistema',
  },
  {
    id: 'nfc',
    status: 'published',
    name: 'Angsidex NFC',
    category: 'Tarjetas NFC',
    kind: 'Producto propio',
    description: 'Tarjetas grabadas con tu marca y una web en 3D que muestra cómo funcionan.',
    problem: 'Compartir tu contacto, tu WhatsApp o tu menú sin que nadie instale nada.',
    url: 'https://nfc.angsidex.com/',
    action: 'Visitar sitio',
    image: '/media/projects/nfc.webp',
    imageAlt: 'Sitio de Angsidex NFC: una tarjeta junto a un teléfono que muestra un perfil de ejemplo',
  },
  {
    id: 'bluepeak',
    status: 'published',
    name: 'BluePeak Roof Systems',
    category: 'Web corporativa interactiva',
    kind: 'Proyecto propio',
    description: 'Sitio para una empresa de techos, con una casa en 3D que se construye al desplazarte.',
    problem: 'Explicar un servicio técnico de forma visual y llevar a pedir una inspección.',
    url: 'https://roofs-beta.vercel.app/',
    action: 'Visitar sitio',
    image: '/media/projects/roofs.webp',
    imageAlt: 'Portada del sitio de BluePeak Roof Systems con una vivienda en 3D',
    service: 'corporativa',
  },
  {
    id: 'anghealth',
    status: 'published',
    name: 'AngHealth',
    category: 'Sistema clínico',
    kind: 'Producto propio en desarrollo',
    description: 'Pacientes, citas, historia médica, laboratorio e inteligencia artificial en un solo sistema.',
    problem: 'Reunir la información de una clínica que suele estar repartida entre papeles y programas.',
    // Agrega `url` y `action: 'Probar demo'` cuando la demo tenga dirección pública.
    image: '/media/projects/anghealth.webp',
    imageAlt: 'Agenda médica de AngHealth con las citas del día',
    imageNote: 'Captura con datos de demostración',
    service: 'sistema',
  },
  {
    id: 'inventario',
    status: 'draft',
    name: 'Sistema de inventario',
    category: 'Gestión',
    kind: 'Por confirmar',
    description: 'Gestión de productos, movimientos, alertas y reportes.',
    problem: 'Saber cuánto hay de cada producto y cuándo reponerlo.',
    service: 'sistema',
    missing: ['captura 1440 × 900', 'URL o demo', 'confirmar si es propio o de un cliente'],
  },
  {
    id: 'pedidos',
    status: 'draft',
    name: 'Sistema de pedidos',
    category: 'Operaciones',
    kind: 'Por confirmar',
    description: 'Gestión de pedidos y operaciones comerciales.',
    problem: 'Seguir cada pedido sin depender de mensajes sueltos.',
    service: 'sistema',
    missing: ['captura 1440 × 900', 'URL o demo', 'confirmar si es propio o de un cliente'],
  },
];

export const publishedProjects = projects.filter((p) => p.status === 'published');
