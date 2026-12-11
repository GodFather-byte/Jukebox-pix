import os from 'node:os';
import { config } from './config.js';

const VIRTUAL = /virtual|vmware|vbox|vethernet|wsl|docker|hyper-v|loopback|tailscale|zerotier|bluetooth/i;

// IP do notebook na rede do WiFi da boate (o que o celular do cliente precisa acessar).
export function ipLocal() {
  const candidatos = [];
  for (const [nome, enderecos] of Object.entries(os.networkInterfaces())) {
    if (VIRTUAL.test(nome)) continue;
    for (const endereco of enderecos ?? []) {
      if (endereco.family !== 'IPv4' || endereco.internal) continue;
      const peso = endereco.address.startsWith('192.168.') ? 0 : endereco.address.startsWith('10.') ? 1 : 2;
      candidatos.push({ ip: endereco.address, peso });
    }
  }
  candidatos.sort((a, b) => a.peso - b.peso);
  return candidatos[0]?.ip ?? 'localhost';
}

export const urlDoApp = () => config.urlPublica ?? `http://${ipLocal()}:${config.porta}`;

// Endereço que só alcança quem está na rede da casa (IP privado ou nome .local), ao contrário de um endereço na internet.
export function ehEnderecoDaRede(url) {
  let nome;
  try { nome = new URL(url).hostname; } catch { return false; }
  if (nome.endsWith('.local')) return true;
  const p = nome.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  return p[0] === 10 || (p[0] === 192 && p[1] === 168) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 169 && p[1] === 254);
}

// O cliente precisa estar no WiFi da casa para abrir o app? (sem endereço público, ou com o IP da rede escrito à mão)
export const precisaDoWifi = () => !config.urlPublica || ehEnderecoDaRede(config.urlPublica);

// O endereço que vai no QR do telão: o app do cliente no celular.
export const urlDoCelular = () => `${urlDoApp().replace(/\/+$/, '')}/celular`;

// Texto do QR que conecta o celular no WiFi (o padrão que as câmeras do Android e do iPhone entendem).
// Barra, ponto e vírgula, vírgula, dois-pontos e aspas do nome ou da senha vão com barra na frente.
export function textoWifi({ nome, senha }) {
  if (!nome) return null;
  const escapar = (texto) => String(texto).replace(/([\\;,:"])/g, '\\$1');
  return senha ? `WIFI:T:WPA;S:${escapar(nome)};P:${escapar(senha)};;` : `WIFI:T:nopass;S:${escapar(nome)};;`;
}
