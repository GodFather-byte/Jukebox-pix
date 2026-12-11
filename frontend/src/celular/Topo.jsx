import { Link, useLocation, useNavigate } from 'react-router-dom';
import Saldo from './Saldo.jsx';
import { rota } from './rotas.js';

export default function Topo() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const noInicio = pathname === rota('/') || pathname === `${rota('/')}/`;

  // Quem abriu direto numa tela de dentro (link do vale, página recarregada) não tem para onde "voltar": vai ao início.
  const voltar = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate(rota('/'), { replace: true }));

  return (
    <header className="topo">
      {noInicio ? (
        <Link to={rota('/')} className="logo">🎵 <span>JUKEBOX</span></Link>
      ) : (
        <button className="btn-icone" onClick={voltar} aria-label="Voltar">←</button>
      )}
      <Saldo />
    </header>
  );
}
