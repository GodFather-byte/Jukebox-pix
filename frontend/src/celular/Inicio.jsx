import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import CdCard from './CdCard.jsx';
import Estado from './Estado.jsx';
import Fila from './Fila.jsx';
import GradeCategorias from './GradeCategorias.jsx';
import MusicaItem from './MusicaItem.jsx';
import ValeForm from './ValeForm.jsx';
import { textoDasJanelas } from '../bonus.js';
import { useSessao } from '../context/Sessao.jsx';
import { esquecerFavoritos, useFavoritos } from './favoritos.js';
import { useAgora, useApi } from '../hooks.js';
import { rota } from './rotas.js';

// O saldo do aparelho numa faixa só: quem chega quer escolher a música, e o Pix aparece na hora de pedir.
function FaixaDeSaldo() {
  const { saldo, sessao, config } = useSessao();
  const agora = useAgora(30_000);
  // Com os créditos sem vencer (o padrão), o servidor manda `minutos_restantes` nulo e a tela não fala em prazo.
  const vence = sessao?.minutos_restantes != null;
  const minutos = vence ? Math.max(1, Math.floor((Date.parse(sessao.expira_em) - agora) / 60_000)) : 0;
  const { bonus } = config;
  const faixas = bonus.faixas.map((f) => `R$ ${f.valor} → +${f.bonus}`).join(' · ');

  return (
    <section className={`faixa-saldo ${saldo > 0 ? 'com-saldo' : ''}`} aria-label="Seus créditos">
      <div className="faixa-saldo-texto">
        {saldo > 0
          ? <strong><b className="mono">{saldo}</b> {saldo === 1 ? 'crédito' : 'créditos'} para pedir</strong>
          : <strong>1 música = R$ 1,00 no Pix</strong>}
        <small>
          {saldo > 0
            ? (vence ? `Vencem em ~${minutos} min sem uso` : 'Guardados neste celular')
            : 'Escolha a música: o Pix aparece na hora de pedir'}
          {sessao?.saldo_cortesia > 0 && ` · 🎁 ${sessao.saldo_cortesia} de cortesia`}
        </small>
      </div>
      {config.vendas_abertas
        ? <Link to={rota('/pagar')} className="btn btn-pequeno">{saldo > 0 ? '+ CRÉDITOS' : 'PÔR CRÉDITOS'}</Link>
        : <span className="btn btn-pequeno btn-desativado">VENDAS ENCERRADAS</span>}
      {config.vendas_abertas && bonus.ativo && bonus.faixas.length > 0 && (
        <small className="bonus-destaque">
          🎁 Bônus: {faixas}{bonus.agenda.length > 0 && ` (hoje das ${textoDasJanelas(bonus.agenda)})`}
        </small>
      )}
      {config.vendas_abertas && !bonus.ativo && bonus.habilitado && bonus.faixas.length > 0 && bonus.agenda.length > 0 && (
        <small className="bonus-destaque bonus-futuro">🎁 Bônus de recarga das {textoDasJanelas(bonus.agenda)}: {faixas}</small>
      )}
    </section>
  );
}

export default function Inicio() {
  const { sessao, versoes, fila, config } = useSessao();
  const { ids: favoritosIds } = useFavoritos();
  const lancamentos = useApi('/cds/lancamentos', [versoes.lancamentos]);
  const top = useApi('/musicas/top-tocadas', [versoes.top]);
  const categorias = useApi('/categorias', [versoes.lancamentos]);
  const pedidos = useApi(sessao ? `/sessoes/${sessao.id}/pedidos` : null, [versoes.fila]);
  const favoritas = useApi(
    favoritosIds.length ? `/musicas/por-ids?ids=${favoritosIds.map(encodeURIComponent).join(',')}` : null,
    [favoritosIds.join(',')],
  );

  // Favorita que saiu do acervo some da lista guardada no aparelho.
  useEffect(() => {
    if (!favoritas.dados || favoritas.carregando || favoritas.erro || favoritosIds.length === 0) return;
    const vivos = new Set(favoritas.dados.musicas.map((m) => m.id));
    const mortos = favoritosIds.filter((id) => !vivos.has(id));
    if (mortos.length) esquecerFavoritos(mortos);
  }, [favoritas.dados, favoritas.carregando, favoritas.erro, favoritosIds]);

  const novos = lancamentos.dados?.lancamentos ?? [];
  const ranking = top.dados?.top ?? [];

  return (
    <>
      {config.aviso && <div className="aviso-mural" role="status">📣 {config.aviso}</div>}

      <Link to={rota('/busca')} className="busca-atalho">
        <span aria-hidden="true">🔍</span> Buscar música, artista ou CD
      </Link>

      <FaixaDeSaldo />

      {(fila.agora_tocando || fila.total_aguardando > 0) && (
        <section className="secao">
          <div className="secao-topo">
            <h2>📋 Na fila agora</h2>
            <Link to={rota('/fila')}>ver fila</Link>
          </div>
          <Fila limite={3} />
        </section>
      )}

      {(pedidos.dados?.pedidos?.length ?? 0) > 0 && (
        <section className="secao">
          <h2>🔁 Pedir de novo</h2>
          <ul className="lista-musicas">
            {pedidos.dados.pedidos.map((m) => <MusicaItem key={m.id} musica={m} />)}
          </ul>
        </section>
      )}

      {(favoritas.dados?.musicas.length ?? 0) > 0 && (
        <section className="secao">
          <h2>♥ Favoritas</h2>
          <ul className="lista-musicas">
            {favoritas.dados.musicas.map((m) => <MusicaItem key={m.id} musica={m} />)}
          </ul>
        </section>
      )}

      <section className="secao">
        <h2>🎧 Ritmos</h2>
        {categorias.dados
          ? <GradeCategorias categorias={categorias.dados.categorias} />
          : <Estado carregando={categorias.carregando} erro={categorias.erro} />}
      </section>

      {novos.length > 0 && (
        <section className="secao">
          <h2>🆕 Lançamentos</h2>
          <div className="carrossel">
            {novos.map((cd) => <CdCard key={cd.id} cd={cd} />)}
          </div>
        </section>
      )}

      {ranking.length > 0 && (
        <section className="secao">
          <div className="secao-topo">
            <h2>🏆 Mais tocadas da casa</h2>
            <Link to={rota('/top')}>ver todas</Link>
          </div>
          <ul className="lista-musicas">
            {ranking.map((m, i) => <MusicaItem key={m.id} musica={m} posicao={i} />)}
          </ul>
        </section>
      )}

      <section className="secao extras">
        {config.recados.ativo && (
          config.recados.telao_online ? (
            <Link to={rota('/recado')} className="card recado-chamada">
              <span className="recado-icone" aria-hidden="true">💬</span>
              <span>
                <strong>Mande um recado para o telão</strong>
                <small>Aparece na tela da casa · {config.recados.preco} {config.recados.preco === 1 ? 'crédito' : 'créditos'}</small>
              </span>
            </Link>
          ) : (
            <div className="card recado-chamada recado-indisponivel">
              <span className="recado-icone" aria-hidden="true">💬</span>
              <span>
                <strong>Recado no telão</strong>
                <small>O telão está desligado agora</small>
              </span>
            </div>
          )
        )}
        <ValeForm />
      </section>
    </>
  );
}
