// Arquétipos de comportamento dos inimigos: decidem alvo e se um inimigo
// covarde deve hesitar em vez de atacar. Puramente sobre o espaço de ação
// que já existe (ataque básico + fuga individual) — não inventa mecânicas
// novas de combate. Nunca lê nada que o jogador ainda não confirmou: só
// enxerga o estado atual do time (hp/defesa/ataque/atb), igual à IA aleatória
// que já existia.
//
// Arquétipos com comportamento próprio nesta primeira leva: Agressor,
// Caçador, Atirador, Fanático, Comandante, Covarde. Os demais do pedido
// original (Defensor, Controlador, Suporte, Conjurador, Ladrão, Invocador)
// dependem de dar habilidades aos monstros (curar aliado, invocar, roubar
// etc.) e ficam para uma segunda leva — por ora caem no comportamento
// aleatório padrão, idêntico ao que já existia antes deste sistema.

export function escolherAlvoPorArquetipo(timeVivo, arquetipo) {
  if (!timeVivo.length) return null;
  switch (arquetipo) {
    case "agressor":
      return timeVivo.reduce((pior, atual) => (atual.hp < pior.hp ? atual : pior));
    case "cacador":
      return timeVivo.reduce((pior, atual) => (atual.defesa < pior.defesa ? atual : pior));
    case "atirador":
      return timeVivo.reduce((pior, atual) => ((atual.ataque?.dano || 0) > (pior.ataque?.dano || 0) ? atual : pior));
    case "fanatico":
      return timeVivo.reduce((pior, atual) => (atual.hp > pior.hp ? atual : pior));
    case "comandante":
      return timeVivo.reduce((pior, atual) => (atual.atb > pior.atb ? atual : pior));
    case "covarde":
    case "aleatorio":
    default:
      return timeVivo[Math.floor(Math.random() * timeVivo.length)];
  }
}

// Um Covarde hesita (não ataca neste turno) quando algum aliado já morreu
// ou o próprio HP está crítico. Não sai da batalha (evitaria mexer no
// tracking de loot/XP no fim da luta) — só perde a vez, o que já transmite
// bem a ideia de "recuar".
export function deveHesitar(inimigo, todosInimigos, arquetipo) {
  if (arquetipo !== "covarde") return false;
  const aliadoCaiu = todosInimigos.some((i) => i !== inimigo && !i.vivo);
  const hpCritico = inimigo.hp / inimigo.hpMax < 0.3;
  return aliadoCaiu || hpCritico;
}

// Gera a "intenção" mostrada ao jogador antes do inimigo agir — informação
// suficiente para planejar (alvo, tipo, elemento, perigo aproximado), sem
// necessariamente revelar o dano exato.
export function gerarIntencao(inimigo, alvo, arquetipo, dadosBehaviors) {
  const def = (dadosBehaviors && dadosBehaviors[arquetipo]) || dadosBehaviors?.aleatorio;
  const perigo = inimigo.chefe ? "alto" : inimigo.atributos.FOR >= 12 ? "medio" : "baixo";
  return {
    arquetipo,
    arquetipoNome: def?.nome || "Instável",
    alvoNome: alvo ? alvo.nome : null,
    tipo: "ataque",
    elemento: inimigo.elemento || "fisico",
    perigo,
  };
}
