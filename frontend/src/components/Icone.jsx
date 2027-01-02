// Ícones em traço, num lugar só (celular, TV e painel). Desenhados em 24x24; a cor vem do texto em volta.
const TRACOS = {
  inicio: 'M3 11.5 12 4l9 7.5M5.5 9.8V20h13V9.8M10 20v-5.5h4V20',
  busca: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM15.3 15.3 21 21',
  fila: 'M4 6h16M4 11h16M4 16h9M17 14.5v6l4.5-3z',
  ofertas: 'M12 3c1 3.5 5.5 5.5 5.5 11A5.5 5.5 0 0 1 12 20.500a5.500 5.500 0 0 1-5.500-6.500c0-2 1-3.200 2-4 .2 1.500.8 2.300 1.700 2.800C10 9 10.500 6 12 3Z',
  coracao: 'M12 20s-7.500-4.600-7.500-10.200A4.300 4.300 0 0 1 12 7.200a4.300 4.300 0 0 1 7.500 2.600C19.500 15.400 12 20 12 20Z',
  mais: 'M12 5v14M5 12h14',
  voltar: 'M15 5l-7 7 7 7',
  seta: 'M9 5l7 7-7 7',
  baixo: 'M5 9l7 7 7-7',
  fechar: 'M6 6l12 12M18 6 6 18',
  raio: 'M13 3 5 14h6l-1 7 8-11h-6z',
  certo: 'M5 12.500 10 17.500 19.500 7',
  relogio: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5.300l3.500 2',
  copiar: 'M9 9h11v11H9zM15 9V4H4v11h5',
  nota: 'M9 18V5.500L20 3.500V16M9 18a3 3 0 1 1-3-3 3 3 0 0 1 3 3ZM20 16a3 3 0 1 1-3-3 3 3 0 0 1 3 3Z',
  grafico: 'M4 20h16M7 16v-5M12 16V6M17 16v-8',
  tv: 'M3 5h18v12H3zM8 21h8M12 17v4',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h3v3h-3zM20 14v6h-6',
  tendencia: 'M3 17 9 11l4 4 8-8M15 7h6v6',
  tocar: 'M7 4.500v15l12.500-7.500z',
  pausar: 'M8 5v14M16 5v14',
  pular: 'M5 5v14l10-7zM19 5v14',
  controles: 'M6 4v7M6 15v5M12 4v3M12 11v9M18 4v9M18 17v3M4 13h4M10 9h4M16 15h4',
  recado: 'M4 5h16v11H10l-5 4v-4H4z',
  disco: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 14.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5Z',
  importar: 'M12 4v11M7 10.500l5 5 5-5M4 20h16',
  globo: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18',
  presente: 'M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-5 0-5-4-2.500-4S12 7 12 7ZM12 7c5 0 5-4 2.500-4S12 7 12 7Z',
  vale: 'M3 7h18v3.500a1.500 1.500 0 0 0 0 3V17H3v-3.500a1.500 1.500 0 0 0 0-3zM14 7v10',
  regras: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.200 2.200M16.200 16.200l2.200 2.200M18.400 5.600l-2.200 2.200M7.800 16.200l-2.200 2.200',
  sino: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',
  ideia: 'M9 17h6M10 20.500h4M8.500 14.500A6 6 0 1 1 15.500 14.500c-.5.500-.5 1.500-.5 2.500H9c0-1 0-2-.5-2.500Z',
  alerta: 'M12 4 2.500 20h19zM12 10v5M12 17.500v.1',
  computador: 'M4 5h16v10H4zM2 19h20',
  sistema: 'M3 5h18v11H3zM8 20h8M7 12l2.500-2.500L12 12l4-4',
  etiqueta: 'M4 4h8l8.500 8.500-8 8L4 12zM8.500 8.500v.1',
  menu: 'M4 7h16M4 12h16M4 17h16',
  sair: 'M14 4h6v16h-6M15 12H4M8 8l-4 4 4 4',
};
const CHEIOS = new Set(['tocar', 'raio']);

export default function Icone({ nome, cheio = CHEIOS.has(nome), className = '' }) {
  return (
    <svg className={`icone ${className}`} viewBox="0 0 24 24" width="24" height="24" fill={cheio ? 'currentColor' : 'none'}
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={TRACOS[nome]} />
    </svg>
  );
}
