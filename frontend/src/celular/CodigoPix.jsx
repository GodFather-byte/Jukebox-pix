import { useState } from 'react';

// Copia para a área de transferência. Fora de HTTPS (WiFi da casa, http://192.168...) o navegador não oferece
// navigator.clipboard: cai no jeito antigo, que funciona dentro do toque do botão.
async function copiarTexto(texto) {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    const campo = document.createElement('textarea');
    campo.value = texto;
    campo.setAttribute('readonly', '');
    campo.style.position = 'fixed';
    campo.style.top = '0';
    campo.style.opacity = '0';
    campo.style.fontSize = '16px'; // abaixo disso o iPhone dá zoom na página ao selecionar
    document.body.appendChild(campo);
    campo.select();
    campo.setSelectionRange(0, texto.length);
    let copiou = false;
    try { copiou = document.execCommand('copy'); } catch { /* navegador sem suporte */ }
    campo.remove();
    return copiou;
  }
}

// O Pix no celular do cliente: ele não aponta a câmera para a própria tela, então o caminho é o copia e cola.
// O QR fica guardado para quem vai pagar com o celular de outra pessoa.
// `comMusica`: o Pix leva uma música junto; ela entra na fila pelo servidor, sem o cliente precisar voltar aqui.
export default function CodigoPix({ codigo, imagem, comMusica = false }) {
  const [situacao, setSituacao] = useState('ocioso'); // ocioso | copiado | falhou

  async function copiar() {
    const copiou = await copiarTexto(codigo);
    setSituacao(copiou ? 'copiado' : 'falhou');
    if (copiou) setTimeout(() => setSituacao('ocioso'), 4000);
  }

  return (
    <div className="pix-celular">
      <ol className="pix-passos">
        <li>Toque em <b>Copiar código Pix</b>.</li>
        <li>Abra o app do seu banco e escolha <b>Pix copia e cola</b>.</li>
        <li>{comMusica ? 'Pague e olhe a TV: a música entra na fila sozinha.' : 'Pague e volte aqui: os créditos entram sozinhos.'}</li>
      </ol>
      <button type="button" className={`btn btn-grande ${situacao === 'copiado' ? 'btn-ok' : ''}`} onClick={copiar}>
        {situacao === 'copiado' ? '✔ CÓDIGO COPIADO' : 'COPIAR CÓDIGO PIX'}
      </button>
      {situacao === 'falhou' && (
        <p className="aviso aviso-erro">Este navegador não deixou copiar. Segure o dedo no código abaixo e escolha Copiar.</p>
      )}
      <label className="pix-codigo">
        <span className="sr-only">Código Pix copia e cola</span>
        <textarea className="campo mono" rows={3} readOnly value={codigo} onFocus={(e) => e.target.select()} />
      </label>
      {imagem && (
        <details className="pix-qr">
          <summary>Pagar com outro celular (QR code)</summary>
          <img src={imagem} alt="QR code do Pix" width="240" height="240" />
        </details>
      )}
    </div>
  );
}
