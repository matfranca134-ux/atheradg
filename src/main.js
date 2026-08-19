import { carregarDados, carregarTodasImagens } from "./data/loader.js";
import {
  SOLID_TILES, zonaNoPonto,
  buildOverworld, buildDungeon, buildDungeon2, OVERWORLD_W, OVERWORLD_H, DUNGEON_W, DUNGEON_H,
  DUNGEON2_W, DUNGEON2_H,
  CHESTS_OVERWORLD, NODES_OVERWORLD, NPC_POSICOES, DUNGEON_ENTRANCE, DUNGEON_SPAWN,
  DUNGEON_EXIT_ZONE, CHESTS_DUNGEON, BOSS_TILE,
  DUNGEON2_ENTRANCE, DUNGEON2_SPAWN, DUNGEON2_EXIT_ZONE, CHESTS_DUNGEON2, BOSS_TILE2,
} from "./data/worldMap.js";
import { Renderer } from "./render/Renderer.js";
import { montarCriacaoPersonagem } from "./ui/CharacterCreationUI.js";
import { atualizarHUD, mostrarMensagem, montarInventario, montarMissoes, montarForja, montarDialogo, fecharModal } from "./ui/GameUI.js";
import { iniciarBatalha } from "./ui/BattleUI.js";
import { montarGacha } from "./ui/GachaUI.js";
import { montarArvoreHabilidades } from "./ui/SkillTreeUI.js";
import { mostrarAmeaca } from "./ui/ThreatUI.js";
import { escolhaPendente, aplicarEscolhaArvore } from "./systems/CharacterFactory.js";
import { FLAGS } from "./data/featureFlags.js";
import { sortearEncontroDeLista, deveDispararEncontro } from "./systems/EncounterSystem.js";
import { sortearLoot } from "./systems/InventorySystem.js";
import { marcarExploracao } from "./systems/QuestSystem.js";
import { salvarJogo, carregarJogo, existeSave } from "./systems/SaveSystem.js";
import { iniciarLoginGoogle, processarRetornoLogin, usuarioAtual, sair, salvarNaNuvem, carregarDaNuvem } from "./systems/CloudSave.js";
import { estadoGachaInicial, membrosDoTime, adicionarFragmentos, checarConquistas } from "./systems/GachaSystem.js";
import { FRAGMENTOS } from "./data/economyConfig.js";
import { autoPlayState } from "./systems/AutoPlayState.js";

let usuarioLogado = null;
let intervaloAutoSave = null;

const canvas = document.getElementById("game-canvas");
let renderer, imagens, dados;
let personagem = null;

const mundo = {
  mapaAtual: "overworld",
  grid: null,
  gridDungeon: null,
  player: { x: 6, y: 5, dir: "baixo", frame: 0, ultimoMovimento: 0 },
  chests: [],
  nodes: [],
};

async function boot() {
  processarRetornoLogin();
  dados = await carregarDados();
  imagens = await carregarTodasImagens(dados);
  renderer = new Renderer(canvas, imagens);

  document.getElementById("btn-novo-jogo").onclick = () => iniciarCriacao();
  if (existeSave()) {
    document.getElementById("btn-continuar").classList.remove("hidden");
    document.getElementById("btn-continuar").onclick = () => continuarJogo();
  }

  await atualizarPainelLogin();

  window.addEventListener("keydown", onKeyDown);
  document.querySelectorAll("#hud-buttons button").forEach((b) => {
    b.addEventListener("click", () => onHudAction(b.dataset.action));
  });
  configurarControlesToque();
}

async function atualizarPainelLogin() {
  usuarioLogado = await usuarioAtual();
  const painel = document.getElementById("painel-login");
  if (usuarioLogado) {
    painel.innerHTML = `
      <p style="font-size:0.85em;color:#c8b89a;">Conectado como <b>${usuarioLogado.nome}</b> — seu progresso é salvo automaticamente na nuvem.</p>
      <button id="btn-sair">Sair da conta</button>
    `;
    document.getElementById("btn-sair").onclick = async () => { await sair(); usuarioLogado = null; atualizarPainelLogin(); };

    const dadosNuvem = await carregarDaNuvem();
    if (dadosNuvem) {
      const btnContinuar = document.getElementById("btn-continuar");
      btnContinuar.classList.remove("hidden");
      btnContinuar.textContent = "Continuar Aventura (nuvem)";
      btnContinuar.onclick = () => continuarDaNuvem(dadosNuvem);
    }
  } else {
    painel.innerHTML = `<button id="btn-google" class="primario">Entrar com Google (salvar na nuvem)</button>`;
    document.getElementById("btn-google").onclick = () => iniciarLoginGoogle();
  }
}

function iniciarCriacao() {
  document.getElementById("screen-boot").classList.add("hidden");
  const tela = document.getElementById("screen-criacao");
  tela.classList.remove("hidden");
  montarCriacaoPersonagem(tela, dados, (p) => {
    personagem = p;
    personagem.gacha = estadoGachaInicial();
    tela.classList.add("hidden");
    iniciarMundo();
  });
}

function continuarJogo() {
  const salvo = carregarJogo();
  if (!salvo) return mostrarMensagem("Não foi possível carregar o save.");
  aplicarEstadoSalvo(salvo);
}

function continuarDaNuvem(salvo) {
  aplicarEstadoSalvo(salvo);
}

function aplicarEstadoSalvo(salvo) {
  personagem = salvo.personagem;
  if (!personagem.gacha) personagem.gacha = estadoGachaInicial();
  if (!personagem.arvore) personagem.arvore = { escolhas: [] };
  mundo.mapaAtual = salvo.mundo.mapaAtual;
  mundo.player = salvo.mundo.player;
  mundo.chests = salvo.mundo.chests;
  mundo.nodes = salvo.mundo.nodes;
  mundo.zonaAtualId = salvo.mundo.zonaAtualId || "vila";
  if (salvo.mundo.chestsDungeon) mundo.chestsDungeon = salvo.mundo.chestsDungeon;
  if (salvo.mundo.chestsDungeon2) mundo.chestsDungeon2 = salvo.mundo.chestsDungeon2;
  document.getElementById("screen-boot").classList.add("hidden");
  iniciarMundo(true);
}

function estadoAtualParaSalvar() {
  return {
    personagem,
    mundo: {
      mapaAtual: mundo.mapaAtual, player: mundo.player, chests: mundo.chests, nodes: mundo.nodes,
      zonaAtualId: mundo.zonaAtualId, chestsDungeon: mundo.chestsDungeon, chestsDungeon2: mundo.chestsDungeon2,
    },
  };
}

async function salvarProgresso({ silencioso = false } = {}) {
  const estado = estadoAtualParaSalvar();
  const okLocal = salvarJogo(estado);
  let msg = okLocal ? "Jogo salvo com sucesso!" : "Falha ao salvar localmente.";
  if (usuarioLogado) {
    const r = await salvarNaNuvem(estado);
    msg = r.ok ? "Jogo salvo (local + nuvem)!" : "Salvo localmente, mas falhou ao sincronizar com a nuvem.";
  }
  if (!silencioso) mostrarMensagem(msg);
}

// Registro das masmorras do mundo (permite ter mais de uma sem duplicar
// toda a lógica de transição/objetos/encontros).
const MASMORRAS = {
  dungeon1: {
    build: buildDungeon, entrance: DUNGEON_ENTRANCE, spawn: DUNGEON_SPAWN,
    exitZone: DUNGEON_EXIT_ZONE, chests: CHESTS_DUNGEON, boss: BOSS_TILE,
    gridKey: "gridDungeon", chestsKey: "chestsDungeon", monstros: ["esqueleto", "aranha_gigante"],
  },
  dungeon2: {
    build: buildDungeon2, entrance: DUNGEON2_ENTRANCE, spawn: DUNGEON2_SPAWN,
    exitZone: DUNGEON2_EXIT_ZONE, chests: CHESTS_DUNGEON2, boss: BOSS_TILE2,
    gridKey: "gridDungeon2", chestsKey: "chestsDungeon2",
    monstros: ["gargula", "wyvern", "senhor_da_cinza", "necromante_errante", "troll_das_cavernas", "golem_de_pedra"],
  },
};

function iniciarMundo(jaCarregado = false) {
  mundo.grid = buildOverworld();
  mundo.gridDungeon = buildDungeon();
  mundo.gridDungeon2 = buildDungeon2();
  if (!jaCarregado) {
    mundo.mapaAtual = "overworld";
    mundo.player = { x: 5, y: 5, dir: "baixo", frame: 0, ultimoMovimento: 0 };
    mundo.chests = CHESTS_OVERWORLD.map((c) => ({ ...c }));
    mundo.nodes = NODES_OVERWORLD.map((n) => ({ ...n }));
    mundo.zonaAtualId = "vila";
  } else if (mundo.mapaAtual === "masmorra") {
    mundo.mapaAtual = "dungeon1"; // migração de saves antigos (uma só masmorra)
  }
  document.getElementById("hud").classList.remove("hidden");
  atualizarHUD(personagem);
  requestAnimationFrame(loopRender);

  if (intervaloAutoSave) clearInterval(intervaloAutoSave);
  if (usuarioLogado) {
    intervaloAutoSave = setInterval(() => salvarProgresso({ silencioso: true }), 45000);
  }
}

function gridAtiva() {
  if (mundo.mapaAtual === "overworld") return mundo.grid;
  const masmorra = MASMORRAS[mundo.mapaAtual];
  return masmorra ? mundo[masmorra.gridKey] : mundo.grid;
}

function objetosAtivos() {
  const objetos = [];
  if (mundo.mapaAtual === "overworld") {
    mundo.chests.forEach((c) => objetos.push({ x: c.x, y: c.y, imgKey: c.aberto ? "bau_aberto" : "bau_fechado", ref: c, tipo: "bau" }));
    mundo.nodes.forEach((n) => { if (n.disponivel) objetos.push({ x: n.x, y: n.y, imgKey: `no_${n.tipo}`, ref: n, tipo: "no" }); });
    Object.values(MASMORRAS).forEach((m) => {
      objetos.push({ x: m.entrance.x, y: m.entrance.y, imgKey: "entrada_masmorra", ref: m.entrance, tipo: "entrada" });
    });
  } else {
    const masmorra = MASMORRAS[mundo.mapaAtual];
    if (masmorra) {
      (mundo[masmorra.chestsKey] || (mundo[masmorra.chestsKey] = masmorra.chests.map((c) => ({ ...c })))).forEach((c) =>
        objetos.push({ x: c.x, y: c.y, imgKey: c.aberto ? "bau_aberto" : "bau_fechado", ref: c, tipo: "bau" }));
      const bossMonstro = dados.monsters.find((mm) => mm.id === masmorra.boss.monstroId);
      objetos.push({ x: masmorra.boss.x, y: masmorra.boss.y, imgKey: bossMonstro ? bossMonstro.sprite : "mob_dragao_jovem", ref: masmorra.boss, tipo: "chefe" });
    }
  }
  return objetos;
}

function npcsAtivos() {
  if (mundo.mapaAtual !== "overworld") return [];
  return dados.npcs.map((n) => ({ ...n, x: NPC_POSICOES[n.id].x, y: NPC_POSICOES[n.id].y }));
}

// Suaviza o deslocamento visual do jogador entre tiles (o movimento lógico
// continua "encaixado" no grid, usado por toda a lógica do jogo — isso só
// afeta a posição usada para desenhar, dando uma sensação de deslize em vez
// de um "pulo" seco a cada tile). Teleportes (trocar de mapa, derrota etc.)
// são detectados por uma distância grande e resolvidos instantaneamente,
// sem deslizar pela tela inteira.
function atualizarPosicaoRenderizada() {
  const p = mundo.player;
  if (p.renderX === undefined || p.renderY === undefined) {
    p.renderX = p.x;
    p.renderY = p.y;
    return;
  }
  const distX = p.x - p.renderX;
  const distY = p.y - p.renderY;
  const dist = Math.hypot(distX, distY);
  if (dist > 1.01) {
    p.renderX = p.x;
    p.renderY = p.y;
  } else if (dist > 0.001) {
    p.renderX += distX * 0.35;
    p.renderY += distY * 0.35;
    if (Math.abs(p.x - p.renderX) < 0.02) p.renderX = p.x;
    if (Math.abs(p.y - p.renderY) < 0.02) p.renderY = p.y;
  }
}

function loopRender() {
  const grid = gridAtiva();
  mundo.player.spriteKey = personagem.spriteKey;
  atualizarPosicaoRenderizada();
  renderer.desenhar({
    grid,
    player: { ...mundo.player, x: mundo.player.renderX, y: mundo.player.renderY },
    npcs: npcsAtivos(),
    objetos: objetosAtivos(),
    mostrarPronto: objetoInteragivelProximo() ? "Pressione E para interagir" : null,
  });
  requestAnimationFrame(loopRender);
}

function estaBloqueado(x, y, grid) {
  if (x < 0 || y < 0 || y >= grid.length || x >= grid[0].length) return true;
  return SOLID_TILES.has(grid[y][x]);
}

function podeJogarNoMundo() {
  if (!personagem) return false;
  const modalAberto = !document.getElementById("modal-overlay").classList.contains("hidden");
  if (modalAberto) return false;
  const emBatalha = !document.getElementById("screen-batalha").classList.contains("hidden");
  if (emBatalha) return false;
  return true;
}

function tentarMover(dx, dy) {
  if (!podeJogarNoMundo()) return;
  mover(dx, dy);
}

function tentarInteragir() {
  if (!podeJogarNoMundo()) return;
  interagir();
}

function onKeyDown(e) {
  if (!personagem) return;
  if (e.key === "Escape") { fecharModal(); return; }

  const teclasMovimento = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
  if (teclasMovimento[e.key]) {
    tentarMover(...teclasMovimento[e.key]);
  } else if (e.key.toLowerCase() === "e") {
    tentarInteragir();
  } else if (e.key.toLowerCase() === "i") {
    if (podeJogarNoMundo()) onHudAction("inventario");
  } else if (e.key.toLowerCase() === "m") {
    if (podeJogarNoMundo()) onHudAction("missoes");
  } else if (e.key.toLowerCase() === "f") {
    if (podeJogarNoMundo()) onHudAction("forja");
  } else if (e.key.toLowerCase() === "s") {
    if (podeJogarNoMundo()) onHudAction("salvar");
  } else if (e.key.toLowerCase() === "g") {
    if (podeJogarNoMundo()) onHudAction("gacha");
  } else if (e.key.toLowerCase() === "t") {
    if (podeJogarNoMundo()) onHudAction("arvore");
  } else if (e.key.toLowerCase() === "p") {
    onHudAction("auto");
  }
}

function configurarControlesToque() {
  const ehToque = "ontouchstart" in window || navigator.maxTouchPoints > 0;
  if (ehToque) {
    document.body.classList.add("touch");
    document.getElementById("touch-controls").classList.remove("hidden");
  }

  const direcoes = [
    ["touch-up", 0, -1], ["touch-down", 0, 1], ["touch-left", -1, 0], ["touch-right", 1, 0],
  ];
  direcoes.forEach(([id, dx, dy]) => {
    const btn = document.getElementById(id);
    let intervalo = null;
    const iniciar = (ev) => {
      ev.preventDefault();
      btn.classList.add("pressionado");
      tentarMover(dx, dy);
      clearInterval(intervalo);
      intervalo = setInterval(() => tentarMover(dx, dy), COOLDOWN_MOVIMENTO);
    };
    const parar = (ev) => {
      if (ev) ev.preventDefault();
      clearInterval(intervalo);
      btn.classList.remove("pressionado");
    };
    btn.addEventListener("touchstart", iniciar, { passive: false });
    btn.addEventListener("touchend", parar);
    btn.addEventListener("touchcancel", parar);
    btn.addEventListener("mousedown", iniciar);
    window.addEventListener("mouseup", parar);
  });

  const btnAcao = document.getElementById("touch-acao");
  const acionar = (ev) => {
    ev.preventDefault();
    btnAcao.classList.add("pressionado");
    setTimeout(() => btnAcao.classList.remove("pressionado"), 120);
    tentarInteragir();
  };
  btnAcao.addEventListener("touchstart", acionar, { passive: false });
  btnAcao.addEventListener("mousedown", acionar);
}

const COOLDOWN_MOVIMENTO = 130;
function mover(dx, dy) {
  const agora = Date.now();
  if (agora - mundo.player.ultimoMovimento < COOLDOWN_MOVIMENTO) return;
  const grid = gridAtiva();
  const nx = mundo.player.x + dx;
  const ny = mundo.player.y + dy;
  if (dx < 0) mundo.player.dir = "esquerda";
  else if (dx > 0) mundo.player.dir = "direita";
  else if (dy < 0) mundo.player.dir = "cima";
  else if (dy > 0) mundo.player.dir = "baixo";

  if (estaBloqueado(nx, ny, grid)) return;
  mundo.player.x = nx;
  mundo.player.y = ny;
  mundo.player.ultimoMovimento = agora;
  mundo.player.frame = mundo.player.frame === 1 ? 3 : 1;

  verificarTransicaoMasmorra(nx, ny);
  verificarMudancaDeZona(nx, ny);
  verificarEncontroAleatorio(grid, nx, ny);
}

function verificarMudancaDeZona(x, y) {
  if (mundo.mapaAtual !== "overworld") return;
  const zona = zonaNoPonto(x, y);
  if (zona && zona.id !== mundo.zonaAtualId) {
    mundo.zonaAtualId = zona.id;
    mostrarMensagem(`📍 ${zona.nome}`, 2600);
  }
}

function verificarTransicaoMasmorra(x, y) {
  if (mundo.mapaAtual === "overworld") {
    for (const [id, m] of Object.entries(MASMORRAS)) {
      if (x === m.entrance.x && y === m.entrance.y) {
        mundo.mapaAtual = id;
        mundo.player.x = m.spawn.x;
        mundo.player.y = m.spawn.y;
        marcarExploracao(personagem, "entrada_masmorra");
        mostrarMensagem(id === "dungeon2" ? "Você entra no Covil das Cinzas..." : "Você entra na masmorra antiga...");
        return;
      }
    }
  } else {
    const m = MASMORRAS[mundo.mapaAtual];
    if (m && x >= m.exitZone.x0 && x <= m.exitZone.x1 && y >= m.exitZone.y0 && y <= m.exitZone.y1) {
      mundo.mapaAtual = "overworld";
      mundo.player.x = m.entrance.x - 1;
      mundo.player.y = m.entrance.y;
      mostrarMensagem("Você retorna à superfície.");
    }
  }
}

function verificarEncontroAleatorio(grid, x, y) {
  let idsCandidatos;
  let chance;
  if (mundo.mapaAtual === "overworld") {
    const zona = zonaNoPonto(x, y);
    if (!zona || !zona.monstros.length) return;
    idsCandidatos = zona.monstros;
    chance = 0.045;
  } else {
    const masmorra = MASMORRAS[mundo.mapaAtual];
    if (!masmorra) return;
    idsCandidatos = masmorra.monstros;
    chance = 0.06;
  }
  if (deveDispararEncontro(chance)) {
    const candidatos = idsCandidatos.map((id) => dados.monsters.find((m) => m.id === id)).filter(Boolean);
    const grupo = sortearEncontroDeLista(candidatos);
    if (grupo.length) iniciarEncontroComAmeaca(grupo);
  }
}

// Mostra a classificação de ameaça (Trivial..Mortal) antes de entrar em
// batalha, com opção de evitar o combate. Com FLAGS.ameacaPreCombate
// desligada, pula direto para dispararBatalha — comportamento idêntico ao
// que já existia antes deste sistema.
function iniciarEncontroComAmeaca(monstrosDef) {
  if (!FLAGS.ameacaPreCombate) { dispararBatalha(monstrosDef); return; }
  const time = [personagem, ...membrosDoTime(personagem)];
  mostrarAmeaca(monstrosDef, time, dados, () => dispararBatalha(monstrosDef), () => mostrarMensagem("Você evitou o combate."));
}

function dispararBatalha(monstrosDef) {
  document.getElementById("hud").classList.add("hidden");
  const tela = document.getElementById("screen-batalha");
  const membrosExtras = membrosDoTime(personagem);
  iniciarBatalha(tela, imagens, dados, personagem, membrosExtras, monstrosDef, (resultado) => {
    document.getElementById("hud").classList.remove("hidden");
    atualizarHUD(personagem);
    if (resultado === "derrota") {
      // A aventura nunca termina: o time é resgatado e volta para a vila.
      mundo.mapaAtual = "overworld";
      mundo.player.x = 5; mundo.player.y = 5;
    }
    if (personagem.hp <= 0) personagem.hp = 1;
    if (resultado === "vitoria") autoSalvarSeAutomatico();
  });
}

function objetoInteragivelProximo() {
  const p = mundo.player;
  const perto = (ox, oy) => Math.max(Math.abs(ox - p.x), Math.abs(oy - p.y)) <= 1;
  if (mundo.mapaAtual === "overworld") {
    const bau = mundo.chests.find((c) => !c.aberto && perto(c.x, c.y));
    if (bau) return { tipo: "bau", ref: bau };
    const no = mundo.nodes.find((n) => n.disponivel && perto(n.x, n.y));
    if (no) return { tipo: "no", ref: no };
    const npc = dados.npcs.find((n) => perto(NPC_POSICOES[n.id].x, NPC_POSICOES[n.id].y));
    if (npc) return { tipo: "npc", ref: npc };
  } else {
    const masmorra = MASMORRAS[mundo.mapaAtual];
    if (!masmorra) return null;
    const bau = (mundo[masmorra.chestsKey] || []).find((c) => !c.aberto && perto(c.x, c.y));
    if (bau) return { tipo: "bau", ref: bau };
    if (perto(masmorra.boss.x, masmorra.boss.y)) return { tipo: "chefe", ref: masmorra.boss };
  }
  return null;
}

function interagir() {
  const alvo = objetoInteragivelProximo();
  if (!alvo) return;
  if (alvo.tipo === "bau") {
    alvo.ref.aberto = true;
    const tabela = dados.lootTables[alvo.ref.tier];
    let msgFragmentos = "";
    if (!personagem.locaisExplorados) personagem.locaisExplorados = [];
    if (!personagem.locaisExplorados.includes(alvo.ref.id)) {
      personagem.locaisExplorados.push(alvo.ref.id);
      adicionarFragmentos(personagem, FRAGMENTOS.EXPLORACAO_BAU_RECOMPENSA);
      msgFragmentos = ` (+${FRAGMENTOS.EXPLORACAO_BAU_RECOMPENSA} Fragmentos de Aethra)`;
    }
    if (tabela) {
      const item = sortearLoot(tabela.pool, dados.items.itens);
      if (item) {
        personagem.inventario.push({ ...item, uid: "id_" + Math.random().toString(36).slice(2, 10) });
        mostrarMensagem(`Baú aberto! Você encontrou: ${item.nome}${msgFragmentos}`);
      }
    }
    autoSalvarSeAutomatico();
  } else if (alvo.tipo === "no") {
    const itemMaterial = dados.items.itens.find((i) => i.id === alvo.ref.tipo);
    if (itemMaterial) {
      personagem.inventario.push({ ...itemMaterial, uid: "id_" + Math.random().toString(36).slice(2, 10) });
      mostrarMensagem(`Você coletou: ${itemMaterial.nome}`);
    }
    if (!personagem.locaisExplorados) personagem.locaisExplorados = [];
    if (!personagem.locaisExplorados.includes(alvo.ref.id)) {
      personagem.locaisExplorados.push(alvo.ref.id);
      adicionarFragmentos(personagem, FRAGMENTOS.EXPLORACAO_NO_RECOMPENSA);
    }
    alvo.ref.disponivel = false;
    setTimeout(() => { alvo.ref.disponivel = true; }, 25000);
    autoSalvarSeAutomatico();
  } else if (alvo.tipo === "npc") {
    montarDialogo(alvo.ref, dados, personagem, () => atualizarHUD(personagem));
  } else if (alvo.tipo === "chefe") {
    const def = dados.monsters.find((m) => m.id === alvo.ref.monstroId);
    iniciarEncontroComAmeaca([def]);
  }
}

function onHudAction(action) {
  if (action === "inventario") montarInventario(personagem, () => atualizarHUD(personagem));
  else if (action === "missoes") montarMissoes(personagem, dados);
  else if (action === "forja") montarForja(personagem, dados, () => atualizarHUD(personagem));
  else if (action === "salvar") salvarProgresso();
  else if (action === "gacha") montarGacha(personagem, dados, () => atualizarHUD(personagem));
  else if (action === "arvore") montarArvoreHabilidades(personagem, dados, () => atualizarHUD(personagem));
  else if (action === "auto") alternarModoAutomatico();
}

// --- Modo automático -------------------------------------------------------
// Explora o mapa sozinho, interage com o que encontra (baús, nós, NPCs —
// aceitando/entregando missões automaticamente), entra em batalhas e deixa
// o combate se resolver sozinho (ver BattleUI.js), e nunca trava: mesmo
// numa derrota, o time só volta pra vila e a aventura continua.
let intervaloAuto = null;
let direcaoAuto = null;
let ultimoNpcInteragido = null;

function alternarModoAutomatico() {
  if (!personagem) return;
  autoPlayState.ativo = !autoPlayState.ativo;
  const btn = document.getElementById("btn-auto");
  if (btn) {
    btn.classList.toggle("ativo", autoPlayState.ativo);
    btn.textContent = autoPlayState.ativo ? "⏸ Automático" : "▶ Automático (P)";
  }
  if (autoPlayState.ativo) {
    mostrarMensagem("Modo automático ativado — a aventura continua sozinha.");
    if (!intervaloAuto) intervaloAuto = setInterval(tickAutoPlay, 380);
  } else {
    mostrarMensagem("Modo automático desativado.");
  }
}

function autoSalvarSeAutomatico() {
  if (autoPlayState.ativo && personagem) salvarProgresso({ silencioso: true });
}

function tickAutoPlay() {
  if (!autoPlayState.ativo || !personagem) return;
  const emBatalha = !document.getElementById("screen-batalha").classList.contains("hidden");
  if (emBatalha) return; // a própria batalha se resolve sozinha (ver BattleUI.js)

  const modalAberto = !document.getElementById("modal-overlay").classList.contains("hidden");
  if (modalAberto) {
    const aceitar = document.querySelector(".btn-aceitar");
    if (aceitar) { aceitar.click(); autoSalvarSeAutomatico(); return; }
    const entregar = document.querySelector(".btn-entregar:not([disabled])");
    if (entregar) { entregar.click(); autoSalvarSeAutomatico(); return; }
    const escolha = document.querySelector(".btn-escolha-habilidade");
    if (escolha) { escolha.click(); autoSalvarSeAutomatico(); return; }
    // Tela de ameaça pré-combate: o modo automático sempre luta (nunca
    // evita combate sozinho), senão nunca ganharia XP nem avançaria.
    const lutar = document.querySelector(".btn-lutar");
    if (lutar) { lutar.click(); return; }
    fecharModal();
    return;
  }

  // Escolha de árvore de habilidade pendente: resolve sozinho (escolhe um
  // dos dois ramos ao acaso) para nunca travar o modo automático esperando
  // uma decisão manual.
  const pendente = escolhaPendente(personagem, dados);
  if (pendente) {
    const escolhido = pendente.opcoes[Math.floor(Math.random() * pendente.opcoes.length)];
    const r = aplicarEscolhaArvore(personagem, dados, escolhido.id);
    if (r.ok) {
      atualizarHUD(personagem);
      mostrarMensagem(`🌟 Habilidade escolhida automaticamente: ${escolhido.nome}`);
      autoSalvarSeAutomatico();
    }
    return;
  }

  const alvo = objetoInteragivelProximo();
  if (alvo) {
    // NPCs não desaparecem depois de conversar (diferente de baús/nós), então
    // sem essa trava o modo automático ficaria preso conversando pra sempre
    // com o mesmo NPC em vez de seguir explorando. Só conversa de novo depois
    // de se afastar (o alvo deixa de ser encontrado e a trava é liberada).
    if (alvo.tipo === "npc") {
      if (alvo.ref.id === ultimoNpcInteragido) { autoAndar(); return; }
      ultimoNpcInteragido = alvo.ref.id;
    } else {
      ultimoNpcInteragido = null;
    }
    tentarInteragir();
    return;
  }
  ultimoNpcInteragido = null;
  autoAndar();
}

function autoAndar() {
  const grid = gridAtiva();
  const direcoes = [[0, -1], [0, 1], [-1, 0], [1, 0]];
  if (direcaoAuto) {
    const [dx, dy] = direcaoAuto;
    const nx = mundo.player.x + dx, ny = mundo.player.y + dy;
    if (!estaBloqueado(nx, ny, grid) && Math.random() < 0.75) {
      tentarMover(dx, dy);
      return;
    }
  }
  const opcoes = direcoes.filter(([dx, dy]) => !estaBloqueado(mundo.player.x + dx, mundo.player.y + dy, grid));
  if (!opcoes.length) return;
  direcaoAuto = opcoes[Math.floor(Math.random() * opcoes.length)];
  tentarMover(...direcaoAuto);
}

boot();
