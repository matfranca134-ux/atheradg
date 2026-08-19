// Estado global (singleton) do modo automático — compartilhado entre
// main.js (exploração/mundo) e BattleUI.js (batalha), já que módulos ES
// exportam a MESMA instância do objeto para todo mundo que os importa.
export const autoPlayState = {
  ativo: false,
};
