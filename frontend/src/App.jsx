import { Route, Routes } from 'react-router-dom';
import AdminPanel from './pages/AdminPanel.jsx';
import Telao from './pages/Telao.jsx';
import Maquina from './maquina/Maquina.jsx';

// /telao é a TV do salão (QR, fila e propagandas); / é a tela da máquina (botões e toque); /admin, o painel do dono.
// O celular do cliente é outra página (celular.html, em src/celular/), servida em outra porta.
export default function App() {
  return (
    <Routes>
      <Route path="/admin" element={<AdminPanel />} />
      <Route path="/telao" element={<Telao />} />
      <Route path="*" element={<Maquina />} />
    </Routes>
  );
}
