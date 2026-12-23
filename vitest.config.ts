/// <reference types="vitest/config" />
// getViteConfig permite que Vitest compile componentes .astro (pruebas con la Container API).
import { getViteConfig } from 'astro/config';

export default getViteConfig({ test: {} });
