import { baseById, hostingById, type BaseId, type HostingId } from '../data/pricing';
import { setBase, setHosting, type QuoteState } from './quote-engine';

/** Parámetros de los enlaces que llegan a la calculadora, p. ej. `/?servicio=tienda#calculadora` o `/?hosting=vps-basico#calculadora`. */
export const PRESELECT_PARAMS = ['servicio', 'hosting'] as const;

/** Aplica la preselección sobre lo que la persona ya tenía elegido. Un id desconocido se ignora. */
export function preselect(state: QuoteState, search: string): QuoteState {
  const q = new URLSearchParams(search);
  const base = q.get('servicio') ?? '';
  const hosting = q.get('hosting') ?? '';
  let next = state;
  if (baseById(base)) next = setBase(next, base as BaseId);
  if (hostingById(hosting)) next = setHosting(next, hosting as HostingId);
  return next;
}
