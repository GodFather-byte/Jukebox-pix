import { useCallback, useEffect, useRef, useState } from 'react';

const soNumeros = (valor, tamanho = 3) => valor.replace(/\D/g, '').slice(0, tamanho);

function Mensagem({ mensagem }) {
  return mensagem ? <p className={`aviso ${mensagem.tipo === 'erro' ? 'aviso-erro' : 'aviso-ok'}`}>{mensagem.texto}</p> : null;
}

// ---------- Vinhetas de áudio ----------

function Vinhetas({ chamar, ouvirArquivo }) {
  const [dados, setDados] = useState(null);
  const [config, setConfig] = useState({ ativo: false, a_cada: '5' });
  const [titulo, setTitulo] = useState('');
  const [arquivo, setArquivo] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [mensagem, setMensagem] = useState(null);
  const [tocando, setTocando] = useState(null);
  const audio = useRef(null);
  const campoArquivo = useRef(null);

  const carregar = useCallback(async () => {
    const d = await chamar('/admin/vinhetas');
    setDados(d);
    setConfig({ ativo: d.config.ativo, a_cada: String(d.config.a_cada) });
  }, [chamar]);

  useEffect(() => { carregar().catch((e) => setMensagem({ tipo: 'erro', texto: e.message })); }, [carregar]);
  useEffect(() => () => audio.current?.pause(), []);

  async function salvarConfig(novo) {
    setMensagem(null);
    try {
      await chamar('/admin/vinhetas/config', { metodo: 'PUT', corpo: { ativo: novo.ativo, a_cada: Number(novo.a_cada) } });
      setMensagem({ tipo: 'ok', texto: '✔ Ajuste salvo.' });
      await carregar();
    } catch (e) {
      setMensagem({ tipo: 'erro', texto: e.message });
    }
  }

  async function enviar(e) {
    e.preventDefault();
    setMensagem(null);
    setEnviando(true);
    try {
      const corpo = new FormData();
      corpo.append('titulo', titulo);
      corpo.append('arquivo', arquivo);
      await chamar('/admin/vinhetas', { metodo: 'POST', corpo });
      setTitulo('');
      setArquivo(null);
      if (campoArquivo.current) campoArquivo.current.value = '';
      setMensagem({ tipo: 'ok', texto: '✔ Vinheta cadastrada. Ligue o interruptor acima para ela tocar.' });
      await carregar();
    } catch (erro) {
      setMensagem({ tipo: 'erro', texto: erro.message });
    } finally {
      setEnviando(false);
    }
  }

  async function alternar(v) {
    try { await chamar(`/admin/vinhetas/${v.id}`, { metodo: 'PUT', corpo: { ativa: !v.ativa } }); await carregar(); } catch (e) { setMensagem({ tipo: 'erro', texto: e.message }); }
  }

  async function apagar(v) {
    if (!window.confirm(`Apagar a vinheta “${v.titulo}”?`)) return;
    try { await chamar(`/admin/vinhetas/${v.id}`, { metodo: 'DELETE' }); await carregar(); } catch (e) { setMensagem({ tipo: 'erro', texto: e.message }); }
  }

  // Toca no navegador de quem está no painel, só para conferir o que foi enviado.
  async function ouvir(v) {
    audio.current?.pause();
    if (tocando === v.id) { setTocando(null); return; }
    try {
      const url = await ouvirArquivo(`/admin/vinhetas/${v.id}/audio`);
      const novo = new Audio(url);
      novo.onended = () => { setTocando(null); URL.revokeObjectURL(url); };
      audio.current = novo;
      await novo.play();
      setTocando(v.id);
    } catch (e) {
      setMensagem({ tipo: 'erro', texto: e.message });
    }
  }

  if (!dados) return <div className="estado"><span className="carregando" /></div>;

  return (
    <>
      <h2>📢 Vinhetas de áudio</h2>
      <p className="nota">
        Áudios curtos seus (“Escolha sua música no jukebox!”, “Happy hour até as 23h!”) que tocam <b>entre duas músicas</b>, a cada tantas músicas.
        Não custam crédito e não entram no ranking nem no faturamento. Aceita MP3, M4A, WAV, FLAC ou OGG de até 2 minutos.
      </p>

      <div className="card divulgacao-config">
        <label className="interruptor">
          <input type="checkbox" checked={config.ativo} onChange={(e) => { const novo = { ...config, ativo: e.target.checked }; setConfig(novo); salvarConfig(novo); }} />
          <span className="interruptor-trilho" aria-hidden="true" />
          <span>
            <strong>Tocar vinhetas</strong>
            <small>Com várias ativas, elas se revezam. A contagem começa quando você liga.</small>
          </span>
        </label>
        <label className="divulgacao-campo">A cada quantas músicas
          <input className="campo mono" inputMode="numeric" value={config.a_cada}
            onChange={(e) => setConfig({ ...config, a_cada: soNumeros(e.target.value, 2) })}
            onBlur={() => salvarConfig(config)} />
        </label>
      </div>

      <form className="admin-form" onSubmit={enviar}>
        <div className="admin-form-linha">
          <label>Nome (só você vê)
            <input className="campo" required maxLength={80} placeholder="Ex.: Escolha no jukebox" value={titulo} onChange={(e) => setTitulo(e.target.value)} />
          </label>
          <label>Arquivo de áudio
            <input ref={campoArquivo} className="campo" type="file" required accept="audio/*,.mp3,.m4a,.wav,.flac,.ogg" onChange={(e) => setArquivo(e.target.files[0] ?? null)} />
          </label>
        </div>
        <button className="btn" disabled={enviando || !arquivo}>{enviando ? 'ENVIANDO…' : '➕ ADICIONAR VINHETA'}</button>
      </form>
      <Mensagem mensagem={mensagem} />

      {dados.vinhetas.length === 0 && <p className="vazio">Nenhuma vinheta cadastrada.</p>}
      <ul className="admin-lista">
        {dados.vinhetas.map((v) => (
          <li key={v.id} className={`admin-linha ${v.ativa ? '' : 'oculta'}`}>
            <div className="admin-linha-info">
              <strong>{v.titulo}</strong>
              <span>{v.duracao ? `${v.duracao} s` : 'duração desconhecida'} · {v.ativa ? 'ativa' : 'desativada'}</span>
            </div>
            <div className="admin-acoes">
              <button className="btn btn-ciano btn-pequeno" onClick={() => ouvir(v)}>{tocando === v.id ? '⏹ Parar' : '▶ Ouvir'}</button>
              <button className="btn btn-fantasma btn-pequeno" onClick={() => alternar(v)}>{v.ativa ? 'Desativar' : 'Ativar'}</button>
              <button className="btn btn-perigo btn-pequeno" onClick={() => apagar(v)}>Apagar</button>
            </div>
          </li>
        ))}
      </ul>
      {dados.vinhetas.length > 0 && <small>“Ouvir” toca no aparelho em que você está usando o painel.</small>}
    </>
  );
}

export default function Divulgacao({ chamar, ouvirArquivo }) {
  return (
    <div className="divulgacao">
      <Vinhetas chamar={chamar} ouvirArquivo={ouvirArquivo} />
    </div>
  );
}
