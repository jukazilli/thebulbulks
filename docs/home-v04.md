# Home v0.4
Jinbbe para agenda, Hevy para execução. Poppins, Lucide React, espaçamentos 4/8/12/16/24/32/48, controles de pelo menos 44 px, 320 px a desktop, safe areas, prefers-reduced-motion. Relógio civil local, calendário semanal, três densidades persistidas por conta, timeline, Livre agora, próximo treino, pendências, detalhes expansíveis, amanhã, Play e retomar. Sem caixa de texto e sem botão Ver fichas. Rotinas na UI; nomes das tools MCP preservados.

## Dados
Ocorrências projetadas da recorrência atual; exceções pontuais opcionais no JSON da rotina (revisão existente). plannedMinutes opcional, sem inventar duração para rotinas importadas. Workout guarda occurrenceKey estável routineId:data-original. UUID determinístico impede duplicação da mesma ocorrência; divergência de conteúdo entre dispositivos retorna conflito e preserva fila. Histórico anterior sem vínculo usa correspondência conservadora por rotina/dia. Dias anteriores sem registro mostram programação atual, não uma reconstrução histórica. Boxer pode ser confirmado explicitamente, sem séries ou duração inventada. A confirmação usa a outbox existente. Reagendamento exige internet; iniciar/registrar/salvar treino e confirmar Boxer funcionam localmente. Não altera tabelas ou rotinas preexistentes na implantação.

## Transições
FLIP de linhas e expansão contextual na agenda; entrada CSS no modo de execução, retorno à Home e retomar. Sem dependência nova. Ainda não é morph compartilhado de todos os elementos; validação visual real mobile é necessária.

## Limites
Sem sincronização da preferência de densidade entre aparelhos; sem calendário histórico versionado; exceções limitadas a 200 por rotina; sem notificação push. MCP preserva ferramentas e formatos atuais. Testes físicos iOS/Android e navegação autenticada pendentes.
