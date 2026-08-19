// Tela de batalha ATB: desenha o time (até 3 personagens), inimigos, barras
// de iniciativa, log e ações. Quando mais de um membro do time fica pronto
// ao mesmo tempo, eles entram numa fila e agem um de cada vez.
import { Batalha, criarCombatenteJogador, criarCombatenteInimigo } from "../systems/CombatSystem.js";
import { removerItem, sortearLoot } from "../systems/InventorySystem.js";
import { ganharXP, aplicarCrescimento, cryptoId, escolhaPendente } from "../systems/CharacterFactory.js";
import { registrarAbate } from "../systems/QuestSystem.js";
import { adicionarFragmentos, checarConquistas } from "../systems/GachaSystem.js";
import { FRAGMENTOS } from "../data/economyConfig.js";
import { mostrarMensagem } from "./GameUI.js";
import { autoPlayState } from "../systems/AutoPlayState.js";
import { relacaoElemental, infoElemento } from "../systems/ElementSystem.js";

const TIPOS_OFENSIVOS = ["dano_fisico", "dano_magico", "dano_fisico_des", "dano_ignora_defesa", "debuff_velocidade"];

// `personagem` é sempre o personagem principal (dono do inventário/ouro).
// `membrosExtras` é um array com 0 a 2 personagens obtidos via gacha que
// estão no time ativo (objetos vivos, mutáveis — mudanças de HP/XP feitas
// aqui persistem automaticamente porque são as mesmas referências salvas
// em personagem.gacha.personagensObtidos).
export function iniciarBatalha(screenEl, imagens, dados, personagem, membrosExtras, monstrosDef, onFim) {
  const time = [personagem, ...(membrosExtras || [])].slice(0, 3);
  const combatentesTime = time.map((p) => criarCombatenteJogador(p, dados));
  const inimigos = monstrosDef.map((m, i) => criarCombatenteInimigo(m, i));
  const batalha = new Batalha(combatentesTime, inimigos, dados.elements);

  let pausado = false;
  let intervalId = null;
  let alvoSelecionado = inimigos[0];
  let filaAcao = [];
  let atacanteAtivo = null;
  let ultimoAutoAgendado = null;
  // Efeitos visuais de combate: números de dano/cura flutuantes, flash de
  // acerto e tremor da arena, derivados apenas da diferença de HP entre uma
  // renderização e a próxima — não exigem alterar o fluxo de eventos do
  // CombatSystem.js, então funcionam tanto para ataques do jogador quanto
  // da IA inimiga.
  const hpAnterior = new Map();

  screenEl.classList.remove("hidden");
  screenEl.innerHTML = `
    <div class="batalha-arena" id="arena"></div>
    <div id="batalha-log"></div>
    <div id="batalha-acoes"></div>
  `;
  const arena = screenEl.querySelector("#arena");
  const logEl = screenEl.querySelector("#batalha-log");
  const acoesEl = screenEl.querySelector("#batalha-acoes");

  function imgFor(c) {
    return imagens[c.spriteKey];
  }

  // Prévia elemental: mostra o ícone do elemento do combatente e, para
  // inimigos, se o atacante ativo do momento tem vantagem/resistência
  // contra ele (baseado no elemento da arma equipada — habilidades com
  // elemento próprio podem mudar essa relação na hora de usar).
  function badgeElemento(c) {
    if (!dados.elements || !c.elemento || c.elemento === "fisico") return "";
    const el = infoElemento(c.elemento, dados.elements);
    if (!el) return "";
    let sufixo = "";
    if (!c.isPlayer && atacanteAtivo) {
      const relacao = relacaoElemental(atacanteAtivo.elemento, c.elemento, dados.elements);
      if (relacao === "vantagem") sufixo = " ✅";
      else if (relacao === "resistencia") sufixo = " 🛡️";
    }
    return ` <span class="badge-elemento" title="${el.nome}">${el.icone}${sufixo}</span>`;
  }

  // Camada fixa para os números de dano/cura flutuantes: diferente dos
  // cards dos combatentes (recriados a cada tick do ATB, a cada ~140ms,
  // para animar as barras de iniciativa), essa camada nunca é limpa —
  // senão o número desapareceria junto com o card antigo antes de terminar
  // a animação de subir e sumir.
  let fxLayer = null;
  function garantirFxLayer() {
    if (!fxLayer) {
      fxLayer = document.createElement("div");
      fxLayer.className = "fx-layer";
      arena.appendChild(fxLayer);
    } else {
      arena.appendChild(fxLayer); // reanexa ao final para ficar por cima das colunas recriadas
    }
    return fxLayer;
  }

  function renderArena() {
    arena.querySelectorAll(":scope > .coluna-combatentes").forEach((el) => el.remove());
    const colTime = document.createElement("div");
    colTime.className = "coluna-combatentes";
    colTime.style.display = "flex";
    colTime.style.gap = "10px";
    colTime.style.flexWrap = "wrap";
    const colInimigos = document.createElement("div");
    colInimigos.className = "coluna-combatentes";
    colInimigos.style.display = "flex";
    colInimigos.style.gap = "16px";

    const comEfeito = [];
    combatentesTime.forEach((c) => {
      const r = cardCombatente(c);
      colTime.appendChild(r.div);
      if (r.deltaHp) comEfeito.push(r);
    });
    inimigos.forEach((i) => {
      const r = cardCombatente(i);
      colInimigos.appendChild(r.div);
      if (r.deltaHp) comEfeito.push(r);
    });
    arena.appendChild(colTime);
    arena.appendChild(colInimigos);
    garantirFxLayer();
    comEfeito.forEach(({ div, deltaHp }) => spawnFloatingText(div, deltaHp));
  }

  function cardCombatente(c) {
    const div = document.createElement("div");
    const ehAtivo = atacanteAtivo && c === atacanteAtivo;
    const hpAntes = hpAnterior.has(c) ? hpAnterior.get(c) : c.hp;
    const deltaHp = c.hp - hpAntes;
    hpAnterior.set(c, c.hp);
    div.className = "combatente" + (!c.vivo ? " morto" : "") + (c.atb >= c.atbMax && c.vivo ? " pronto" : "") + (ehAtivo ? " ativo" : "") + (deltaHp < 0 ? " hit-flash" : "");
    const img = imgFor(c);
    const frame = c.isPlayer ? 0 : (Math.floor(Date.now() / 500) % 2) * 64;
    div.innerHTML = `
      <div class="nome-c">${c.nome}${c.chefe ? " 👑" : ""}${ehAtivo ? " ⬅" : ""}${badgeElemento(c)}</div>
      <div class="sprite-wrap"><canvas width="96" height="96" class="sprite-canvas"></canvas></div>
      <div class="barra"><div class="barra-fill hp" style="width:${Math.max(0, (c.hp / c.hpMax) * 100)}%"></div></div>
      <div style="font-size:0.7em">${c.hp}/${c.hpMax} HP</div>
      ${c.isPlayer ? `<div class="barra"><div class="barra-fill mp" style="width:${Math.max(0, (c.mp / c.mpMax) * 100)}%"></div></div>` : ""}
      <div class="atb-barra"><div class="atb-fill" style="width:${Math.min(100, c.atb)}%"></div></div>
      ${!c.isPlayer ? `<button data-id="${c.id}" class="btn-alvo" style="margin-top:4px;font-size:0.7em;padding:3px 6px;">${alvoSelecionado && alvoSelecionado.id === c.id ? "Alvo ✓" : "Selecionar"}</button>` : ""}
    `;
    const canvas = div.querySelector("canvas");
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    if (img) ctx.drawImage(img, frame, 0, 64, 64, 16, 16, 64, 64);
    if (!c.isPlayer) {
      const btn = div.querySelector(".btn-alvo");
      if (btn) btn.onclick = () => { alvoSelecionado = c; renderArena(); };
    }
    if (deltaHp < 0) sacudirArena();
    return { div, deltaHp };
  }

  // Posiciona o número flutuante usando a posição real do card na tela
  // (getBoundingClientRect), então funciona corretamente mesmo com o
  // layout flex/wrap variando conforme o tamanho do time e dos inimigos.
  function spawnFloatingText(cardDiv, deltaHp) {
    const spriteWrap = cardDiv.querySelector(".sprite-wrap");
    if (!spriteWrap || !fxLayer) return;
    const arenaRect = arena.getBoundingClientRect();
    const wrapRect = spriteWrap.getBoundingClientRect();
    const el = document.createElement("div");
    el.className = "dano-flutuante " + (deltaHp < 0 ? "dano" : "cura");
    el.textContent = (deltaHp > 0 ? "+" : "") + deltaHp;
    el.style.left = `${wrapRect.left - arenaRect.left + wrapRect.width / 2}px`;
    el.style.top = `${wrapRect.top - arenaRect.top + wrapRect.height * 0.25}px`;
    fxLayer.appendChild(el);
    setTimeout(() => el.remove(), 900);
  }

  function sacudirArena() {
    arena.classList.remove("shake");
    // força reflow para reiniciar a animação CSS mesmo se já estava tremendo
    void arena.offsetWidth;
    arena.classList.add("shake");
  }

  function renderLog() {
    logEl.innerHTML = batalha.log.map((l) => `<div>${l}</div>`).join("");
    logEl.scrollTop = logEl.scrollHeight;
  }

  function renderAcoes() {
    acoesEl.innerHTML = "";
    if (!atacanteAtivo) {
      acoesEl.innerHTML = "<p style='opacity:0.7'>Aguardando barra de iniciativa...</p>";
      return;
    }
    const jogador = atacanteAtivo;
    if (!alvoSelecionado || !alvoSelecionado.vivo) {
      alvoSelecionado = inimigos.find((i) => i.vivo) || null;
    }

    const nomeAtivo = document.createElement("div");
    nomeAtivo.style.cssText = "width:100%;font-weight:bold;margin-bottom:4px;";
    nomeAtivo.textContent = `Ação de: ${jogador.nome}`;
    acoesEl.appendChild(nomeAtivo);

    const btnAtacar = botao("Atacar", () => resolverTurno(() => batalha.ataqueBasico(jogador, alvoSelecionado)));
    acoesEl.appendChild(btnAtacar);

    jogador.habilidades.forEach((h) => {
      const desabilitado = h.cooldownAtual > 0 || jogador.mp < h.custoMP;
      const btn = botao(`${h.nome}${h.custoMP ? ` (${h.custoMP} MP)` : ""}${h.cooldownAtual > 0 ? ` [${h.cooldownAtual}]` : ""}`,
        () => resolverTurno(() => {
          const alvo = h.tipo === "cura" || h.tipo === "buff_defesa" || h.tipo === "buff_ataque" || h.tipo === "fuga" ? jogador : alvoSelecionado;
          batalha.usarHabilidade(jogador, h, alvo);
        }), desabilitado);
      acoesEl.appendChild(btn);
    });

    if (jogador.racaId === "draconato" && !jogador.sopro_usado) {
      acoesEl.appendChild(botao("Sopro Elemental (área)", () => resolverTurno(() => batalha.usarSoproElemental(jogador))));
    }

    if (jogador === combatentesTime[0]) {
      const itensUsaveis = personagem.inventario.filter((i) => i.tipo === "consumivel");
      if (itensUsaveis.length) {
        const btnItem = botao("Usar Item", () => mostrarSubmenuItens(itensUsaveis));
        acoesEl.appendChild(btnItem);
      }
    }

    acoesEl.appendChild(botao("Defender", () => resolverTurno(() => {
      jogador.statusEffects.push({ tipo: "buff_defesa", duracao: 2, valor: 0.5 });
      batalha.registrar(`${jogador.nome} se prepara para defender.`);
      jogador.primeiroTurno = false;
      jogador.atb = 0;
    })));

    acoesEl.appendChild(botao("Fugir (time todo)", () => resolverTurno(() => batalha.fugir(jogador))));

    // Modo automático: agenda a ação do combatente ativo sozinha, uma única
    // vez por combatente (evita agendar de novo a cada re-render do mesmo turno).
    if (autoPlayState.ativo && ultimoAutoAgendado !== atacanteAtivo) {
      ultimoAutoAgendado = atacanteAtivo;
      const alvoDaVez = atacanteAtivo;
      setTimeout(() => {
        if (autoPlayState.ativo && atacanteAtivo === alvoDaVez) agirAutomaticamente();
      }, 450);
    }
  }

  function escolherAlvoAutomatico() {
    const vivos = inimigos.filter((i) => i.vivo);
    if (!vivos.length) return null;
    return vivos.reduce((menor, atual) => (atual.hp < menor.hp ? atual : menor), vivos[0]);
  }

  function agirAutomaticamente() {
    const jogador = atacanteAtivo;
    if (!jogador) return;
    alvoSelecionado = escolherAlvoAutomatico();

    const curaDisponivel = jogador.habilidades.find((h) => h.tipo === "cura" && h.cooldownAtual === 0 && jogador.mp >= h.custoMP);
    if (jogador.hp / jogador.hpMax < 0.35 && curaDisponivel) {
      resolverTurno(() => batalha.usarHabilidade(jogador, curaDisponivel, jogador));
      return;
    }
    const ofensiva = jogador.habilidades.find((h) => TIPOS_OFENSIVOS.includes(h.tipo) && h.cooldownAtual === 0 && jogador.mp >= h.custoMP);
    if (ofensiva && alvoSelecionado && Math.random() < 0.7) {
      resolverTurno(() => batalha.usarHabilidade(jogador, ofensiva, alvoSelecionado));
      return;
    }
    if (alvoSelecionado) {
      resolverTurno(() => batalha.ataqueBasico(jogador, alvoSelecionado));
    } else {
      resolverTurno(() => batalha.fugir(jogador));
    }
  }

  function mostrarSubmenuItens(itens) {
    acoesEl.innerHTML = "";
    itens.forEach((item) => {
      const btn = botao(item.nome, () => resolverTurno(() => aplicarItemEmBatalha(item)));
      acoesEl.appendChild(btn);
    });
    acoesEl.appendChild(botao("Voltar", renderAcoes));
  }

  function aplicarItemEmBatalha(item) {
    const jogador = atacanteAtivo;
    if (item.curaHP) { jogador.hp = Math.min(jogador.hpMax, jogador.hp + item.curaHP); batalha.registrar(`${jogador.nome} usa ${item.nome} e recupera ${item.curaHP} HP.`); }
    if (item.curaMP) { jogador.mp = Math.min(jogador.mpMax, jogador.mp + item.curaMP); batalha.registrar(`${jogador.nome} usa ${item.nome} e recupera ${item.curaMP} MP.`); }
    if (item.removeStatus) { jogador.statusEffects = []; batalha.registrar(`${jogador.nome} usa ${item.nome} e remove efeitos negativos.`); }
    if (item.danoMagico && alvoSelecionado) {
      let dano = Math.max(1, item.danoMagico - Math.round(batalha.defesaEfetiva(alvoSelecionado) * 0.3));
      batalha.aplicarDano(alvoSelecionado, dano);
      batalha.registrar(`${jogador.nome} usa ${item.nome} causando ${dano} de dano em ${alvoSelecionado.nome}.`);
    }
    if (item.fugaGarantida) { batalha.resultado = "fuga"; batalha.terminada = true; batalha.registrar(`${jogador.nome} usa ${item.nome} e escapa com o time!`); }
    removerItem(personagem, item.uid);
    jogador.primeiroTurno = false;
    jogador.atb = 0;
  }

  function botao(texto, onClick, desabilitado = false) {
    const b = document.createElement("button");
    b.textContent = texto;
    b.disabled = desabilitado;
    b.onclick = onClick;
    return b;
  }

  function resolverTurno(fn) {
    fn();
    batalha.tickCooldowns(atacanteAtivo);
    batalha.aplicarStatusTick(atacanteAtivo);
    filaAcao.shift();
    // Libera o agendamento automático: como há poucos membros no time, o
    // mesmo combatente (mesma referência de objeto) volta a ficar ativo em
    // turnos futuros, e sem isso o agendamento "uma vez por combatente" nunca
    // dispararia de novo para ele.
    ultimoAutoAgendado = null;
    posAcao();
  }

  function posAcao() {
    renderArena();
    renderLog();
    if (batalha.verificarFim()) {
      finalizarBatalha();
      return;
    }
    if (filaAcao.length) {
      pausado = true;
      atacanteAtivo = filaAcao[0];
    } else {
      pausado = false;
      atacanteAtivo = null;
    }
    renderAcoes();
  }

  function loopATB() {
    intervalId = setInterval(() => {
      if (pausado || batalha.terminada) return;
      const prontos = batalha.avancarATB(1.6);
      for (const c of prontos) {
        if (!c.vivo) continue;
        if (c.isPlayer) {
          if (!filaAcao.includes(c)) filaAcao.push(c);
        } else {
          batalha.iaInimigoAgir(c);
          batalha.tickCooldowns(c);
          batalha.aplicarStatusTick(c);
          if (batalha.verificarFim()) break;
        }
      }
      if (filaAcao.length && !pausado) {
        pausado = true;
        atacanteAtivo = filaAcao[0];
      }
      renderArena();
      renderLog();
      if (batalha.terminada) {
        clearInterval(intervalId);
        intervalId = null;
        finalizarBatalha();
        return;
      }
      if (pausado) renderAcoes();
    }, 140);
  }

  function finalizarBatalha() {
    if (intervalId) { clearInterval(intervalId); intervalId = null; }
    time.forEach((membro, i) => {
      const c = combatentesTime[i];
      membro.hp = Math.max(0, Math.min(membro.hpMax, c.hp));
      membro.mp = Math.max(0, Math.min(membro.mpMax, c.mp));
    });

    if (batalha.resultado === "vitoria") {
      let totalXP = 0, totalOuro = 0, totalFragmentos = 0;
      const itensGanhos = [];
      let derrotouChefeMasmorra = false;
      inimigos.forEach((i) => {
        totalXP += i.xp;
        totalOuro += Math.floor(i.ouroMin + Math.random() * (i.ouroMax - i.ouroMin + 1));
        registrarAbate(personagem, i.monstroId);
        if (i.monstroId === "dragao_jovem") derrotouChefeMasmorra = true;
        const tabela = dados.lootTables[i.monstroId];
        if (tabela && Math.random() < tabela.chanceDrop) {
          const item = sortearLoot(tabela.pool, dados.items.itens);
          if (item) itensGanhos.push(item);
        }
        if (personagem.tracoId === "ganancioso" && tabela && Math.random() < 0.5) {
          const item2 = sortearLoot(tabela.pool, dados.items.itens);
          if (item2) itensGanhos.push(item2);
        }
      });
      personagem.ouro += totalOuro;
      itensGanhos.forEach((item) => personagem.inventario.push({ ...item, uid: cryptoId() }));

      time.forEach((membro) => {
        const { subiuNivel } = ganharXP(membro, totalXP);
        subiuNivel.forEach(() => aplicarCrescimento(membro, dados));
      });

      if (derrotouChefeMasmorra) totalFragmentos += FRAGMENTOS.RECOMPENSA_CHEFE_MASMORRA;
      if (Math.random() < FRAGMENTOS.CHANCE_BONUS_EVENTO_POS_BATALHA) {
        totalFragmentos += FRAGMENTOS.BONUS_EVENTO_VALOR;
        batalha.registrar(`Evento especial! +${FRAGMENTOS.BONUS_EVENTO_VALOR} Fragmentos de Aethra.`);
      }
      if (totalFragmentos > 0) adicionarFragmentos(personagem, totalFragmentos);
      checarConquistas(personagem, { venceuBatalha: true, derrotouDragao: derrotouChefeMasmorra, explorouMasmorra: derrotouChefeMasmorra });

      acoesEl.innerHTML = "";
      logEl.innerHTML += `<div><b>VITÓRIA!</b> +${totalXP} XP (todo o time), +${totalOuro} ouro${totalFragmentos ? `, +${totalFragmentos} Fragmentos de Aethra` : ""}${itensGanhos.length ? `, itens: ${itensGanhos.map((i) => i.nome).join(", ")}` : ""}</div>`;
      if (escolhaPendente(personagem, dados)) {
        logEl.innerHTML += `<div>🌟 Nova escolha de habilidade disponível! Abra o menu Habilidades (T).</div>`;
      }
      logEl.scrollTop = logEl.scrollHeight;
      const btn = botao("Continuar", () => { screenEl.classList.add("hidden"); onFim("vitoria"); });
      btn.className = "primario";
      acoesEl.appendChild(btn);
      agendarContinuarAutomatico(btn);
    } else if (batalha.resultado === "fuga") {
      acoesEl.innerHTML = "";
      const btn = botao("Continuar", () => { screenEl.classList.add("hidden"); onFim("fuga"); });
      acoesEl.appendChild(btn);
      agendarContinuarAutomatico(btn);
    } else {
      // Derrota: o time nunca "acaba a aventura" — apenas volta à vila (com
      // HP mínimo e uma pequena perda de ouro) e o jogo continua normalmente,
      // inclusive no modo automático, que segue andando sozinho depois.
      time.forEach((membro) => { membro.hp = Math.max(1, Math.round(membro.hpMax * 0.25)); });
      const ouroPerdido = Math.floor(personagem.ouro * 0.15);
      personagem.ouro -= ouroPerdido;
      acoesEl.innerHTML = "";
      logEl.innerHTML += `<div><b>DERROTA...</b> O time foi resgatado e voltou à vila, perdendo ${ouroPerdido} de ouro.</div>`;
      const btn = botao("Voltar à vila", () => { screenEl.classList.add("hidden"); onFim("derrota"); });
      btn.className = "perigo";
      acoesEl.appendChild(btn);
      agendarContinuarAutomatico(btn);
    }
  }

  function agendarContinuarAutomatico(btn) {
    if (!autoPlayState.ativo) return;
    setTimeout(() => {
      if (autoPlayState.ativo && !screenEl.classList.contains("hidden")) btn.click();
    }, 900);
  }

  renderArena();
  renderLog();
  renderAcoes();
  loopATB();
}
