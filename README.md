# Medic AI — frontend

React 19 + TypeScript + Vite. Interface conectada à API `medic-ai-backend`: sessões anônimas por cookie HttpOnly, histórico remoto paginado, biblioteca e chat demonstrativo sem IA.

## Desenvolvimento

Requer Node.js 24 e backend com migrations e seed aplicados.

```sh
npm ci
npm run dev -- --host localhost --port 5173 --strictPort
```

Abra `http://localhost:5173`. O proxy do Vite encaminha `/api` para `http://localhost:3333`, preservando Origin. No backend, configure `FRONTEND_ORIGIN=http://localhost:5173` e inicie a API na porta 3333. Use o mesmo hostname em ambos; não misture localhost e 127.0.0.1. `--strictPort` impede troca silenciosa para uma origem não autorizada.

Produção: sirva os arquivos de `dist` e encaminhe `/api` à API pelo mesmo domínio HTTPS, preservando Origin. O proxy de desenvolvimento não faz parte do build. Configure `FRONTEND_ORIGIN` na API para a origem pública exata. Não há chave de IA nem token de sessão acessível pelo JavaScript.

## Fluxos

- Inicialização cria/retoma sessão e carrega conversas. Falha permite reconectar; 401 limpa os dados inacessíveis e inicia nova sessão, sem reenviar perguntas automaticamente.
- Conversas, mensagens e materiais têm botões para carregar próximas páginas. Carregue as mensagens restantes antes de enviar outra pergunta.
- Perguntas têm até 2.000 caracteres. Envio usa UUID estável por tentativa, reconcilia os IDs do par retornado e renderiza todas as fontes HTTP/HTTPS.
- Falha de rede, timeout, 429, 503 e conflitos transitórios permitem repetição manual com o mesmo texto/UUID. A interface respeita Retry-After; não há laço de retries automáticos. Uma resposta pode ter sido salva mesmo se a rede falhar.
- Após recarregar, abra a conversa e use “Verificar ou repetir resposta” nas respostas pending/failed. O clientMessageId vem do histórico do servidor. Tentativas que nunca chegaram ao servidor não são recuperadas após recarregar.
- Exclusões individuais e do histórico exigem confirmação e só atualizam a interface após sucesso da API.
- Biblioteca busca no servidor, cancela consultas substituídas e só mostra materiais publicados/revisados. Seed em rascunho resulta em estado vazio.
- O histórico legado em `medic-ai:conversations:v1` permanece intocado. Nenhum histórico ou token novo é salvo em localStorage. A importação do legado não está disponível; uma futura importação deverá ser opt-in.

## Verificação

```sh
npm test
npm run build
```

Os testes do serviço cobrem cookies/JSON, paginação, repetição após perda de resposta, códigos/Retry-After, timeout, busca, reconciliação e URLs. Testes de navegador precisam do backend e de banco isolado; os resultados executados nesta entrega estão no TASKS.md do backend.

Para repetir a validação de navegador, com backend e Vite rodando e usando **banco exclusivo de testes**:

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node tests/browser.mjs
```

`FRONTEND_URL` permite selecionar outra URL local. `CHROME_PATH` seleciona um Chromium já instalado; `PLAYWRIGHT_MODULE` permite usar um módulo Playwright externo. A suíte cria sessões e apaga apenas o histórico que criou, testa perda de resposta após gravação real e depois usa fixtures sintéticas em viewport de 390 × 844 para paginação/fontes/erros. Não aponte a suíte para ambientes com dados reais.
