const { app, BrowserWindow, Menu, dialog, powerSaveBlocker, screen, shell, utilityProcess } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createSettings, readSettings, externalURL, localURL } = require('./settings.cjs');
const { ferramentasEmbutidas, situacaoFerramentas } = require('./ferramentas.cjs');
const { abrirConfiguracao } = require('./configuracao.cjs');
const { aplicarInicioAutomatico } = require('./inicio-automatico.cjs');

app.setName('E&A Superações Music');
// A pasta de dados continua com o nome antigo: trocar faria quem já usa perder senha, músicas e histórico.
app.setPath('userData', path.join(app.getPath('appData'), 'Jukebox Pix'));
const smoke = process.argv.includes('--desktop-smoke-test');
const dataArg = process.argv.find((arg) => arg.startsWith('--desktop-data-dir='));
if (smoke && dataArg) {
  const directory = dataArg.slice('--desktop-data-dir='.length);
  if (!path.isAbsolute(directory)) app.exit(1);
  else app.setPath('userData', directory);
}
const dataDir = app.getPath('userData');
let backend;
let mainWindow;
let quitting = false;
let stopped = false;
let exitCode = 0;
let startupError;
let logFile;
let ferramentas = {};
let janelaTv = null; // a TV aberta por último (foto e "abrir a TV" do painel)
let configurando = false; // a tela de configuração fecha antes da janela principal abrir: não é para sair

// No instalador as ferramentas ficam em resources/ferramentas; rodando do código, em ferramentas/<win|linux>.
function pastaFerramentas() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'ferramentas')
    : path.join(app.getAppPath(), 'ferramentas', process.platform === 'win32' ? 'win' : 'linux');
}

// Reabre o aplicativo para o servidor subir com a configuração nova.
async function configurarEReiniciar() {
  if (await abrirConfiguracao({ dataDir, ferramentas }) === 'salvo') {
    app.relaunch();
    app.quit();
  }
}

function log(event) {
  // Somente eventos controlados: nunca copie stdout/stderr, URLs ou erros com credenciais para o log.
  if (logFile) fs.appendFileSync(logFile, `${new Date().toISOString()} ${event}\n`, { mode: 0o600 });
}

function smokeResult(result) {
  if (smoke) fs.writeFileSync(path.join(dataDir, 'smoke-result.json'), JSON.stringify(result));
}

function fail(code) {
  if (quitting) return;
  startupError = code;
  exitCode = 1;
  log(code === 'EADDRINUSE' ? 'PORTA_OCUPADA' : 'FALHA_BACKEND');
  smokeResult({ ok: false, code });
  if (!smoke) dialog.showErrorBox('Não foi possível iniciar o E&A Superações Music',
    code === 'EADDRINUSE'
      ? 'A porta configurada já está em uso. Feche o outro programa ou troque a porta em E&A Superações Music → Configurações (Avançado). Nenhum servidor existente foi aberto.'
      : 'O servidor não iniciou ou parou inesperadamente. Confira a configuração (menu E&A Superações Music → Configurações), o player (mpv/VLC) e a pasta de dados. Nenhuma credencial foi registrada no log.');
  app.quit();
}

function windowFor(url, title) {
  const origin = new URL(url).origin;
  const win = new BrowserWindow({
    width: 1280, height: 850, title,
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, webviewTag: false },
  });
  const guard = (event, destination) => {
    if (!localURL(destination, origin)) event.preventDefault();
  };
  win.webContents.on('will-navigate', guard);
  win.webContents.on('will-redirect', guard);
  win.webContents.setWindowOpenHandler(({ url: destination }) => {
    if (externalURL(destination)) shell.openExternal(destination).catch(() => {});
    return { action: 'deny' };
  });
  win.webContents.on('will-attach-webview', (event) => event.preventDefault());
  // A tela cheia do telão é o próprio aplicativo. O resto (câmera, notificação, microfone) continua negado.
  const permitir = (_contents, permission) => permission === 'fullscreen';
  win.webContents.session.setPermissionRequestHandler((contents, permission, callback) => callback(permitir(contents, permission)));
  win.webContents.session.setPermissionCheckHandler(permitir);
  win.webContents.on('page-title-updated', (event) => event.preventDefault());
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });
  win.loadURL(url).catch(() => fail('FRONTEND'));
  return win;
}

const tituloDe = (settings) => (settings.test ? 'E&A Superações Music — MODO DE TESTE LOCAL' : 'E&A Superações Music');

// Abre a TV no monitor externo, se houver; senão, neste mesmo.
function janelaDaTv(origin, settings) {
  const win = windowFor(`${origin}/telao`, tituloDe(settings));
  const principal = screen.getPrimaryDisplay();
  const externo = screen.getAllDisplays().find((d) => d.id !== principal.id);
  if (externo) win.setBounds(externo.bounds);
  win.setFullScreen(true);
  janelaTv = win;
  win.on('closed', () => { if (janelaTv === win) janelaTv = null; });
  return win;
}

// Pedidos do painel do dono, que pode estar em casa. Só estas três ações; nada daqui lê arquivo nem roda comando.
async function atenderPainel(acao, origin, settings) {
  if (acao === 'reiniciar') {
    log('REINICIO_PELO_PAINEL');
    // Com atraso, para a resposta chegar a quem pediu. Sem ninguém na frente, o aviso do modo teste não pode travar.
    setTimeout(() => {
      app.relaunch({ args: [...process.argv.slice(1).filter((arg) => arg !== '--reiniciado'), '--reiniciado'] });
      app.quit();
    }, 1000);
    return {};
  }
  if (acao === 'abrir-tv') {
    if (!janelaTv) {
      const nova = janelaDaTv(origin, settings);
      mainWindow ??= nova;
    } else {
      janelaTv.loadURL(`${origin}/telao`).catch(() => {});
      if (janelaTv.isMinimized()) janelaTv.restore();
      janelaTv.show();
      janelaTv.setFullScreen(true);
    }
    return {};
  }
  if (acao === 'foto-tv') {
    const janela = janelaTv ?? mainWindow;
    if (!janela || janela.isDestroyed()) throw new Error('A TV está fechada no computador. Use "Abrir a TV".');
    const foto = await janela.webContents.capturePage();
    if (foto.isEmpty()) throw new Error('A TV está minimizada no computador. Use "Abrir a TV".');
    return { imagem: foto.resize({ width: 1280 }).toJPEG(75) };
  }
  throw new Error('Ação desconhecida.');
}

function installMenu(origin, info, settings) {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'E&&A Superações Music', submenu: [
      { label: 'Tela da máquina (botões e toque)', click: () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.loadURL(`${origin}/tela`);
          if (mainWindow.isMinimized()) mainWindow.restore();
          mainWindow.show();
          mainWindow.focus();
        } else mainWindow = windowFor(`${origin}/tela`, tituloDe(settings));
      } },
      { label: 'Painel administrativo', accelerator: 'CmdOrCtrl+Shift+A', click: () => windowFor(`${origin}/admin`, 'E&A Superações Music — Administração') },
      { label: 'Abrir a TV em tela cheia', accelerator: 'CmdOrCtrl+Shift+T', click: () => janelaDaTv(origin, settings) },
      { label: 'Ver a página do celular', click: () => windowFor(`${origin}/celular`, 'E&A Superações Music — Celular') },
      { type: 'separator' },
      { label: 'Configurações…', click: configurarEReiniciar },
      { label: 'Abrir pasta de dados e logs', click: () => shell.openPath(dataDir) },
      { label: 'Editar configuração avançada (.env)', click: () => shell.openPath(path.join(dataDir, '.env')) },
      { label: 'Sobre a configuração', click: () => dialog.showMessageBox({
        type: 'info', message: 'Feche o aplicativo antes de editar ou migrar dados.',
        detail: `Player: ${info.player}${info.player === 'sim' ? ' (SIMULADO, sem som)' : ''}\n\nDados e configuração:\n${dataDir}\n\nSenha, Pix e porta mudam em E&A Superações Music → Configurações. O resto fica no arquivo .env, que vale na próxima abertura. Nunca compartilhe esse arquivo.`,
      }) },
      { type: 'separator' }, { label: 'Sair', click: () => app.quit() },
    ] },
    { label: 'Exibir', submenu: [{ role: 'reload', label: 'Recarregar' }, { role: 'togglefullscreen', label: 'Tela cheia', accelerator: 'F11' }] },
  ]));
}

async function run() {
  fs.mkdirSync(path.join(dataDir, 'logs'), { recursive: true, mode: 0o700 });
  logFile = path.join(dataDir, 'logs', 'desktop.log');
  // Limite simples para que o registro sanitizado não cresça indefinidamente.
  if (fs.existsSync(logFile) && fs.statSync(logFile).size > 1024 * 1024) fs.renameSync(logFile, `${logFile}.old`);
  ferramentas = ferramentasEmbutidas(pastaFerramentas(), dataDir);
  const envFile = path.join(dataDir, '.env');
  if (smoke && !fs.existsSync(envFile)) createSettings(dataDir, 'teste');
  // Primeira vez ou configuração inválida: a tela de configuração no lugar de editar o .env na mão.
  let erroConfig = fs.existsSync(envFile) ? null : '';
  let settings;
  for (;;) {
    if (erroConfig !== null) {
      if (smoke) {
        smokeResult({ ok: false, code: 'CONFIG' });
        exitCode = 1;
        return app.quit();
      }
      configurando = true;
      // Fica ligado até a janela principal abrir: o "todas as janelas fechadas" da tela chega depois daqui.
      if (await abrirConfiguracao({ dataDir, ferramentas, erro: erroConfig }) !== 'salvo') return app.quit();
    }
    try {
      settings = readSettings(dataDir, process.env, ferramentas);
      break;
    } catch (error) {
      erroConfig = `A configuração precisa de ajuste: ${error.message}`;
    }
  }
  if (!settings.test && !smoke && !situacaoFerramentas(settings.env).player) {
    await dialog.showMessageBox({ type: 'warning', message: 'Falta o player de áudio',
      detail: process.platform === 'win32'
        ? 'Nenhum mpv ou VLC foi encontrado. Instale o VLC (videolan.org) e abra o E&A Superações Music de novo.'
        : 'Nenhum mpv ou VLC foi encontrado. Instale com "sudo apt install mpv" e abra o E&A Superações Music de novo.' });
    return app.quit();
  }
  // Quem acabou de escolher "Só experimentar" na tela não precisa confirmar de novo.
  if (settings.test && !smoke && erroConfig === null && !process.argv.includes('--reiniciado')) {
    const { response } = await dialog.showMessageBox({
      type: 'warning', message: 'MODO DE TESTE LOCAL',
      detail: 'Os créditos são grátis. O player pode ser simulado (sem áudio). Para atender clientes, use E&A Superações Music → Configurações.',
      buttons: ['Continuar teste local', 'Fechar'], defaultId: 1, cancelId: 1,
    });
    if (response !== 0) return app.quit();
  }
  if (!smoke) {
    try {
      aplicarInicioAutomatico(app, settings.iniciarComSistema);
    } catch {
      log('FALHA_INICIO_AUTOMATICO'); // sem permissão na pasta de autostart: o jukebox abre normalmente
    }
  }
  log('INICIANDO');
  backend = utilityProcess.fork(path.join(__dirname, 'backend.cjs'), [], {
    cwd: dataDir, env: settings.env, stdio: 'ignore', serviceName: 'Servidor E&A Superações Music',
  });
  const heartbeat = setInterval(() => {
    if (!quitting && backend.pid) backend.postMessage({ type: 'heartbeat' });
  }, 2000);
  const timeout = setTimeout(() => fail('TIMEOUT'), 60000);
  backend.once('exit', (code) => {
    clearInterval(heartbeat);
    clearTimeout(timeout);
    stopped = true;
    if (quitting) {
      if (code !== 0) {
        exitCode = 1;
        if (!startupError) smokeResult({ ok: false, code: 'BACKEND_EXIT' });
      }
      log(code === 0 ? 'ENCERRADO' : 'FALHA_ENCERRAMENTO');
      app.exit(exitCode);
    } else if (mainWindow && !smoke) {
      // Modo aparelho: o servidor caiu com a jukebox já atendendo. Reabre tudo sozinho em vez de mostrar erro
      // (na boate não tem ninguém para clicar em OK). Falha na subida continua mostrando o aviso.
      log('SERVIDOR_CAIU_REINICIANDO');
      app.relaunch();
      app.exit(0);
    } else fail(startupError || 'EXIT');
  });
  backend.on('message', async (info) => {
    if (quitting) return;
    if (info?.type === 'startup-error') return fail(info.code);
    if (info?.type === 'computador') {
      let resposta;
      try {
        resposta = await atenderPainel(info.acao, `http://127.0.0.1:${settings.port}`, settings);
      } catch (error) {
        resposta = { erro: error.message };
      }
      return backend.postMessage({ type: 'computador', id: info.id, ...resposta });
    }
    if (info?.type !== 'ready' || info.port !== settings.port || mainWindow) return;
    clearTimeout(timeout);
    const origin = `http://127.0.0.1:${info.port}`;
    try {
      // Readiness privada acima comprova a posse da porta; HTTP confirma SQLite e arquivos do pacote.
      const health = await fetch(`${origin}/healthz`, { signal: AbortSignal.timeout(10000) });
      if (!health.ok || (await health.json()).ok !== true) throw new Error();
      const frontend = await fetch(`${origin}/tela`, { signal: AbortSignal.timeout(10000) });
      if (!frontend.ok || !(await frontend.text()).includes('<div id="raiz">')) throw new Error();
      installMenu(origin, info, settings);
      const tv = settings.telaInicial === 'tv' && !smoke;
      mainWindow = tv ? janelaDaTv(origin, settings) : windowFor(`${origin}/tela`, tituloDe(settings));
      // TV no segundo monitor: o painel do dono fica aberto no monitor do computador.
      if (tv && screen.getAllDisplays().length > 1) windowFor(`${origin}/admin`, 'E&A Superações Music — Administração');
      if (!smoke) powerSaveBlocker.start('prevent-display-sleep');
      configurando = false;
      // Na boate a tela do jukebox ocupa o monitor todo (F11 ou Exibir → Tela cheia alterna; o menu volta com Alt).
      if (!smoke) {
        if (!tv) {
          mainWindow.maximize();
          if (!settings.test) mainWindow.setFullScreen(true);
        }
        // Modo aparelho: se a tela travar ou o processo dela morrer, recarrega sozinha.
        mainWindow.webContents.on('render-process-gone', () => {
          log('TELA_RECARREGADA');
          setTimeout(() => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.reload(); }, 1000);
        });
        // Travada por mais de 15 s (e não voltou sozinha): derruba a tela, e o aviso acima a recarrega.
        let travada = null;
        mainWindow.on('unresponsive', () => {
          log('TELA_TRAVADA');
          travada ??= setTimeout(() => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.forcefullyCrashRenderer(); }, 15000);
        });
        mainWindow.on('responsive', () => { clearTimeout(travada); travada = null; });
      }
      log('PRONTO');
      if (smoke) {
        mainWindow.webContents.once('did-finish-load', async () => {
          try {
            // Aguarda React montar; baixar index.html sozinho não valida a interface empacotada.
            let rendered = false;
            for (let attempt = 0; attempt < 100; attempt++) {
              rendered = await mainWindow.webContents.executeJavaScript('Boolean(document.querySelector("#raiz")?.children.length)');
              if (rendered) break;
              await new Promise((resolve) => setTimeout(resolve, 100));
            }
            if (!rendered) return fail('RENDERER');
            fs.writeFileSync(path.join(dataDir, 'smoke-ready.json'), JSON.stringify({ ok: true, port: info.port }));
            setTimeout(() => {
              smokeResult({ ok: true, sqlite: true, frontend: true, player: info.player });
              app.quit();
            }, 6000);
          } catch { fail('RENDERER'); }
        });
      }
    } catch { fail('READINESS'); }
  });
}

if (!app.requestSingleInstanceLock()) {
  app.exit(0);
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-attach-webview', (event) => event.preventDefault());
  });
  app.on('window-all-closed', () => { if (!configurando) app.quit(); });
  app.on('before-quit', (event) => {
    if (stopped || !backend) {
      if (exitCode) app.exit(exitCode);
      return;
    }
    event.preventDefault();
    if (quitting) return;
    quitting = true;
    log('ENCERRANDO');
    backend.postMessage({ type: 'shutdown' });
    setTimeout(() => {
      // Último recurso em falha do backend, incluindo descendentes no Windows.
      if (process.platform === 'win32' && backend.pid) {
        spawnSync('taskkill', ['/PID', String(backend.pid), '/T', '/F'], { windowsHide: true, timeout: 5000, stdio: 'ignore' });
      }
      backend.kill();
      exitCode = 1;
      smokeResult({ ok: false, code: 'SHUTDOWN_TIMEOUT' });
      app.exit(1);
    }, 8000).unref();
  });
  app.whenReady().then(run).catch(() => fail('DESKTOP'));
  app.on('will-quit', () => { if (exitCode) process.exitCode = exitCode; });
}
