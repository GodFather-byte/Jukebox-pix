import { useEffect, useState } from 'react';
import GraficoColunas from './GraficoColunas.jsx';
import { formatarReais } from '../../api.js';
import Icone from '../../components/Icone.jsx';

const PERIODOS = [
  ['hoje', 'Hoje'],
  ['semana', 'Últimos 7 dias'],
  ['mes', 'Este mês'],
];
const ATALHOS = [
  ['propaganda', 'tv', 'Criar propaganda', 'Combo, doses ou evento'],
  ['acesso', 'qr', 'QR para as mesas', 'Ver e imprimir'],
  ['cortesia', 'presente', 'Dar cortesia', 'Crédito grátis'],
  ['regras', 'regras', 'Regras e preços', 'Bônus, furar fila'],
];

export default function Resumo({ chamar, irPara }) {
  const [stats, setStats] = useState(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    const carregar = () => chamar('/admin/stats').then(setStats).catch((e) => setErro(e.message));
    carregar();
    const id = setInterval(carregar, 30_000);
    return () => clearInterval(id);
  }, [chamar]);

  if (erro) return <p className="aviso aviso-erro">{erro}</p>;
  if (!stats) return <div className="estado"><span className="carregando" /></div>;

  const { hoje } = stats.periodos;
  const maxCategoria = Math.max(...stats.categorias.map((c) => c.total), 1);

  return (
    <>
      <section className="hoje">
        <div className="hoje-dinheiro">
          <span>Recebido hoje</span>
          <strong>{formatarReais(hoje.arrecadado)}</strong>
          <small>Ontem foram {formatarReais(stats.ontem.arrecadado)}</small>
        </div>
        <dl>
          <div><dt>Músicas tocadas</dt><dd>{hoje.tocadas}</dd></div>
          <div><dt>Pagamentos</dt><dd>{stats.hoje_pagamentos}</dd></div>
          <div><dt>Valor médio</dt><dd>{stats.hoje_pagamentos ? formatarReais(hoje.arrecadado / stats.hoje_pagamentos) : '—'}</dd></div>
        </dl>
      </section>

      <div className="atalhos-painel">
        {ATALHOS.map(([chave, icone, nome, sub]) => <button key={chave} onClick={() => irPara(chave)}><Icone nome={icone} /><strong>{nome}</strong><small>{sub}</small></button>)}
      </div>

      <div className="tiles">
        {PERIODOS.map(([chave, rotulo]) => {
          const p = stats.periodos[chave];
          return (
            <div key={chave} className="tile">
              <span className="rotulo">{rotulo}</span>
              <div className="tile-valor">{formatarReais(p.arrecadado)}</div>
              <small>recebido em Pix, cartão e notas</small>
              <dl className="tile-detalhes">
                {p.por_metodo && <div><dt>Pix · Cartão · Notas</dt><dd className="mono">{formatarReais(p.por_metodo.pix)} · {formatarReais(p.por_metodo.cartao)} · {formatarReais(p.por_metodo.nota)}</dd></div>}
                <div><dt>Músicas tocadas</dt><dd className="mono">{p.tocadas}</dd></div>
                <div><dt>Dessas, de cortesia (grátis)</dt><dd className="mono">{p.cortesia}</dd></div>
                {p.recados > 0 && <div><dt>Recados na TV</dt><dd className="mono">{p.recados}</dd></div>}
                <div><dt>Já tocado (músicas e recados)</dt><dd className="mono">{formatarReais(p.bruto)}</dd></div>
                {stats.divisao_usuario < 100 && <><div><dt>Sua parte ({stats.divisao_usuario}%)</dt><dd className="mono">{formatarReais(p.usuario)}</dd></div><div><dt>Parte da boate</dt><dd className="mono">{formatarReais(p.boate)}</dd></div></>}
              </dl>
            </div>
          );
        })}
      </div>
      <p className="nota">“Já tocado” considera só as músicas pagas efetivamente tocadas e os recados que foram ao ar (cortesia, vales e playlist automática ficam de fora). “Recebido” inclui créditos ainda não usados ou vencidos.</p>

      <GraficoColunas
        titulo="Músicas tocadas por dia (últimos 14 dias)"
        nomeValor="Músicas"
        serie={stats.serie_diaria.map((p) => ({
          dia: p.dia,
          valor: p.tocadas,
          texto: `${p.tocadas} músicas · ${formatarReais(p.valor)}`,
        }))}
      />

      <div className="destaques">
        <div className="card">
          <span className="rotulo">Música mais tocada</span>
          <strong>{stats.musica_mais_tocada?.titulo ?? '—'}</strong>
          <small>{stats.musica_mais_tocada ? `${stats.musica_mais_tocada.artista} · ${stats.musica_mais_tocada.vezes_tocada}x` : 'Sem dados ainda'}</small>
        </div>
        <div className="card">
          <span className="rotulo">Artista mais tocado</span>
          <strong>{stats.artista_mais_tocado?.nome ?? '—'}</strong>
          <small>{stats.artista_mais_tocado ? `${stats.artista_mais_tocado.total} reproduções` : 'Sem dados ainda'}</small>
        </div>
      </div>

      <section className="secao">
        <h2>Categorias mais populares</h2>
        <ul className="barras">
          {stats.categorias.map((c) => (
            <li key={c.nome}>
              <span className="barras-nome">{c.icone} {c.nome}</span>
              <span className="barras-trilho"><span className="barras-preenchimento" style={{ width: `${(c.total / maxCategoria) * 100}%` }} /></span>
              <b className="mono">{c.total}</b>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
