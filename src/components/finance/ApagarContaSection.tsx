import { useState } from "react";
import { UserX } from "lucide-react";
import { toast } from "@/lib/toast";
import { ConfirmarExclusao } from "@/components/finance/ConfirmarExclusao";
import { useApagarConta } from "@/hooks/useEspacos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * Configurações → Apagar minha conta (ADR-15, direito ao esquecimento).
 *
 * Pede a senha de novo, dentro da própria confirmação: a ação é
 * irreversível, e uma sessão já aberta pode ter sido sequestrada — por isso
 * "tem certeza?" sozinho não basta.
 *
 * Três respostas do backend, e a tela trata as três:
 * - `204`: a conta foi apagada — `useApagarConta` encerra a sessão e o portão
 *   de sessão leva para o login.
 * - `409`: é responsável por um espaço com outras pessoas dentro. O `detail` já
 *   explica o que fazer, então aparece como está.
 * - `401`: senha errada — não é sessão expirada, e não desloga.
 *
 * Os erros aparecem dentro do diálogo, não só num toast: o diálogo continua
 * aberto, e a mensagem do `409` é longa demais para sumir em quatro segundos.
 */
export function ApagarContaSection() {
  const apagar = useApagarConta();
  const [aberto, setAberto] = useState(false);
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);

  function abrir() {
    setSenha("");
    setErro(null);
    setAberto(true);
  }

  function confirmar() {
    if (!senha) {
      setErro("Digite sua senha para confirmar.");
      return;
    }
    setErro(null);
    apagar
      .mutateAsync(senha)
      .then(() => toast.success("Conta apagada."))
      .catch((e) => setErro(e instanceof Error ? e.message : "Não foi possível apagar a conta."));
  }

  return (
    <section className="panel p-5 lg:col-span-2">
      <header className="mb-3 flex items-center gap-2">
        <UserX size={18} className="text-expense" />
        <h2 className="text-base font-semibold">Apagar minha conta</h2>
      </header>
      <p className="mb-4 text-sm text-muted-foreground">
        Apaga seu acesso para sempre. Se você é a única pessoa de um espaço, o espaço inteiro vai
        junto, com todos os dados dele. Se participa de espaços de outras pessoas, você sai deles e
        os dados continuam com quem ficou. Não dá para desfazer.
      </p>
      <Button variant="destructive" size="sm" onClick={abrir}>
        Apagar minha conta
      </Button>

      <ConfirmarExclusao
        aberto={aberto}
        aoFechar={() => setAberto(false)}
        titulo="Apagar sua conta?"
        rotuloConfirmar="Apagar conta"
        rotuloPendente="Apagando…"
        confirmando={apagar.isPending}
        aoConfirmar={confirmar}
      >
        <p>Esta ação não pode ser desfeita. Digite sua senha para confirmar.</p>
        <div className="grid gap-2 pt-1">
          <Label htmlFor="senha-apagar-conta">Senha</Label>
          <Input
            id="senha-apagar-conta"
            type="password"
            autoComplete="current-password"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && confirmar()}
          />
          {erro && (
            <p role="alert" className="text-sm text-expense">
              {erro}
            </p>
          )}
        </div>
      </ConfirmarExclusao>
    </section>
  );
}
