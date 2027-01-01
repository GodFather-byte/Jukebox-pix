import './anuncio.css';

const dataDoEvento = (iso) => {
  const d = new Date(iso);
  const hoje = new Date().toDateString() === d.toDateString();
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }).replace(':00', 'h').replace(':', 'h');
  return {
    dia: hoje ? 'HOJE' : d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' }).replace('-feira', ''),
    hora,
  };
};
const SELOS = { combo: '🔥 COMBO', doses: '🥃 DOSES', evento: '🎉 EVENTO', aviso: '📣 AVISO' };

function Preco({ valor }) {
  const [reais, centavos] = valor.split(',');
  return <span className="anuncio-preco"><small>R$</small>{reais}<sup>,{centavos}</sup></span>;
}

// Uma propaganda. Na TV ocupa a tela inteira; no celular e no painel é um cartão (as medidas são em cqw).
export default function Anuncio({ a, className = '' }) {
  if (a.tipo === 'imagem') {
    return (
      <article className={`anuncio anuncio-imagem ${className}`}>
        <img src={a.imagem} alt={a.legenda ?? a.titulo} />
        {a.legenda && <p>{a.legenda}</p>}
      </article>
    );
  }
  const evento = a.evento_em ? dataDoEvento(a.evento_em) : null;
  return (
    <article className={`anuncio anuncio-${a.tipo} ${a.imagem ? 'com-foto' : ''} ${className}`}>
      <div className="anuncio-miolo">
        {a.imagem && <img className="anuncio-foto" src={a.imagem} alt="" />}
        <div className="anuncio-texto">
          <span className="anuncio-selo">{SELOS[a.tipo]}</span>
          <h2 className={a.titulo.length > 26 ? 'longo' : ''}>{a.titulo}</h2>
          {evento && <p className="anuncio-data"><b>{evento.dia}</b> às <b>{evento.hora}</b></p>}
          {a.itens.length > 0 && (
            <ul className={`anuncio-itens ${a.itens.length > 4 ? 'duas' : ''}`}>
              {a.itens.map((i, n) => <li key={n}><span>{i.nome}</span>{i.preco && <><i /><b>R$ {i.preco}</b></>}</li>)}
            </ul>
          )}
          {a.legenda && <p className="anuncio-legenda">{a.legenda}</p>}
          {a.preco && <Preco valor={a.preco} />}
        </div>
      </div>
      <footer>
        <img src="/logo-p.webp" alt="" />
        {a.maiores_18 && <span>Venda e consumo de bebida alcoólica proibidos para menores de 18 anos. Se beber, não dirija.</span>}
      </footer>
    </article>
  );
}
