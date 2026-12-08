# Módulo Peso — entrega inicial e próximo passo de notificações

## Ativação em ambiente de teste

1. Aplicar `migrations/weight-tracking.sql` em uma branch de teste do PostgreSQL; não aplicar automaticamente em produção.
2. Executar `npm ci`, `npm test` e `npm run build` com o ambiente configurado.
3. Testar duas contas distintas, registro/edição/exclusão, meta, filtros, pesagem retroativa, menu e layout no iPhone. Confirmar que a timeline e o fluxo de treino permanecem inalterados.
4. A primeira versão exige conexão para acessar ou alterar pesagens. Não replica dados de peso no armazenamento offline de treinos.
5. Dieta é apenas um destino reservado. A preferência de lembrete é persistida, mas não representa uma inscrição Push ativa. A API retorna `pushAvailable: false`.

## Notificações (infraestrutura provisionada; envio ainda desabilitado)

Arquitetura alvo: Cloudflare Worker e Durable Object SQLite por conta, com um alarme para a próxima ocorrência. Reutilizar `lib/weight-recurrence.mjs`, que calcula a próxima ocorrência em UTC a partir do calendário e fuso do usuário. A agenda deve ser reconstruível e versionada, incluindo cancelamentos e alterações, com entregas idempotentes por ocorrência/dispositivo e expiração de notificações antigas.

- API de configuração autenticada pela sessão Neon existente; comunicação servidor-servidor com Worker usando credencial guardada como secret. Não confiar em IDs enviados diretamente pelo cliente. Nenhum cron ou disparo agendado na Vercel.
- Persistir inscrições por conta e instalação; revogar ao sair da conta ou desativar lembretes. Limpar endpoints expirados (404/410). Validar destinos de push e limitar volume.
- Para suprimir alertas de um dia com registro, consultar apenas a existência de pesagem na janela local diretamente no Neon com papel de leitura restrito, sem chamar endpoints da Vercel. Avaliar falhas e evitar duplicidade em retries.
- Configurar chaves VAPID persistentes como secrets; adicionar inscrição Push após ação explícita e handlers `push` e `notificationclick` em `pwa/sw.template.js` sem afetar o cache offline existente. O deep link `/#peso/registrar` já está preparado no frontend. Não incluir peso, identificadores ou outras informações sensíveis no texto exibido.
- Validar PWA instalada no iOS 16.4+, permissão recusada, dispositivo bloqueado, app fechado, duas instalações, troca de conta, mudança de fuso, alteração e desligamento de recorrência, falha temporária e notificação de teste. Só habilitar o envio na UI após configuração e confirmação do Worker.

O banco e a produção da Vercel não foram modificados. Nenhuma credencial está no Git.

### Infraestrutura provisionada — 2026-12-08

Worker: `thebulbulks-notifications`, URL configurada: https://thebulbulks-notifications.aarkivo.workers.dev
- Classe e binding SQLite: `WeightReminder` / `REMINDERS`, migração inicial `v1`. Um alarme por conta, sem Cron.
- Código: `workers/notifications/index.mjs`, `workers/notifications/web-push.mjs`, `lib/weight-recurrence.mjs`. Upload REST multipart com módulos planos: no entrypoint implantado, o import de recorrência aponta para `./weight-recurrence.mjs`.
- Logs/traces ativos, amostragem 0,1. Preview URLs desativadas.
- Secrets `INTERNAL_TOKEN` e `VAPID_PRIVATE_JWK` gerados criptograficamente e instalados na Cloudflare. Nunca incluir em Git, logs ou cliente. Na integração, rotacionar o token e armazenar o mesmo novo valor no servidor da aplicação (não no navegador).
- `PUSH_ENABLED=false`. Antes de habilitar, definir `VAPID_SUBJECT` (contato válido), `NEON_READ_URL` (papel restrito para checagem de existência de registro), configurar inscrição/revogação por dispositivo, integração autenticada de preferências, e validar o fluxo em preview.
- POST `/v1/configure`: {userId, config, subscriptions}; POST `/v1/status` e `/v1/cancel`: {userId}; GET `/v1/public-key`. Todas exigem Bearer token de servidor. GET `/health` retorna apenas estado operacional. GET/POST `/internal/probe` autenticados para testar alarme isolado sem envio.
- A configuração é rejeitada se envio ainda estiver desabilitado ou se a regra de supressão exigir banco ainda não configurado. Não considerar preferências de lembrete do app como notificações ativas.
- Transporte RFC 8291/8292 implementado com Web Crypto, endpoints de push restritos, expirados removidos, tentativas limitadas e proteção contra duplicação de envios aceitos conhecidos. Push não garante entrega exatamente uma vez.
- Service Worker existente recebeu handlers de notificação e deep link, ainda não publicado. O registro de inscrições e a API de integração da aplicação continuam pendentes.
- Verificações no ambiente de execução da ferramenta Cloudflare: round-trip de criptografia/decriptação, assinatura VAPID, rejeição de quatro destinos inseguros, cálculo de próxima ocorrência. Nenhum push enviado. A API confirmou criação, bindings, secrets e subdomínio; a resolução DNS externa falhou no ambiente de teste. Health, autenticação HTTP e alarmes em runtime ainda precisam de teste.
