import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, baixar, buscarArquivo } from '../api.js';
import Icone from '../components/Icone.jsx';
import { aparelho, REMOTO } from '../remoto.js';
import Acesso from './admin/Acesso.jsx';
import Alertas from './admin/Alertas.jsx';
import AoVivo from './admin/AoVivo.jsx';
import Biblioteca from './admin/Biblioteca.jsx';
import Cadastros from './admin/Cadastros.jsx';
import Computador from './admin/Computador.jsx';
import Console from './admin/Console.jsx';
import Cortesia from './admin/Cortesia.jsx';
import Anuncios from './admin/Anuncios.jsx';
import Divulgacao from './admin/Divulgacao.jsx';
import Importar from './admin/Importar.jsx';
import Internet from './admin/Internet.jsx';
import NovoCd from './admin/NovoCd.jsx';
import PlayerAdmin from './admin/PlayerAdmin.jsx';
import Recados from './admin/Recados.jsx';
import Regras from './admin/Regras.jsx';
import Relatorio from './admin/Relatorio.jsx';
import Resumo from './admin/Resumo.jsx';
import Sistema from './admin/Sistema.jsx';
import Sugestoes from './admin/Sugestoes.jsx';
import Vales from './admin/Vales.jsx';
import './painel.css';

const CHAVE = 'jukebox_admin';
const lerToken = () => { try { return sessionStorage.getItem(CHAVE); } catch { return null; } };
const gravarToken = (t) => { try { t ? sessionStorage.setItem(CHAVE, t) : sessionStorage.removeItem(CHAVE); } catch { /* sem storage */ } };

// Menu por assunto: o que o dono usa toda noite vem primeiro.
const MENU = [
  ['Hoje', [['resumo', 'inicio', 'Início'], ['player', 'tocar', 'Player e fila'], ['console', 'controles', 'Console'], ['recados', 'recado', 'Recados'], ['relatorio', 'grafico', 'Relatório']]],
  ['Vender', [['propaganda', 'tv', 'Propaganda'], ['acesso', 'qr', 'QR e TV'], ['vales', 'vale', 'Vales'], ['cortesia', 'presente', 'Cortesia'], ['regras', 'regras', 'Regras e preços']]],
  ['Músicas', [['biblioteca', 'disco', 'Biblioteca'], ['novo', 'mais', 'Novo CD'], ['importar', 'importar', 'Importar'], ['internet', 'globo', 'Internet'], ['sugestoes', 'ideia', 'Sugestões'], ['cadastros', 'etiqueta', 'Cadastros']]],
  ['Sistema', [['divulgacao', 'sino', 'Vinhetas'], ['alertas', 'alerta', 'Alertas'], ['computador', 'computador', 'Computador'], ['sistema', 'sistema', 'Sistema']]],
];
const NOMES = Object.fromEntries(MENU.flatMap(([, itens]) => itens.map(([chave, , nome]) => [chave, nome])));

function Login({ aoEntrar }) {
  const [senha, setSenha] = useState('');
  const [codigo, setCodigo] = useState('');
  const [pedirCodigo, setPedirCodigo] = useState(REMOTO && !aparelho.ler());
  const [erro, setErro] = useState('');

  async function entrar(e) {
    e.preventDefault();
    setErro('');
    try {
      const corpo = REMOTO ? { senha, codigo: codigo || undefined, aparelho: aparelho.ler() ?? undefined } : { senha };
      const { token, aparelho: confiavel } = await api('/admin/login', { metodo: 'POST', corpo });
      if (confiavel) aparelho.gravar(confiavel);
      gravarToken(token);
      aoEntrar(token);
    } catch (erroApi) {
      if (erroApi.codigo === 'PRECISA_CODIGO') setPedirCodigo(true);
      setCodigo('');
      setErro(erroApi.message);
    }
  }

  return (
    <form className="admin-login card" onSubmit={entrar}>
      <img className="admin-login-logo" src="/logo.webp" alt="E&A Superações" />
      <h1>Painel do dono</h1>
      <input className="campo" type="password" placeholder="Senha" autoFocus value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" />
      {pedirCodigo && (
        <label>Código do aplicativo autenticador
          <input className="campo mono" inputMode="numeric" autoComplete="one-time-code" placeholder="000000" value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))} />
          <small>Só na primeira vez em cada aparelho.</small>
        </label>
      )}
      {erro && <p className="aviso aviso-erro">{erro}</p>}
      <button className="btn btn-grande" disabled={!senha || (pedirCodigo && codigo.length !== 6)}>Entrar</button>
    </form>
  );
}

export default function AdminPanel() {
  const [token, setToken] = useState(lerToken);
  const [aba, setAba] = useState('resumo');
  const [versao, setVersao] = useState(0);
  const [saude, setSaude] = useState(null);
  const [menu, setMenu] = useState(false); // no celular o menu abre por cima
  const irPara = useCallback((chave) => { setAba(chave); setMenu(false); window.scrollTo(0, 0); }, []);

  const sair = useCallback(() => { gravarToken(null); setToken(null); }, []);

  // Token vencido ou inválido derruba pra tela de login.
  const chamar = useCallback((caminho, opcoes = {}) => api(caminho, { ...opcoes, token }).catch((erro) => {
    if (erro.status === 401) sair();
    throw erro;
  }), [token, sair]);

  // Arquivos protegidos (CSV, backup): baixa com o token e entrega ao navegador.
  const baixarArquivo = useCallback((caminho, nome) => baixar(caminho, token, nome).catch((erro) => {
    if (erro.status === 401) sair();
    throw erro;
  }), [token, sair]);

  // Arquivos protegidos para tocar/mostrar aqui mesmo (ex.: ouvir uma vinheta).
  const ouvirArquivo = useCallback((caminho) => buscarArquivo(caminho, token).catch((erro) => {
    if (erro.status === 401) sair();
    throw erro;
  }), [token, sair]);

  // Avisos fixos do topo (player sem som, recados esperando): consulta leve a cada 10 s e quando algo muda.
  const atualizarSaude = useCallback(() => {
    if (!token) return;
    api('/admin/saude', { token }).then(setSaude).catch(() => {});
  }, [token]);

  useEffect(() => {
    if (!token) return undefined;
    atualizarSaude();
    const id = setInterval(atualizarSaude, 10_000);
    if (REMOTO) { // pela internet não há conexão aberta: pergunta de tempos em tempos
      const relogio = setInterval(() => setVersao((v) => v + 1), 6000);
      return () => { clearInterval(id); clearInterval(relogio); };
    }
    const eventos = new EventSource('/api/eventos');
    for (const nome of ['fila', 'top', 'lancamentos']) eventos.addEventListener(nome, () => setVersao((v) => v + 1));
    eventos.addEventListener('recados', atualizarSaude);
    return () => { clearInterval(id); eventos.close(); };
  }, [token, atualizarSaude]);

  if (!token) return <main className="admin painel-login"><Login aoEntrar={setToken} /></main>;

  return (
    <div className={`painel ${menu ? 'menu-aberto' : ''}`}>
      <aside className="painel-menu">
        <div className="painel-marca"><img src="/logo-p.webp" alt="" /><strong>E&amp;A Superações<em>Music</em></strong></div>
        <nav aria-label="Menu do painel">
          {MENU.map(([grupo, itens]) => (
            <div key={grupo}>
              <h2>{grupo}</h2>
              {itens.map(([chave, icone, nome]) => (
                <button key={chave} aria-current={aba === chave ? 'page' : undefined} onClick={() => irPara(chave)}>
                  <Icone nome={icone} />{nome}{chave === 'recados' && saude?.recados_pendentes > 0 && <b>{saude.recados_pendentes}</b>}
                </button>
              ))}
            </div>
          ))}
        </nav>
      </aside>
      <button className="painel-veu" aria-label="Fechar menu" tabIndex={menu ? 0 : -1} onClick={() => setMenu(false)} />

    <main className="admin">
      <header className="painel-topo">
        <button className="painel-abrir" aria-label="Abrir menu" onClick={() => setMenu(true)}><Icone nome="menu" /></button>
        <h1>{NOMES[aba]}</h1>
        {REMOTO
          ? <button onClick={() => irPara('computador')}><Icone nome="tv" /><span>Ver TV</span></button>
          : <><Link to="/telao"><Icone nome="tv" /><span>Ver TV</span></Link><Link to="/"><Icone nome="controles" /><span>Máquina</span></Link></>}
        <button onClick={sair}><Icone nome="sair" /><span>Sair</span></button>
      </header>

      {saude?.player.simulado && (
        <div className="banner-sem-som" role="alert">
          <span>
            🔇 <b>SEM SOM:</b> o player está simulado, então nenhuma música toca de verdade (e as músicas “passam” em poucos segundos).
            Instale o VLC (<code>winget install VideoLAN.VLC</code>) ou o mpv e reinicie o servidor.
          </span>
          <button className="btn btn-pequeno" onClick={() => irPara('sistema')}>Ver detalhes</button>
        </div>
      )}

      <section className="admin-conteudo">
        {aba === 'resumo' && <Resumo chamar={chamar} irPara={irPara} />}
        {aba === 'propaganda' && <Anuncios chamar={chamar} />}
        {aba === 'acesso' && <Acesso chamar={chamar} />}
        {aba === 'relatorio' && <Relatorio chamar={chamar} baixarArquivo={baixarArquivo} />}
        {aba === 'player' && <PlayerAdmin chamar={chamar} versao={versao} />}
        {aba === 'console' && <Console chamar={chamar} />}
        {aba === 'recados' && <Recados chamar={chamar} />}
        {aba === 'biblioteca' && <Biblioteca chamar={chamar} versao={versao} />}
        {aba === 'novo' && <NovoCd chamar={chamar} aoCriar={() => irPara('biblioteca')} />}
        {aba === 'importar' && <Importar chamar={chamar} aoImportar={() => setVersao((v) => v + 1)} />}
        {aba === 'internet' && <Internet chamar={chamar} />}
        {aba === 'cortesia' && <Cortesia chamar={chamar} />}
        {aba === 'vales' && <Vales chamar={chamar} />}
        {aba === 'regras' && <Regras chamar={chamar} />}
        {aba === 'divulgacao' && <Divulgacao chamar={chamar} ouvirArquivo={ouvirArquivo} />}
        {aba === 'sugestoes' && <Sugestoes chamar={chamar} />}
        {aba === 'alertas' && <Alertas chamar={chamar} />}
        {aba === 'computador' && <Computador chamar={chamar} ouvirArquivo={ouvirArquivo} />}
        {aba === 'sistema' && <Sistema chamar={chamar} baixarArquivo={baixarArquivo} />}
        {aba === 'cadastros' && <Cadastros chamar={chamar} />}
      </section>
    </main>
      <AoVivo chamar={chamar} versao={versao} aoAbrir={() => irPara('player')} />
    </div>
  );
}
