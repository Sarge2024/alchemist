# agent-sync — Correções de segurança do Alchymist

Pasta de sincronismo entre o responsável humano (Sergio) e o agente de código.
Plano completo (leitura humana): https://claude.ai/artifact/1k9B1wJQStjqo6L2FUxGkM

## Protocolo do agente (ler antes de qualquer alteração)

1. Leia `00-contexto.md` inteiro e depois `STATUS.md`.
2. Pegue a **primeira tarefa `PENDENTE`** cujas dependências estejam `CONCLUIDA`. Nunca pule a ordem das fases.
3. Marque a tarefa como `EM_ANDAMENTO` no `STATUS.md` antes de começar.
4. Trabalhe numa branch por fase: `fix/fase-N-<nome>` (ex.: `fix/fase-1-admin-auth`).
5. Ao terminar a tarefa:
   - rode `npm run lint` e `npm test -- --run`;
   - marque `CONCLUIDA` no `STATUS.md`;
   - acrescente uma entrada no `LOG.md` (data, ID, arquivos alterados, como validou).
6. Se a tarefa tiver a marca **[HUMANO]**, não execute: prepare o que for possível, marque `AGUARDANDO_HUMANO` e descreva o que falta em `PERGUNTAS.md`.
7. Se tiver dúvida, encontrar algo diferente do descrito ou um teste falhar sem causa clara: pare, registre em `PERGUNTAS.md` e marque `BLOQUEADA`.

## Regras fixas

- Nenhum segredo com prefixo `VITE_`. Nada de chave, token ou senha em código, log, doc ou commit.
- Nunca commitar `.env`, `*-adminsdk-*.json` ou `api/index.js`.
- Toda rota de administração usa `authenticateFirebase` + `requireRole('ADMIN')`.
- Não mudar comportamento fora do escopo da tarefa. Nada de refatoração "de carona".
- O servidor não tem HMR: após mudar `server.ts` ou `src/infra/**`, avise que é preciso reiniciar (`npm run dev:repair`).
- Idioma: código em inglês, comentários, UI e docs em pt-BR.

## Arquivos

| Arquivo | Para quê | Quem escreve |
| --- | --- | --- |
| `00-contexto.md` | Diagnóstico e onde está cada problema | Humano |
| `STATUS.md` | Quadro de tarefas e estados | Agente e humano |
| `fase-0-contencao.md` … `fase-5-consolidacao.md` | Tarefas detalhadas e critérios de aceite | Humano |
| `LOG.md` | Registro do que foi feito | Agente |
| `PERGUNTAS.md` | Dúvidas e bloqueios para o humano | Agente (pergunta) e humano (resposta) |

Estados válidos: `PENDENTE`, `EM_ANDAMENTO`, `CONCLUIDA`, `BLOQUEADA`, `AGUARDANDO_HUMANO`.
