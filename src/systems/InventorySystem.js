// Gerencia inventário, equipamento e comércio.
import { cryptoId } from "./CharacterFactory.js";

export const RARITY_COLORS = {
  comum: "#b0b0b0",
  incomum: "#4caf50",
  raro: "#3d8bfd",
  epico: "#a855f7",
  lendario: "#f5a524",
};

export const RARITY_LABEL = {
  comum: "Comum",
  incomum: "Incomum",
  raro: "Raro",
  epico: "Épico",
  lendario: "Lendário",
};

export function adicionarItem(personagem, itemBase, quantidade = 1) {
  for (let i = 0; i < quantidade; i++) {
    personagem.inventario.push({ ...itemBase, uid: cryptoId() });
  }
}

export function removerItem(personagem, uid) {
  const idx = personagem.inventario.findIndex((i) => i.uid === uid);
  if (idx >= 0) return personagem.inventario.splice(idx, 1)[0];
  return null;
}

export function removerPorId(personagem, itemId, quantidade = 1) {
  let restante = quantidade;
  for (let i = personagem.inventario.length - 1; i >= 0 && restante > 0; i--) {
    if (personagem.inventario[i].id === itemId) {
      personagem.inventario.splice(i, 1);
      restante -= 1;
    }
  }
  return restante === 0;
}

export function contarItem(personagem, itemId) {
  return personagem.inventario.filter((i) => i.id === itemId).length;
}

const SLOT_POR_TIPO = { arma: "arma", armadura: null, acessorio: null };

function slotDoItem(item) {
  if (item.tipo === "arma") return "arma";
  if (item.tipo === "armadura") {
    return { peito: "peito", cabeca: "cabeca", pes: "pes", escudo: "escudo" }[item.slot] || null;
  }
  if (item.tipo === "acessorio") {
    return { anel: "anel", amuleto: "amuleto" }[item.slot] || null;
  }
  return null;
}

export function equiparItem(personagem, uid) {
  const item = personagem.inventario.find((i) => i.uid === uid);
  if (!item) return { ok: false, msg: "Item não encontrado." };
  const slot = slotDoItem(item);
  if (!slot) return { ok: false, msg: "Este item não pode ser equipado." };
  const anterior = personagem.equipamento[slot];
  personagem.equipamento[slot] = item;
  removerItem(personagem, uid);
  if (anterior) personagem.inventario.push(anterior);
  return { ok: true };
}

export function desequiparItem(personagem, slot) {
  const item = personagem.equipamento[slot];
  if (!item) return { ok: false };
  personagem.equipamento[slot] = null;
  personagem.inventario.push(item);
  return { ok: true };
}

export function usarConsumivel(personagem, uid) {
  const item = personagem.inventario.find((i) => i.uid === uid);
  if (!item || item.tipo !== "consumivel") return { ok: false, msg: "Não é possível usar este item." };
  let msg = "";
  if (item.curaHP) {
    personagem.hp = Math.min(personagem.hpMax, personagem.hp + item.curaHP);
    msg = `Recuperou ${item.curaHP} de HP.`;
  }
  if (item.curaMP) {
    personagem.mp = Math.min(personagem.mpMax, personagem.mp + item.curaMP);
    msg = `Recuperou ${item.curaMP} de MP.`;
  }
  if (item.removeStatus) {
    personagem.statusEffects = [];
    msg = "Efeitos negativos removidos.";
  }
  removerItem(personagem, uid);
  return { ok: true, msg };
}

export function venderItem(personagem, uid) {
  const item = removerItem(personagem, uid);
  if (!item) return 0;
  const valor = Math.max(1, Math.round((item.valor || 1) * 0.5));
  personagem.ouro += valor;
  return valor;
}

export function comprarItem(personagem, itemBase) {
  if (personagem.ouro < itemBase.valor) return { ok: false, msg: "Ouro insuficiente." };
  personagem.ouro -= itemBase.valor;
  adicionarItem(personagem, itemBase, 1);
  return { ok: true };
}

export function sortearRaridade(raridades, bonusRaroPercent = 0) {
  const pesos = raridades.map((r) => (r.ordem >= 2 ? r.peso * (1 + bonusRaroPercent) : r.peso));
  const total = pesos.reduce((a, b) => a + b, 0);
  let roll = Math.random() * total;
  for (let i = 0; i < raridades.length; i++) {
    if (roll < pesos[i]) return raridades[i].id;
    roll -= pesos[i];
  }
  return raridades[0].id;
}

export function sortearLoot(pool, itemsCatalog) {
  const total = pool.reduce((a, p) => a + p.peso, 0);
  let roll = Math.random() * total;
  for (const p of pool) {
    if (roll < p.peso) return itemsCatalog.find((i) => i.id === p.itemId) || null;
    roll -= p.peso;
  }
  return null;
}
