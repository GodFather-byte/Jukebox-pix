import { useState } from 'react';
import { capaUrl } from '../api.js';

// Capa do celular e da TV. Música sem capa ganha uma arte própria: as cores saem do nome, então a mesma música tem
// sempre a mesma cara e a lista não vira uma parede de quadrados iguais.
function matiz(texto) {
  let n = 7;
  for (const letra of String(texto ?? '')) n = (n * 31 + letra.codePointAt(0)) % 360;
  return n;
}
const PEQUENAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'a', 'o', 'os', 'as', 'mc', 'dj']);
function iniciais(texto) {
  const palavras = String(texto ?? '').split(/\s+/).filter(Boolean);
  const boas = palavras.filter((p) => !PEQUENAS.has(p.toLowerCase()));
  return (boas.length ? boas : palavras).slice(0, 2).map((p) => [...p][0]).join('').toUpperCase() || '♪';
}

export const corDe = (musica) => matiz(musica?.cd ?? musica?.titulo ?? musica?.nome);

export default function Arte({ de, className = '', redonda = false, jaCarrega = false }) {
  const [falhou, setFalhou] = useState(null);
  const classe = `arte ${redonda ? 'redonda' : ''} ${className}`;
  if (de?.capa && falhou !== de.capa) {
    return <img className={classe} src={capaUrl(de.capa)} alt="" loading={jaCarrega ? 'eager' : 'lazy'} decoding="async" onError={() => setFalhou(de.capa)} />;
  }
  return <span className={`${classe} arte-feita`} style={{ '--m': corDe(de) }} aria-hidden="true"><b>{iniciais(de?.artista ?? de?.nome ?? de?.titulo)}</b></span>;
}
