import { Layers } from "lucide-react";
import { toast } from "@/lib/toast";
import { useTrocarEspaco } from "@/hooks/useEspacos";
import type { Usuario } from "@/lib/api-client";
import { sessao } from "@/lib/sessao";
import { Button } from "@/components/ui/button";

const ROTULO_PAPEL = { dono: "Responsável", membro: "Membro" } as const;

/**
 * Tela cheia para quando `espaco_atual_id` é `null` (ADR-15).
 *
 * Existe para impedir um engano específico: sem espaço escolhido, toda
 * listagem de dado financeiro volta vazia e as rotas por ano respondem 404 —
 * exatamente o que o app mostraria para alguém que ainda não cadastrou nada.
 * Mostrar o app vazio aqui faria a pessoa achar que perdeu os dados.
 */
export function EscolherEspaco({ usuario }: { usuario: Usuario }) {
  const trocar = useTrocarEspaco();

  function escolher(espacoId: string) {
    trocar
      .mutateAsync(espacoId)
      .catch((e) => toast.error(e instanceof Error ? e.message : "Não foi possível trocar."));
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <span className="brand-gradient flex size-12 items-center justify-center rounded-2xl text-primary-foreground">
            <Layers size={22} />
          </span>
          <div>
            <h1 className="text-lg font-semibold">Escolha um espaço</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Nenhum espaço está aberto agora — por exemplo, se alguém te removeu do que você estava
              vendo. Seus dados não sumiram: escolha um espaço para continuar.
            </p>
          </div>
        </div>

        <div className="panel space-y-2 p-4">
          {usuario.espacos.map((espaco) => (
            <button
              key={espaco.id}
              type="button"
              disabled={trocar.isPending}
              onClick={() => escolher(espaco.id)}
              className="flex w-full items-center justify-between gap-3 rounded-lg border border-border bg-surface-2 px-4 py-3 text-left text-sm transition-colors hover:bg-accent/40 disabled:opacity-50"
            >
              <span className="min-w-0 truncate font-medium">{espaco.nome}</span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {ROTULO_PAPEL[espaco.papel]}
              </span>
            </button>
          ))}
          {usuario.espacos.length === 0 && (
            <p className="py-2 text-center text-sm text-muted-foreground">
              Você não participa de nenhum espaço no momento.
            </p>
          )}
        </div>

        <div className="mt-4 text-center">
          <Button variant="ghost" size="sm" onClick={() => sessao.expirou()}>
            Sair
          </Button>
        </div>
      </div>
    </div>
  );
}
