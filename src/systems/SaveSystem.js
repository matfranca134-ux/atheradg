// Salva e carrega o progresso do jogador no localStorage do navegador.
const SAVE_KEY = "rpg_pt_save_v1";

export function salvarJogo(estado) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(estado));
    return true;
  } catch (e) {
    console.error("Falha ao salvar:", e);
    return false;
  }
}

export function carregarJogo() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (e) {
    console.error("Falha ao carregar:", e);
    return null;
  }
}

export function existeSave() {
  return localStorage.getItem(SAVE_KEY) !== null;
}

export function apagarSave() {
  localStorage.removeItem(SAVE_KEY);
}
