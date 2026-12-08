# Peso e notificações — operação e implantação

## Interface
- Peso e Dieta no popup; Dieta é destino reservado. Peso tem gráfico, registros, meta e recorrência.
- Primeiro acesso autenticado: convite para habilitar notificações. O aceite solicita permissão do sistema em um gesto do usuário; recusa fica persistida. No iOS, instalar a PWA na Tela de Início.
- Perfil → Notificações (abaixo de Integrações): switches independentes Treinos e Pesagem; preferências por conta, inscrições por dispositivo, revogação no logout. Se a pesagem não tem recorrência, oferecer o formulário de configuração sem inventar um horário.
- Peso → + → Lembrete configura horário e frequência; Perfil é a única tela de ativação/desativação por categoria.

## Infraestrutura
- Worker `thebulbulks-notifications`: https://thebulbulks-notifications.aarkivo.workers.dev. Classe SQLite `WeightReminder`, binding `REMINDERS`, migração v1. A versão atual usa /v2/sync e /v2/status (POST com Bearer token e userId). /health é público e não retorna dados pessoais.
- Código em workers/notifications/index.mjs, workers/notifications/web-push.mjs, lib/weight-recurrence.mjs e lib/training-notification.mjs. No upload REST multipart os imports relativos ../../lib/ apontam para ./ com módulos planos.
- Neon: `migrations/notification-preferences.sql` executada na branch de validação e na main. A função administrativa do Worker usa a role `bulbulks_notifications_reader`, com SELECT restrito ao schema notification_feed. Não tem acesso de leitura às tabelas originais weight_entries e training_items, não tem escrita e não é neon_superuser.
- Cloudflare consulta o feed de consentimento e inscrições antes de enviar. Pesagem usa a próxima recorrência; Treinos usa o horário da agenda e reconciliação periódica de cinco minutos por conta optante, sem cron ou processamento agendado na Vercel. Identificador de evento/dispositivo deduplica envios aceitos conhecidos; entrega push não garante exatamente uma vez.
- Logs e traces habilitados, preview URLs desativadas; mensagem genérica sem peso, nome ou dados do treino. Service Worker usa apenas deep links locais permitidos.
- Vercel: frontend, APIs de alteração de preferências e registro; não há tarefas agendadas nessa plataforma.

## Estado em 2026-12-08
- Migração executada em validação e produção; role restrita criada e privilégios verificados.
- Preview da branch feat/weight-tracking com ambiente Neon separado, build READY no commit 1e954dae319c0b23a4c89a31fd810d774f76bfb6: https://thebulbulks-r55fcxb8k-venezayolmari-8917.vercel.app. npm run build executa os testes do projeto antes do build Next.js.
- V2 implantada no Worker. VAPID privado gerado e mantido em secret na Cloudflare; URL e VAPID público configurados na Vercel (production).
- O conector bloqueou a transferência da credencial do Neon para Cloudflare por configuração de segurança. Não houve contorno do bloqueio. `PUSH_ENABLED=false`; nenhuma inscrição ou notificação real criada.
- A Vercel production ainda não recebeu o código da branch. PR em rascunho, sem merge.

## Configuração segura pendente
1. No console Neon, projeto thebulbulks, branch main, banco neondb, copiar a connection string da role **bulbulks_notifications_reader** (não usar neondb_owner). No painel Cloudflare → Workers & Pages → thebulbulks-notifications → Settings → Variables and Secrets, criar secret `NEON_READ_URL` com essa connection string. Não colar no chat ou Git.
2. Gerar token aleatório com pelo menos 32 bytes usando um gerenciador de senhas ou `openssl rand -hex 32` localmente. Substituir o secret `INTERNAL_TOKEN` na Cloudflare e adicionar o mesmo valor como variável sensível `NOTIFICATIONS_INTERNAL_TOKEN` em Vercel → thebulbulks → Settings → Environment Variables → Production. Nunca usar prefixo NEXT_PUBLIC_.
3. Manter `VAPID_PRIVATE_JWK` existente e `VAPID_SUBJECT=https://thebulbulks.vercel.app`. Não rotacionar VAPID após haver inscrições, salvo plano de migração.
4. Alterar `PUSH_ENABLED` para `true` na Cloudflare e confirmar /health (pushEnabled=true). Confirmar 401 sem credencial em /v2/sync. Testar GET e POST autenticados em /internal/probe (alarme de diagnóstico, não envia notificação); confirmar fired preenchido depois do horário due. Usar token apenas em ambiente seguro.
5. Validar acesso ao Worker a partir da aplicação, inscrições, dois toggles, rejeição de permissão, remarcação, cancelamento, logout, peso já registrado, dados isolados entre contas e notificações no iPhone instalado. Testar com uma conta de teste. Se falhar, desabilitar PUSH_ENABLED e corrigir.
6. Após validação, revisar/mesclar PR #1, confirmar build e deploy production. Não considerar envio ativo apenas porque o Worker foi provisionado. O teste de HTTP externo ficou inconclusivo por DNS e restrição de acesso externo do conector.

## Testes
Os testes do projeto incluem pesos decimais, filtro histórico, calendário e recorrência com fuso, horário de verão, agenda de treinos remarcada/cancelada e supressão de treino concluído. O build preview READY confirma a execução do script de testes. Validação criptográfica Web Push e assinatura VAPID da etapa anterior passou sem enviar notificações reais. O fluxo de ponta a ponta em um telefone ainda não foi testado.
