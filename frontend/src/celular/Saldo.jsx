import { Link } from 'react-router-dom';
import { useSessao } from '../context/Sessao.jsx';
import { rota } from './rotas.js';

export default function Saldo() {
  const { saldo } = useSessao();
  return (
    <Link to={rota('/pagar')} className="saldo" aria-label={`Saldo: ${saldo} ${saldo === 1 ? 'crédito' : 'créditos'}. Toque para colocar créditos`}>
      <span aria-hidden="true">💰</span>
      <b className="mono">{saldo}</b>
      <small>{saldo === 1 ? 'crédito' : 'créditos'}</small>
    </Link>
  );
}
