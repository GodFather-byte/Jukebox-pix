import { useCallback, useEffect, useRef, useState } from 'react';

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// O que a TV está mostrando agora: uma foto da janela dela, renovada enquanto esta aba está aberta.
function Tv({ chamar, ouvirArquivo }) {
  const [foto, setFoto] = useState(null);
  const [erro, setErro] = useState('');
  const ultima = useRef(null);

  const fotografar = useCallback(async () => {
    try {
      const nova = await ouvirArquivo('/admin/computador/tv');
      if (ultima.current) URL.revokeObjectURL(ultima.current);
      ultima.current = nova;
      setFoto(nova);
      setErro('');
    } catch (e) { setErro(e.message); }
  }, [ouvirArquivo]);

  useEffect(() => {
    fotografar();
    const id = setInterval(() => { if (!document.hidden) fotografar(); }, 10_000);
    return () => { clearInterval(id); if (ultima.current) URL.revokeObjectURL(ultima.current); };
  }, [fotografar]);

  const abrir = () => chamar('/admin/computador/tv', { metodo: 'POST' }).then(() => esperar(3000)).then(fotografar).catch((e) => setErro(e.message));

  return (
    <div className="card computador-tv">
      <strong>A TV agora</strong>
      {foto && <img src={foto} alt="O que a TV está mostrando" />}
      {erro && <p className="aviso aviso-erro">{erro}</p>}
      <div className="computador-botoes">
        <button className="btn btn-fantasma" onClick={fotografar}>↻ Atualizar foto</button>
        <button className="btn btn-fantasma" onClick={abrir}>📺 Abrir ou recarregar a TV</button>
      </div>
    </div>
  );
}

function AcessoDeCasa({ chamar, acesso, aoMudar }) {
  const [par, setPar] = useState(null); // { chave, qr }
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState('');
  const fazer = (promessa) => { setErro(''); return promessa.catch((e) => setErro(e.message)); };

  function ligar() {
    if (acesso.ativado && !window.confirm('Ligar de novo desconecta todos os aparelhos que já entram de casa. Continuar?')) return;
    fazer(chamar('/admin/acesso-de-casa/parear', { metodo: 'POST' }).then(setPar));
  }
  const confirmar = (e) => {
    e.preventDefault();
    fazer(chamar('/admin/acesso-de-casa/confirmar', { metodo: 'POST', corpo: { codigo } }).then(() => { setPar(null); setCodigo(''); aoMudar(); }));
  };
  const desligar = () => {
    if (!window.confirm(`Desconectar todos os aparelhos?${acesso.de_fora ? ' Você também sai agora.' : ''} Para entrar de casa de novo será preciso ligar o código no computador da jukebox.`)) return;
    fazer(chamar('/admin/acesso-de-casa', { metodo: 'DELETE' }).then(aoMudar));
  };

  return (
    <div className="card computador-acesso">
      <strong>🏠 Acesso de casa</strong>
      {!acesso.configurado && <p className="nota">Desligado. Para abrir este painel de casa, no PC ou no celular: no computador da jukebox, menu E&amp;A Superações Music → Configurações, preencha o “Endereço do seu painel”.</p>}
      {acesso.configurado && (
        <>
          <p>{acesso.ativado ? <>🟢 Ligado em <code>{acesso.url}</code></> : <>⚪ Falta ligar o código de segurança. Sem ele ninguém entra em <code>{acesso.url}</code>.</>}</p>
          {!par && !acesso.de_fora && (
            <>
              <p className="nota">Instale no seu celular o <b>Google Authenticator</b> (ou outro autenticador). Ele mostra um código de 6 números que muda a cada 30 segundos e é pedido na primeira vez em cada aparelho.</p>
              <button className="btn" onClick={ligar}>{acesso.ativado ? 'LIGAR EM OUTRO CELULAR' : 'LIGAR AGORA'}</button>
            </>
          )}
          {par && (
            <form onSubmit={confirmar} className="computador-par">
              <img src={par.qr} alt="QR code para o aplicativo autenticador" />
              <div>
                <p>1. No autenticador, toque em <b>+</b> e escaneie este QR.</p>
                <p className="nota">Não leu? Digite a chave: <code>{par.chave.match(/.{1,4}/g).join(' ')}</code></p>
                <label>2. Digite o código que apareceu
                  <input className="campo mono" inputMode="numeric" autoFocus value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))} />
                </label>
                <button className="btn" disabled={codigo.length !== 6}>CONFIRMAR</button>
              </div>
            </form>
          )}
          {acesso.ativado && !par && <button className="btn btn-perigo" onClick={desligar}>Perdi o celular: desconectar todos</button>}
        </>
      )}
      {erro && <p className="aviso aviso-erro">{erro}</p>}
    </div>
  );
}

const VAZIOS = { senha: '', mercadopago_token: '', telegram_token: '', email_senha: '', codigo: '' };

// Tudo que antes só dava para resolver na frente do computador: ver a TV, reiniciar e mudar as configurações.
export default function Computador({ chamar, ouvirArquivo }) {
  const [dados, setDados] = useState(null);
  const [form, setForm] = useState(null);
  const [mensagem, setMensagem] = useState(null);
  const [ocupado, setOcupado] = useState('');
  const [pedirCodigo, setPedirCodigo] = useState(false);

  const carregar = useCallback(() => chamar('/admin/computador').then((d) => {
    setDados(d);
    setForm({ ...d.ajustes, ...VAZIOS });
  }).catch((e) => setMensagem({ tipo: 'erro', texto: e.message })), [chamar]);
  useEffect(() => { carregar(); }, [carregar]);

  if (!dados) return mensagem ? <p className="aviso aviso-erro">{mensagem.texto}</p> : <div className="estado"><span className="carregando" /></div>;
  const campo = (nome) => ({ className: 'campo', value: form[nome], onChange: (e) => setForm({ ...form, [nome]: e.target.value }) });
  const deFora = dados.acesso.de_fora;

  async function reiniciar() {
    setOcupado('reiniciando');
    setMensagem({ tipo: 'ok', texto: 'Reiniciando… a TV volta sozinha em cerca de 1 minuto.' });
    try {
      await chamar('/admin/computador/reiniciar', { metodo: 'POST' });
      await esperar(10_000);
      for (let i = 0; i < 40; i++) {
        try {
          await chamar('/admin/computador');
          setMensagem({ tipo: 'ok', texto: '✔ A jukebox voltou.' });
          await carregar();
          return;
        } catch (e) {
          if (e.status === 401) return; // a senha mudou: volta para a tela de entrada
          await esperar(3000);
        }
      }
      setMensagem({ tipo: 'erro', texto: 'A jukebox ainda não voltou. Espere um pouco e recarregue a página; se continuar assim, alguém precisa olhar o computador.' });
    } catch (e) {
      setMensagem({ tipo: 'erro', texto: e.message });
    } finally {
      setOcupado('');
    }
  }

  async function salvar(e) {
    e.preventDefault();
    setOcupado('salvando');
    setMensagem(null);
    try {
      const corpo = Object.fromEntries(Object.entries(form).filter(([nome]) => !nome.startsWith('tem_')));
      const r = await chamar('/admin/computador/ajustes', { metodo: 'PUT', corpo });
      setPedirCodigo(false);
      setForm((f) => ({ ...f, ...VAZIOS }));
      if (!dados.aplicativo) {
        setMensagem({ tipo: 'ok', texto: 'Salvo. Reinicie o servidor para valer.' });
      } else if (window.confirm(`Salvo.${r.conta ? ` O dinheiro vai para a conta ${r.conta}.` : ''} Reiniciar a jukebox agora para valer? A música para por cerca de 1 minuto.`)) {
        await reiniciar();
      } else {
        setMensagem({ tipo: 'ok', texto: 'Salvo. Vale depois de reiniciar a jukebox.' });
      }
    } catch (erro) {
      if (erro.codigo === 'PRECISA_CODIGO') setPedirCodigo(true);
      setForm((f) => ({ ...f, codigo: '' }));
      setMensagem({ tipo: 'erro', texto: erro.message });
    } finally {
      setOcupado('');
    }
  }

  return (
    <div className="computador">
      {mensagem && <p className={`aviso ${mensagem.tipo === 'erro' ? 'aviso-erro' : 'aviso-ok'}`} role="status">{mensagem.texto}</p>}
      {dados.aplicativo && <Tv chamar={chamar} ouvirArquivo={ouvirArquivo} />}

      <div className="card">
        <strong>Reiniciar a jukebox</strong>
        <p className="nota">Resolve quando algo trava. A música para por cerca de 1 minuto e a fila continua guardada.</p>
        <button className="btn" disabled={Boolean(ocupado) || !dados.aplicativo} onClick={() => window.confirm('Reiniciar a jukebox agora? A música para por cerca de 1 minuto.') && reiniciar()}>
          {ocupado === 'reiniciando' ? 'REINICIANDO…' : 'REINICIAR'}
        </button>
        {!dados.aplicativo && <p className="nota">Só funciona com o aplicativo instalado.</p>}
      </div>

      <AcessoDeCasa chamar={chamar} acesso={dados.acesso} aoMudar={carregar} />

      <form className="card admin-form" onSubmit={salvar}>
        <strong>Configurações</strong>
        <label>Nome do local <input {...campo('nome_local')} maxLength={40} /></label>
        <div className="computador-dupla">
          <label>Pix mínimo (R$) <input {...campo('valor_min')} inputMode="numeric" /></label>
          <label>Pix máximo (R$) <input {...campo('valor_max')} inputMode="numeric" /></label>
          <label>Sua parte no faturamento (%) <input {...campo('divisao')} inputMode="numeric" /><small>100 se a casa é sua.</small></label>
          <label>Cortesia por dia (créditos) <input {...campo('cortesia_max')} inputMode="numeric" /></label>
        </div>
        <label>Ao abrir, mostrar
          <select {...campo('tela_inicial')}><option value="tv">A TV (QR, fila e propagandas)</option><option value="maquina">A máquina (botões e toque)</option></select>
        </label>
        <label className="interruptor">
          <input type="checkbox" checked={form.iniciar_com_sistema} onChange={(e) => setForm({ ...form, iniciar_com_sistema: e.target.checked })} />
          <span className="interruptor-trilho" aria-hidden="true" />
          <span><strong>Abrir sozinha quando o computador ligar</strong></span>
        </label>
        <label>Pasta para a cópia do backup (opcional)
          <input {...campo('backup_copia')} placeholder="C:\Users\...\OneDrive\Backup" />
          <small>Uma pasta do computador da jukebox: OneDrive, Google Drive ou pendrive.</small>
        </label>

        <h2>Senhas e contas</h2>
        <p className="nota">Em branco, continua como está. O que já foi salvo não aparece aqui.</p>
        <label>Nova senha do painel <input {...campo('senha')} type="password" autoComplete="new-password" minLength={12} /><small>Pelo menos 12 caracteres. Trocar desconecta todos os aparelhos.</small></label>
        <label>Mercado Pago: Access Token da conta que recebe {dados.ajustes.tem_mercadopago_token && '(preenchido)'} <input {...campo('mercadopago_token')} type="password" autoComplete="off" placeholder="APP_USR-..." /></label>
        <label>E-mail que envia o fechamento do caixa <input {...campo('email_conta')} type="email" autoComplete="off" /><small>O seu Gmail, ou o remetente que o PDV usa na Brevo.</small></label>
        <label>Senha de app do Gmail, ou chave da Brevo {dados.ajustes.tem_email_senha && '(preenchida)'} <input {...campo('email_senha')} type="password" autoComplete="off" />
          <small>A senha de app tem 16 letras e é criada em myaccount.google.com/apppasswords. Não é a senha normal do seu e-mail.</small></label>
        <label>Telegram: token do robô {dados.ajustes.tem_telegram_token && '(preenchido)'} <input {...campo('telegram_token')} type="password" autoComplete="off" /></label>
        <label>Telegram: número da sua conversa <input {...campo('telegram_chat')} /><small>A aba Alertas descobre esse número.</small></label>
        {deFora && pedirCodigo && <label>Código do autenticador <input {...campo('codigo')} inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={7} /></label>}
        {mensagem?.tipo === 'erro' && <p className="aviso aviso-erro">{mensagem.texto}</p>}
        <button className="btn btn-grande" disabled={Boolean(ocupado)}>{ocupado === 'salvando' ? 'SALVANDO…' : 'SALVAR'}</button>
        <p className="nota">Endereços, token do túnel, porta e modo de teste só mudam no computador, no menu E&amp;A Superações Music → Configurações: um erro neles deixaria você sem acesso.</p>
      </form>
    </div>
  );
}
