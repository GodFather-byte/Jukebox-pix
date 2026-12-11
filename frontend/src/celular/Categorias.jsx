import Estado from './Estado.jsx';
import GradeCategorias from './GradeCategorias.jsx';
import { useApi } from '../hooks.js';

export default function Categorias() {
  const { dados, erro, carregando } = useApi('/categorias');
  if (!dados) return <Estado carregando={carregando} erro={erro} />;

  return (
    <>
      <h1>Ritmos</h1>
      <GradeCategorias categorias={dados.categorias} />
    </>
  );
}
