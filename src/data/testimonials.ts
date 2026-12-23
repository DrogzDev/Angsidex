/** Solo testimonios reales, con permiso por escrito de quien los da. Mientras la lista esté vacía, el bloque no se muestra. */
export interface Testimonial {
  quote: string;
  name: string;
  role: string;
  business: string;
}
export const testimonials: readonly Testimonial[] = [];
