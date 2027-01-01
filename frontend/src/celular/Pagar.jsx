import { useState } from 'react';
import { textoEspera } from '../api.js';
import { bonusPara } from '../bonus.js';
import Arte from '../components/Arte.jsx';
import Icone from '../components/Icone.jsx';
import { api } from './conexao.js';
import { Folha, plural } from './pecas.jsx';

const Resumo = ({ musica, children }) => (
  <div className="resumo"><Arte de={musica} jaCarrega /><div><strong>{musica.titulo}</strong><span>{musica.artista}</span>{children}</div></div>
);

// ---------- Confirmar o pedido ----------

export function Pedido({ musica, estado, aoFechar, aoPedir, aoPagar }) {
  const { prioridade, vendas_abertas: vendas } = estado.regras;
  const naFila = estado.total_aguardando;
  const podeFurar = prioridade.ativa && naFila > 0;
  const [frente, setFrente] = useState(false);
  const [nome, setNome] = useState(estado.apelido ?? '');
  const [para, setPara] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const furar = frente && podeFurar;
  const custo = musica.creditos + (furar ? prioridade.extra : 0);
  const falta = Math.max(0, custo - estado.saldo);

  async function pedir() {
    setErro('');
    setEnviando(true);
    try {
      if (nome.trim() !== (estado.apelido ?? '')) await api('/apelido', { apelido: nome }, 'PUT');
      const pedido = { musica, prioridade: furar, dedicada_a: para.trim() };
      if (falta) return aoPagar({ ...pedido, falta });
      const r = await api('/pedir', { musica_id: musica.id, prioridade: furar, dedicada_a: para });
      aoPedir(r.premio);
    } catch (e) { setErro(e.message); } finally { setEnviando(false); }
  }

  return (
    <Folha titulo="Pedir música" aoFechar={aoFechar}>
      <Resumo musica={musica} />
      {podeFurar && (
        <div className="escolha" role="radiogroup" aria-label="Quando tocar">
          <button role="radio" aria-checked={!frente} onClick={() => setFrente(false)}><strong>Fila normal</strong><small>{plural(naFila, 'música', 'músicas')} na frente</small><b>R$ {musica.creditos}</b></button>
          <button role="radio" aria-checked={frente} onClick={() => setFrente(true)}><strong><Icone nome="raio" />Furar a fila</strong><small>Toca antes dos outros</small><b>R$ {musica.creditos + prioridade.extra}</b></button>
        </div>
      )}
      <details className="enfeite">
        <summary><Icone nome="coracao" />Dedicar ou colocar seu nome na TV<Icone nome="baixo" /></summary>
        <label>Seu nome<input className="campo" maxLength={20} placeholder="Como aparece na TV" value={nome} onChange={(e) => setNome(e.target.value)} /></label>
        <label>Dedicar para<input className="campo" maxLength={24} placeholder="Ex.: Ana" value={para} onChange={(e) => setPara(e.target.value)} /></label>
      </details>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {!vendas && falta > 0 ? <p className="erro">A casa não está vendendo créditos agora.</p> : (
        <button className="btn" disabled={enviando} onClick={pedir}>{falta ? 'Pagar com Pix' : 'Colocar na fila'}<b>R$ {custo}</b></button>
      )}
      <small className="rodape">{falta ? 'Assim que o Pix cair, a música entra na fila sozinha.' : `Você tem ${plural(estado.saldo, 'crédito', 'créditos')}. ${naFila ? '' : 'Fila livre: toca a seguir!'}`}</small>
    </Folha>
  );
}

// ---------- Pix ----------

export function Creditos({ estado, pedido, pix, aoFechar }) {
  const { valores, bonus, vendas_abertas: vendas } = estado.regras;
  const [erro, setErro] = useState('');
  const [copiado, setCopiado] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const falta = pedido?.falta ?? 0;
  const p = pix.atual;
  const fazer = (acao) => async () => { setErro(''); setOcupado(true); try { await acao(); } catch (e) { setErro(e.message); } finally { setOcupado(false); } };

  async function copiar() {
    try { await navigator.clipboard.writeText(p.qr_code); } catch {
      const t = document.getElementById('codigo-pix');
      t.focus(); t.select(); t.setSelectionRange(0, 9999);
      document.execCommand('copy');
    }
    setCopiado(true);
    setTimeout(() => setCopiado(false), 5000);
  }

  return (
    <Folha titulo={p ? `Pix de R$ ${p.valor}` : pedido ? 'Quanto quer colocar?' : 'Colocar créditos'} aoFechar={aoFechar}>
      {!p && !vendas && <p className="erro">A casa não está vendendo créditos agora.</p>}
      {!p && vendas && (
        <>
          {pedido ? <Resumo musica={pedido.musica}><small>Entra na fila sozinha quando o Pix cair</small></Resumo> : <p className="explica">Cada R$ 1 vale uma música. O que sobrar fica guardado neste celular.</p>}
          <div className="valores">
            {valores.filter((v) => v >= falta).map((v) => {
              const b = bonusPara(v, bonus);
              const custo = pedido ? falta + estado.saldo : 0;
              return (
                <button key={v} disabled={ocupado} onClick={fazer(() => pix.gerar(v, pedido))}>
                  <b>R$ {v}</b><span>{pedido ? `sobram ${plural(v + b + estado.saldo - custo, 'crédito', 'créditos')}` : plural(v + b, 'música', 'músicas')}</span>{b > 0 && <em>+{b} grátis</em>}
                </button>
              );
            })}
          </div>
          {ocupado && <p className="aguardando" role="status"><i />Gerando o Pix…</p>}
        </>
      )}
      {p && (
        <>
          {p.pedido && <p className="junto"><Icone nome="nota" /><span><b>{p.pedido.titulo}</b> entra na fila sozinha quando o Pix cair</span></p>}
          <ol className="passos"><li>Toque em <b>Copiar código</b></li><li>No app do seu banco: <b>Pix → Copia e cola</b></li><li>Pronto! Não precisa voltar aqui</li></ol>
          <button className={`btn ${copiado ? 'feito' : ''}`} onClick={copiar}><Icone nome={copiado ? 'certo' : 'copiar'} />{copiado ? 'Código copiado' : 'Copiar código Pix'}</button>
          <textarea id="codigo-pix" className="codigo" readOnly rows={2} value={p.qr_code} aria-label="Código Pix" />
          <p className="aguardando" role="status"><i />Esperando o pagamento…</p>
          <details className="enfeite"><summary><Icone nome="qr" />Pagar com outro celular<Icone nome="baixo" /></summary><img className="qr" src={p.qr_imagem} alt="QR code do Pix" /></details>
          {estado.modo_teste && <button className="btn claro" onClick={fazer(pix.simular)}>Simular pagamento (modo de teste)</button>}
          <button className="link" disabled={ocupado} onClick={fazer(pix.cancelar)}>Cancelar este Pix</button>
        </>
      )}
      {(erro || pix.erro) && <p className="erro" role="alert">{erro || pix.erro}</p>}
    </Folha>
  );
}

// ---------- Deu certo ----------

export function Feito({ musicaId, titulo, premio, estado, aoVerFila, aoFechar }) {
  const tocando = estado.agora_tocando?.minha && estado.agora_tocando.musica.id === musicaId;
  const lugar = estado.fila.findIndex((i) => i.minha && i.musica.id === musicaId);
  const item = estado.fila[lugar];
  return (
    <Folha titulo="" aoFechar={aoFechar} className="sucesso">
      <span className="selo-certo"><Icone nome="certo" /></span>
      <h3>{tocando ? 'Já está tocando!' : 'Está na fila!'}</h3>
      <p><b>{titulo}</b></p>
      {item && <p className="lugar">{lugar === 0 ? 'É a próxima' : `É a ${lugar + 1}ª da fila`} · {textoEspera(item.espera_segundos)}</p>}
      {premio > 0 && <p className="lugar">🎁 Você ganhou 1 crédito no sorteio!</p>}
      <button className="btn" onClick={aoFechar}>Escolher outra{estado.saldo > 0 && <b>{plural(estado.saldo, 'crédito', 'créditos')}</b>}</button>
      <button className="link" onClick={aoVerFila}>Ver a fila</button>
    </Folha>
  );
}
