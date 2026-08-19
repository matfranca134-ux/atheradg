// Tela de ameaça pré-combate: mostra classificação (Trivial..Mortal),
// quantidade de inimigos, elementos detectados e se há chefe, antes de
// confirmar a entrada em batalha. O jogador pode lutar ou evitar o combate.
import { avaliarEncontro } from "../systems/ThreatSystem.js";
import { fecharModal } from "./GameUI.js";

const overlay = () => document.getElementById("modal-overlay");
const conteudo = () => document.getElementById("modal-conteudo");

export function mostrarAmeaca(monstrosDef, personagens, dados, onLutar, onFugir) {
  const info = avaliarEncontro(personagens, monstrosDef);
  overlay().classList.remove("hidden");
  const elementosHtml = info.elementosDetectados
    .map((elId) => {
      const el = (dados.elements && dados.elements.elementos || []).find((e) => e.id === elId);
      return el ? `<span title="${el.nome}" style="font-size:1.2em;margin-right:4px;">${el.icone}</span>` : "";
    })
    .join("");
  const nomesInimigos = [...new Set(monstrosDef.map((m) => m.nome))].join(", ");

  conteudo().innerHTML = `
    <h2 style="color:${info.ameaca.cor};">${info.ameaca.icone} Ameaça: ${info.ameaca.nome}${info.temChefe ? " · 👑 Chefe" : ""}</h2>
    <div id="modal-corpo">
      <p>${nomesInimigos}</p>
      <p>Inimigos detectados: <b>${info.quantidade}</b></p>
      ${elementosHtml ? `<p>Elementos: ${elementosHtml}</p>` : ""}
      <p style="font-size:0.8em;opacity:0.75">Diferença de nível em relação ao grupo: ${info.ameaca.diferenca > 0 ? "+" : ""}${info.ameaca.diferenca}</p>
      <div style="margin-top:10px;">
        <button class="btn-lutar primario">⚔️ Lutar</button>
        <button class="btn-fugir-ameaca">Evitar o combate</button>
      </div>
    </div>
  `;
  conteudo().querySelector(".btn-lutar").onclick = () => { fecharModal(); onLutar(); };
  conteudo().querySelector(".btn-fugir-ameaca").onclick = () => { fecharModal(); if (onFugir) onFugir(); };
}
