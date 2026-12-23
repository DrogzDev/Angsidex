import { baseById, type BaseId } from './pricing';

/** Servicios de la portada. Nombre e interés comercial viven aquí; el precio sale siempre de src/data/pricing.ts. */
export interface Service {
  id: BaseId;
  name: string;
  description: string;
  includes: string[];
  /** Completa «Hola, me interesa …» en WhatsApp. */
  interest: string;
  /** Precio inicial en USD, tomado del catálogo de la calculadora. */
  from: number;
}

const s = (id: BaseId, name: string, description: string, includes: string[], interest: string): Service => ({
  id, name, description, includes, interest, from: baseById(id)!.price,
});

export const services: readonly Service[] = [
  s('landing', 'Landing page', 'Presenta tu oferta y convierte visitas en contactos.', ['Diseño personalizado', 'Adaptada a móviles', 'Contacto por formulario o WhatsApp'], 'crear una landing page'),
  s('corporativa', 'Web corporativa', 'Que tu empresa se entienda y se encuentre en internet.', ['Varias secciones', 'Diseño adaptado a tu marca', 'Optimización básica para buscadores'], 'crear una web corporativa'),
  s('catalogo', 'Catálogo digital', 'Muestra tus productos y recibe consultas sin enviar listas.', ['Productos organizados', 'Consultas de clientes', 'Adaptado a móviles'], 'crear un catálogo digital'),
  s('tienda', 'Tienda online', 'Vende en línea y controla cada pedido desde un panel.', ['Catálogo de productos', 'Gestión de pedidos', 'Panel administrativo', 'Pagos sujetos a evaluación'], 'desarrollar una tienda online'),
  s('sistema', 'Sistema empresarial', 'Tu operación en un solo lugar, con los módulos que necesitas.', ['Acceso con usuarios', 'Almacenamiento de datos', 'Panel administrativo', 'Módulos según alcance'], 'desarrollar un sistema para mi empresa'),
  s('automatizacion', 'Automatizaciones', 'Deja de repetir tareas a mano sin cambiar lo que ya usas.', ['Una tarea o flujo definido', 'Conexión con tus herramientas', 'Pruebas antes de entregar'], 'automatizar una tarea de mi negocio'),
  s('chatbot-ia', 'Chatbots con inteligencia artificial', 'Responde las preguntas de tus clientes con la información de tu negocio.', ['Integrado a tu página', 'Respuestas con tu información', 'Consumo de IA aparte'], 'agregar un chatbot con inteligencia artificial'),
];

/** Se cotiza en su propia web: la calculadora no incluye tarjetas NFC. */
export const nfcService = {
  name: 'Soluciones NFC',
  description: 'Tarjetas grabadas con tu marca que abren tu contacto, tu WhatsApp o tu menú.',
  url: 'https://nfc.angsidex.com/',
} as const;
