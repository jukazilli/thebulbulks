# The Bulbulks MCP v0.2

Endpoint: https://thebulbulks.vercel.app/mcp. OAuth 2.1, CIMD, Streamable HTTP. O usuário entra na própria conta, autoriza leitura e opcionalmente propostas. O app verifica token e identidade; a aprovação das propostas exige sessão web e confirmação explícita. Desconectar desativa o acesso MCP em toda a conta; não é revogação de refresh tokens no provedor.

## Fluxo
```mermaid
flowchart TD
 A[ChatGPT] --> B[OAuth Neon Auth]
 B --> C[Permissões no app]
 C --> D[MCP]
 D --> E[Consultar habilidades e fichas]
 E --> F[Preparar proposta]
 F --> G[Revisar no The Bulbulks]
 G --> H{Aprovar?}
 H -->|Sim| I[Importar em transação]
 H -->|Não| J[Recusar]
 I --> K[Fichas e agenda]
 D --> L[Relatório de sessões concluídas]
```

## Ferramentas
listar_habilidades, consultar_habilidade, listar_fichas, consultar_ficha, consultar_agenda, buscar_exercicios, consultar_historico, gerar_relatorio, preparar_fichas, preparar_importacao, consultar_proposta.

As habilidades estão em skills/ e são retornadas pela ferramenta consultar_habilidade. Não são agentes independentes nem uma instalação automática de Skills no ChatGPT. A IA deve interpretar o arquivo no cliente e enviar dados estruturados; não há upload bruto pelo MCP. As propostas expiram em 24 horas; requisições iguais retornam a mesma proposta, evitando repetição acidental. Propostas rejeitadas/expiradas idênticas não são reabertas automaticamente. A aprovação cria fichas novas, não substitui existentes. O histórico permanece intacto.

## Limites
Fase inicial: criação/importação, consulta e relatório básico. Atualizações de fichas via MCP, restauração de versões, perfis de treino, classificação muscular automatizada, circuitos nativos, exportação PDF e UI embutida no ChatGPT não implementados. Versionamento registra a versão inicial das importações. Nenhuma conta ou programação pessoal é criada automaticamente. Data/hora nos relatórios: início inclusivo, fim exclusivo em ISO 8601 com fuso. A duração de sessão e duração de atividade são métricas diferentes; não somar modalidades incompatíveis. Validar a identidade OAuth real, testes de isolamento, revogação e interface mobile antes de uso estável.

## Referências
- https://developers.openai.com/api/docs/guides/custom-mcp-server
- https://developers.openai.com/plugins/build/auth
- https://neon.com/docs/auth/guides/plugins/oauth-provider
