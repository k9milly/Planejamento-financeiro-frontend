import { useState } from "react";
import { Download, Trash2, Users } from "lucide-react";
import { toast } from "@/lib/toast";
import { ConfirmarExclusao } from "@/components/finance/ConfirmarExclusao";
import {
  useExportarEspaco,
  useMembrosEspaco,
  useRemoverMembroEspaco,
  useRenomearEspaco,
} from "@/hooks/useEspacos";
import { useUsuario } from "@/hooks/useUsuario";
import type { EspacoDoUsuario, MembroEspaco } from "@/lib/api-client";
import { formatDate, hojeLocal } from "@/lib/finance-data";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const ROTULO_PAPEL = { dono: "Responsável", membro: "Membro" } as const;

/** Salva `dados` como um arquivo `.json` no aparelho. */
function baixarJson(nomeArquivo: string, dados: unknown) {
  const blob = new Blob([JSON.stringify(dados, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = nomeArquivo;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/**
 * Configurações → Espaço (ADR-15): o espaço financeiro que está aberto agora,
 * quem participa dele, e a exportação dos dados.
 *
 * Dono e membro veem os mesmos dados financeiros; a diferença é só
 * administrativa — renomear e remover alguém é do dono.
 */
export function EspacoSection() {
  const { data: usuario } = useUsuario();
  const espaco = usuario?.espacos.find((e) => e.id === usuario.espacoAtualId);

  return (
    <section className="panel p-5 lg:col-span-2">
      <header className="mb-4 flex items-center gap-2">
        <Users size={18} className="text-primary" />
        <h2 className="text-base font-semibold">Espaço</h2>
      </header>

      {!usuario || !espaco ? (
        <p className="text-sm text-muted-foreground">Carregando…</p>
      ) : (
        // `key` reinicia o campo de nome ao trocar de espaço, sem efeito de sincronização.
        <EspacoConteudo key={espaco.id} espaco={espaco} meuId={usuario.id} />
      )}
    </section>
  );
}

function EspacoConteudo({ espaco, meuId }: { espaco: EspacoDoUsuario; meuId: string }) {
  const souDono = espaco.papel === "dono";
  const { data: membros, isLoading, isError, error, refetch } = useMembrosEspaco(espaco.id);
  const renomear = useRenomearEspaco(espaco.id);
  const remover = useRemoverMembroEspaco(espaco.id);
  const exportar = useExportarEspaco();

  const [nome, setNome] = useState(espaco.nome);
  const [removendo, setRemovendo] = useState<MembroEspaco | null>(null);

  const nomeLimpo = nome.trim();
  const nomeMudou = nomeLimpo !== "" && nomeLimpo !== espaco.nome;

  function salvarNome() {
    if (!nomeMudou) return;
    renomear
      .mutateAsync(nomeLimpo)
      .then(() => toast.success("Nome do espaço atualizado."))
      .catch((e) => toast.error(e instanceof Error ? e.message : "Não foi possível renomear."));
  }

  function confirmarRemocao() {
    if (!removendo) return;
    remover
      .mutateAsync(removendo.usuarioId)
      .then(() => {
        toast.success("Pessoa removida do espaço.");
        setRemovendo(null);
      })
      .catch((e) => toast.error(e instanceof Error ? e.message : "Não foi possível remover."));
  }

  function baixarExportacao() {
    exportar
      .mutateAsync(espaco.id)
      .then((dados) => {
        baixarJson(`espaco-${espaco.id}-${hojeLocal()}.json`, dados);
        toast.success("Exportação pronta — o arquivo foi baixado.");
      })
      .catch((e) => toast.error(e instanceof Error ? e.message : "Não foi possível exportar."));
  }

  return (
    <div className="grid gap-5">
      <div className="grid gap-2">
        <Label htmlFor="espaco-nome">Nome do espaço</Label>
        <div className="flex gap-2">
          <Input
            id="espaco-nome"
            value={nome}
            readOnly={!souDono}
            disabled={!souDono}
            onChange={(e) => setNome(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && salvarNome()}
          />
          {souDono && (
            <Button onClick={salvarNome} disabled={!nomeMudou || renomear.isPending}>
              Salvar
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          {souDono
            ? "Você é responsável por este espaço: só você renomeia e remove pessoas."
            : "Você é membro deste espaço: vê os mesmos dados, mas só quem é responsável renomeia e remove pessoas."}
        </p>
      </div>

      <div>
        <h3 className="mb-2 text-sm font-medium">Quem participa</h3>
        {isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
        {isError && (
          <div className="flex items-center justify-between gap-3 text-sm">
            <p className="text-expense">
              {error instanceof Error ? error.message : "Não foi possível carregar os membros."}
            </p>
            <Button variant="ghost" size="sm" onClick={() => refetch()}>
              Tentar de novo
            </Button>
          </div>
        )}
        <ul className="divide-y divide-border">
          {(membros ?? []).map((m) => (
            <li key={m.usuarioId} className="flex items-center gap-3 py-2.5 text-sm">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">
                  {m.nome ?? m.email}
                  {m.usuarioId === meuId && (
                    <span className="ml-2 text-xs font-normal text-muted-foreground">(você)</span>
                  )}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {m.nome ? `${m.email} • ` : ""}desde {formatDate(m.entrouEm.slice(0, 10))}
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-surface-2 px-2.5 py-1 text-xs text-muted-foreground">
                {ROTULO_PAPEL[m.papel]}
              </span>
              {souDono && m.usuarioId !== meuId && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Remover ${m.nome ?? m.email} do espaço`}
                  onClick={() => setRemovendo(m)}
                >
                  <Trash2 size={16} className="text-expense" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        <p className="min-w-0 flex-1 text-xs text-muted-foreground">
          Baixe uma cópia de tudo o que existe neste espaço — lançamentos, contas, metas e o resto —
          em um arquivo JSON.
        </p>
        <Button
          variant="outline"
          size="sm"
          className="gap-2"
          onClick={baixarExportacao}
          disabled={exportar.isPending}
        >
          <Download size={14} /> {exportar.isPending ? "Preparando…" : "Exportar meus dados"}
        </Button>
      </div>

      <ConfirmarExclusao
        aberto={removendo !== null}
        aoFechar={() => setRemovendo(null)}
        titulo="Remover pessoa do espaço?"
        rotuloConfirmar="Remover"
        rotuloPendente="Removendo…"
        confirmando={remover.isPending}
        aoConfirmar={confirmarRemocao}
      >
        {removendo && (
          <>
            <p>
              <strong>{removendo.nome ?? removendo.email}</strong>
              {removendo.nome ? ` (${removendo.email})` : ""}
            </p>
            <p>
              A conta da pessoa continua existindo — ela só perde o acesso a este espaço e aos dados
              dele. Se estiver com este espaço aberto, vai precisar escolher outro.
            </p>
          </>
        )}
      </ConfirmarExclusao>
    </div>
  );
}
