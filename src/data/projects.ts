/**
 * Proyectos PROPIOS de Angside (no son clientes comerciales).
 * La sección solo se muestra si hay elementos. Ejemplo:
 *   { name: 'Nombre', description: 'Qué es', url: 'https://…', image: '/images/nombre.webp' }
 */
export interface OwnProject {
  name: string;
  description: string;
  url?: string;
  image?: string;
  mobileImage?: string;
  technologies?: readonly string[];
}

export const ownProjects: readonly OwnProject[] = [
  {
    name: 'BluePeak Roof Systems',
    description:
      'Landing inmersiva para una empresa de roofing en Texas, con una vivienda 3D que se construye al hacer scroll, páginas de servicios y una experiencia optimizada para móvil.',
    url: 'https://roofs-beta.vercel.app/',
    image: '/media/projects/roofs-desktop.png',
    mobileImage: '/media/projects/roofs-mobile.png',
    technologies: ['Astro', 'Three.js', 'GSAP', 'Responsive'],
  },
];
