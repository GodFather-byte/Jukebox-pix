import { useCallback, useEffect, useState } from 'react';

const MODOS = {
  desligado: 'Desligado: os clientes só pedem na tela da máquina.',
  rapido: 'Internet, endereço provisório: funciona no 4G do cliente, mas o endereço muda toda vez que o programa abre. Bom para testar.',
  fixo: 'Internet, endereço próprio: funciona no 4G do cliente e o QR nunca muda.',
  rede: 'Wi-Fi da casa: o cliente precisa estar no mesmo Wi-Fi.',
  local: 'Só neste computador (teste).',
};

// Situação do acesso pelo celular, o QR para imprimir e o que a TV mostra dos clientes.
export default function Acesso({ chamar }) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState('');
  const carregar = useCallback(() => chamar('/admin/celular').then((d) => { setDados(d); setErro(''); }).catch((e) => setErro(e.message)), [chamar]);
  useEffect(() => { carregar(); const id = setInterval(carregar, 5000); return () => clearInterval(id); }, [carregar]);

  if (erro && !dados) return <p className="aviso aviso-erro">{erro}</p>;
  if (!dados) return <div className="estado"><span className="carregando" /></div>;
  return (
    <div className="divulgacao acesso">
      <h2>📱 QR code e TV</h2>
      <div className="card acesso-qr">
        <strong>{!dados.ativo ? '⚪ Pedido pelo celular desligado' : dados.online ? '🟢 Clientes conseguem entrar' : '🔴 Fora do ar: o QR sai da TV até voltar'}</strong>
        {dados.erro && <p className="aviso aviso-erro">{dados.erro}</p>}
        {dados.qr && <img src={dados.qr} alt="QR code do pedido" />}
        {dados.url && <code>{dados.url}</code>}
        <small>{MODOS[dados.modo]}</small>
        <small>Para trocar: menu E&amp;A Superações Music → Configurações, no computador.</small>
        {dados.qr && (dados.endereco_fixo
          ? <button className="btn" onClick={() => window.print()}>🖨 IMPRIMIR QR PARA AS MESAS</button>
          : <small>⚠️ Não imprima este QR: o endereço é provisório. Com o endereço próprio, o botão de imprimir aparece aqui.</small>)}
      </div>
      <div className="card divulgacao-config">
        <label className="interruptor">
          <input type="checkbox" checked={dados.nomes_na_tv} onChange={(e) => chamar('/admin/celular', { metodo: 'PUT', corpo: { nomes_na_tv: e.target.checked } }).then(carregar).catch((x) => setErro(x.message))} />
          <span className="interruptor-trilho" aria-hidden="true" />
          <span><strong>Mostrar nomes dos clientes na TV</strong><small>Nome, dedicatória e “DJs da noite”. Palavras proibidas: aba Recados. Desligue se alguém abusar.</small></span>
        </label>
        <p className="nota">{dados.telas ? `🟢 ${dados.telas} TV ligada` : '⚪ Nenhuma TV aberta agora'}</p>
      </div>
      {dados.endereco_fixo && dados.qr && (
        <div className="cartaz-mesa">
          {[0, 1, 2, 3].map((n) => <div key={n}><img className="logo" src="/logo.webp" alt="" /><strong>PEÇA SUA MÚSICA</strong><img className="qr" src={dados.qr} alt="" /><p>Aponte a câmera, pague no Pix e escolha.<br /><b>1 música = R$ 1</b></p></div>)}
        </div>
      )}
    </div>
  );
}
