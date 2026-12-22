import { SlidersHorizontal } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import {
  OPCOES_FORMA_PAGAMENTO_FILTRO,
  ROTULO_FORMA_PAGAMENTO_FILTRO,
  ROTULO_TIPO_LANCAMENTO,
  type Categoria,
  type Conta,
  type FormaPagamentoFiltro,
  type TipoLancamento,
} from "@/lib/finance-data";
import {
  contarFiltrosAtivos,
  intervaloDeValor,
  tipoEfetivo,
  tipoTravado,
  type FiltrosDaTela,
} from "@/lib/filtros-lancamentos";

const TIPOS: TipoLancamento[] = [
  "entrada",
  "saida",
  "estorno",
  "guardado",
  "retirado",
  "rendimento",
  "perda",
  "transferencia",
];

const selectCls =
  "h-9 rounded-lg border border-border bg-surface-2 px-3 text-sm outline-none focus:ring-2 focus:ring-ring";

/**
 * No painel do celular cada campo ganha um rótulo visível; na barra do
 * computador só o controle. Fica FORA de `CamposDeFiltros` de propósito: um
 * componente declarado dentro de outro vira um tipo novo a cada desenho, e o
 * React recriaria os campos (e tiraria o foco do teclado) a cada letra digitada.
 */
function Campo({
  painel,
  id,
  rotulo,
  children,
}: {
  painel: boolean;
  id: string;
  rotulo: string;
  children: ReactNode;
}) {
  return painel ? (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{rotulo}</Label>
      {children}
    </div>
  ) : (
    <>{children}</>
  );
}

interface CamposProps {
  filtros: FiltrosDaTela;
  aoMudar: (parcial: Partial<FiltrosDaTela>) => void;
  categorias: Categoria[];
  contas: Conta[];
  /**
   * `linha`: na barra da tela, no computador (sem rótulos visíveis, só
   * `aria-label`). `painel`: dentro do painel do celular (um campo por linha,
   * com rótulo).
   */
  modo: "linha" | "painel";
}

/**
 * Os filtros da lista de Lançamentos (seção 23 da spec): categoria, tipo, forma
 * de pagamento, conta/cartão, só parceladas e faixa de valor.
 *
 * É um componente "controlado": quem guarda o que foi escolhido é a tela. O
 * mesmo componente aparece em dois lugares (barra do computador e painel do
 * celular), nunca os dois ao mesmo tempo na tela.
 */
export function CamposDeFiltros({ filtros, aoMudar, categorias, contas, modo }: CamposProps) {
  const prefixo = useId();
  const painel = modo === "painel";
  const travado = tipoTravado(filtros);
  const intervalo = intervaloDeValor(filtros);

  const motivoDoTipo = travado ? (
    <p
      id={`${prefixo}-motivo-tipo`}
      className={
        painel ? "text-xs text-muted-foreground" : "basis-full text-xs text-muted-foreground"
      }
    >
      Tipo fixado em “Saída”: só saída tem forma de pagamento.
    </p>
  ) : null;

  const aviso =
    intervalo.erro === "minimo-maior"
      ? "O valor mínimo é maior que o máximo."
      : intervalo.erro === "invalido"
        ? "Digite só números nos valores (ex.: 150 ou 150,50)."
        : null;

  return (
    <div className={painel ? "grid gap-4" : "contents"}>
      <Campo painel={painel} id={`${prefixo}-categoria`} rotulo="Categoria">
        <select
          id={`${prefixo}-categoria`}
          aria-label="Categoria"
          className={selectCls}
          value={filtros.categoriaId}
          onChange={(e) => aoMudar({ categoriaId: e.target.value })}
        >
          <option value="todas">Todas as categorias</option>
          {categorias.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </select>
      </Campo>

      <Campo painel={painel} id={`${prefixo}-tipo`} rotulo="Tipo">
        <select
          id={`${prefixo}-tipo`}
          aria-label="Tipo"
          aria-describedby={travado ? `${prefixo}-motivo-tipo` : undefined}
          className={`${selectCls} disabled:cursor-not-allowed disabled:opacity-70`}
          disabled={travado}
          value={tipoEfetivo(filtros)}
          onChange={(e) => aoMudar({ tipo: e.target.value as "todos" | TipoLancamento })}
        >
          <option value="todos">Todos os tipos</option>
          {TIPOS.map((t) => (
            <option key={t} value={t}>
              {ROTULO_TIPO_LANCAMENTO[t]}
            </option>
          ))}
        </select>
        {painel && motivoDoTipo}
      </Campo>

      <Campo painel={painel} id={`${prefixo}-forma`} rotulo="Forma de pagamento">
        <select
          id={`${prefixo}-forma`}
          aria-label="Forma de pagamento"
          className={selectCls}
          value={filtros.formaPagamento}
          onChange={(e) =>
            aoMudar({ formaPagamento: e.target.value as "todas" | FormaPagamentoFiltro })
          }
        >
          <option value="todas">Todas as formas</option>
          {OPCOES_FORMA_PAGAMENTO_FILTRO.map((f) => (
            <option key={f} value={f}>
              {ROTULO_FORMA_PAGAMENTO_FILTRO[f]}
            </option>
          ))}
        </select>
      </Campo>

      <Campo painel={painel} id={`${prefixo}-conta`} rotulo="Conta ou cartão">
        <select
          id={`${prefixo}-conta`}
          aria-label="Conta ou cartão"
          className={selectCls}
          value={filtros.contaId}
          onChange={(e) => aoMudar({ contaId: e.target.value })}
        >
          <option value="todas">Todas as contas e cartões</option>
          {contas.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
              {c.tipo === "cartao_credito" ? " (cartão)" : ""}
            </option>
          ))}
        </select>
      </Campo>

      <label className="flex h-9 items-center gap-2 text-sm">
        <Switch
          checked={filtros.soParceladas}
          onCheckedChange={(v) => aoMudar({ soParceladas: v })}
          aria-label="Só parceladas"
        />
        Só parceladas
      </label>

      <Campo painel={painel} id={`${prefixo}-valor-min`} rotulo="Valor (R$)">
        <div className="flex items-center gap-2">
          <Input
            id={`${prefixo}-valor-min`}
            aria-label="Valor mínimo"
            inputMode="decimal"
            placeholder="Mín."
            className="w-24 bg-surface-2"
            value={filtros.valorMin}
            onChange={(e) => aoMudar({ valorMin: e.target.value })}
          />
          <span aria-hidden="true" className="text-muted-foreground">
            –
          </span>
          <Input
            aria-label="Valor máximo"
            inputMode="decimal"
            placeholder="Máx."
            className="w-24 bg-surface-2"
            value={filtros.valorMax}
            onChange={(e) => aoMudar({ valorMax: e.target.value })}
          />
        </div>
      </Campo>

      {!painel && motivoDoTipo}
      {aviso && (
        <p
          role="alert"
          className={painel ? "text-sm text-expense" : "basis-full text-sm text-expense"}
        >
          {aviso}
        </p>
      )}
    </div>
  );
}

interface PainelProps extends Omit<CamposProps, "modo"> {
  aoLimpar: () => void;
}

/**
 * Celular (abaixo de `sm`): seis controles numa linha não cabem, então a busca
 * fica visível e os filtros vão para este botão, que abre um painel de baixo
 * para cima. O botão mostra quantos filtros estão ligados ("Filtros · 2").
 */
export function PainelDeFiltros({ aoLimpar, ...campos }: PainelProps) {
  const [aberto, setAberto] = useState(false);
  const ativos = contarFiltrosAtivos(campos.filtros);

  return (
    <Sheet open={aberto} onOpenChange={setAberto}>
      <SheetTrigger asChild>
        <Button type="button" variant="outline" className="gap-2 sm:hidden">
          <SlidersHorizontal size={16} />
          {ativos > 0 ? `Filtros · ${ativos}` : "Filtros"}
        </Button>
      </SheetTrigger>
      <SheetContent side="bottom" className="max-h-[85vh] overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Filtros</SheetTitle>
          <SheetDescription>A lista se atualiza enquanto você escolhe.</SheetDescription>
        </SheetHeader>
        <div className="mt-4">
          <CamposDeFiltros {...campos} modo="painel" />
        </div>
        <SheetFooter className="mt-4 gap-2">
          <Button type="button" variant="ghost" onClick={aoLimpar} disabled={ativos === 0}>
            Limpar filtros
          </Button>
          <Button type="button" onClick={() => setAberto(false)}>
            Ver resultados
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
