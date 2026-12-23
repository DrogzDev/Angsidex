import { describe, expect, it } from 'vitest';
import { preselect } from '../src/lib/preselect';
import { computeQuote, initialState, setBase, toggleModule } from '../src/lib/quote-engine';

describe('preselect', () => {
  it('elige el servicio y el hosting de la URL', () => {
    const s = preselect(initialState, '?servicio=tienda&hosting=vps-superior');
    expect([s.baseId, s.hostingId]).toEqual(['tienda', 'vps-superior']);
    expect(computeQuote(s).developmentTotal).toBe(550);
  });
  it('conserva lo que ya estaba elegido', () => {
    const previo = toggleModule(setBase(initialState, 'corporativa'), 'whatsapp');
    const s = preselect(previo, '?hosting=vps-basico');
    expect(s.baseId).toBe('corporativa');
    expect(s.moduleIds).toContain('whatsapp');
    expect(s.hostingId).toBe('vps-basico');
  });
  it('ignora ids desconocidos y URLs sin parámetros', () => {
    expect(preselect(initialState, '?servicio=gratis&hosting=nube')).toBe(initialState);
    expect(preselect(initialState, '')).toBe(initialState);
  });
});
