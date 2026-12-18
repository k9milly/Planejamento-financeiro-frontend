# Planejamento Financeiro — Frontend

Interface web do **Planejamento Financeiro**, aplicação de controle financeiro pessoal que substitui uma planilha de Excel de 12 abas por um sistema com cálculos automatizados.

Este repositório contém o **frontend**. O backend (API em FastAPI) está em:
[k9milly/planejamento-financeiro-back](https://github.com/k9milly/planejamento-financeiro-back)

**Stack:** React · TypeScript · TanStack Start · Tailwind CSS · shadcn/ui · React Query · Vitest · Bun

---

## O que a interface oferece

- **Dashboard** com indicadores (saldo total, entradas, saídas e taxa de poupança), gráfico de entradas vs. saídas por mês e gráfico de saídas por categoria.
- **Lançamentos** em tabela estilo planilha, com busca, filtros e modal para inserir e editar.
- **Tabela dinâmica** cruzando categorias e meses, para ver os gastos acumulados.
- **Metas e orçamentos** e **configurações**.
- **Filtro global de período** (mês/ano) que vale para todas as telas.
- Tema escuro em tons de roxo, layout responsivo.

Todos os dados vêm da API real, consumida com React Query.

## Como rodar

Pré-requisito: [Bun](https://bun.sh) e o backend rodando (veja o README do repositório do back).

```sh
git clone https://github.com/k9milly/Planejamento-financeiro-frontend.git
cd Planejamento-financeiro-frontend
cp .env.example .env
bun install
bun run dev
```

A variável `VITE_API_URL` no `.env` aponta para a API. No desenvolvimento local o padrão é `http://localhost:8000`.

## Testes

```sh
bun run test
```

Use `bun run test`, e não `bun test`: sem o `run`, o Bun usa o executor de testes dele em vez do Vitest.

## Estrutura

```
src/
  components/
    finance/   componentes do domínio (cartões, faturas, metas, calendário de vencimentos)
    ui/        componentes base (shadcn/ui)
  hooks/       hooks de dados e de interface
public/        ícones e manifest (PWA)
```

## Sobre o projeto

Projeto pessoal, feito para uso próprio. A interface foi construída com apoio de ferramentas de geração de código e depois revisada e ajustada por mim para se integrar à API.
