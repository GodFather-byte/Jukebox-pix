import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Anuncio from '../../components/Anuncio.jsx';

const TIPOS = {
  combo: { nome: '🔥 Combo', titulo: 'Ex.: Combo Vodka + 4 Energéticos', itens: 'O que vem no combo (opcional)' },
  doses: { nome: '🥃 Preço de doses', titulo: 'Ex.: Doses da casa', itens: 'Doses e preços' },
  evento: { nome: '🎉 Evento', titulo: 'Ex.: Sexta do Pagode ao vivo' },
  aviso: { nome: '📣 Aviso', titulo: 'Ex.: Entrega grátis no bairro' },
  imagem: { nome: '🖼 Imagem pronta', titulo: 'Ex.: Pizzaria do Zé (patrocinador)' },
};
const VAZIO = { titulo: '', legenda: '', preco: '', segundos: '15', inicio_em: '', fim_em: '', evento_em: '', hora_inicio: '', hora_fim: '' };
const ITEM = { nome: '', preco: '' };
const novo = (tipo) => ({ ...VAZIO, tipo, itens: [{ ...ITEM }, { ...ITEM }], maiores_18: tipo === 'combo' || tipo === 'doses' });
// Propaganda de fumo é proibida por lei federal (9.294/96, art. 3º). Só avisa: quem decide é o dono.
const FUMO = /cigar|charut|narguil|tabaco|fumo|vape|\bpods?\b|\bseda|ess[êe]ncia/i;
const dataBr = (dia) => dia.split('-').reverse().join('/');

export default function Anuncios({ chamar }) {
  const [dados, setDados] = useState(null);
  const [form, setForm] = useState(null); // { tipo, ... } ou null (escolhendo o tipo)
  const [imagem, setImagem] = useState(null);
  const [minutos, setMinutos] = useState('5');
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState(null);
  const editor = useRef(null);

  const carregar = useCallback(async () => {
    const d = await chamar('/admin/cartazes');
    setDados(d);
    setMinutos(String(Math.round((d.config.intervalo / 60) * 10) / 10).replace('.', ','));
  }, [chamar]);
  useEffect(() => { carregar().catch((e) => setMensagem({ tipo: 'erro', texto: e.message })); }, [carregar]);

  const previaImagem = useMemo(() => (imagem ? URL.createObjectURL(imagem) : null), [imagem]);
  useEffect(() => () => { if (previaImagem) URL.revokeObjectURL(previaImagem); }, [previaImagem]);

  async function fazer(acao, ok) {
    setMensagem(null);
    setOcupado(true);
    try {
      const r = await acao();
      await carregar();
      if (ok) setMensagem({ tipo: 'ok', texto: typeof ok === 'function' ? ok(r) : ok });
      return true;
    } catch (e) {
      setMensagem({ tipo: 'erro', texto: e.message });
      return false;
    } finally { setOcupado(false); }
  }

  const salvarConfig = (corpo) => fazer(() => chamar('/admin/cartazes/config', { metodo: 'PUT', corpo }), '✔ Ajuste salvo. A TV atualiza sozinha.');

  function abrir(f) {
    setImagem(null);
    setMensagem(null);
    setForm(f);
    setTimeout(() => editor.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  }

  function editar(c) {
    const f = Object.fromEntries(Object.keys(VAZIO).map((k) => [k, c[k] == null ? '' : String(c[k])]));
    abrir({ ...f, id: c.id, tipo: c.tipo, maiores_18: c.maiores_18, url: c.url, itens: c.itens.length ? c.itens.map((i) => ({ nome: i.nome, preco: i.preco ?? '' })) : [{ ...ITEM }] });
  }

  async function salvar(e) {
    e.preventDefault();
    const itens = TIPOS[form.tipo].itens ? form.itens.filter((i) => i.nome.trim()) : [];
    const campos = { ...Object.fromEntries(Object.keys(VAZIO).map((k) => [k, form[k]])), tipo: form.tipo, maiores_18: form.maiores_18 };
    const ok = await fazer(() => {
      if (form.id) return chamar(`/admin/cartazes/${form.id}`, { metodo: 'PUT', corpo: { ...campos, itens } });
      const corpo = new FormData();
      for (const [k, v] of Object.entries(campos)) if (v !== '') corpo.append(k, v);
      corpo.append('itens', JSON.stringify(itens));
      if (imagem) corpo.append('imagem', imagem);
      return chamar('/admin/cartazes', { metodo: 'POST', corpo });
    }, form.id ? '✔ Propaganda atualizada.' : '✔ Propaganda criada! Use “Mostrar agora” para ver na TV na hora.');
    if (ok) setForm(null);
  }

  if (!dados) return <div className="estado"><span className="carregando" /></div>;

  const campo = (k) => ({ value: form[k], onChange: (e) => setForm({ ...form, [k]: e.target.value }) });
  const mudarItem = (n, k, v) => setForm({ ...form, itens: form.itens.map((i, x) => (x === n ? { ...i, [k]: v } : i)) });
  const tipo = form && TIPOS[form.tipo];
  const previa = form && {
    ...form, titulo: form.titulo || tipo.titulo.replace('Ex.: ', ''), imagem: previaImagem ?? form.url ?? null,
    itens: tipo.itens ? form.itens.filter((i) => i.nome) : [], preco: form.preco ? form.preco.replace(/^([\d.]+)$/, '$1,00') : null,
  };
  const falaDeFumo = form && FUMO.test([form.titulo, form.legenda, ...form.itens.map((i) => i.nome)].join(' '));

  return (
    <div className="divulgacao">
      <h2>📺 Propaganda na TV</h2>
      <p className="nota">De tempos em tempos uma propaganda ocupa a TV, em rodízio. O QR para pedir música continua aparecendo ao lado. Os clientes também veem as ofertas no celular.</p>

      <div className="card divulgacao-config">
        <label className="interruptor">
          <input type="checkbox" checked={dados.config.ativo} onChange={(e) => salvarConfig({ ativo: e.target.checked })} />
          <span className="interruptor-trilho" aria-hidden="true" />
          <span><strong>Mostrar propagandas na TV</strong><small>{dados.cartazes.filter((c) => c.no_ar).length} no ar agora.</small></span>
        </label>
        <label className="divulgacao-campo">A cada quantos minutos
          <input className="campo mono" inputMode="decimal" value={minutos} onChange={(e) => setMinutos(e.target.value.replace(/[^\d,.]/g, '').slice(0, 4))}
            onBlur={() => { const s = Math.round(Number(minutos.replace(',', '.')) * 60); if (s !== dados.config.intervalo) salvarConfig({ intervalo: s }); }} />
        </label>
        <label className="divulgacao-campo">Quantas por vez
          <select className="campo" value={dados.config.por_vez} onChange={(e) => salvarConfig({ por_vez: Number(e.target.value) })}>
            {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
      </div>

      <h3 ref={editor}>{form?.id ? 'Editar propaganda' : 'Criar propaganda'}</h3>
      {!form?.id && (
        <div className="anuncios-tipos">
          {Object.entries(TIPOS).map(([k, t]) => <button key={k} type="button" className={`btn ${form?.tipo === k ? '' : 'btn-ciano'}`} onClick={() => abrir(novo(k))}>{t.nome}</button>)}
        </div>
      )}

      {form && (
        <form className="admin-form anuncios-editor" onSubmit={salvar}>
          <div>
            <label>{form.tipo === 'imagem' ? 'Nome (só você vê)' : 'Título grande'}<input className="campo" required maxLength={80} placeholder={tipo.titulo} {...campo('titulo')} /></label>
            {form.tipo === 'evento' && <label>Dia e hora<input className="campo" type="datetime-local" required {...campo('evento_em')} /></label>}
            {tipo.itens && (
              <fieldset><legend>{tipo.itens}</legend>
                {form.itens.map((i, n) => (
                  <div className="anuncios-item" key={n}>
                    <input className="campo" maxLength={40} aria-label="Item" placeholder={form.tipo === 'doses' ? 'Ex.: Whisky 50 ml' : 'Ex.: 1 garrafa de vodka'} value={i.nome} onChange={(e) => mudarItem(n, 'nome', e.target.value)} />
                    <input className="campo mono" inputMode="decimal" aria-label="Preço" placeholder="R$" value={i.preco} onChange={(e) => mudarItem(n, 'preco', e.target.value)} />
                    <button type="button" className="btn btn-perigo" aria-label="Tirar item" onClick={() => setForm({ ...form, itens: form.itens.filter((_, x) => x !== n) })}>✕</button>
                  </div>
                ))}
                {form.itens.length < 8 && <button type="button" className="btn btn-fantasma btn-pequeno" onClick={() => setForm({ ...form, itens: [...form.itens, { ...ITEM }] })}>+ item</button>}
              </fieldset>
            )}
            {['combo', 'evento', 'aviso'].includes(form.tipo) && <label>{form.tipo === 'evento' ? 'Entrada (vazio = não mostra)' : 'Preço em destaque'}<input className="campo mono" inputMode="decimal" placeholder="89,90" {...campo('preco')} /></label>}
            <label>Texto menor (opcional)<input className="campo" maxLength={120} placeholder="Ex.: Só hoje, enquanto durar o estoque" {...campo('legenda')} /></label>
            {!form.id && (
              <label>{form.tipo === 'imagem' ? 'Imagem (JPG, PNG ou WebP, até 6 MB, na horizontal)' : 'Foto do produto (opcional, até 6 MB)'}
                <input className="campo" type="file" required={form.tipo === 'imagem'} accept="image/jpeg,image/png,image/webp" onChange={(e) => setImagem(e.target.files[0] ?? null)} />
              </label>
            )}
            <label>Segundos na tela (5 a 60)<input className="campo mono" inputMode="numeric" {...campo('segundos')} /></label>
            <div className="admin-form-linha">
              <label>De (opcional)<input className="campo" type="date" {...campo('inicio_em')} /></label>
              <label>Até (opcional)<input className="campo" type="date" {...campo('fim_em')} /></label>
            </div>
            <div className="admin-form-linha">
              <label>Só das<input className="campo" type="time" {...campo('hora_inicio')} /></label>
              <label>às<input className="campo" type="time" {...campo('hora_fim')} /></label>
            </div>
            <label className="interruptor">
              <input type="checkbox" checked={form.maiores_18} onChange={(e) => setForm({ ...form, maiores_18: e.target.checked })} />
              <span className="interruptor-trilho" aria-hidden="true" />
              <span><strong>Tem bebida alcoólica</strong><small>Mostra o aviso de proibido para menores de 18 anos.</small></span>
            </label>
            {falaDeFumo && <p className="aviso aviso-erro">⚠️ Propaganda de cigarro, narguilé, essência, vape e outros produtos de fumo é proibida por lei no Brasil (Lei 9.294/96). Recomendamos não colocar na TV.</p>}
            <button className="btn btn-grande" disabled={ocupado}>{ocupado ? 'SALVANDO…' : form.id ? 'SALVAR' : 'CRIAR PROPAGANDA'}</button>
            <button type="button" className="btn btn-fantasma" onClick={() => setForm(null)}>Cancelar</button>
          </div>
          <div className="anuncios-previa"><small>Como fica na TV:</small>{form.tipo === 'imagem' && !previa.imagem ? <p className="vazio">Escolha a imagem para ver a prévia.</p> : <Anuncio a={previa} className="cartao" />}</div>
        </form>
      )}
      {mensagem && <p className={`aviso ${mensagem.tipo === 'erro' ? 'aviso-erro' : 'aviso-ok'}`}>{mensagem.texto}</p>}

      <h3>Suas propagandas</h3>
      {dados.cartazes.length === 0 && <p className="vazio">Nenhuma ainda. Comece por um combo ou pela lista de doses.</p>}
      <ul className="anuncios-lista">
        {dados.cartazes.map((c) => (
          <li key={c.id} className={c.ativo ? '' : 'oculta'}>
            <Anuncio a={c} className="cartao" />
            <strong>{c.titulo}</strong>
            <small>
              {c.no_ar ? '🟢 no ar' : c.ativo ? '⏸ fora do período' : '⚪ desligada'} · {c.segundos} s · exibida {c.exibicoes}x
              {c.inicio_em && ` · de ${dataBr(c.inicio_em)}`}{c.fim_em && ` · até ${dataBr(c.fim_em)}`}{c.hora_inicio && ` · ${c.hora_inicio} às ${c.hora_fim}`}
            </small>
            <div className="admin-acoes">
              <button className="btn btn-pequeno" disabled={ocupado} onClick={() => fazer(() => chamar(`/admin/cartazes/${c.id}/mostrar`, { metodo: 'POST' }), (r) => (r.telas ? '✔ Está na TV agora.' : 'A TV não está aberta neste momento.'))}>▶ Mostrar agora</button>
              <button className="btn btn-ciano btn-pequeno" onClick={() => editar(c)}>Editar</button>
              <button className="btn btn-fantasma btn-pequeno" onClick={() => fazer(() => chamar(`/admin/cartazes/${c.id}`, { metodo: 'PUT', corpo: { ativo: !c.ativo } }))}>{c.ativo ? 'Desligar' : 'Ligar'}</button>
              <button className="btn btn-perigo btn-pequeno" onClick={() => window.confirm(`Apagar “${c.titulo}”?`) && fazer(() => chamar(`/admin/cartazes/${c.id}`, { metodo: 'DELETE' }))}>Apagar</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
