# Produto e UX

## Objetivo
Registrar treinos e montar fichas com o mínimo de toques. PT-BR. Sem feed social, frases motivacionais, recomendações automáticas ou observações obrigatórias. Identidade própria inspirada nos fluxos do Hevy, sem copiar logotipo ou recursos gráficos.

## Fluxos
```mermaid
flowchart TD
  A[Abrir app] --> B{Sessão válida?}
  B -->|Não| C[Entrar ou criar conta]
  B -->|Sim| D[Hoje]
  C --> D
  D --> E[Treinar]
  D --> H[Histórico]
  D --> P[Perfil]
  E --> F[Fichas por modalidade]
  E --> G[Treino vazio]
  F --> I[Detalhe da ficha]
  F --> J[Nova ficha]
  I --> J2[Editar ficha]
  J --> K[Biblioteca de exercícios]
  J2 --> K
  K --> L[Configurar séries, metas e descanso]
  L --> M[Salvar ficha]
  M --> F
  I --> N[Iniciar treino]
  G --> N
  N --> O[Registrar séries]
  O --> Q[Descanso automático]
  Q --> O
  O --> R[Minimizar]
  R --> D
  D -->|Retomar| O
  O --> S[Finalizar]
  S --> T[Resumo e salvar]
  T --> U{Alterou estrutura da ficha?}
  U -->|Sim| V[Atualizar ficha ou manter original]
  U -->|Não| H
  V --> H
```

## Navegação e posições
| Tela | Topo | Conteúdo | Rodapé |
| --- | --- | --- | --- |
| Hoje | Título Hoje | Agenda por horário e modalidade; iniciar no cartão da sessão | Hoje, Treinar, Histórico, Perfil |
| Treinar | Título Treinar | Treino vazio, Nova ficha, pastas Musculação, HYROX, Cardio e Boxer | Navegação principal |
| Ficha | Voltar à esquerda; menu à direita | Lista de exercícios e metas | Iniciar treino fixo |
| Editor | Cancelar à esquerda; Salvar à direita | Nome, modalidade, exercícios; menu por exercício; + Série abaixo das linhas | + Exercício fixo, sem sobrepor teclado |
| Biblioteca | Voltar, busca | Seleção múltipla e filtros; criar exercício | Adicionar (n) fixo |
| Treino ativo | Minimizar à esquerda; Finalizar à direita; duração, séries e volume quando aplicável | Exercício, descanso, tabela Série / Anterior / métricas / check; + Série | + Exercício ao final da lista; barra de descanso quando ativa |
| Resumo | Voltar à esquerda; Salvar à direita | Duração, séries feitas, métricas aplicáveis | Sem ação duplicada |
| Histórico | Título Histórico | Sessões por data, detalhe de cada sessão | Navegação principal |
| Perfil | Título Perfil | Nome, e-mail, preferências, Sair | Navegação principal |

Menu de exercício: Reordenar, Substituir, Remover. Reordenação também acessível por botões Subir/Descer, sem depender de gesto. Remoção de série acessível pelo número da série. Finalizar abre resumo, não salva imediatamente. Descartar treino exige confirmação. Ao minimizar, manter sessão e mostrar barra Retomar treino acima da navegação. Durante treino ativo ocultar navegação principal. Não iniciar outra sessão sem resolver a ativa.

## Design
Poppins 400/500/600, carregada localmente via next/font ou Fontsource. Fallback system-ui. Título 24/32px, exercício 16/24px, texto 14/22px, secundário 13/20px, input 16/24px, botão 14/20px, cronômetro 28/36px. Números tabulares quando suportados.
Fundo #101114, superfície #1B1E24, campo #24272E, texto #F5F7FA, secundário #B9C0CC, azul de ação #2563EB com branco, link #80B5FF, sucesso #176B46 com branco, borda de controle #778396, foco #FFD166. Contraste WCAG AA como critério de aceite. Ícones com rótulo acessível, sem depender exclusivamente da cor. Alvos de toque 44px; espaçamento 4/8/12/16/24px; respeitar safe area e teclado. Não desabilitar zoom manual. Layout sem rolagem horizontal a partir de 320px; para métricas largas, duas linhas. Evitar cartões excessivos na execução.

## Métricas e entrada
| Tipo | Campos |
| --- | --- |
| Peso e repetições | kg, reps |
| Peso corporal | reps |
| Peso corporal com carga | kg adicionais, reps |
| Assistido | kg de assistência, reps |
| Duração | HH:MM:SS |
| Peso e duração | kg, HH:MM:SS |
| Distância e duração | m ou km, HH:MM:SS |
| Peso e distância | kg, m |
Inputs type=text com inputmode=decimal para kg e distância, numeric para reps e duração. Aceitar ponto/vírgula; validar número não negativo e reps inteiras positivas. Duração em segundos internamente, máscara HH:MM:SS, minutos/segundos 00–59. Permitir apagar e editar sem normalização a cada tecla. Tempo planejado separado do realizado; faixa de reps na ficha e valor inteiro na sessão. Ausente não equivale a zero. Sem zoom automático esperado com fonte 16px; validar em Safari real.
Mostrar somente colunas pertinentes. Prévia de valores anteriores da última sessão concluída do mesmo exercício e usuário. Não marcar série sem métricas válidas; botão de check alterna estado e inicia descanso por exercício. Descanso opcional e desligado em estações que não o exigem; ajuste de 15s e Pular. Persistir prazo absoluto do cronômetro, não contagem em memória.
Volume de carga apenas para exercícios convencionais de kg × reps; não misturar distância, duração ou assistência no total.

## Copy
Entrar, Criar conta, Hoje, Treinar, Histórico, Perfil, Nova ficha, Treino vazio, Iniciar treino, Adicionar exercício, Adicionar série, Descanso, Pular, Finalizar, Salvar, Retomar treino, Descartar treino, Atualizar ficha?, Manter ficha, Sem conexão, Tentar novamente. Sem travessões, texto promocional, emojis ou explicações automáticas. Mensagens de erro específicas e curtas: Informe as repetições. / Confira a duração. / Não foi possível salvar. Não exibir dicas de treino por padrão. Notas apenas se futuramente solicitadas.

## Dados e escopo
Rotina reutilizável e sessão independente com snapshot. Histórico não muda quando ficha muda. Contas isoladas por identidade Neon Auth; validar e autorizar no servidor. Não expor segredos. Salvar rascunho da sessão e retomar após recarregar; indicar falha de sincronização sem perder entrada. Importar fichas individuais de Juliano e Nicolas quando a implementação estiver pronta; Boxer somente como evento de agenda. Sem observações automáticas. PWA e MCP são etapas separadas.

## Aceite
Criar conta, entrar, criar ficha, buscar exercício, mudar ordem, configurar metas e descanso, iniciar, registrar métricas, concluir/desmarcar série, minimizar/retomar, recarregar, finalizar, salvar histórico, editar ficha sem alterar sessão passada, sair e testar isolamento de contas. Testar teclado decimal/numérico e máscara no iPhone e Android, foco, contraste, 320–430px, teclado aberto, áreas seguras, rede interrompida e sessão expirada. Testar HYROX com distância, duração, carga e reps. Validar estados vazios e erros. Não considerar conformidade WCAG integral sem auditoria.

## Referências consultadas
- https://www.hevyapp.com/features/gym-routines/
- https://www.hevyapp.com/features/track-workouts/
- https://www.hevyapp.com/features/how-to-write-sets-and-reps/
- https://www.hevyapp.com/features/workout-rest-timer/
- https://help.hevyapp.com/hc/en-us/articles/33703513582871-Workouts-vs-Routines-in-Hevy-What-They-Mean-and-How-to-Use-Them

As posições, copy, paleta e fluxos de agenda são decisões de produto do The Bulbulks, não afirmações sobre a interface exata do Hevy.
