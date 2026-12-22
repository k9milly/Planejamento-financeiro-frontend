import { toast } from "@/lib/toast";
import { useTrocarEspaco } from "@/hooks/useEspacos";
import { useUsuario } from "@/hooks/useUsuario";

/**
 * Troca o espaço financeiro em uso (ADR-15). Só aparece para quem participa
 * de mais de um — a maioria terá só o próprio espaço, e um seletor com uma
 * única opção só ocuparia lugar.
 *
 * A troca recarrega todo dado financeiro (ver `useTrocarEspaco`): o que estava
 * em cache era de outro espaço.
 */
export function SeletorEspaco() {
  const { data: usuario } = useUsuario();
  const trocar = useTrocarEspaco();

  if (!usuario || usuario.espacos.length < 2) return null;

  return (
    <select
      aria-label="Espaço"
      className="h-9 max-w-[12rem] truncate rounded-lg border border-border bg-surface-2 px-3 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring disabled:opacity-60"
      value={usuario.espacoAtualId ?? ""}
      disabled={trocar.isPending}
      onChange={(e) =>
        trocar
          .mutateAsync(e.target.value)
          .catch((erro) =>
            toast.error(
              erro instanceof Error ? erro.message : "Não foi possível trocar de espaço.",
            ),
          )
      }
    >
      {usuario.espacos.map((espaco) => (
        <option key={espaco.id} value={espaco.id}>
          {espaco.nome}
        </option>
      ))}
    </select>
  );
}
