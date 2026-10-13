import { useRef, type ReactNode } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface ConfirmarExclusaoProps {
  aberto: boolean;
  aoFechar: () => void;
  titulo: string;
  confirmando: boolean;
  aoConfirmar: () => void;
  /** "Excluir" (padrão); "Desativar" pros casos que nunca apagam de verdade; ou outro verbo (ex.: "Remover"). */
  rotuloConfirmar?: string;
  /** Texto do botão enquanto roda. Sem isto: "Desativando…" para "Desativar", "Excluindo…" para o resto. */
  rotuloPendente?: string;
  children: ReactNode;
}

/**
 * Diálogo de confirmação compartilhado pelos sete pontos de exclusão do app
 * (lançamento, desejo, gasto fixo, categoria, conta, caixinha, meta de
 * poupança). O texto de cada um é diferente de propósito — apagar de
 * verdade, apagar só o modelo (histórico fica) e só desativar não são a
 * mesma coisa — então quem chama decide título, conteúdo e rótulo do botão;
 * este componente só cuida do diálogo em si.
 *
 * O AlertDialog do Radix fecha sozinho ao clicar em Action/Cancel — aqui
 * isso é desligado (`preventDefault` no Action) porque fechar sozinho
 * fecharia igual num erro 422, escondendo o toast por trás de um diálogo já
 * fechado. Quem chama fecha de propósito, só no sucesso (`aoFechar`).
 */
export function ConfirmarExclusao({
  aberto,
  aoFechar,
  titulo,
  confirmando,
  aoConfirmar,
  rotuloConfirmar = "Excluir",
  rotuloPendente = rotuloConfirmar === "Desativar" ? "Desativando…" : "Excluindo…",
  children,
}: ConfirmarExclusaoProps) {
  const cancelarRef = useRef<HTMLButtonElement>(null);

  return (
    <AlertDialog open={aberto} onOpenChange={(v) => !v && aoFechar()}>
      <AlertDialogContent
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          cancelarRef.current?.focus();
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{titulo}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2 text-sm text-muted-foreground">{children}</div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel ref={cancelarRef}>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            disabled={confirmando}
            onClick={(e) => {
              e.preventDefault();
              aoConfirmar();
            }}
            className={cn(buttonVariants({ variant: "destructive" }))}
          >
            {confirmando ? rotuloPendente : rotuloConfirmar}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
