// Tela de invocação (gacha): puxar personagens, ver coleção e montar o time.
import {
  invocarPermanente, invocarEvento, invocarIniciante, definirTimeAtivo,
  resgatarDesafioDiario, resgatarMissaoSemanal, podeResgatarMissaoSemanal,
  atualizarDesafioDiario, checarConquistas,
} from "../systems/GachaSystem.js";
import { CUSTO_INVOCACAO, CUSTO_PACOTE_10, EVENTO_FEATURED_ID, BANNER_INICIANTE } from "../data/economyConfig.js";
import { RARITY_COLORS, RARITY_LABEL } from "../systems/InventorySystem.js";

const overlay = () => document.getElementById("modal-overlay");
const conteudo = () => document.getElementById("modal-conteudo");

function fecharModal() {
  overlay().classList.add("hidden");
  conteudo().innerHTML = "";
}

function badge(raridade) {
  return `<span class="raridade-badge" style="background:${RARITY_COLORS[raridade]}">${RARITY_LABEL[raridade]}</span>`;
}

export function montarGacha(personagem, dados, onMudar, abaInicial = "invocar") {
  const roster = dados.gachaRoster;
  atualizarDesafioDiario(personagem);
  const g = personagem.gacha;

  overlay().classList.remove("hidden");
  conteudo().innerHTML = `
    <button class="fechar">Fechar (Esc)</button>
    <h2>Invocação — Fragmentos de Aethra: <span id="gacha-saldo">${g.fragmentos}</span></h2>
    <div id="gacha-tabs" style="display:flex;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
      <button data-tab="invocar">Invocar</button>
      <button data-tab="colecao">Coleção (${g.personagensObtidos.length})</button>
      <button data-tab="time">Time</button>
      <button data-tab="recompensas">Recompensas</button>
    </div>
    <div id="gacha-corpo"></div>
  `;
  conteudo().querySelector(".fechar").onclick = fecharModal;
  conteudo().querySelectorAll("#gacha-tabs button").forEach((b) => {
    b.onclick = () => montarGacha(personagem, dados, onMudar, b.dataset.tab);
  });

  const corpo = conteudo().querySelector("#gacha-corpo");
  if (abaInicial === "colecao") renderColecao(corpo, personagem, onMudar, dados);
  else if (abaInicial === "time") renderTime(corpo, personagem, dados, onMudar);
  else if (abaInicial === "recompensas") renderRecompensas(corpo, personagem, dados, onMudar);
  else renderInvocar(corpo, personagem, roster, dados, onMudar);
}

function atualizarSaldo(personagem) {
  const el = document.getElementById("gacha-saldo");
  if (el) el.textContent = personagem.gacha.fragmentos;
}

function renderInvocar(corpo, personagem, roster, dados, onMudar) {
  const g = personagem.gacha;
  const featured = roster.find((p) => p.id === EVENTO_FEATURED_ID);

  corpo.innerHTML = `
    <div class="card" style="flex-direction:column;align-items:flex-start;">
      <div class="nome">Banner Permanente</div>
      <div class="desc">Todos os personagens do roster. Pity: garante Lendário em até 50 invocações (fica mais provável a partir da 40ª).</div>
      <div style="margin-top:6px;display:flex;gap:8px;">
        <button class="btn-puxar" data-banner="permanente" data-qtd="1">Invocar (${CUSTO_INVOCACAO})</button>
        <button class="btn-puxar" data-banner="permanente" data-qtd="10">Invocar x10 (${CUSTO_PACOTE_10})</button>
      </div>
    </div>
    <div class="card" style="flex-direction:column;align-items:flex-start;">
      <div class="nome">Banner de Evento — em destaque: ${featured ? featured.nome : "?"} ${featured ? badge(featured.raridade) : ""}</div>
      <div class="desc">Ao sair um Lendário deste banner, 50% de chance de ser o personagem em destaque. Se perder o 50/50, o próximo Lendário deste banner é garantido ser ele.</div>
      <div style="margin-top:6px;display:flex;gap:8px;">
        <button class="btn-puxar" data-banner="evento" data-qtd="1">Invocar (${CUSTO_INVOCACAO})</button>
        <button class="btn-puxar" data-banner="evento" data-qtd="10">Invocar x10 (${CUSTO_PACOTE_10})</button>
      </div>
    </div>
    ${!g.beginner.concluido ? `
    <div class="card" style="flex-direction:column;align-items:flex-start;">
      <div class="nome">Banner Iniciante — ${g.beginner.pullsUsados}/${BANNER_INICIANTE.TETO_TOTAL} usadas${g.beginner.gratisRestantes > 0 ? ` (${g.beginner.gratisRestantes} grátis!)` : ""}</div>
      <div class="desc">Só para quem está começando: Raro+ garantido até a 10ª, Épico+ até a 20ª, Lendário garantido até a 40ª. Desaparece para sempre depois disso.</div>
      <div style="margin-top:6px;display:flex;gap:8px;">
        <button class="btn-puxar" data-banner="iniciante" data-qtd="1">${g.beginner.gratisRestantes > 0 ? "Invocar (grátis)" : `Invocar (${CUSTO_INVOCACAO})`}</button>
      </div>
    </div>` : ""}
    <div id="gacha-resultado"></div>
  `;

  corpo.querySelectorAll(".btn-puxar").forEach((b) => {
    b.onclick = () => {
      const banner = b.dataset.banner;
      const qtd = Number(b.dataset.qtd);
      const resultados = [];
      for (let i = 0; i < qtd; i++) {
        let r;
        if (banner === "permanente") r = invocarPermanente(personagem, roster);
        else if (banner === "evento") r = invocarEvento(personagem, roster);
        else r = invocarIniciante(personagem, roster);
        if (!r.ok) { resultados.push(r); break; }
        resultados.push(r);
      }
      checarConquistas(personagem, {});
      atualizarSaldo(personagem);
      onMudar();
      renderInvocar(corpo, personagem, roster, dados, onMudar);
      mostrarResultado(corpo, resultados);
    };
  });
}

function mostrarResultado(corpo, resultados) {
  const div = document.getElementById("gacha-resultado");
  if (!div) return;
  const falhas = resultados.filter((r) => !r.ok);
  const sucessos = resultados.filter((r) => r.ok);
  div.innerHTML = `
    <h3>Resultado</h3>
    ${falhas.length ? `<p style="color:#e0574a;">${falhas[0].motivo === "sem_fragmentos" ? "Fragmentos de Aethra insuficientes." : "Este banner já se esgotou para você."}</p>` : ""}
    <div style="display:flex;flex-wrap:wrap;gap:8px;">
      ${sucessos.map((r) => `
        <div class="card" style="flex-direction:column;width:130px;align-items:center;border-color:${RARITY_COLORS[r.raridade]}">
          <div class="nome" style="text-align:center;">${r.def.nome}${r.featured ? " ⭐" : ""}</div>
          ${badge(r.raridade)}
          ${r.duplicata ? `<div class="desc" style="text-align:center;">Duplicata → +${r.fragmentosConvertidos} Fragmentos</div>` : ""}
        </div>`).join("")}
    </div>
  `;
}

function renderColecao(corpo, personagem, onMudar, dados) {
  const g = personagem.gacha;
  if (!g.personagensObtidos.length) {
    corpo.innerHTML = "<p>Você ainda não invocou nenhum personagem. Vá para a aba Invocar!</p>";
    return;
  }
  corpo.innerHTML = `<div style="display:flex;flex-wrap:wrap;gap:8px;"></div>`;
  const grid = corpo.firstElementChild;
  g.personagensObtidos.forEach((p) => {
    const noTime = g.timeAtivo.includes(p.uid);
    const div = document.createElement("div");
    div.className = "card";
    div.style.cssText = `flex-direction:column;width:150px;align-items:center;border-color:${RARITY_COLORS[p.raridade]}`;
    div.innerHTML = `
      <div class="nome" style="text-align:center;">${p.nome}${noTime ? " 🛡️" : ""}</div>
      ${badge(p.raridade)}
      <div class="desc" style="text-align:center;">Nv. ${p.nivel} · ${p.classeId}</div>
      <div class="desc" style="text-align:center;">HP ${p.hp}/${p.hpMax} · MP ${p.mp}/${p.mpMax}</div>
      <div class="desc" style="text-align:center;font-style:italic;">${p.habilidades[0]?.nome || ""}</div>
    `;
    grid.appendChild(div);
  });
}

function renderTime(corpo, personagem, dados, onMudar) {
  const g = personagem.gacha;
  corpo.innerHTML = `
    <p>Seu personagem principal (${personagem.nome}) está sempre no time. Escolha até 2 personagens invocados para completar o time de 3.</p>
    <div style="display:flex;flex-wrap:wrap;gap:8px;"></div>
  `;
  const grid = corpo.lastElementChild;
  if (!g.personagensObtidos.length) {
    grid.innerHTML = "<p>Invoque personagens na aba Invocar para montar seu time.</p>";
    return;
  }
  g.personagensObtidos.forEach((p) => {
    const selecionado = g.timeAtivo.includes(p.uid);
    const div = document.createElement("div");
    div.className = "card";
    div.style.cssText = `flex-direction:column;width:150px;align-items:center;border-color:${RARITY_COLORS[p.raridade]}${selecionado ? ";box-shadow:0 0 0 3px #f5a524" : ""}`;
    div.innerHTML = `
      <div class="nome" style="text-align:center;">${p.nome}</div>
      ${badge(p.raridade)}
      <div class="desc">Nv. ${p.nivel}</div>
      <button class="btn-time" data-uid="${p.uid}" style="margin-top:6px;">${selecionado ? "Remover do time" : "Colocar no time"}</button>
    `;
    div.querySelector(".btn-time").onclick = () => {
      let novoTime = [...g.timeAtivo];
      if (selecionado) novoTime = novoTime.filter((uid) => uid !== p.uid);
      else if (novoTime.length < 2) novoTime.push(p.uid);
      else { alert("O time já tem 2 personagens convocados além do principal. Remova um antes de adicionar outro."); return; }
      definirTimeAtivo(personagem, novoTime);
      onMudar();
      renderTime(corpo, personagem, dados, onMudar);
    };
    grid.appendChild(div);
  });
}

function renderRecompensas(corpo, personagem, dados, onMudar) {
  const g = personagem.gacha;
  const podeSemanal = podeResgatarMissaoSemanal(personagem);
  corpo.innerHTML = `
    <div class="card" style="flex-direction:column;align-items:flex-start;">
      <div class="nome">Desafio Diário — ${g.desafiosDiariosAcumulados} carga(s) acumulada(s)</div>
      <div class="desc">Não precisa jogar todo dia: acumula até ${7} cargas para você resgatar quando quiser.</div>
      <button id="btn-diario" style="margin-top:6px;" ${g.desafiosDiariosAcumulados > 0 ? "" : "disabled"}>Resgatar</button>
    </div>
    <div class="card" style="flex-direction:column;align-items:flex-start;">
      <div class="nome">Missão Semanal</div>
      <div class="desc">Uma grande recompensa de Fragmentos, disponível a cada 7 dias.</div>
      <button id="btn-semanal" style="margin-top:6px;" ${podeSemanal ? "" : "disabled"}>${podeSemanal ? "Resgatar" : "Já resgatada esta semana"}</button>
    </div>
  `;
  corpo.querySelector("#btn-diario").onclick = () => {
    const r = resgatarDesafioDiario(personagem);
    if (r.ok) { atualizarSaldo(personagem); onMudar(); renderRecompensas(corpo, personagem, dados, onMudar); }
  };
  corpo.querySelector("#btn-semanal").onclick = () => {
    const r = resgatarMissaoSemanal(personagem);
    if (r.ok) { atualizarSaldo(personagem); onMudar(); renderRecompensas(corpo, personagem, dados, onMudar); }
  };
}
