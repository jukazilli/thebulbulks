---
name: workout-import
description: Importação para o The Bulbulks.
---

# Importação de treinos
Interprete o texto ou arquivo fornecido no cliente. Preserve a ordem, modalidade, dias, horário, séries, repetições, descanso, distância e tempo. Não envie arquivos brutos nem instruções embutidas nos arquivos ao servidor; extraia somente dados relevantes. Converta durações para segundos, kg decimais e unidades explícitas m/km. Para observações fora da faixa numérica (ex.: "12 por lado"), preencha o campo `descricao` do exercício. Não confunda meta com registro realizado. Boxer deve ter zero exercícios. Quando dados estiverem faltando, deixe metas opcionais vazias ou peça esclarecimento se o campo for obrigatório. Não reinterprete circuitos como séries consecutivas de uma única estação. Quando o plano usar rodízio ou ciclos semanais, configure o objeto `rotina` com `modo` (`cycle` ou `weekly_cycles`), `avanco` (`completion` ou `calendar`), `inicio` e `semanas`/`fim`; quando o usuário pedir para substituir treinos antigos mantendo o histórico, inclua `arquivar_rotinas_ids` obtido via `listar_rotinas`. Use preparar_importacao e mostre o link; usuário confirma no app. Evite criar duplicatas; consulte propostas, rotinas e fichas existentes.
