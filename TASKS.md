# Desenvolvimento do frontend Medic AI

## MVP inicial

Fundação React/TypeScript/Vite, identidade visual, assistente simulado e biblioteca local concluídos no MVP inicial. A integração abaixo substitui a simulação e o armazenamento local por dados da API.

## Integração com o backend — 04/12/2026

- [x] B30 — Serviço HTTP com credentials include, sessão por cookie, histórico e mensagens paginados, IDs do servidor e tratamento de 401.
- [x] B31 — Temas e busca/biblioteca paginada da API; múltiplas fontes por resposta e estado de biblioteca ainda vazia.
- [x] B32 — Falhas de rede/timeout, retry manual com mesmo clientMessageId, Retry-After, pending/failed e exclusões remotas com confirmação.
- [x] B33 — Textos sobre servidor, sessão e demonstração sem IA; fluxo no navegador; legado local preservado sem importação automática.

Validação: build e 8 testes do serviço aprovados. Chromium headless com API e PostgreSQL 18 isolado: sessão/cookie HttpOnly, 4 temas, envio, resposta perdida após conclusão no servidor, replay sem duplicatas, reload, 401, biblioteca vazia/busca e exclusões. Fixtures sintéticas em viewport mobile: paginação de conversas/mensagens/materiais, múltiplas fontes, 429/Retry-After, retomada de pending/failed, falha de exclusão sem perda visual e ausência de overflow horizontal.

A validação mobile foi automatizada, sem revisão visual manual. Conteúdo de teste não foi publicado. A importação de histórico legado não está implementada; uma futura importação deverá exigir opt-in. As dependências não foram alteradas nesta entrega.

## Próximas etapas

- [ ] Revisão editorial e integração de IA fundamentada (B34–B37 no backend).
- [ ] Definir hospedagem/proxy HTTPS, privacidade, retenção de backups e operação antes da publicação (B38–B41).
- [ ] Revisão visual manual em desktop e mobile.


## Continuação — Gemini experimental

- [x] Consultar capacidades públicas antes de criar/retomar a sessão.
- [x] Identificar demonstration/grounded-experimental nos textos e informar envio ao Gemini.
- [x] Testar contrato de capacidades e modo experimental com fixtures e API real/base vazia.

Validação: 9 testes do serviço e build aprovados; regressão demonstrativa e fixtures mobile, mais cenário experimental de insuficiência/escopo. Nenhuma chamada ao Gemini real; liberação e revisão permanecem em B34/B37 do backend.
