# The Bulbulks PWA v0.3

## Fluxo
```mermaid
flowchart TD
 A[Abrir shell público] --> B{Sessão online válida?}
 B -->|Sim| C[Dados da conta no IndexedDB]
 B -->|Sem rede| D{Modo offline autorizado e vigente?}
 D -->|Sim| C
 D -->|Não| E[Conecte-se]
 B -->|401| F[Entrar novamente]
 C --> G[Retomar ou iniciar treino]
 G --> H[Persistir alterações e cronômetro]
 H --> I[Resumo]
 I --> J[Transação: sessão concluída e outbox]
 J --> K[Histórico local]
 J --> L[Sync Engine]
 L --> M{Sessão e conta válidas?}
 M -->|Não| N[Preservar fila]
 M -->|Sim| O[API idempotente]
 O --> P[Neon]
 P --> Q[Confirmar e remover operação]
```

## Decisões
- Manifest e ícones PNG gerados no build. Worker próprio pequeno com allowlist; não cacheia API, MCP, OAuth ou páginas privadas. Shell estático sem dados do usuário. Instalação precacheia HTML e recursos estáticos referenciados. Atualizações aguardam encerramento dos clientes; sem skipWaiting ou reload forçado.
- IndexedDB (idb) com transações por conta, rascunho, fichas/histórico e outbox. Migra rascunho de localStorage. Controle de stamp evita sobrescrever rascunho concorrente. Salvar treino registra outbox e remove rascunho na mesma transação. UUID estável e repetição idempotente no servidor.
- Offline opt-in em Perfil, dispositivo pessoal, até 7 dias após última sessão verificada. Não armazena senha ou token; dados locais não criptografados em repouso pelo app. Acesso local não é autenticação remota. Logout online desativa grant, limpa cache de fichas e preserva fila/rascunho isolados. O servidor exige sessão e confere a conta esperada em cada pedido do novo cliente.
- Sync ao abrir, retomar e recuperar rede, com tentativas em primeiro plano, backoff e tratamento de 401/403/409/5xx. Não depende de Background Sync nem promete envio com app fechado. Fichas e integrações exigem conexão; alterações feitas no treino offline não modificam a ficha. MCP usa apenas registros confirmados no Neon.
- Cronômetros por timestamps. Sem garantia de áudio com tela bloqueada. IndexedDB pode ser removido pelo sistema; solicitar persistência quando disponível. Sem garantia de retenção se usuário limpar dados ou armazenamento for evacuado.
- Testes de unidade e build obrigatórios. Teste real de login, iOS/Android, instalação, cold start offline, recuperação, concorrência e troca de contas ainda exigidos para release estável.
