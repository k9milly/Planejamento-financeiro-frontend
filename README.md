# Amethysgit fetchgit fetcht Finance

Interface de planejamento financeiro pessoal, estilo dashboard/SaaS, integrada a um backend real (FastAPI).

- Tema: Dark Mode em tons de roxo escuro (Deep Purple/Dark Violet), com destaques em verde (entradas) e vermelho/rosa (saídas).
- Estilo do layout: limpo, fluido e responsivo.

Estrutura principal:

1. **Header/Sidebar** — navegação entre Dashboard, Lançamentos, Tabela Dinâmica, Metas & Orçamentos, Configurações, e um filtro de período global (Mês/Ano).
2. **Dashboard** — cards de KPI (Saldo Total, Entradas, Saídas, Taxa de Poupança), gráfico de Entradas vs Saídas ao longo dos meses e gráfico de Saídas por Categoria.
3. **Lançamentos** — tabela estilo planilha (Data, Descrição, Categoria, Valor, Tipo, Forma de Pagamento) com busca, filtros e modal de inserção/edição.
4. **Tabela Dinâmica** — Categorias x Meses para análise acumulada de gastos.

Componentes em React (TanStack Start) com Tailwind CSS e Lucide Icons; estado de servidor via React Query, consumindo a API real.

## Development

Este projeto usa [Bun](https://bun.sh).

```sh
git clone <this-repository-url>
cd <repository-name>
bun install
bun run dev
```

## Testes

Os testes usam [Vitest](https://vitest.dev) (ver `docs/adr/ADR-20` no repositório do back).
Para rodar todos, uma vez:

```sh
bun run test
```

Use `bun run test`, **não** `bun test`: sem o `run`, o Bun usa o executor de testes dele, não o
Vitest. (`npm test` também funciona.) A saída termina com algo como `Tests  63 passed (63)`. Se
algum falhar, o nome do teste e o que era esperado aparecem em vermelho.

Dois tipos de teste hoje:

- **Contrato com a API** (`src/lib/api-client.contrato.test.ts`): confere que cada endereço que o
  `api-client` chama existe no backend. Compara com `src/lib/contrato/openapi.json`, uma cópia da
  lista de rotas que o backend publica. Quando o backend mudar o contrato, baixe o arquivo de
  novo (`https://planejamento-financeiro.fly.dev/openapi.json`), troque a cópia e rode os testes:
  o que quebrou aparece na hora.
- **Telas** (`src/components/finance/*.test.tsx`): desenham o componente num "navegador de
  mentira" e conferem o que aparece. Cada um protege um defeito que já aconteceu.

A configuração mora em `vitest.config.ts`, separada do `vite.config.ts` (que é gerenciado pela
Lovable e não deve ser editado à mão).
