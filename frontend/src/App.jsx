import { Navigate, Route, Routes } from 'react-router-dom';
import Celular from './celular/Celular.jsx';
import { BASE } from './celular/rotas.js';
import { useApi } from './hooks.js';
import AdminPanel from './pages/AdminPanel.jsx';
import Telao from './pages/Telao.jsx';
import Maquina from './maquina/Maquina.jsx';

// Quem abre o endereço "puro": neste computador é a tela da máquina; de fora (o celular de um cliente, com o
// pedido pelo celular ligado) é o app do cliente. O servidor diz quem está perguntando.
function Entrada() {
  const info = useApi('/info');
  if (info.dados?.maquina === false) return <Navigate to={BASE} replace />;
  // Sem resposta ainda, a tela fica em branco por um instante; se o servidor não respondeu, a máquina mostra o aviso dela.
  if (!info.dados && !info.erro) return null;
  return <Maquina />;
}

// / é a tela da máquina (botões e toque); /celular, o app do cliente no aparelho dele (QR do telão);
// /telao, a TV do salão; /admin, o painel do dono.
export default function App() {
  return (
    <Routes>
      <Route path="/admin" element={<AdminPanel />} />
      <Route path="/telao" element={<Telao />} />
      <Route path={`${BASE}/*`} element={<Celular />} />
      <Route path="*" element={<Entrada />} />
    </Routes>
  );
}
