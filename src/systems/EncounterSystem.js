// Decide encontros aleatórios ao caminhar em terreno selvagem, e sorteia loot.
export function sortearEncontro(bioma, monstros) {
  const candidatos = monstros.filter((m) => m.bioma.includes(bioma) && !m.chefe);
  if (candidatos.length === 0) return [];
  const qtdInimigos = Math.random() < 0.7 ? 1 : Math.random() < 0.85 ? 2 : 3;
  const grupo = [];
  for (let i = 0; i < qtdInimigos; i++) {
    grupo.push(candidatos[Math.floor(Math.random() * candidatos.length)]);
  }
  return grupo;
}

export function deveDispararEncontro(chancePorPasso = 0.045) {
  return Math.random() < chancePorPasso;
}

// Como sortearEncontro, mas recebe a lista de monstros já filtrada (usado
// pelo sistema de zonas, onde cada zona já define seu próprio pool).
export function sortearEncontroDeLista(candidatos) {
  const vivos = candidatos.filter((m) => !m.chefe);
  if (vivos.length === 0) return [];
  const qtdInimigos = Math.random() < 0.7 ? 1 : Math.random() < 0.85 ? 2 : 3;
  const grupo = [];
  for (let i = 0; i < qtdInimigos; i++) {
    grupo.push(vivos[Math.floor(Math.random() * vivos.length)]);
  }
  return grupo;
}
