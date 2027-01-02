import { useCallback, useEffect, useState } from 'react';
import { formatarReais } from '../../api.js';

const d2 = (n) => String(n).padStart(2, '0');
const quando = (iso) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const STATUS = { pendente: '⏳ E-mail na fila', enviado: '✔ E-mail enviado', falhou: '⚠ E-mail não saiu', sem_movimento: 'Sem movimento' };

// Caixa fechado de 12 em 12 horas, com o relatório completo no e-mail do dono.
export default function Fechamentos({ chamar, baixarArquivo }) {
  const [dados, setDados] = useState(null);
  const [form, setForm] = useState(null);
  const [mensagem, setMensagem] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [pedirCodigo, setPedirCodigo] = useState(false);

  const receber = useCallback((d) => {
    setDados(d);
    setForm({ ativo: d.ajustes.ativo, hora: d.ajustes.hora, emails: d.ajustes.emails.join(', '), codigo: '' });
  }, []);
  const falhou = (e) => setMensagem({ tipo: 'erro', texto: e.message });
  const carregar = useCallback(() => chamar('/admin/fechamentos').then(receber).catch(falhou), [chamar, receber]);
  useEffect(() => { carregar(); }, [carregar]);

  if (!form) return mensagem ? <p className="aviso aviso-erro">{mensagem.texto}</p> : null;

  async function fazer(acao) {
    setOcupado(true);
    setMensagem(null);
    try {
      setMensagem(await acao());
    } catch (e) {
      if (e.codigo === 'PRECISA_CODIGO') setPedirCodigo(true);
      falhou(e);
    } finally {
      setOcupado(false);
    }
  }
  const salvar = (e) => {
    e.preventDefault();
    fazer(async () => {
      receber(await chamar('/admin/fechamentos/ajustes', { metodo: 'PUT', corpo: form }));
      setPedirCodigo(false);
      return { tipo: 'ok', texto: '✔ Salvo.' };
    });
  };
  const enviar = (rota) => fazer(async () => {
    const r = await chamar(rota, { metodo: 'POST' });
    setDados(await chamar('/admin/fechamentos'));
    return r.ok
      ? { tipo: 'ok', texto: `✔ E-mail enviado. Confira a caixa de entrada e o spam.${r.motivo ? ` ${r.motivo}` : ''}` }
      : { tipo: 'erro', texto: `O e-mail não saiu: ${r.motivo}.` };
  });

  return (
    <section className="so-tela fechamentos">
      <h2>🧾 Caixa fechado de 12 em 12 horas</h2>
      <form className="card admin-form" onSubmit={salvar}>
        <label className="interruptor">
          <input type="checkbox" checked={form.ativo} onChange={(e) => setForm({ ...form, ativo: e.target.checked })} />
          <span className="interruptor-trilho" aria-hidden="true" />
          <span><strong>Fechar o caixa sozinho e mandar o relatório por e-mail</strong><small>Duas vezes por dia, todo dia: o resumo no e-mail e o PDF completo anexo.</small></span>
        </label>
        <label>Horários
          <select className="campo" value={form.hora} onChange={(e) => setForm({ ...form, hora: Number(e.target.value) })}>
            {Array.from({ length: 12 }, (_, h) => <option key={h} value={h}>{`${d2(h)}:00 e ${d2(h + 12)}:00`}</option>)}
          </select>
        </label>
        <label>E-mail que recebe
          <input className="campo" value={form.emails} onChange={(e) => setForm({ ...form, emails: e.target.value })} inputMode="email" autoCapitalize="none" placeholder="voce@gmail.com" />
          <small>Até 3, separados por vírgula.</small>
        </label>
        {pedirCodigo && <label>Código do autenticador <input className="campo mono" value={form.codigo} onChange={(e) => setForm({ ...form, codigo: e.target.value })} inputMode="numeric" autoComplete="one-time-code" maxLength={7} /></label>}
        {!dados.conta.configurada && <p className="aviso aviso-erro">Falta a conta que envia: aba <b>Computador</b> → “E-mail que envia o fechamento do caixa”. Até lá os fechamentos ficam guardados aqui.</p>}
        {mensagem && <p className={`aviso ${mensagem.tipo === 'erro' ? 'aviso-erro' : 'aviso-ok'}`} role="status">{mensagem.texto}</p>}
        <div className="admin-acoes">
          <button className="btn" disabled={ocupado}>SALVAR</button>
          <button type="button" className="btn btn-fantasma" disabled={ocupado || !dados.conta.configurada || !dados.ajustes.emails.length} onClick={() => enviar('/admin/fechamentos/previa')}>✉ Receber uma prévia agora</button>
        </div>
        {dados.proximo && <small>Próximo fechamento: {quando(dados.proximo)}.</small>}
      </form>

      {dados.fechamentos.length > 0 && (
        <ul className="admin-lista">
          {dados.fechamentos.slice(0, 14).map((f) => (
            <li key={f.id} className="admin-linha">
              <div className="admin-linha-info">
                <strong>{formatarReais(f.recebido)} <small>{f.pagamentos} {f.pagamentos === 1 ? 'pagamento' : 'pagamentos'}, {f.tocadas} {f.tocadas === 1 ? 'música' : 'músicas'}</small></strong>
                <small>{quando(f.inicio_em)} a {quando(f.fim_em)} · {STATUS[f.status]}{f.erro ? ` (${f.erro})` : ''}</small>
              </div>
              <div className="admin-acoes">
                <button className="btn btn-fantasma btn-pequeno" onClick={() => baixarArquivo(`/admin/fechamentos/${f.id}/pdf`, `caixa-${f.id}.pdf`).catch(falhou)}>⬇ PDF</button>
                <button className="btn btn-fantasma btn-pequeno" disabled={ocupado || !dados.conta.configurada} onClick={() => enviar(`/admin/fechamentos/${f.id}/reenviar`)}>✉ Reenviar</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
