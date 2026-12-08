# Módulo Peso — entrega inicial e próximo passo de notificações

## Ativação em ambiente de teste

1. Aplicar `migrations/weight-tracking.sql` em uma branch de teste do PostgreSQL; não aplicar automaticamente em produção.
2. Executar `npm ci`, `npm test` e `npm run build` com o ambiente configurado.
3. Testar duas contas distintas, registro/edição/exclusão, meta, filtros, pesagem retroativa, menu e layout no iPhone. Confirmar que a timeline e o fluxo de treino permanecem inalterados.
4. A primeira versão exige conexão para acessar ou alterar pesagens. Não replica dados de peso no armazenamento offline de treinos.
5. Dieta é apenas um destino reservado. A preferência de lembrete é persistida, mas não representa uma inscrição Push ativa. A API retorna `pushAvailable: false`.

## Notificações (próxima fase; não provisionadas)

Arquitetura alvo: Cloudflare Worker e Durable Object SQLite por conta, com um alarme para a próxima ocorrência. Reutilizar `lib/weight-recurrence.mjs`, que calcula a próxima ocorrência em UTC a partir do calendário e fuso do usuário. A agenda deve ser reconstruível e versionada, incluindo cancelamentos e alterações, com entregas idempotentes por ocorrência/dispositivo e expiração de notificações antigas.

- API de configuração autenticada pela sessão Neon existente; comunicação servidor-servidor com Worker usando credencial guardada como secret. Não confiar em IDs enviados diretamente pelo cliente. Nenhum cron ou disparo agendado na Vercel.
- Persistir inscrições por conta e instalação; revogar ao sair da conta ou desativar lembretes. Limpar endpoints expirados (404/410). Validar destinos de push e limitar volume.
- Para suprimir alertas de um dia com registro, consultar apenas a existência de pesagem na janela local diretamente no Neon com papel de leitura restrito, sem chamar endpoints da Vercel. Avaliar falhas e evitar duplicidade em retries.
- Configurar chaves VAPID persistentes como secrets; adicionar inscrição Push após ação explícita e handlers `push` e `notificationclick` em `pwa/sw.template.js` sem afetar o cache offline existente. O deep link `/#peso/registrar` já está preparado no frontend. Não incluir peso, identificadores ou outras informações sensíveis no texto exibido.
- Validar PWA instalada no iOS 16.4+, permissão recusada, dispositivo bloqueado, app fechado, duas instalações, troca de conta, mudança de fuso, alteração e desligamento de recorrência, falha temporária e notificação de teste. Só habilitar o envio na UI após configuração e confirmação do Worker.

Não há credenciais ou infraestrutura Cloudflare neste commit. O banco e a produção não foram modificados.
