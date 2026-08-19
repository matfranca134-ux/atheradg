// Telas de inventário, missões, loja, forja, diálogo e HUD (tudo em DOM/HTML).
import { RARITY_COLORS, RARITY_LABEL, equiparItem, desequiparItem, usarConsumivel, venderItem, comprarItem } from "../systems/InventorySystem.js";
import { receitaDisponivel, craftar } from "../systems/CraftingSystem.js";
import { iniciarMissao, missaoPronta, concluirMissao } from "../systems/QuestSystem.js";
import { ganharXP, aplicarCrescimento, cryptoId, escolhaPendente } from "../systems/CharacterFactory.js";
import { adicionarFragmentos, checarConquistas } from "../systems/GachaSystem.js";

const overlay = () => document.getElementById("modal-overlay");
const conteudo = () => document.getElementById("modal-conteudo");

export function fecharModal() {
  overlay().classList.add("hidden");
  conteudo().innerHTML = "";
}

function abrirModalBase(titulo) {
  overlay().classList.remove("hidden");
  conteudo().innerHTML = `<button class="fechar">Fechar (Esc)</button><h2>${titulo}</h2><div id="modal-corpo"></div>`;
  conteudo().querySelector(".fechar").onclick = fecharModal;
  return conteudo().querySelector("#modal-corpo");
}

export function mostrarMensagem(texto, duracaoMs = 2200) {
  const el = document.getElementById("mensagem-topo");
  el.textContent = texto;
  el.classList.remove("hidden");
  clearTimeout(mostrarMensagem._t);
  mostrarMensagem._t = setTimeout(() => el.classList.add("hidden"), duracaoMs);
}

export function atualizarHUD(personagem) {
  document.getElementById("hud-hp").style.width = `${Math.max(0, (personagem.hp / personagem.hpMax) * 100)}%`;
  document.getElementById("hud-mp").style.width = `${Math.max(0, (personagem.mp / personagem.mpMax) * 100)}%`;
  document.getElementById("hud-xp").style.width = `${Math.max(0, (personagem.xp / personagem.xpProximo) * 100)}%`;
  const fragmentos = personagem.gacha ? personagem.gacha.fragmentos : 0;
  document.getElementById("hud-info").innerHTML =
    `<b>${personagem.nome}</b> - Nv. ${personagem.nivel} ${personagem.classeNome}<br/>HP ${personagem.hp}/${personagem.hpMax} · MP ${personagem.mp}/${personagem.mpMax} · Ouro: ${personagem.ouro} · Fragmentos: ${fragmentos}`;
}

function itemCardHTML(item, extraBotoesHTML = "") {
  const cor = RARITY_COLORS[item.raridade] || "#888";
  return `
    <div class="card">
      <span class="icon-frame" style="border-color:${cor}"><img src="assets/icons/${item.icone}.png" /></span>
      <div class="info">
        <div class="nome">${item.nome} <span class="raridade-badge" style="background:${cor}">${RARITY_LABEL[item.raridade]}</span></div>
        <div class="desc">${item.descricao || ""}</div>
      </div>
      <div>${extraBotoesHTML}</div>
    </div>`;
}

export function montarInventario(personagem, onMudar) {
  const corpo = abrirModalBase("Inventário");
  const equipDiv = document.createElement("div");
  equipDiv.innerHTML = "<h3>Equipado</h3>";
  const slots = ["arma", "peito", "cabeca", "pes", "escudo", "anel", "amuleto"];
  slots.forEach((slot) => {
    const item = personagem.equipamento[slot];
    if (item) {
      const div = document.createElement("div");
      div.innerHTML = itemCardHTML(item, `<button data-slot="${slot}" class="btn-desequipar">Remover</button>`);
      equipDiv.appendChild(div);
    }
  });
  corpo.appendChild(equipDiv);

  const invDiv = document.createElement("div");
  invDiv.innerHTML = "<h3>Mochila</h3>";
  if (personagem.inventario.length === 0) invDiv.innerHTML += "<p>Vazia.</p>";
  personagem.inventario.forEach((item) => {
    let botoes = "";
    if (item.tipo === "arma" || item.tipo === "armadura" || item.tipo === "acessorio") {
      botoes = `<button data-uid="${item.uid}" class="btn-equipar">Equipar</button>`;
    } else if (item.tipo === "consumivel") {
      botoes = `<button data-uid="${item.uid}" class="btn-usar">Usar</button>`;
    }
    botoes += ` <button data-uid="${item.uid}" class="btn-vender">Vender (${Math.max(1, Math.round((item.valor || 1) * 0.5))}o)</button>`;
    const div = document.createElement("div");
    div.innerHTML = itemCardHTML(item, botoes);
    invDiv.appendChild(div);
  });
  corpo.appendChild(invDiv);

  corpo.querySelectorAll(".btn-equipar").forEach((b) => b.onclick = () => {
    equiparItem(personagem, b.dataset.uid);
    onMudar(); montarInventario(personagem, onMudar);
  });
  corpo.querySelectorAll(".btn-desequipar").forEach((b) => b.onclick = () => {
    desequiparItem(personagem, b.dataset.slot);
    onMudar(); montarInventario(personagem, onMudar);
  });
  corpo.querySelectorAll(".btn-usar").forEach((b) => b.onclick = () => {
    const r = usarConsumivel(personagem, b.dataset.uid);
    if (r.msg) mostrarMensagem(r.msg);
    onMudar(); montarInventario(personagem, onMudar);
  });
  corpo.querySelectorAll(".btn-vender").forEach((b) => b.onclick = () => {
    const valor = venderItem(personagem, b.dataset.uid);
    mostrarMensagem(`Vendido por ${valor} de ouro.`);
    onMudar(); montarInventario(personagem, onMudar);
  });
}

export function montarMissoes(personagem, dados) {
  const corpo = abrirModalBase("Missões");
  if (personagem.missoesAtivas.length === 0 && personagem.missoesConcluidas.length === 0) {
    corpo.innerHTML = "<p>Nenhuma missão aceita ainda. Converse com os NPCs da vila!</p>";
    return;
  }
  personagem.missoesAtivas.forEach((m) => {
    const def = dados.quests.find((q) => q.id === m.id);
    const meta = def.quantidade || 1;
    const pronto = missaoPronta(personagem, def);
    const div = document.createElement("div");
    div.className = "card";
    div.innerHTML = `<div class="info"><div class="nome">${def.nome} ${pronto ? "✅" : ""}</div>
      <div class="desc">${def.descricao}</div>
      <div class="desc">Progresso: ${m.progresso}/${meta}</div></div>`;
    corpo.appendChild(div);
  });
  if (personagem.missoesConcluidas.length) {
    const h = document.createElement("h3");
    h.textContent = "Concluídas";
    corpo.appendChild(h);
    personagem.missoesConcluidas.forEach((id) => {
      const def = dados.quests.find((q) => q.id === id);
      const div = document.createElement("div");
      div.className = "card";
      div.innerHTML = `<div class="info"><div class="nome">${def.nome}</div></div>`;
      corpo.appendChild(div);
    });
  }
}

export function montarForja(personagem, dados, onMudar) {
  const corpo = abrirModalBase("Forja & Alquimia");
  if (dados.recipes.length === 0) corpo.innerHTML = "<p>Nenhuma receita conhecida.</p>";
  dados.recipes.forEach((r) => {
    const disponivel = receitaDisponivel(personagem, r);
    const ingredientesTxt = r.ingredientes.map((i) => {
      const item = dados.items.itens.find((x) => x.id === i.itemId);
      return `${item ? item.nome : i.itemId} x${i.quantidade}`;
    }).join(", ");
    const div = document.createElement("div");
    div.className = "card";
    div.innerHTML = `<div class="info"><div class="nome">${r.nome}</div><div class="desc">Requer: ${ingredientesTxt}</div></div>
      <div><button ${disponivel ? "" : "disabled"} data-id="${r.id}" class="btn-craft">Criar</button></div>`;
    corpo.appendChild(div);
  });
  corpo.querySelectorAll(".btn-craft").forEach((b) => b.onclick = () => {
    const receita = dados.recipes.find((r) => r.id === b.dataset.id);
    const res = craftar(personagem, receita, dados.items.itens);
    if (res.ok) mostrarMensagem(`Você criou: ${res.item.nome}!`);
    onMudar(); montarForja(personagem, dados, onMudar);
  });
}

export function montarLoja(personagem, dados, onMudar) {
  const corpo = abrirModalBase(`Mercador — Seu ouro: ${personagem.ouro}`);
  const catalogo = dados.items.itens.filter((i) => i.raridade === "comum" || i.raridade === "incomum").slice(0, 24);
  catalogo.forEach((item) => {
    const div = document.createElement("div");
    div.innerHTML = itemCardHTML(item, `<button data-id="${item.id}" class="btn-comprar">Comprar (${item.valor}o)</button>`);
    corpo.appendChild(div);
  });
  corpo.querySelectorAll(".btn-comprar").forEach((b) => b.onclick = () => {
    const item = dados.items.itens.find((i) => i.id === b.dataset.id);
    const r = comprarItem(personagem, item);
    if (!r.ok) mostrarMensagem(r.msg);
    else mostrarMensagem(`Comprou: ${item.nome}!`);
    onMudar(); montarLoja(personagem, dados, onMudar);
  });
}

export function montarDialogo(npc, dados, personagem, onMudar) {
  const corpo = abrirModalBase(npc.nome);
  const p = document.createElement("p");
  p.textContent = npc.dialogo;
  corpo.appendChild(p);

  if (npc.id === "npc_mercador") {
    const btn = document.createElement("button");
    btn.className = "primario";
    btn.textContent = "Ver itens à venda";
    btn.onclick = () => montarLoja(personagem, dados, onMudar);
    corpo.appendChild(btn);
    return;
  }

  const quests = dados.quests.filter((q) => q.npcId === npc.id);
  quests.forEach((q) => {
    const jaAtiva = personagem.missoesAtivas.some((m) => m.id === q.id);
    const jaConcluida = personagem.missoesConcluidas.includes(q.id);
    const div = document.createElement("div");
    div.className = "card";
    if (jaConcluida) {
      div.innerHTML = `<div class="info"><div class="nome">${q.nome} (concluída)</div></div>`;
    } else if (jaAtiva) {
      const pronto = missaoPronta(personagem, q);
      div.innerHTML = `<div class="info"><div class="nome">${q.nome}</div><div class="desc">${q.descricao}</div></div>
        <div><button ${pronto ? "" : "disabled"} class="btn-entregar" data-id="${q.id}">${pronto ? "Entregar" : "Em progresso"}</button></div>`;
    } else {
      div.innerHTML = `<div class="info"><div class="nome">${q.nome}</div><div class="desc">${q.descricao}</div>
        <div class="desc">Recompensa: ${q.recompensaOuro} ouro, ${q.recompensaXP} XP</div></div>
        <div><button class="btn-aceitar" data-id="${q.id}">Aceitar</button></div>`;
    }
    corpo.appendChild(div);
  });

  corpo.querySelectorAll(".btn-aceitar").forEach((b) => b.onclick = () => {
    const q = dados.quests.find((x) => x.id === b.dataset.id);
    iniciarMissao(personagem, q);
    mostrarMensagem(`Missão aceita: ${q.nome}`);
    montarDialogo(npc, dados, personagem, onMudar);
  });
  corpo.querySelectorAll(".btn-entregar").forEach((b) => b.onclick = () => {
    const q = dados.quests.find((x) => x.id === b.dataset.id);
    const r = concluirMissao(personagem, q, dados.items.itens);
    if (r.ok) {
      if (r.item) {
        personagem.inventario.push({ ...r.item, uid: cryptoId() });
      }
      const { subiuNivel } = ganharXP(personagem, r.xp);
      subiuNivel.forEach(() => aplicarCrescimento(personagem, dados));
      if (r.fragmentos) adicionarFragmentos(personagem, r.fragmentos);
      checarConquistas(personagem, {});
      let msg = `Missão concluída! +${r.ouro} ouro, +${r.xp} XP${r.fragmentos ? `, +${r.fragmentos} Fragmentos de Aethra` : ""}${r.item ? `, item: ${r.item.nome}` : ""}`;
      if (escolhaPendente(personagem, dados)) msg += " · 🌟 Nova escolha de habilidade disponível (T)!";
      mostrarMensagem(msg);
    }
    onMudar();
    montarDialogo(npc, dados, personagem, onMudar);
  });
}
