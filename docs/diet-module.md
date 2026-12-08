# Dieta — Fase 1: fundação e diário de refeições

## Implementado
- Navegação Dieta existente agora abre DietScreen; mantém tema, Poppins, ícones Lucide e layout do The Bulbulks.
- Calendário semanal, Bento Grid de calorias/proteínas/refeições, macros adicionais quando completos, detalhes sob demanda e confirmação/desmarcação de refeição planejada.
- Alimentos: cadastrar, buscar, editar e arquivar; unidade base, estado, fonte e nutrientes opcionais.
- Planos: criar, editar publicando uma versão imutável, escolher dias ISO 1–7 e data de vigência, adicionar/remover/reordenar refeições e ingredientes, horário fixo ou flexível. Uma publicação pode substituir o plano nos dias selecionados a partir da data; demais dias conservam a programação existente. Não publicar no passado ou sobre registros concluídos; em colisão de vigência escolher outra data.
- Quantidades e nutrientes são números no JSON, NUMERIC no PostgreSQL; datas DATE; horas TIME(0) com HH:mm:ss no contrato; UUIDs e flags BOOLEAN. NUMERIC retornado pelo driver é normalizado explicitamente. Duração em segundos e formatação HH:mm:ss, dinheiro em centavos, campos especializados preparados para próximos módulos.
- Cálculos de porção com aritmética inteira de milésimos e conversão apenas entre unidades da mesma dimensão. Nutrição desconhecida é null. O plano publicado mantém snapshots dos valores e nomes nutricionais; edições no catálogo não alteram histórico.
- API GET/POST /api/diet autenticada via Neon Auth, validação Zod, consultas com user_id, chaves estrangeiras compostas, transações, proteção contra publicação sobre consumo confirmado e confirmação idempotente.
- Acesso online nesta fase; sem cache de dados pessoais no Service Worker. Nenhuma alteração no Worker de notificações.

## Validação
- Migração 008-diet-foundation.sql aplicada somente no banco de validação bulbulks-v082-named-routines. Tipos conferidos em information_schema.
- Teste SQL sintético com rollback: precisão decimal, snapshot preservado, confirmação sem duplicidade, FK entre contas bloqueada, horário fixo obrigatório. Zero registros sintéticos persistidos.
- A prévia usa variáveis exclusivas de feat/diet-module e o banco de validação. O build executa node --test antes do Next.js.
- Ainda é necessário testar o fluxo autenticado completo em Safari/iPhone, inclusive teclado numérico localizado, calendário, estados de erro, mudança de plano e duas contas. Não tratar compilação como homologação.

## Próximas entregas
1. Registro parcial/avulso e edição somente do dia; metas independentes, receitas, horário relativo a treino e desativação de planos/dias com preservação do histórico.
2. Compras: lista derivada do plano, rendimento cru/preparado, orçamento em centavos, preços estimados e efetivos separados, itens avulsos.
3. Preparos: lotes com DATE/TIME/duração em segundos, tarefas, porções inteiras e rendimentos. Usar controles tipados da fundação.
4. Migração assistida do Minha Dieta V1/V2, preços e checklists históricos. Associar à conta correta explicitamente; não inferir nutrientes inexistentes nem semear planos de outra pessoa. O app antigo continua intacto.
5. Offline com fila e isolamento por conta, testes WebKit/E2E, integração de agenda e eventual IA. Não incluir novos lembretes até validar os fluxos.
