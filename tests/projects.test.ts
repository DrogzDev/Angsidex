import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { existsSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import Projects from '../src/components/sections/Projects.astro';
import About from '../src/components/sections/About.astro';
import Navbar from '../src/components/layout/Navbar.astro';
import { projects, publishedProjects, type Project } from '../src/data/projects';
import { services } from '../src/data/services';
import { testimonials } from '../src/data/testimonials';
import { baseById, bases } from '../src/data/pricing';

let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create();
});

const render = (list: readonly Project[]) => container.renderToString(Projects, { props: { projects: list } });
const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;
const anchors = (html: string) => [...html.matchAll(/<a\b[^>]*href="([^"]*)"/g)].map((m) => m.at(1)!);
const imgs = (html: string) => [...html.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
const attr = (tag: string, name: string) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.at(1);
const cards = (html: string) => html.split(/<li\b/).slice(1).filter((c) => /\bdata-proyecto\b/.test(c));

const full: Project = {
  id: 'alfa', status: 'published', name: 'Alfa Studio', category: 'Web', kind: 'Producto propio', description: 'Descripción.', problem: 'Problema.',
  url: 'https://www.alfa.example/demo', action: 'Visitar sitio', image: '/media/projects/alfa.png', service: 'corporativa',
};
const sinUrl: Project = { ...full, id: 'beta', name: 'Beta', url: undefined, action: undefined, service: 'sistema' };
const borrador: Project = { ...full, id: 'gama', name: 'Gama Secreta', status: 'draft' };

describe('Projects.astro', () => {
  it('no renderiza la sección sin proyectos, ni cuando todos son borradores', async () => {
    expect(await render([])).not.toContain('id="proyectos"');
    expect(await render([borrador])).not.toContain('id="proyectos"');
  });

  it('un borrador nunca se publica', async () => {
    const html = await render([full, borrador]);
    expect(html).not.toContain('Gama Secreta');
    expect(cards(html)).toHaveLength(1);
  });

  it('con un proyecto no muestra controles ni contador', async () => {
    const html = await render([full]);
    expect(count(html, /<button\b/g)).toBe(0);
    expect(html).not.toContain('data-actual');
  });

  it('la ficha enlaza a su sitio en otra pestaña y «Quiero algo similar» preselecciona su servicio', async () => {
    const html = await render([full]);
    expect(html).toMatch(/href="https:\/\/www\.alfa\.example\/demo" target="_blank" rel="noopener"/);
    expect(html).toMatch(/href="#calculadora" data-service="corporativa"/);
    expect(attr(imgs(html)[0], 'alt')).toBe('Captura de Alfa Studio');
  });

  it('sin url no hay botón al sitio ni enlaces vacíos', async () => {
    const html = await render([sinUrl]);
    expect(html).not.toContain('visitar');
    expect(anchors(html).every((h) => h === '#calculadora' || h.startsWith('https://wa.me/'))).toBe(true);
  });

  it('con varios proyectos hay anterior, siguiente y contador, sin avance automático', async () => {
    const html = await render([full, sinUrl]);
    expect(count(html, /<button\b[^>]*aria-controls="proyectos-lista"/g)).toBe(2);
    expect(html).toContain('/ 02');
    expect(html).not.toMatch(/autoplay|setInterval/);
  });
});

describe('Datos de proyectos', () => {
  it('orden de la portada: Venecambio, Humboldt, Monumental, NFC, BluePeak y AngHealth', () => {
    expect(publishedProjects.map((p) => p.id)).toEqual(['venecambio', 'humboldt', 'monumental', 'nfc', 'bluepeak', 'anghealth']);
  });

  it('lo publicado está completo: captura existente, https, servicio real', () => {
    for (const p of publishedProjects) {
      expect(p.image && existsSync(`public${p.image}`), p.id).toBe(true);
      expect(p.imageAlt, p.id).toBeTruthy();
      if (p.video) for (const v of ['.webm', '.mp4', '-movil.webm', '-movil.mp4']) expect(existsSync(`public${p.video}${v}`), v).toBe(true);
      if (p.url) expect(new URL(p.url).protocol).toBe('https:');
      if (p.service) expect(baseById(p.service), p.id).toBeDefined();
    }
  });

  it('cada borrador dice qué le falta', () => {
    for (const p of projects.filter((x) => x.status === 'draft')) expect(p.missing?.length, p.id).toBeGreaterThan(0);
  });
});

describe('Servicios', () => {
  it('declaran el precio del catálogo de la calculadora', () => {
    expect(services.map((s) => s.id).sort()).toEqual(bases.map((b) => b.id).sort());
    for (const s of services) {
      expect(s.from).toBe(baseById(s.id)!.price);
    }
  });
});

describe('Testimonios', () => {
  it('sin testimonios reales no se muestra el bloque', async () => {
    expect(testimonials).toHaveLength(0);
    expect(await container.renderToString(About)).not.toMatch(/<blockquote/);
  });
});

describe('Navbar.astro', () => {
  const nav = (path: string) => container.renderToString(Navbar, { request: new Request(`https://angsidex.com${path}`) });
  it('incluye «Proyectos» → #proyectos en escritorio y móvil', async () => {
    expect(count(await nav('/'), /<a href="#proyectos"[^>]*>\s*Proyectos/g)).toBe(2);
  });
  it('el botón «Tarjetas» lleva al sitio de NFC', async () => {
    expect(await nav('/')).toMatch(/href="https:\/\/nfc\.angsidex\.com\/"[^>]*>\s*Tarjetas/);
  });
  it('en páginas internas los enlaces apuntan a la portada', async () => {
    const html = await nav('/hosting');
    expect(html).toContain('href="/#proyectos"');
    expect(html).toContain('href="/#calculadora"');
  });
});
