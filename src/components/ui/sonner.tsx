import { useEffect } from "react";
import { Toaster as Sonner } from "sonner";
import { protegerToasterNoToque } from "@/lib/toast-toque";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  // No celular a pausa do Sonner pode travar ligada e a mensagem não some (seção 29).
  useEffect(() => protegerToasterNoToque(), []);

  return (
    <Sonner
      className="toaster group"
      // Só vale para mensagem que não passe por `@/lib/toast`. A duração de verdade
      // é por tipo (2,5 s sucesso/info, 5 s erro/aviso) e mora em `@/lib/toast`.
      duration={5000}
      closeButton
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg",
          description: "group-[.toast]:text-muted-foreground",
          actionButton: "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton: "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
