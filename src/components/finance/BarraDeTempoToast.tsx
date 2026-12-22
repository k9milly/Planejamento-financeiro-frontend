import { useEffect, useRef } from "react";
import { acompanharToast } from "@/lib/toast-tempo";

/**
 * Linha fina no topo da mensagem que vai de 100% a 0% da largura durante o
 * tempo dela. A cor (verde no sucesso, vermelha no erro) vem do CSS, pelo
 * `data-type` que o Sonner põe na mensagem — ver `styles.css`.
 *
 * Quem tem "reduzir movimento" ligado no sistema não vê a barra animada: ela
 * nem é acompanhada. A duração da mensagem continua a mesma.
 */
export function BarraDeTempoToast({ duracao }: { duracao: number }) {
  const barra = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const elemento = barra.current;
    if (!elemento || !Number.isFinite(duracao)) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const toast = elemento.closest<HTMLElement>("[data-sonner-toast]");
    if (!toast) return;

    return acompanharToast({
      duracao,
      toast,
      lista: elemento.closest<HTMLElement>("[data-sonner-toaster]"),
      desenhar: (fracao) => elemento.style.setProperty("--barra-toast-fracao", String(fracao)),
    });
  }, [duracao]);

  // Duração infinita (mensagem que fica até ser fechada) não tem o que contar.
  if (!Number.isFinite(duracao)) return null;
  return <span ref={barra} aria-hidden="true" className="barra-toast" />;
}
